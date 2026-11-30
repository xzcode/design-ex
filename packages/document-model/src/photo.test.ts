import {describe,it,expect} from 'vitest';
import {createNode,createRasterData,createPhotoPipeline,defaultImageEffects,validatePhotoObject,tileDimensions,type PixelTile,type RasterData} from './index';
const one=(r:RasterData,key:string,x:number,y:number,color:number[]):PixelTile=>{const d=tileDimensions(r,key),tile={...d,data:new Uint8Array(d.width*d.height*4)};tile.data.set(color,(y*d.width+x)*4);return tile;};
describe('photo processing pipeline',()=>{
 it('composites repairs, then ordered adjustments with premultiplied opacity, then mask; preview does not mutate source',()=>{
  const base={...createRasterData(4,4),tiles:{'0,0':'base'}},repair={...base,tiles:{'0,0':'repair'}},mask={...base,tiles:{'0,0':'mask'}};
  const tiles:Record<string,PixelTile>={base:one(base,'0,0',1,1,[100,20,0,255]),repair:one(base,'0,0',1,1,[0,200,0,255]),mask:one(base,'0,0',1,1,[0,0,0,128])};
  const read=(r:RasterData,k:string)=>tiles[r.tiles[k]];
  const n=createNode('raster',{raster:base,photo:{retouches:[{id:'r',name:'Repair',visible:true,opacity:.5,data:repair}],adjustments:[
   {id:'a',name:'Invert',visible:true,opacity:1,effects:{...defaultImageEffects(),invert:true}},
   {id:'b',name:'Exposure',visible:true,opacity:.5,effects:{...defaultImageEffects(),exposure:1}}
  ]},mask:{enabled:true,inverted:false,density:1,data:mask}});
  const p=createPhotoPipeline(n,read).read('0,0')!.data.slice(20,24);
  // Source over repair [50,110,0], invert [205,145,255], mix with 2x exposure [230,200,255].
  expect([...p]).toEqual([230,200,255,127]);
  const preview=createPhotoPipeline(n,read,undefined,{nodeId:n.id,adjustmentId:'a',effects:{...defaultImageEffects(),enabled:false}}).read('0,0')!.data.slice(20,24);
  expect([...preview]).toEqual([75,165,0,127]);
  expect([...tiles.base.data.slice(20,24)]).toEqual([100,20,0,255]);
  const reversed={...n,photo:{...n.photo!,adjustments:[...n.photo!.adjustments].reverse()}};
  expect([...createPhotoPipeline(reversed,read).read('0,0')!.data.slice(20,24)]).toEqual([180,90,255,127]);
 });
 it('multiple spatial stages expand sparse 8K keys across seams without allocating a full image',()=>{
  const base={...createRasterData(8192,8192),tiles:{'30,31':'source'}},tile=one(base,'30,31',255,100,[40,150,60,255]);
  const n=createNode('raster',{raster:base,photo:{retouches:[],adjustments:[1,2].map(i=>({id:'b'+i,name:'Blur',visible:true,opacity:1,effects:{...defaultImageEffects(),blur:1}}))}});
  const pipe=createPhotoPipeline(n,(r,k)=>r.tiles[k]==='source'?tile:undefined);
  expect(pipe.keys.size).toBeLessThanOrEqual(20);
  const a=pipe.read('30,31')!,b=pipe.read('31,31')!;
  const get=(t:PixelTile,x:number)=>[...t.data.slice((100*t.width+x)*4,(100*t.width+x)*4+4)];
  expect(get(a,254)).toEqual(get(b,0));expect(get(b,0)[3]).toBeGreaterThan(0);
  expect(pipe.read('0,0')).toBeUndefined();
 });
 it('rejects too many spatial stages before accepting or rendering an archive',()=>{
  const base=createRasterData(8,8),adjustments=Array.from({length:5},(_,i)=>({id:'a'+i,name:'Blur',visible:true,opacity:1,effects:{...defaultImageEffects(),blur:1}}));
  expect(()=>validatePhotoObject({adjustments,retouches:[]},base,{})).toThrow('spatial filter budget');
 });
});
