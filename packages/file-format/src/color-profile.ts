import { Unzlib } from 'fflate';
import { MAX_ICC_BYTES, type InputColorProfile, type PixelTile } from '@design-ex/document-model';

// ICC.1:2022 matrix/TRC, XYZ D50 PCS. No perceptual LUT, CMYK, HDR or device-link conversion.
// https://archive.color.org/specification/ICC.1-2022-05.pdf
export interface IccProfileInfo {
  name: string;
  version: number;
  dataColorSpace: string;
  pcs: string;
  supported: boolean;
  reason?: string;
}
interface MatrixProfile { info: IccProfileInfo; matrix: number[]; curves: Float64Array[] }
interface Tag { offset: number; size: number }
const decoder = new TextDecoder();
const signature = (bytes: Uint8Array, offset: number) => decoder.decode(bytes.subarray(offset, offset + 4));
const clamp = (value: number) => Math.max(0, Math.min(1, value));
function check(condition: unknown, message: string): asserts condition { if (!condition) throw Error(message); }
const readFixed = (view: DataView, offset: number) => view.getInt32(offset) / 65536;

function profileTags(bytes: Uint8Array): { view: DataView; tags: Map<string,Tag>; info: IccProfileInfo } {
  check(bytes.length >= 132 && bytes.length <= MAX_ICC_BYTES, 'ICC profile exceeds size limits');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const length = view.getUint32(0);
  check(length >= 132 && length <= bytes.length && bytes.length - length <= 3 && bytes.subarray(length).every(x => x === 0), 'Invalid ICC profile length');
  check(signature(bytes,36) === 'acsp', 'Invalid ICC profile signature');
  const count = view.getUint32(128);
  check(count <= 256 && 132 + count * 12 <= length, 'Invalid ICC tag table');
  const tags = new Map<string,Tag>(), ranges: Tag[] = [];
  for (let i = 0; i < count; i++) {
    const p = 132 + i * 12, key = signature(bytes,p), offset = view.getUint32(p + 4), size = view.getUint32(p + 8);
    check(!tags.has(key) && offset % 4 === 0 && offset >= 132 + count * 12 && size >= 8 && offset + size <= length, 'Invalid ICC tag bounds');
    for (const other of ranges) check(offset === other.offset && size === other.size || offset + size <= other.offset || other.offset + other.size <= offset, 'Overlapping ICC tags');
    const tag = { offset, size }; tags.set(key,tag);ranges.push(tag);
  }
  let name = 'Embedded ICC profile';
  const desc = tags.get('desc');
  if (desc) {
    const {offset:p,size} = desc, kind = signature(bytes,p);
    if (kind === 'desc') {
      check(size >= 12, 'Invalid ICC description');const n = view.getUint32(p + 8);
      check(n <= size - 12 && n <= 4096, 'Invalid ICC description length');
      name = decoder.decode(bytes.subarray(p + 12,p + 12 + n)).replace(/\0/g,'').slice(0,1024) || name;
    } else if (kind === 'mluc') {
      check(size >= 16, 'Invalid ICC localized description');const n = view.getUint32(p + 8), stride = view.getUint32(p + 12);
      check(n <= 64 && stride >= 12 && stride <= 256 && 16 + n * stride <= size, 'Invalid ICC localized description table');
      let selected: string | undefined;
      for (let i=0;i<n;i++) {
        const record=p+16+i*stride,length=view.getUint32(record+4),offset=view.getUint32(record+8);
        check(length % 2 === 0 && length <= 4096 && offset >= 16 + n * stride && offset + length <= size, 'Invalid ICC localized description bounds');
        let value='';for(let j=0;j<length;j+=2)value+=String.fromCharCode(view.getUint16(p+offset+j));
        if (selected === undefined || signature(bytes,record) === 'enUS') selected=value.replace(/\0/g,'').slice(0,1024);
      }
      name=selected || name;
    }
  }
  const version=bytes[8],dataColorSpace=signature(bytes,16).trim(),pcs=signature(bytes,20).trim();
  const info:IccProfileInfo={name,version,dataColorSpace,pcs,supported:false};
  return {view,tags,info};
}

