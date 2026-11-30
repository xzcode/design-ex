import {describe,it,expect} from 'vitest';
import {Editor} from './index';
import {RasterDraft} from './raster-edit';
import {createDocument,createRasterData,tileDimensions,tileKey,validateDocument,migrateDocument,selectionContains,type BrushSettings,type PixelTile,type PixelSelection} from '@design-ex/document-model';
import {encodeDocument,decodeDocument,encodeTilePNG,decodeTilePNG} from '@design-ex/file-format';
const brush:BrushSettings={mode:'pencil',size:1,opacity:1,hardness:1,color:'#ff3300'};
const pixel=(e:Editor,id:string,x:number,y:number)=>{
 const r=e.document.nodes[id].raster!,key=tileKey(Math.floor(x/256),Math.floor(y/256)),a=r.tiles[key];
 if(!a)return [0,0,0,0];const d=tileDimensions(r,key),tile=decodeTilePNG(e.assets.get(a)!,d.width,d.height),i=((y%256)*d.width+x%256)*4;return Array.from(tile.data.subarray(i,i+4));
};
const paint=async(e:Editor,id:string,from:{x:number;y:number},to=from,settings=brush,selection:PixelSelection|null=null)=>{
 const d=e.rasterDraft(id),rev=e.documentRevision;d.stroke(from,to,settings,selection);await e.commitRasterDraft(id,d,rev);
};
describe('M7 sparse raster authority',()=>{
 it('paints across a tile boundary and restores exact immutable snapshots and archive bytes',async()=>{
  const e=new Editor(),id=e.createRasterLayer(520,259);e.markSaved();const before=e.document;
  await paint(e,id,{x:254.5,y:12.5},{x:259.5,y:12.5});
  const after=e.document;expect(Object.keys(after.nodes[id].raster!.tiles)).toEqual(['0,0','1,0']);expect(pixel(e,id,254,12)).toEqual([255,51,0,255]);expect(pixel(e,id,259,12)).toEqual([255,51,0,255]);
  expect(Object.isFrozen(after.nodes[id].raster!.tiles)).toBe(true);expect(e.isDirty).toBe(true);e.undo();expect(e.document).toEqual(before);expect(e.isDirty).toBe(false);e.redo();expect(e.document).toEqual(after);
  const bytes=await encodeDocument(e.document,e.assets),decoded=await decodeDocument(bytes);expect(decoded.document).toEqual(after);for(const [key,value] of decoded.assets)expect(value).toEqual(e.assets.get(key));
 });
 it('allocates only touched tiles on an 8192 square grid, including the far edge, and reclaims erased empty tiles',async()=>{
  const e=new Editor(),id=e.createRasterLayer(8192,8192);const blank=e.document;
  expect(Object.keys(e.document.assets)).toHaveLength(0);
  await paint(e,id,{x:8191.5,y:8191.5});const painted=e.document;
  expect(Object.keys(painted.nodes[id].raster!.tiles)).toEqual(['31,31']);expect(pixel(e,id,8191,8191)).toEqual([255,51,0,255]);expect(pixel(e,id,0,0)).toEqual([0,0,0,0]);
  await paint(e,id,{x:8191.5,y:8191.5},undefined,{...brush,mode:'eraser',size:3});expect(e.document.nodes[id].raster!.tiles).toEqual({});expect(Object.keys(e.document.assets)).toHaveLength(0);
  e.undo();expect(e.document).toEqual(painted);e.undo();expect(e.document).toEqual(blank);
 });
 it('respects ellipse and lasso masks, hardness, opacity and no-op cancellation',async()=>{
  const e=new Editor(),id=e.createRasterLayer(128,128),ellipse:PixelSelection={kind:'ellipse',x:20,y:20,width:40,height:40};
  await paint(e,id,{x:40,y:40},undefined,{...brush,mode:'brush',size:80,hardness:1,opacity:.5},ellipse);
  expect(pixel(e,id,40,40)[3]).toBeGreaterThan(120);expect(pixel(e,id,20,20)[3]).toBe(0);
  const lasso:PixelSelection={kind:'lasso',points:[{x:35,y:35},{x:60,y:35},{x:35,y:60}]};
  expect(selectionContains(lasso,40,40)).toBe(true);expect(selectionContains(lasso,59,59)).toBe(false);
  const d=e.rasterDraft(id);d.clearSelection(lasso);await e.commitRasterDraft(id,d,e.documentRevision);expect(pixel(e,id,40,40)).toEqual([0,0,0,0]);
  const before=e.document,rev=e.documentRevision,cancel=e.rasterDraft(id);cancel.stroke({x:90,y:90},{x:90,y:90},brush);expect(e.document).toBe(before);expect(e.documentRevision).toBe(rev);
 });
 it('moves overlapping pixels from immutable source, crops transformed region and copies to independent layer',async()=>{
  const e=new Editor(),id=e.createRasterLayer(520,260,{at:{x:10,y:20}});
  await paint(e,id,{x:255.5,y:20.5},{x:260.5,y:20.5});
  const sel:PixelSelection={kind:'rectangle',x:255,y:20,width:6,height:1};
  const d=e.rasterDraft(id);d.moveSelection(sel,2,0);await e.commitRasterDraft(id,d,e.documentRevision);
  expect(pixel(e,id,255,20)[3]).toBe(0);expect(pixel(e,id,257,20)).toEqual([255,51,0,255]);expect(pixel(e,id,262,20)).toEqual([255,51,0,255]);expect(pixel(e,id,263,20)[3]).toBe(0);
  const region:PixelSelection={kind:'rectangle',x:257,y:20,width:6,height:1},copy=e.rasterDraft(id).copySelection(region),copyId=await e.commitRasterDraft(id,copy,e.documentRevision,{kind:'copy'});
  expect(copyId).not.toBe(id);expect(pixel(e,copyId,257,20)).toEqual([255,51,0,255]);
  const cropped=e.rasterDraft(id).copySelection(region,true);await e.commitRasterDraft(id,cropped,e.documentRevision,{kind:'crop',offset:{x:257,y:20}});
  expect(e.document.nodes[id].raster).toMatchObject({pixelWidth:6,pixelHeight:1});expect(e.document.nodes[id].transform).toEqual([1,0,0,1,267,40]);expect(pixel(e,id,0,0)).toEqual([255,51,0,255]);
  e.undo();expect(e.document.nodes[id].raster!.pixelWidth).toBe(520);
 });
 it('pixel selection clipboard is self-contained and duplicate layers share unchanged tiles',async()=>{
  const e=new Editor(),id=e.createRasterLayer(300,300);await paint(e,id,{x:20.5,y:20.5});
  e.select([id]);const [duplicate]=e.duplicateSelection();expect(e.document.nodes[duplicate].raster!.tiles).toEqual(e.document.nodes[id].raster!.tiles);
  const fragment=await e.exportRasterSelection(id,{kind:'rectangle',x:20,y:20,width:4,height:4},e.documentRevision);
  expect(Object.keys(fragment.document.assets)).toHaveLength(1);
  const other=new Editor(),[pasted]=await other.pasteDocument(fragment.document,fragment.assets,{offset:{x:0,y:0}});expect(other.document.nodes[pasted].raster).toMatchObject({pixelWidth:4,pixelHeight:4});expect(pixel(other,pasted,0,0)).toEqual([255,51,0,255]);
  await paint(e,duplicate,{x:20.5,y:20.5},undefined,{...brush,color:'#0000ff'});expect(pixel(e,id,20,20)).toEqual([255,51,0,255]);expect(pixel(e,duplicate,20,20)).toEqual([0,0,255,255]);
 });
 it('rejects stale commits and invalid raster metadata; keeps strict schema 6 compatibility',async()=>{
  const e=new Editor(),id=e.createRasterLayer(32,32),d=e.rasterDraft(id),rev=e.documentRevision;d.stroke({x:1,y:1},{x:1,y:1},brush);e.renameDocument('changed');
  await expect(e.commitRasterDraft(id,d,rev)).rejects.toThrow(/changed/);expect(e.document.nodes[id].raster!.tiles).toEqual({});
  const old={...createDocument(),schemaVersion:6};expect(migrateDocument(old).schemaVersion).toBe(10);
  const invalid=structuredClone(e.document);invalid.nodes[id].raster!.tiles['2,0']='missing';expect(()=>validateDocument(invalid)).toThrow(/tile/);
  const unsupported={...structuredClone(e.document),schemaVersion:6};expect(()=>migrateDocument(unsupported)).toThrow(/Unsupported node field/);
 });
 it('streams image conversion and direct vector raster replacement with exact undo',async()=>{
  const e=new Editor(),source:PixelTile={width:2,height:1,data:Uint8Array.of(255,0,0,255,0,0,0,0)},png=encodeTilePNG(source),id=await e.importImage(png,'sample.png','image/png',2,1),before=e.document;
  await e.convertRasterLayer(id,createRasterData(2,1),[['0,0',source]],e.documentRevision);expect(e.document.nodes[id].type).toBe('raster');expect(e.document.nodes[id].assetId).toBeUndefined();expect(pixel(e,id,0,0)).toEqual([255,0,0,255]);e.undo();expect(e.document).toEqual(before);
  const v=e.create('rectangle',{width:2,height:1,transform:[1,0,0,1,10,20]});e.select([v]);const snap=e.document;
  const result=await e.replaceSelectionWithEditableRaster(createRasterData(2,1),[['0,0',source]],{x:10,y:20,width:2,height:1});expect(e.document.nodes[v]).toBeUndefined();expect(pixel(e,result,0,0)).toEqual([255,0,0,255]);e.undo();expect(e.document).toEqual(snap);
 });
 it('tile codec preserves exact straight RGBA, rejects corruption and noncanonical dimensions',()=>{
  const t={width:3,height:2,data:Uint8Array.from({length:24},(_,i)=>(i*23)%256)},png=encodeTilePNG(t);expect(decodeTilePNG(png,3,2)).toEqual(t);
  const broken=png.slice();broken[45]^=1;expect(()=>decodeTilePNG(broken,3,2)).toThrow(/Invalid/);expect(()=>decodeTilePNG(png,2,3)).toThrow(/Invalid/);
 });
});
