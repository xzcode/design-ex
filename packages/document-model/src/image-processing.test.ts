import {describe,it,expect} from 'vitest';
import {createRasterData,tileDimensions,tileKey,defaultImageEffects,validateImageEffects,colorTransform,processImageTile,processedTileKeys,processedTileSignature,createNode,type PixelTile,type RasterData,type ImageEffects,type LayerMask} from './index';
const rgba=(tile:PixelTile,x:number,y:number)=>Array.from(tile.data.subarray((y*tile.width+x)*4,(y*tile.width+x)*4+4));
function tile(r:RasterData,key:string,fill?:[number,number,number,number]):PixelTile{
 const d=tileDimensions(r,key),data=new Uint8Array(d.width*d.height*4);if(fill)for(let i=0;i<data.length;i+=4)data.set(fill,i);return {...d,data};
}
function set(t:PixelTile,x:number,y:number,p:[number,number,number,number]){t.data.set(p,(y*t.width+x)*4);}
describe('M8 image effects',()=>{
 it('keeps identity, applies exposure, brightness, levels, curve, color balance and grayscale',()=>{
  const f=defaultImageEffects(),r=createRasterData(1,1),source=tile(r,'0,0',[64,128,192,255]),read=()=>source;
  expect(rgba(processImageTile(r,'0,0',read,f),0,0)).toEqual([64,128,192,255]);
  const bright={...f,brightness:20};
  expect(rgba(processImageTile(r,'0,0',read,bright),0,0)).toEqual([115,179,243,255]);
  const exp={...f,exposure:1};expect(rgba(processImageTile(r,'0,0',read,exp),0,0)).toEqual([128,255,255,255]);
  const balance={...f,red:20,blue:-20};expect(rgba(processImageTile(r,'0,0',read,balance),0,0)).toEqual([115,128,141,255]);
  const levels={...f,levels:{...f.levels,black:64,white:192}};
  expect(rgba(processImageTile(r,'0,0',read,levels),0,0)).toEqual([0,128,255,255]);
  const curve={...f,curve:[{x:0,y:0},{x:.5,y:.75},{x:1,y:1}]};
  expect(rgba(processImageTile(r,'0,0',read,curve),0,0)).toEqual([96,192,224,255]);
  const gray=rgba(processImageTile(r,'0,0',read,{...f,grayscale:100}),0,0);expect(gray[0]).toBe(gray[1]);expect(gray[1]).toBe(gray[2]);
  expect(rgba(processImageTile(r,'0,0',read,{...f,invert:true}),0,0)).toEqual([191,127,63,255]);
  expect(rgba(processImageTile(r,'0,0',read,{...f,enabled:false,invert:true}),0,0)).toEqual([64,128,192,255]);
 });
 it('supports hue rotation, desaturation, contrast and rejects invalid values',()=>{
  const f=defaultImageEffects();
  expect(colorTransform({...f,saturation:-100})(255,0,0).map(x=>Math.round(x*255))).toEqual([54,54,54]);
  expect(colorTransform({...f,contrast:100})(64,128,192).map(x=>Math.round(x*255))).toEqual([0,129,255]);
  expect(colorTransform({...f,hue:120})(255,0,0)[1]).toBeGreaterThan(.4);
  expect(()=>validateImageEffects({...f,blur:13})).toThrow(/Invalid/);
  expect(()=>validateImageEffects({...f,levels:{...f.levels,black:200,white:100}})).toThrow(/Invalid/);
  expect(()=>validateImageEffects({...f,curve:[{x:0,y:0},{x:.5,y:.3},{x:.4,y:.7},{x:1,y:1}]})).toThrow(/Invalid/);
 });
 it('uses alpha-only hidden coverage, inversion, density and disabled mask',()=>{
  const r=createRasterData(2,1),source=tile(r,'0,0',[200,100,50,255]),m=tile(r,'0,0');set(m,0,0,[0,0,0,255]);
  const mask:LayerMask={enabled:true,inverted:false,density:1,data:r},read=()=>source,readMask=()=>m;
  let out=processImageTile(r,'0,0',read,undefined,mask,readMask);
  expect(rgba(out,0,0)).toEqual([0,0,0,0]);expect(rgba(out,1,0)).toEqual([200,100,50,255]);
  out=processImageTile(r,'0,0',read,undefined,{...mask,inverted:true},readMask);
  expect(rgba(out,0,0)).toEqual([200,100,50,255]);expect(rgba(out,1,0)).toEqual([0,0,0,0]);
  out=processImageTile(r,'0,0',read,undefined,{...mask,density:.5},readMask);expect(rgba(out,0,0)).toEqual([200,100,50,128]);
  out=processImageTile(r,'0,0',read,undefined,{...mask,enabled:false},readMask);expect(rgba(out,0,0)).toEqual([200,100,50,255]);
 });
 it('Gaussian blur has matching samples across a tile boundary without transparent RGB halos',()=>{
  const r=createRasterData(520,256);r.tiles['0,0']='a';
  const a=tile(r,'0,0');set(a,255,100,[255,50,0,255]);set(a,254,100,[0,255,0,0]);
  const f={...defaultImageEffects(),blur:2},read=(k:string)=>k==='0,0'?a:undefined;
  const left=processImageTile(r,'0,0',read,f),right=processImageTile(r,'1,0',read,f);
  expect(rgba(left,254,100)).toEqual(rgba(right,0,100));expect(rgba(right,0,100)[3]).toBeGreaterThan(0);
  expect(rgba(right,0,100).slice(0,3)).toEqual([255,50,0]);expect(rgba(left,220,100)).toEqual([0,0,0,0]);
  expect(processedTileKeys(r,f)).toEqual(new Set(['0,0','1,0']));
 });
 it('sharpen uses a neighbor halo and preserves alpha',()=>{
  const r=createRasterData(258,2),a=tile(r,'0,0',[100,100,100,255]),b=tile(r,'1,0',[150,150,150,255]),f={...defaultImageEffects(),sharpen:100};
  const read=(k:string)=>k==='0,0'?a:b;
  const left=processImageTile(r,'0,0',read,f),right=processImageTile(r,'1,0',read,f);
  expect(rgba(left,255,0)[0]).toBeLessThan(100);expect(rgba(right,0,0)[0]).toBeGreaterThan(150);expect(rgba(right,0,0)[3]).toBe(255);
 });
 it('cache key tracks adjacent source and mask changes and sparse 8K keys remain bounded',()=>{
  const r=createRasterData(8192,8192);r.tiles['31,31']='a';const f={...defaultImageEffects(),blur:4},node=createNode('raster',{raster:r});
  expect(processedTileKeys(r,f).size).toBe(4);const sig=processedTileSignature(node,'30,31',f);
  r.tiles['31,31']='b';expect(processedTileSignature(node,'30,31',f)).not.toBe(sig);
  const mask:LayerMask={enabled:true,inverted:false,density:1,data:createRasterData(8192,8192)};node.mask=mask;const before=processedTileSignature(node,'30,31',f);mask.data.tiles['30,31']='c';expect(processedTileSignature(node,'30,31',f)).not.toBe(before);
 });
});