function parseMatrixProfile(bytes:Uint8Array):MatrixProfile {
  const {view,tags,info}=profileTags(bytes);
  const unsupported=(reason:string):MatrixProfile=>({info:{...info,reason},matrix:[],curves:[]});
  if(info.version!==2&&info.version!==4)return unsupported('Only ICC v2/v4 matrix profiles are supported');
  if(info.dataColorSpace!=='RGB'||info.pcs!=='XYZ')return unsupported('Only RGB profiles with an XYZ connection space can be converted');
  if(!['mntr','scnr','spac'].includes(signature(bytes,12)))return unsupported('This ICC profile class requires a full color-management engine');
  if([...tags.keys()].some(key=>/^(?:A2B|B2A|D2B|B2D)/.test(key)))return unsupported('ICC lookup-table transforms are not supported');
  const xyz:string[]=['rXYZ','gXYZ','bXYZ'],trc=['rTRC','gTRC','bTRC'];
  if([...xyz,...trc].some(key=>!tags.has(key)))return unsupported('ICC profile has no complete RGB matrix/curve transform');
  const matrix=new Array<number>(9),curves:Float64Array[]=[];
  for(let channel=0;channel<3;channel++) {
    const tag=tags.get(xyz[channel])!;
    check(tag.size===20&&signature(bytes,tag.offset)==='XYZ ', 'Invalid ICC matrix column');
    for(let row=0;row<3;row++){const v=readFixed(view,tag.offset+8+row*4);check(Math.abs(v)<=4,'ICC matrix is outside supported limits');matrix[row*3+channel]=v;}
    const curve=tags.get(trc[channel])!,p=curve.offset,kind=signature(bytes,p);let evaluate:(value:number)=>number;
    check(curve.size>=12,'Invalid ICC tone curve');
    if(kind==='curv') {
      const count=view.getUint32(p+8);check(count<=65536&&12+count*2<=curve.size,'Invalid ICC curve table length');
      if(count===0)evaluate=value=>value;
      else if(count===1){const gamma=view.getUint16(p+12)/256;check(gamma>0&&gamma<=16,'Invalid ICC gamma');evaluate=value=>value**gamma;}
      else {
        const samples=new Float64Array(count);let previous=-1;
        for(let i=0;i<count;i++){samples[i]=view.getUint16(p+12+i*2)/65535;check(samples[i]>=previous,'ICC curve must be monotonic');previous=samples[i];}
        evaluate=value=>{const at=value*(count-1),lo=Math.floor(at),hi=Math.min(count-1,lo+1);return samples[lo]+(samples[hi]-samples[lo])*(at-lo);};
      }
    }else if(kind==='para'){
      const type=view.getUint16(p+8),counts=[1,3,4,5,7];check(type<counts.length&&12+counts[type]*4<=curve.size,'Invalid ICC parametric curve');
      const params=Array.from({length:counts[type]},(_,i)=>readFixed(view,p+12+i*4));
      check(params.every(v=>Math.abs(v)<=16)&&params[0]>0,'ICC curve parameters exceed supported limits');
      const [g,a,b,c,d,e,f]=params;
      if(type>0)check(a>0,'Invalid ICC curve scale');
      if(type>=3)check(d>=0&&d<=1&&a*d+b>=-1e-7,'Undefined ICC parametric curve');
      evaluate=value=>type===0?value**g:type===1?(value>=-b/a?Math.max(0,a*value+b)**g:0):type===2?(value>=-b/a?Math.max(0,a*value+b)**g+c:c):type===3?(value>=d?Math.max(0,a*value+b)**g:c*value):(value>=d?Math.max(0,a*value+b)**g+e:c*value+f);
    }else return unsupported('ICC tone-curve type is not supported');
    const lookup=new Float64Array(256);let previous=-1;
    for(let i=0;i<256;i++){const value=evaluate(i/255);check(Number.isFinite(value),'Undefined ICC tone curve');lookup[i]=clamp(value);check(lookup[i]>=previous-1e-6,'ICC curve must be monotonic');previous=lookup[i];}
    curves.push(lookup);
  }
  const determinant=matrix[0]*(matrix[4]*matrix[8]-matrix[5]*matrix[7])-matrix[1]*(matrix[3]*matrix[8]-matrix[5]*matrix[6])+matrix[2]*(matrix[3]*matrix[7]-matrix[4]*matrix[6]);
  check(Math.abs(determinant)>1e-8,'Singular ICC color matrix');
  const white=[matrix[0]+matrix[1]+matrix[2],matrix[3]+matrix[4]+matrix[5],matrix[6]+matrix[7]+matrix[8]];
  if(white.some((v,i)=>Math.abs(v-[0.9642,1,0.8249][i])>.08))return unsupported('ICC matrix is not normalized to the D50 connection space');
  return {info:{...info,supported:true},matrix,curves};
}
export function inspectIccProfile(bytes:Uint8Array):IccProfileInfo { return parseMatrixProfile(bytes).info; }

