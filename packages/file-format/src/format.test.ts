import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {unzipSync,zipSync,strToU8} from 'fflate';
import {createDocument,createNode,validateLegacyDocument} from '@design-ex/document-model';
import {decodeDocument,encodeDocument,FILE_LIMITS,sha256,validateImageBytes} from './index';
const pixel=Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6xQAAAABJRU5ErkJggg==','base64'));
async function imageDocument(){const document=createDocument(),hash=await sha256(pixel),id=`img-${hash}`,asset={id,name:'pixel.png',mime:'image/png' as const,width:1,height:1,byteLength:pixel.length,sha256:hash},node=createNode('image',{parentId:document.pageIds[0],assetId:id});document.assets[id]=asset;document.nodes[node.id]=node;document.nodes[document.pageIds[0]].children.push(node.id);return {document,assets:new Map([[id,pixel]])};}
describe('EXDESIGN archive boundaries and fidelity',()=>{
  it('round trips the complete graph and lossless original image bytes',async()=>{const {document,assets}=await imageDocument();const bytes=await encodeDocument(document,assets);expect([...bytes.subarray(0,2)]).toEqual([80,75]);const loaded=await decodeDocument(bytes);expect(loaded.document).toEqual(document);expect(loaded.assets).toEqual(assets);});
  it('rejects corrupt resources and document checksums',async()=>{const {document,assets}=await imageDocument(),encoded=await encodeDocument(document,assets),files=unzipSync(encoded),path=Object.keys(files).find(p=>p.endsWith('.png'))!;files[path][40]^=1;await expect(decodeDocument(zipSync(files))).rejects.toThrow(/checksum/);files['document.json']=strToU8('{}');await expect(decodeDocument(zipSync(files))).rejects.toThrow(/checksum/);});
  it('rejects traversal, duplicate paths, oversized headers, and unknown files before acceptance',async()=>{
    const bytes=await encodeDocument(createDocument(),new Map()),files=unzipSync(bytes);files['../escaped']=new Uint8Array([1]);await expect(decodeDocument(zipSync(files))).rejects.toThrow(/Unsafe archive path/);delete files['../escaped'];files['extra.txt']=new Uint8Array([1]);await expect(decodeDocument(zipSync(files))).rejects.toThrow(/unsupported files/);
    const bomb=bytes.slice(),view=new DataView(bomb.buffer);for(let i=0;i<bomb.length-46;i++)if(view.getUint32(i,true)===0x02014b50){view.setUint32(i+24,FILE_LIMITS.entryBytes+1,true);break;}await expect(decodeDocument(bomb)).rejects.toThrow(/memory budget/);
    // Both central/local names have identical lengths: duplicate one pair while preserving valid syntax.
    const duplicate=zipSync({'manifest.json':new Uint8Array([1]),'document.json':new Uint8Array([1])});const text=new TextDecoder().decode(duplicate);expect(text.includes('document.json')).toBe(true);const needle=strToU8('document.json'),replace=strToU8('manifest.json');for(let i=0;i<duplicate.length-needle.length;i++)if(needle.every((b,j)=>duplicate[i+j]===b))duplicate.set(replace,i);await expect(decodeDocument(duplicate)).rejects.toThrow(/Duplicate archive path/);
  });
  it('rejects future versions and invalid graph even if archive checksums are valid',async()=>{
    const encoded=await encodeDocument(createDocument(),new Map()),files=unzipSync(encoded),doc=JSON.parse(new TextDecoder().decode(files['document.json'])),manifest=JSON.parse(new TextDecoder().decode(files['manifest.json']));doc.schemaVersion=99;files['document.json']=strToU8(JSON.stringify(doc));manifest.documentSha256=await sha256(files['document.json']);files['manifest.json']=strToU8(JSON.stringify(manifest));await expect(decodeDocument(zipSync(files))).rejects.toThrow(/Unsupported document version/);
  });
});

describe('decoder preflight',()=>{
  it('rejects false uncompressed sizes during actual streaming expansion',async()=>{
    const files={'manifest.json':strToU8('A'.repeat(100000)),'document.json':strToU8('{}')},bytes=zipSync(files),view=new DataView(bytes.buffer);
    for(let i=0;i<bytes.length-46;i++){const sig=view.getUint32(i,true);if(sig===0x04034b50)view.setUint32(i+22,1,true);if(sig===0x02014b50)view.setUint32(i+24,1,true);}
    await expect(decodeDocument(bytes)).rejects.toThrow(/declared memory budget/);
  });
  it('checks image dimensions before a graphics decoder allocates pixels',()=>{
    expect(validateImageBytes(pixel,'image/png')).toEqual({width:1,height:1});const bomb=pixel.slice(),view=new DataView(bomb.buffer);view.setUint32(16,32768);view.setUint32(20,32768);expect(()=>validateImageBytes(bomb,'image/png')).toThrow(/pixel budget/);expect(()=>validateImageBytes(new Uint8Array([1,2,3]),'image/png')).toThrow(/PNG/);
  });
});

it('migrates a genuine M0 native recovery archive after verifying its original hash and keeps PNG bytes exact',async()=>{
  const original=new Uint8Array(readFileSync(new URL('../../../tests/fixtures/m0-native-recovery.exdesign',import.meta.url)));
  expect(await sha256(original)).toBe('fc6616dd7cc79387fa667ac48eef4e15aa6f51a5bf7396e6909253de99c2adc7');
  const files=unzipSync(original),legacy=JSON.parse(new TextDecoder().decode(files['document.json']));validateLegacyDocument(legacy);
  const loaded=await decodeDocument(original);expect(loaded.document.schemaVersion).toBe(11);expect(loaded.document.nodes[loaded.document.pageIds[0]].guides).toEqual([]);expect(()=>validateLegacyDocument(loaded.document)).toThrow(/version/);
  for(const [id,bytes]of loaded.assets){const resource=Object.entries(files).find(([path])=>path.includes(id))!;expect(bytes).toEqual(resource[1]);}
  const saved=unzipSync(await encodeDocument(loaded.document,loaded.assets)),manifest=JSON.parse(new TextDecoder().decode(saved['manifest.json']));expect(manifest.version).toBe(1);expect(JSON.parse(new TextDecoder().decode(saved['document.json'])).schemaVersion).toBe(11);
  const corrupt=unzipSync(original);corrupt['document.json']=strToU8(JSON.stringify({...legacy,schemaVersion:2}));await expect(decodeDocument(zipSync(corrupt))).rejects.toThrow(/Document checksum/);
});
