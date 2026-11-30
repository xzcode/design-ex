import { zlibSync, Unzlib } from 'fflate';
import type { PixelTile } from '@design-ex/document-model';
const signature=Uint8Array.of(137,80,78,71,13,10,26,10);
const table=new Uint32Array(256);
for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;table[n]=c>>>0;}
function crc(data:Uint8Array){let c=0xffffffff;for(const b of data)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function concat(parts:Uint8Array[]){const a=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const p of parts){a.set(p,at);at+=p.length;}return a;}
function chunk(name:string,data:Uint8Array){const out=new Uint8Array(data.length+12),v=new DataView(out.buffer);v.setUint32(0,data.length);out.set(new TextEncoder().encode(name),4);out.set(data,8);v.setUint32(data.length+8,crc(out.subarray(4,data.length+8)));return out;}
function check(ok:unknown):asserts ok{if(!ok)throw Error('Invalid editable tile PNG');}
function dimensions(w:number,h:number){check(Number.isInteger(w)&&Number.isInteger(h)&&w>0&&h>0&&w<=256&&h<=256);}
export function encodeTilePNG(tile:PixelTile):Uint8Array{
 const {width:w,height:h,data}=tile;dimensions(w,h);check(data.length===w*h*4);
 const header=new Uint8Array(13),v=new DataView(header.buffer);v.setUint32(0,w);v.setUint32(4,h);header[8]=8;header[9]=6;
 // Filter 0 is deterministic and preserves straight RGBA bytes, including alpha.
 const scan=new Uint8Array((w*4+1)*h);for(let y=0;y<h;y++)scan.set(data.subarray(y*w*4,(y+1)*w*4),y*(w*4+1)+1);
 return concat([signature,chunk('IHDR',header),chunk('IDAT',zlibSync(scan,{level:3})),chunk('IEND',new Uint8Array())]);
}
export function decodeTilePNG(bytes:Uint8Array,width:number,height:number):PixelTile{
 dimensions(width,height);check(bytes.length>=57&&bytes.length<=4*256*256+8192&&signature.every((x,i)=>bytes[i]===x));
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),decoder=new TextDecoder();let p=8;const compressed:Uint8Array[]=[];
 let header=false,end=false;
 while(p+12<=bytes.length){
  const len=view.getUint32(p),name=decoder.decode(bytes.subarray(p+4,p+8)),start=p+8,stop=start+len;check(stop+4<=bytes.length&&crc(bytes.subarray(p+4,stop))===view.getUint32(stop));
  if(name==='IHDR'){check(!header&&p===8&&len===13&&view.getUint32(start)===width&&view.getUint32(start+4)===height&&bytes[start+8]===8&&bytes[start+9]===6&&bytes[start+10]===0&&bytes[start+11]===0&&bytes[start+12]===0);header=true;}
  else if(name==='IDAT'){check(header&&!end);compressed.push(bytes.subarray(start,stop));}
  else if(name==='IEND'){check(header&&compressed.length>0&&len===0&&stop+4===bytes.length);end=true;}
  else check(false);
  p=stop+4;
 }
 check(end&&p===bytes.length);
 const input=concat(compressed),scan=new Uint8Array((width*4+1)*height);let offset=0,finished=false;
 const stream=new Unzlib((data,final)=>{check(offset+data.length<=scan.length);scan.set(data,offset);offset+=data.length;if(final)finished=true;});
 for(let i=0;i<input.length;i+=256)stream.push(input.subarray(i,i+256),i+256>=input.length);
 check(finished&&offset===scan.length);
 const data=new Uint8Array(width*height*4);for(let y=0;y<height;y++){const row=y*(width*4+1);check(scan[row]===0);data.set(scan.subarray(row+1,row+1+width*4),y*width*4);}
 return {width,height,data};
}