const SRGB_TO_XYZ_D50=[.4360747,.3850649,.1430804,.2225045,.7168786,.0606169,.0139322,.0971045,.7141733];
const XYZ_D50_TO_SRGB=[3.1338561,-1.6168667,-.4906146,-.9787684,1.9161415,.033454,.0719453,-.2289914,1.4052427];
const XYZ_D65_TO_SRGB=[3.2409699419045226,-1.537383177570094,-.4986107602930034,-.9692436362808796,1.8759675015077202,.04155505740717559,.05563007969699366,-.20397695888897652,1.0569715142428786];
const RGB_TO_XYZ_D65:Record<InputColorProfile,number[]>={
  srgb:[.4123907992659595,.357584339383878,.1804807884018343,.21263900587151036,.715168678767756,.07219231536073371,.01933081871559185,.11919477979462599,.9505321522496607],
  'display-p3':[.4865709486482162,.26566769316909306,.1982172852343625,.2289745640697488,.6917385218365064,.079286914093745,0,.04511338185890264,1.043944368900976],
  'adobe-rgb':[.5766690429101305,.1855582379065463,.1882286462349947,.29734497525053616,.6273635662554661,.07529145849399788,.02703136138641234,.07068885253582723,.9913375368376388],
};
function matrixProduct(a:number[],b:number[]):number[]{return Array.from({length:9},(_,i)=>{const row=Math.floor(i/3)*3,col=i%3;return a[row]*b[col]+a[row+1]*b[col+3]+a[row+2]*b[col+6];});}
const linearToSrgb=(value:number)=>value<=.0031308?12.92*value:1.055*value**(1/2.4)-.055;
const srgbToLinear=(value:number)=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4;
function transformPixels(tile:PixelTile,matrix:number[],curves:Float64Array[]):PixelTile{
  const {width,height}=tile;check(Number.isInteger(width)&&Number.isInteger(height)&&width>0&&height>0&&width<=32768&&height<=32768&&width*height<=64*1024*1024&&tile.data.length===width*height*4,'Invalid color-conversion pixel buffer');
  const data=tile.data.slice();
  for(let i=0;i<data.length;i+=4){
    const r=curves[0][tile.data[i]],g=curves[1][tile.data[i+1]],b=curves[2][tile.data[i+2]];
    for(let channel=0;channel<3;channel++){const row=channel*3;data[i+channel]=Math.round(clamp(linearToSrgb(matrix[row]*r+matrix[row+1]*g+matrix[row+2]*b))*255);}
  }
  return {width,height,data};
}
/** Relative colorimetric RGB conversion, followed by channel clipping into sRGB. Alpha is unchanged. */
export function convertIccToSrgb(tile:PixelTile,bytes:Uint8Array):PixelTile {
  const profile=parseMatrixProfile(bytes);check(profile.info.supported,profile.info.reason??'Unsupported ICC profile');
  return transformPixels(tile,matrixProduct(XYZ_D50_TO_SRGB,profile.matrix),profile.curves);
}
/** Assign a known source encoding to untagged pixel numbers, then convert into canonical sRGB. */
export function convertRgbToSrgb(tile:PixelTile,profile:InputColorProfile):PixelTile {
  check(Object.hasOwn(RGB_TO_XYZ_D65,profile),'Unknown input color profile');
  const curve=Float64Array.from({length:256},(_,i)=>profile==='adobe-rgb'?(i/255)**(563/256):srgbToLinear(i/255));
  return transformPixels(tile,matrixProduct(XYZ_D65_TO_SRGB,RGB_TO_XYZ_D65[profile]),[curve,curve,curve]);
}

