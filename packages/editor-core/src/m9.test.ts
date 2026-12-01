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

describe('M9 photo object commands',()=>{
 it('validates and freezes independent ordered adjustments, preserves schema 8 migration, and rejects future fields in old files',async()=>{
  const {defaultImageEffects,migrateDocument,validateDocument}=await import('@design-ex/document-model');
  const e=new Editor(),id=e.createRasterLayer(16,16),legacy={...structuredClone(e.document),schemaVersion:8};
  expect(migrateDocument(legacy).schemaVersion).toBe(11);
  const a=e.addAdjustmentLayer(id,'Tone'),b=e.addAdjustmentLayer(id,'Invert');
  const before=e.document;
  e.updatePhotoLayer(id,a,{effects:{...defaultImageEffects(),brightness:20},opacity:.4});
  e.updatePhotoLayer(id,b,{effects:{...defaultImageEffects(),invert:true}});
  const ordered=e.document;e.reorderPhotoLayer(id,b,-1);
  expect(e.document.nodes[id].photo!.adjustments.map(l=>l.id)).toEqual([b,a]);
  e.undo();expect(e.document).toEqual(ordered);e.redo();expect(e.document.nodes[id].photo!.adjustments[0].id).toBe(b);
  expect(Object.isFrozen(e.document.nodes[id].photo!.adjustments[0].effects.levels)).toBe(true);
  expect(()=>e.updatePhotoLayer(id,b,{opacity:2})).toThrow('Invalid photo');
  expect(()=>e.updatePhotoLayer(id,b,{name:''})).toThrow('Invalid photo');
  const invalid=structuredClone(e.document);invalid.nodes[id].photo!.adjustments[1].id=b;expect(()=>validateDocument(invalid)).toThrow();
  expect(()=>migrateDocument({...structuredClone(e.document),schemaVersion:8})).toThrow('Unsupported node field');
  expect(before.nodes[id].photo!.adjustments[0].effects.brightness).toBe(0);
 });
 it('retouches across tile boundaries without mutating source, embeds a restorable source, copies all assets, and crops aligned grids',async()=>{
  const {defaultImageEffects,nodeAssetIds}=await import('@design-ex/document-model');
  const e=new Editor(),id=e.createRasterLayer(520,12,{at:{x:10,y:20}}),source=e.rasterDraft(id);
  source.stroke({x:254.5,y:4.5},{x:257.5,y:4.5},pencil);
  await e.commitRasterDraft(id,source,e.documentRevision);
  const base=e.document.nodes[id].raster!;
  e.embedPhotoSource(id);const a=e.addAdjustmentLayer(id,'Invert');e.updatePhotoLayer(id,a,{effects:{...defaultImageEffects(),invert:true}});
  const r=e.addRetouchLayer(id,'Clone'),d=e.rasterDraft(id,'retouch',r),before=e.document;
  d.stroke({x:258.5,y:4.5},{x:261.5,y:4.5},clone,null,true,{x:-4,y:0});await e.commitRetouchDraft(id,r,d,e.documentRevision);
  expect(e.document.nodes[id].raster).toEqual(base);
  expect(e.document.nodes[id].photo!.retouches[0].data.tiles['1,0']).toBeTruthy();
  const repaired=e.document;e.undo();expect(e.document).toEqual(before);e.redo();expect(e.document).toEqual(repaired);
  const raw=e.rasterDraft(id);raw.clearSelection({kind:'rectangle',x:250,y:0,width:10,height:10});await e.commitRasterDraft(id,raw,e.documentRevision);
  expect(pixel(e,id,255,4)).toEqual([0,0,0,0]);e.restorePhotoSource(id);expect(pixel(e,id,255,4)).toEqual([255,0,0,255]);
  const saved=await decodeDocument(await encodeDocument(e.document,e.assets));expect(saved.document).toEqual(e.document);
  e.select([id]);const fragment=e.exportSelection()!,target=new Editor(),[copied]=await target.pasteDocument(fragment.document,fragment.assets,{offset:{x:0,y:0}});
  expect(target.document.nodes[copied].photo).toEqual(e.document.nodes[id].photo);
  for(const asset of nodeAssetIds(target.document.nodes[copied]))expect(target.assets.get(asset)).toBeDefined();
  const [duplicated]=e.duplicateSelection();expect(e.document.nodes[duplicated].photo).toEqual(e.document.nodes[id].photo);
  e.select([id]);const crop=e.rasterDraft(id).copySelection({kind:'rectangle',x:250,y:2,width:16,height:8},true);
  await e.commitRasterDraft(id,crop,e.documentRevision,{kind:'crop',offset:{x:250,y:2}});
  const n=e.document.nodes[id];expect(n.raster!.pixelWidth).toBe(16);expect(n.photo!.embeddedSource!.pixelWidth).toBe(16);expect(n.photo!.retouches[0].data.pixelHeight).toBe(8);
  expect(n.photo!.adjustments[0].id).toBe(a);expect(n.transform[4]).toBe(260);
  const cropped=await decodeDocument(await encodeDocument(e.document,e.assets));expect(cropped.document).toEqual(e.document);
 });
 it('replacement is atomic and preserves scene geometry, masks, repairs, adjustment metadata and undo',async()=>{
  const e=new Editor(),id=e.createRasterLayer(8,8,{at:{x:100,y:200}});
  const d=e.rasterDraft(id);d.stroke({x:1.5,y:1.5},{x:1.5,y:1.5},pencil);await e.commitRasterDraft(id,d,e.documentRevision);
  e.embedPhotoSource(id);e.createLayerMask(id);e.addAdjustmentLayer(id);e.addRetouchLayer(id);
  const before=e.document,n=before.nodes[id],base=createRasterData(8,8),tile={width:8,height:8,data:Uint8Array.from({length:256},(_,i)=>[7,20,90,255][i%4])};
  await e.replacePhotoSource(id,base,[['0,0',tile]],e.documentRevision);
  const changed=e.document.nodes[id];expect(pixel(e,id,4,4)).toEqual([7,20,90,255]);
  expect(changed.transform).toEqual(n.transform);expect(changed.width).toBe(n.width);expect(changed.mask).toEqual(n.mask);
  expect(changed.photo!.adjustments).toEqual(n.photo!.adjustments);expect(changed.photo!.retouches).toEqual(n.photo!.retouches);
  expect(changed.photo!.embeddedSource).toEqual(changed.raster);
  const after=e.document;e.undo();expect(e.document).toEqual(before);e.redo();expect(e.document).toEqual(after);
  await expect(e.replacePhotoSource(id,base,[['0,0',tile]],e.documentRevision-1)).rejects.toThrow('Invalid embedded');
  e.releasePhotoSource(id);expect(e.document.nodes[id].photo!.embeddedSource).toBeUndefined();
  e.undo();expect(e.document).toEqual(after);
 });
 it('sampled healing transfers texture with destination tone instead of directly copying color',()=>{
  const base=createRasterData(32,12),tile={width:32,height:12,data:new Uint8Array(32*12*4)};
  for(let y=0;y<12;y++)for(let x=0;x<32;x++){const i=(y*32+x)*4,v=x<16?50:150;tile.data.set([v,v,v,255],i);}
  tile.data.set([80,80,80,255],(6*32+8)*4);
  const d=new RasterDraft(base,()=>undefined,()=>tile);
  d.stroke({x:24.5,y:6.5},{x:24.5,y:6.5},clone,null,true,{x:-16,y:0},true);
  const p=d.changed.get('0,0')!.data.slice((6*32+24)*4,(6*32+24)*4+4);
  expect([...p]).toEqual([180,180,180,255]);
 });
});
