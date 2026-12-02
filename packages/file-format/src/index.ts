import { decodeTilePNG } from './tile-png';
export * from './tile-png';
export * from './interchange-types';
export * from './color-profile';
export * from './psd';
export * from './openraster';
export * from './pdf';
export * from './raster-png';
import { strFromU8, strToU8, Unzip, UnzipInflate, zipSync } from 'fflate';
import { migrateDocument, validateDocument, nodeTileAssetIds } from '@design-ex/document-model';
import type { AssetDescriptor, AssetStore, DesignDocument } from '@design-ex/document-model';

export const FILE_LIMITS=Object.freeze({archiveBytes:256*1024*1024,totalBytes:512*1024*1024,entryBytes:128*1024*1024,jsonBytes:32*1024*1024,entries:10004});
interface Manifest {format:'design-ex';version:1;document:'document.json';documentSha256:string;assets:{id:string;path:string}[]}
export async function sha256(bytes:Uint8Array):Promise<string>{return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes.slice().buffer))).map(b=>b.toString(16).padStart(2,'0')).join('');}
function assert(ok:unknown,message:string):asserts ok{if(!ok)throw new Error(message);}
function inspectArchive(bytes:Uint8Array):Map<string,{size:number;compressed:number}> {
  assert(bytes.byteLength<=FILE_LIMITS.archiveBytes,'File exceeds archive memory budget');assert(bytes.byteLength>=22,'Not an EXDESIGN archive');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let end=-1;
  for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(view.getUint32(i,true)===0x06054b50&&i+22+view.getUint16(i+20,true)===bytes.length){end=i;break;}
  assert(end>=0,'ZIP directory is missing');assert(view.getUint16(end+4,true)===0&&view.getUint16(end+6,true)===0,'Multi-disk archives are unsupported');
  const count=view.getUint16(end+10,true),centralSize=view.getUint32(end+12,true),centralOffset=view.getUint32(end+16,true);
  assert(count>0&&count<=FILE_LIMITS.entries&&view.getUint16(end+8,true)===count,'Invalid archive entry count');assert(centralOffset+centralSize===end,'Invalid ZIP directory bounds');
  const entries=new Map<string,{size:number;compressed:number}>();let cursor=centralOffset,total=0;const localRanges:[number,number][]=[];const decoder=new TextDecoder('utf-8',{fatal:true});
  for(let i=0;i<count;i++){
    assert(cursor+46<=end&&view.getUint32(cursor,true)===0x02014b50,'Invalid ZIP directory entry');const flags=view.getUint16(cursor+8,true),method=view.getUint16(cursor+10,true),compressed=view.getUint32(cursor+20,true),size=view.getUint32(cursor+24,true),nameSize=view.getUint16(cursor+28,true),extra=view.getUint16(cursor+30,true),comment=view.getUint16(cursor+32,true),local=view.getUint32(cursor+42,true);
    assert(!(flags&1)&&!(flags&64),'Encrypted files are unsupported');assert(method===0||method===8,'Unsupported compression method');assert(size<=FILE_LIMITS.entryBytes,'Archive entry exceeds memory budget');
    total+=size;assert(total<=FILE_LIMITS.totalBytes,'Expanded archive exceeds memory budget');assert(cursor+46+nameSize+extra+comment<=end,'Truncated ZIP entry');
    const name=decoder.decode(bytes.subarray(cursor+46,cursor+46+nameSize));
    assert(/^[a-zA-Z0-9_./-]+$/.test(name)&&name.length<=256&&!name.startsWith('/')&&!name.split('/').some(p=>p==='..'||p==='.'||p===''),'Unsafe archive path');assert(!entries.has(name),'Duplicate archive path');assert(name==='manifest.json'||name==='document.json'||/^assets\/images\/[a-zA-Z0-9_-]+\.(png|jpg)$/.test(name),'Archive contains unsupported files');
    assert(local+30<=centralOffset&&view.getUint32(local,true)===0x04034b50,'Invalid local ZIP entry');const localFlags=view.getUint16(local+6,true),localMethod=view.getUint16(local+8,true),localNameSize=view.getUint16(local+26,true),localExtra=view.getUint16(local+28,true),dataOffset=local+30+localNameSize+localExtra;
    assert(localFlags===flags&&localMethod===method,'Inconsistent ZIP headers');assert(dataOffset+compressed<=centralOffset,'ZIP data is outside archive');assert(decoder.decode(bytes.subarray(local+30,local+30+localNameSize))===name,'Inconsistent ZIP filename');
    if(!(flags&8))assert(view.getUint32(local+18,true)===compressed&&view.getUint32(local+22,true)===size,'Inconsistent ZIP size');
    localRanges.push([local,dataOffset+compressed]);entries.set(name,{size,compressed});cursor+=46+nameSize+extra+comment;
  }
  assert(cursor===end,'ZIP directory length mismatch');localRanges.sort((a,b)=>a[0]-b[0]);for(let i=1;i<localRanges.length;i++)assert(localRanges[i][0]>=localRanges[i-1][1],'Overlapping ZIP entries');
  assert(entries.has('manifest.json')&&entries.has('document.json'),'Required document files are missing');assert(entries.get('manifest.json')!.size<=FILE_LIMITS.jsonBytes&&entries.get('document.json')!.size<=FILE_LIMITS.jsonBytes,'JSON exceeds memory budget');return entries;
}
async function boundedUnzip(bytes:Uint8Array,entries:Map<string,{size:number;compressed:number}>):Promise<Record<string,Uint8Array>>{
  const result:Record<string,Uint8Array>={},finished=new Set<string>();let failure:Error|null=null,total=0;
  const stream=new Unzip(file=>{
    const entry=entries.get(file.name);
    if(!entry||Object.hasOwn(result,file.name)){failure=new Error('Unexpected or duplicate local ZIP file');file.terminate();return;}
    const output=new Uint8Array(entry.size);result[file.name]=output;let offset=0;
    file.ondata=(error,chunk,final)=>{
      if(failure)return;if(error){failure=error;return;}
      if(offset+chunk.byteLength>entry.size||total+chunk.byteLength>FILE_LIMITS.totalBytes){failure=new Error('Expanded ZIP entry exceeds declared memory budget');file.terminate();return;}
      output.set(chunk,offset);offset+=chunk.byteLength;total+=chunk.byteLength;
      if(final){if(offset!==entry.size)failure=new Error('Expanded ZIP entry length mismatch');else finished.add(file.name);}
    };file.start();
  });stream.register(UnzipInflate);
  // Small compressed chunks cap expansion per callback even when a malicious header lies about size.
  for(let offset=0;offset<bytes.length;offset+=4096){stream.push(bytes.subarray(offset,offset+4096),offset+4096>=bytes.length);if(failure)throw failure;if(offset>0&&offset%(2*1024*1024)===0)await new Promise<void>(resolve=>setTimeout(resolve,0));}
  assert(finished.size===entries.size,'Archive is incomplete');return result;
}
function readJson(data:Uint8Array):unknown{try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data));}catch{throw new Error('Invalid UTF-8 JSON');}}
/** Inspect intrinsic dimensions before sending untrusted pixels to browser/WASM decoders. */
export function imageDimensions(bytes:Uint8Array,mime:'image/png'|'image/jpeg'):{width:number;height:number}{
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(mime==='image/png'){
    const signature=[137,80,78,71,13,10,26,10];assert(bytes.length>=33&&signature.every((x,i)=>bytes[i]===x)&&v.getUint32(8)===13&&strFromU8(bytes.subarray(12,16))==='IHDR','Invalid PNG header');return {width:v.getUint32(16),height:v.getUint32(20)};
  }
  assert(bytes.length>4&&bytes[0]===255&&bytes[1]===216,'Invalid JPEG header');let p=2;
  while(p+4<=bytes.length){assert(bytes[p]===255,'Invalid JPEG marker');while(p<bytes.length&&bytes[p]===255)p++;const marker=bytes[p++];if(marker===217||marker===218)break;if(marker===1||(marker>=208&&marker<=215))continue;assert(p+2<=bytes.length,'Truncated JPEG marker');const length=v.getUint16(p);assert(length>=2&&p+length<=bytes.length,'Invalid JPEG segment');
    if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)){assert(length>=8,'Invalid JPEG dimensions');return {height:v.getUint16(p+3),width:v.getUint16(p+5)};}p+=length;
  }throw new Error('JPEG dimensions not found');
}
export function validateImageBytes(bytes:Uint8Array,mime:'image/png'|'image/jpeg',options:{maxBytes?:number}={}):{width:number;height:number}{
  assert(bytes.byteLength>0&&bytes.byteLength<=(options.maxBytes??64*1024*1024),'Image exceeds import memory budget');
  const dimensions=imageDimensions(bytes,mime);assert(dimensions.width>0&&dimensions.height>0&&dimensions.width<=32768&&dimensions.height<=32768&&dimensions.width*dimensions.height<=67108864,'Image dimensions exceed 8K-equivalent pixel budget');return dimensions;
}
/** Verify encoded bytes before adding an external asset to the editor. */
export async function verifyAsset(descriptor:AssetDescriptor,data:Uint8Array):Promise<void>{
  assert(data?.byteLength===descriptor.byteLength,'Image byte length mismatch');const actual=validateImageBytes(data,descriptor.mime,{maxBytes:FILE_LIMITS.entryBytes});assert(actual.width===descriptor.width&&actual.height===descriptor.height,'Image dimension metadata mismatch');assert(await sha256(data)===descriptor.sha256,'Image checksum mismatch');
}
function verifyTiles(document:DesignDocument,assets:AssetStore):void{
 const seen=new Set<string>();for(const n of Object.values(document.nodes))for(const id of nodeTileAssetIds(n)){if(seen.has(id))continue;seen.add(id);const a=document.assets[id],bytes=assets.get(id);assert(bytes,'Missing tile bytes');decodeTilePNG(bytes,a.width,a.height);}
}
export async function encodeDocument(document:DesignDocument,assets:AssetStore):Promise<Uint8Array>{
  validateDocument(document);verifyTiles(document,assets);const data=strToU8(JSON.stringify(document));assert(data.byteLength<=FILE_LIMITS.jsonBytes,'Document exceeds JSON memory budget');
  const manifest:Manifest={format:'design-ex',version:1,document:'document.json',documentSha256:await sha256(data),assets:[]};const files:Record<string,Uint8Array|[Uint8Array,{level:0|6}]>={'document.json':data};let total=data.length;
  for(const a of Object.values(document.assets)){const bytes=assets.get(a.id);assert(bytes,'Missing image bytes');await verifyAsset(a,bytes);const path=`assets/images/${a.id}.${a.mime==='image/png'?'png':'jpg'}`;manifest.assets.push({id:a.id,path});files[path]=[bytes,{level:0}];total+=bytes.length;}
  assert(total<=FILE_LIMITS.totalBytes,'Document exceeds archive memory budget');files['manifest.json']=strToU8(JSON.stringify(manifest));const result=zipSync(files,{level:6});assert(result.byteLength<=FILE_LIMITS.archiveBytes,'Saved archive exceeds memory budget');return result;
}
export async function decodeDocument(bytes:Uint8Array,limits?:{archiveBytes:number;expandedBytes:number;jsonBytes:number}):Promise<{document:DesignDocument;assets:AssetStore}>{
  if(limits)assert(bytes.length<=limits.archiveBytes,'Shared archive exceeds compressed byte budget');
  const entries=inspectArchive(bytes);let files:Record<string,Uint8Array>;
  if(limits){
    assert([...entries.values()].reduce((sum,e)=>sum+e.size,0)<=limits.expandedBytes,'Shared archive exceeds expanded byte budget');
    assert(entries.get('document.json')!.size<=limits.jsonBytes&&entries.get('manifest.json')!.size<=limits.jsonBytes,'Shared archive exceeds JSON budget');
  }
  try{files=await boundedUnzip(bytes,entries);}catch(error){throw new Error(error instanceof Error?error.message:'Archive decompression failed');}
  for(const [name,entry]of entries)assert(files[name]?.byteLength===entry.size,'Expanded ZIP entry length mismatch');
  const m=readJson(files['manifest.json']) as Manifest;assert(m&&typeof m==='object'&&!Array.isArray(m),'Invalid manifest');assert(Object.keys(m).every(k=>['format','version','document','documentSha256','assets'].includes(k)),'Unsupported manifest field');assert(m.format==='design-ex'&&m.version===1&&m.document==='document.json','Unsupported EXDESIGN format');
  assert(typeof m.documentSha256==='string'&&await sha256(files['document.json'])===m.documentSha256,'Document checksum mismatch');assert(Array.isArray(m.assets)&&m.assets.length<=10000,'Invalid asset manifest');const document=migrateDocument(readJson(files['document.json']));
  const allowed=new Set(['manifest.json','document.json']),assets:AssetStore=new Map();
  for(const item of m.assets){assert(item&&typeof item==='object'&&Object.keys(item).every(k=>['id','path'].includes(k))&&typeof item.id==='string'&&typeof item.path==='string','Invalid manifest asset');const a=document.assets[item.id];assert(Object.hasOwn(document.assets,item.id)&&a&&!assets.has(item.id),'Unknown or duplicate manifest asset');const expected=`assets/images/${a.id}.${a.mime==='image/png'?'png':'jpg'}`;assert(item.path===expected&&entries.has(expected),'Invalid asset path');const data=files[expected];await verifyAsset(a,data);allowed.add(expected);assets.set(a.id,data);}
  assert(Object.keys(document.assets).length===assets.size,'Manifest is missing assets');assert([...entries.keys()].every(p=>allowed.has(p)),'Archive contains unsupported files');verifyTiles(document,assets);return {document,assets};
}