function concat(parts:Uint8Array[]):Uint8Array {const result=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const part of parts){result.set(part,at);at+=part.length;}return result;}
const stringBytes=(text:string)=>new TextEncoder().encode(text);
function writeFixed(view:DataView,offset:number,value:number):void{view.setInt32(offset,Math.round(value*65536));}
function xyzTag(x:number,y:number,z:number):Uint8Array{const bytes=new Uint8Array(20),view=new DataView(bytes.buffer);bytes.set(stringBytes('XYZ '));[x,y,z].forEach((value,i)=>writeFixed(view,8+i*4,value));return bytes;}
function mlucTag(text:string):Uint8Array{const bytes=new Uint8Array(28+text.length*2),view=new DataView(bytes.buffer);bytes.set(stringBytes('mluc'));view.setUint32(8,1);view.setUint32(12,12);bytes.set(stringBytes('enUS'),16);view.setUint32(20,text.length*2);view.setUint32(24,28);for(let i=0;i<text.length;i++)view.setUint16(28+i*2,text.charCodeAt(i));return bytes;}
/** Small original ICC v4 matrix profile, generated from standard sRGB colorimetry; no bundled vendor profile. */
export function createSrgbIccProfile():Uint8Array{
  const trc=new Uint8Array(32),trcView=new DataView(trc.buffer);trc.set(stringBytes('para'));trcView.setUint16(8,3);
  [2.4,1/1.055,.055/1.055,1/12.92,.04045].forEach((value,i)=>writeFixed(trcView,12+i*4,value));
  const chad=new Uint8Array(44),chadView=new DataView(chad.buffer);chad.set(stringBytes('sf32'));
  [1.0478112,.0228866,-.050127,.0295424,.9904844,-.0170491,-.0092345,.0150436,.7521316].forEach((v,i)=>writeFixed(chadView,8+i*4,v));
  const tags:[string,Uint8Array][]=[['desc',mlucTag('EX Design sRGB')],['cprt',mlucTag('Public domain colorimetry; profile generated by EX Design')],['wtpt',xyzTag(.9642,1,.8249)],['chad',chad],['rXYZ',xyzTag(SRGB_TO_XYZ_D50[0],SRGB_TO_XYZ_D50[3],SRGB_TO_XYZ_D50[6])],['gXYZ',xyzTag(SRGB_TO_XYZ_D50[1],SRGB_TO_XYZ_D50[4],SRGB_TO_XYZ_D50[7])],['bXYZ',xyzTag(SRGB_TO_XYZ_D50[2],SRGB_TO_XYZ_D50[5],SRGB_TO_XYZ_D50[8])],['rTRC',trc],['gTRC',trc],['bTRC',trc]];
  const length=132+tags.length*12+tags.reduce((n,[,data])=>n+Math.ceil(data.length/4)*4,0),bytes=new Uint8Array(length),view=new DataView(bytes.buffer);
  view.setUint32(0,length);bytes.set(stringBytes('DEX '),4);bytes[8]=4;bytes[9]=0x30;bytes.set(stringBytes('mntrRGB XYZ '),12);
  [2026,1,1,0,0,0].forEach((v,i)=>view.setUint16(24+i*2,v));bytes.set(stringBytes('acsp'),36);view.setUint32(64,1);
  [.9642,1,.8249].forEach((v,i)=>writeFixed(view,68+i*4,v));bytes.set(stringBytes('DEX '),80);view.setUint32(128,tags.length);
  let offset=132+tags.length*12;tags.forEach(([name,data],i)=>{const p=132+i*12;bytes.set(stringBytes(name),p);view.setUint32(p+4,offset);view.setUint32(p+8,data.length);bytes.set(data,offset);offset+=Math.ceil(data.length/4)*4;});
  return bytes;
}

