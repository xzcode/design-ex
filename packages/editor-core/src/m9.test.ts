import { describe,it,expect } from 'vitest';
import { Editor } from './index';
import { RasterDraft } from './raster-edit';
import { createRasterData, tileDimensions, tileKey, type BrushSettings, type PixelTile } from '@design-ex/document-model';
import { decodeTilePNG, encodeDocument, decodeDocument } from '@design-ex/file-format';
const pencil:BrushSettings={mode:'pencil',size:1,opacity:1,hardness:1,color:'#ff0000'};
const clone:BrushSettings={...pencil,mode:'brush',color:'#000000'};
const pixel=(e:Editor,id:string,x:number,y:number)=>{
 const r=e.document.nodes[id].raster!,key=tileKey(Math.floor(x/256),Math.floor(y/256)),a=r.tiles[key];
 if(!a)return [0,0,0,0];
 const d=tileDimensions(r,key),tile=decodeTilePNG(e.assets.get(a)!,d.width,d.height),i=((y%256)*d.width+x%256)*4;
 return Array.from(tile.data.subarray(i,i+4));
};
describe('M9 clone stamp',()=>{
 it('samples immutable pre-stroke pixels across adjacent tiles, even in an overlapping gesture, with exact undo and archive roundtrip',async()=>{
  const e=new Editor(),id=e.createRasterLayer(520,64);
  const original=e.rasterDraft(id);
  for(const [x,color] of [[254,'#ff0000'],[255,'#00ff00'],[256,'#0000ff']] as const)
   original.stroke({x:x+.5,y:15.5},{x:x+.5,y:15.5},{...pencil,color});
  await e.commitRasterDraft(id,original,e.documentRevision);const before=e.document,rev=e.documentRevision;
  const draft=e.rasterDraft(id);
  draft.stroke({x:255.5,y:15.5},{x:258.5,y:15.5},clone,null,true,{x:-1,y:0});
  expect(e.document).toBe(before);expect(e.documentRevision).toBe(rev);
  await e.commitRasterDraft(id,draft,rev);
  expect(pixel(e,id,254,15)).toEqual([255,0,0,255]);
  expect(pixel(e,id,255,15)).toEqual([255,0,0,255]);
  expect(pixel(e,id,256,15)).toEqual([0,255,0,255]);
  expect(pixel(e,id,257,15)).toEqual([0,0,255,255]);
  expect(pixel(e,id,258,15)).toEqual([0,0,0,0]);
  const after=e.document;
  e.undo();expect(e.document).toEqual(before);e.redo();expect(e.document).toEqual(after);
  expect((await decodeDocument(await encodeDocument(e.document,e.assets))).document).toEqual(after);
 });
 it('honors opacity, source alpha, selection, sparse transparent source, and bounds',()=>{
  const base=createRasterData(520,5);
  const tile:PixelTile={width:256,height:5,data:new Uint8Array(256*5*4)};
  tile.data.set([200,100,50,128],(256+254)*4);
  tile.data.set([200,100,50,128],(256+255)*4);
  const d=new RasterDraft(base,key=>key==='0,0'?tile:undefined);
  const selection={kind:'rectangle' as const,x:256,y:1,width:1,height:1};
  d.stroke({x:256.5,y:1.5},{x:256.5,y:1.5},{...clone,opacity:.5},selection,true,{x:-2,y:0});
  d.stroke({x:257.5,y:1.5},{x:259.5,y:1.5},clone,selection,true,{x:-2,y:0});
  expect([...d.changed.keys()]).toEqual(['1,0']);
  const result=d.changed.get('1,0')!;
  expect([...result.data.slice(256*4,256*4+4)]).toEqual([200,100,50,64]);
  expect([...result.data.slice(256*4+4,256*4+8)]).toEqual([0,0,0,0]);
  const empty=new RasterDraft(base,()=>undefined);
  empty.stroke({x:10.5,y:1.5},{x:20.5,y:1.5},clone,null,true,{x:-11,y:0});
  expect(empty.changed.size).toBe(0);
  expect(()=>empty.stroke({x:1,y:1},{x:2,y:2},clone,null,true,{x:NaN,y:0})).toThrow('Invalid clone');
  empty.stroke({x:1,y:1},{x:2,y:2},clone,null,true,{x:0,y:0});expect(empty.changed.size).toBe(0);
 });
});