const crcTable=Uint32Array.from({length:256},(_,n)=>{let value=n;for(let i=0;i<8;i++)value=value&1?0xedb88320^(value>>>1):value>>>1;return value>>>0;});
function crc(bytes:Uint8Array):number{let value=0xffffffff;for(const byte of bytes)value=crcTable[(value^byte)&255]^(value>>>8);return (value^0xffffffff)>>>0;}
interface PngChunk { name:string; start:number; dataStart:number; end:number }
function pngChunks(bytes:Uint8Array):PngChunk[]{
  check(bytes.length>=33&&bytes.length<=256*1024*1024&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v),'Invalid PNG signature');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),result:PngChunk[]=[];let p=8,end=false;
  while(p+12<=bytes.length){const length=view.getUint32(p),name=signature(bytes,p+4),stop=p+12+length;check(length<=256*1024*1024&&stop<=bytes.length&&result.length<10000,'Invalid PNG chunk bounds');check(crc(bytes.subarray(p+4,stop-4))===view.getUint32(stop-4),'Invalid PNG chunk checksum');
    check(!end,'Unexpected data after PNG end');result.push({name,start:p,dataStart:p+8,end:stop});p=stop;if(name==='IEND'){check(length===0,'Invalid PNG end');end=true;}
  }
  check(end&&p===bytes.length&&result[0].name==='IHDR','Invalid PNG structure');return result;
}
function pngChunk(name:string,data:Uint8Array):Uint8Array{const out=new Uint8Array(data.length+12),view=new DataView(out.buffer);view.setUint32(0,data.length);out.set(stringBytes(name),4);out.set(data,8);view.setUint32(data.length+8,crc(out.subarray(4,data.length+8)));return out;}
const colorChunkNames=new Set(['iCCP','sRGB','gAMA','cHRM','cICP','mDCV','cLLI']);
/** Remove source declarations before a browser pixel decode followed by our explicit conversion. */
export function stripImageColorMetadata(bytes:Uint8Array,mime:'image/png'|'image/jpeg'):Uint8Array{
  if(mime==='image/png'){const chunks=pngChunks(bytes);return concat([bytes.subarray(0,8),...chunks.filter(chunk=>!colorChunkNames.has(chunk.name)).map(chunk=>bytes.subarray(chunk.start,chunk.end))]);}
  const ranges=jpegSegments(bytes),remove=ranges.filter(segment=>segment.marker===0xe2&&decoder.decode(bytes.subarray(segment.dataStart,segment.dataStart+12))==='ICC_PROFILE\0');
  const parts:Uint8Array[]=[];let p=0;for(const segment of remove){parts.push(bytes.subarray(p,segment.start));p=segment.end;}parts.push(bytes.subarray(p));return concat(parts);
}
/** Explicit sRGB rendering intent replaces conflicting input color declarations. */
export function embedPngSrgb(bytes:Uint8Array):Uint8Array{
  const clean=stripImageColorMetadata(bytes,'image/png'),chunks=pngChunks(clean),header=chunks[0];
  return concat([clean.subarray(0,header.end),pngChunk('sRGB',Uint8Array.of(1)),clean.subarray(header.end)]);
}
function inflateProfile(bytes:Uint8Array):Uint8Array{
  const chunks:Uint8Array[]=[];let length=0,finished=false;
  const stream=new Unzlib((chunk,final)=>{length+=chunk.length;check(length<=MAX_ICC_BYTES,'Expanded ICC profile exceeds the 4 MiB limit');chunks.push(chunk.slice());if(final)finished=true;});
  for(let offset=0;offset<bytes.length;offset+=256)stream.push(bytes.subarray(offset,offset+256),offset+256>=bytes.length);
  check(finished,'Incomplete compressed ICC profile');return concat(chunks);
}
interface JpegSegment { marker:number;start:number;dataStart:number;end:number }
function jpegSegments(bytes:Uint8Array):JpegSegment[]{
  check(bytes.length>=4&&bytes.length<=256*1024*1024&&bytes[0]===255&&bytes[1]===216,'Invalid JPEG signature');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),result:JpegSegment[]=[];let p=2;
  while(p<bytes.length){const start=p;check(bytes[p]===255,'Invalid JPEG marker');while(p<bytes.length&&bytes[p]===255)p++;check(p<bytes.length,'Truncated JPEG marker');const marker=bytes[p++];if(marker===0xd9||marker===0xda)break;if(marker===1||marker>=0xd0&&marker<=0xd7)continue;
    check(p+2<=bytes.length,'Truncated JPEG segment');const length=view.getUint16(p);check(length>=2&&p+length<=bytes.length&&result.length<10000,'Invalid JPEG segment length');result.push({marker,start,dataStart:p+2,end:p+length});p+=length;
  }return result;
}
/** Extract exact source ICC bytes without relying on browser color-management behavior. */
export function extractImageIccProfile(bytes:Uint8Array,mime:'image/png'|'image/jpeg'):Uint8Array|undefined{
  if(mime==='image/png'){
    const chunks=pngChunks(bytes).filter(chunk=>chunk.name==='iCCP');check(chunks.length<=1,'Duplicate PNG ICC profile');if(!chunks.length)return undefined;
    const chunk=chunks[0],data=bytes.subarray(chunk.dataStart,chunk.end-4),separator=data.indexOf(0);check(separator>=1&&separator<=79&&separator+2<data.length&&data[separator+1]===0,'Invalid PNG ICC profile chunk');
    const profile=inflateProfile(data.subarray(separator+2));profileTags(profile);return profile;
  }
  const pieces=new Map<number,Uint8Array>();let total=0,count=0;
  for(const segment of jpegSegments(bytes)){
    const data=bytes.subarray(segment.dataStart,segment.end);if(segment.marker!==0xe2||data.length<12||decoder.decode(data.subarray(0,12))!=='ICC_PROFILE\0')continue;
    check(data.length>=14,'Truncated JPEG ICC segment');const index=data[12],expected=data[13];check(expected>0&&index>0&&index<=expected&&(!count||count===expected)&&!pieces.has(index),'Invalid JPEG ICC segment sequence');count=expected;
    const payload=data.subarray(14);total+=payload.length;check(total<=MAX_ICC_BYTES,'JPEG ICC profile exceeds the 4 MiB limit');pieces.set(index,payload);
  }
  if(!count)return undefined;check(pieces.size===count,'Incomplete JPEG ICC profile');const profile=concat(Array.from({length:count},(_,i)=>pieces.get(i+1)!));profileTags(profile);return profile;
}
export function profileToBase64(bytes:Uint8Array):string{
  check(bytes.length<=MAX_ICC_BYTES,'ICC profile exceeds the 4 MiB limit');const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';let value='';
  for(let i=0;i<bytes.length;i+=3){const n=(bytes[i]<<16)|((bytes[i+1]??0)<<8)|(bytes[i+2]??0);value+=alphabet[n>>>18]+alphabet[(n>>>12)&63]+(i+1<bytes.length?alphabet[(n>>>6)&63]:'=')+(i+2<bytes.length?alphabet[n&63]:'=');}return value;
}
