import {describe,it,expect} from 'vitest';
import {Editor} from './index';
import {createDocument,createRasterData,defaultImageEffects,migrateDocument,validateDocument,nodeTileAssetIds,processImageTile,tileDimensions,type PixelTile,type PixelSelection,type BrushSettings} from '@design-ex/document-model';
import {encodeDocument,decodeDocument,decodeTilePNG} from '@design-ex/file-format';
const brush:BrushSettings={mode:'pencil',size:1,opacity:1,hardness:1,color:'#3366cc'};
async function painted(){
 const e=new Editor(),id=e.createRasterLayer(300,260,{at:{x:0,y:0}});
 const draft=e.rasterDraft(id);draft.stroke({x:20.5,y:20.5},{x:20.5,y:20.5},brush);draft.stroke({x:256.5,y:20.5},{x:256.5,y:20.5},brush);await e.commitRasterDraft(id,draft,e.documentRevision);return {e,id};
}
function output(e:Editor,id:string,x:number,y:number){
 const n=e.document.nodes[id],key=Math.floor(x/256)+','+Math.floor(y/256),read=(r:NonNullable<typeof n.raster>,k:string)=>{const a=r.tiles[k];if(!a)return;const d=tileDimensions(r,k);return decodeTilePNG(e.assets.get(a)!,d.width,d.height);};
 const t=processImageTile(n.raster!,key,k=>read(n.raster!,k),n.imageEffects,n.mask,k=>n.mask?read(n.mask.data,k):undefined),i=((y%256)*t.width+x%256)*4;return Array.from(t.data.subarray(i,i+4));
}
describe('M8 document authority',()=>{
 it('adjusts without changing pixels and commits one undoable immutable effect change',async()=>{
  const {e,id}=await painted(),before=e.document,bytes=new Map(e.assets),effect={...defaultImageEffects(),brightness:20,invert:true};e.markSaved();
  e.setImageEffects(id,effect);const edited=e.document;expect(edited.nodes[id].raster).toBe(before.nodes[id].raster);
  expect(e.assets).toEqual(bytes);expect(output(e,id,20,20)).toEqual([153,102,0,255]);expect(e.isDirty).toBe(true);expect(Object.isFrozen(edited.nodes[id].imageEffects!.levels)).toBe(true);
  e.undo();expect(e.document).toEqual(before);expect(e.isDirty).toBe(false);e.redo();expect(e.document).toEqual(edited);
  e.setImageEffects(id,null);expect(output(e,id,20,20)).toEqual([51,102,204,255]);
 });
 it('mask paint hides and reveals without modifying original tile resources',async()=>{
  const {e,id}=await painted(),source=e.document.nodes[id].raster;e.createLayerMask(id);const blank=e.document;
  const draft=e.rasterDraft(id,'mask');draft.stroke({x:20.5,y:20.5},{x:20.5,y:20.5},{...brush,color:'#000000'});await e.commitMaskDraft(id,draft,e.documentRevision);const hidden=e.document;
  expect(hidden.nodes[id].raster).toBe(source);expect(output(e,id,20,20)).toEqual([0,0,0,0]);expect(output(e,id,256,20)).toEqual([51,102,204,255]);
  e.updateLayerMask(id,{density:.5});expect(output(e,id,20,20)[3]).toBe(128);
  e.updateLayerMask(id,{inverted:true,density:1});expect(output(e,id,20,20)[3]).toBe(255);expect(output(e,id,256,20)[3]).toBe(0);
  e.updateLayerMask(id,{enabled:false});expect(output(e,id,256,20)[3]).toBe(255);
  e.undo();e.undo();e.undo();expect(e.document).toEqual(hidden);e.undo();expect(e.document).toEqual(blank);
 });
 it('selection mask, archive, duplication, crop and clipboard preserve original content and mask',async()=>{
  const {e,id}=await painted(),selection:PixelSelection={kind:'rectangle',x:250,y:0,width:30,height:40};
  await e.maskFromSelection(id,selection,true,e.documentRevision);e.setImageEffects(id,{...defaultImageEffects(),invert:true});
  expect(output(e,id,20,20)[3]).toBe(0);expect(output(e,id,256,20)).toEqual([204,153,51,255]);
  const bytes=await encodeDocument(e.document,e.assets),decoded=await decodeDocument(bytes);expect(decoded.document).toEqual(e.document);
  e.select([id]);const [copy]=e.duplicateSelection();expect(e.document.nodes[copy].mask).toEqual(e.document.nodes[id].mask);
  const fragment=e.exportSelection()!;expect(Object.keys(fragment.document.assets).length).toBe(new Set(nodeTileAssetIds(e.document.nodes[copy])).size);
  const other=new Editor(),[pasted]=await other.pasteDocument(fragment.document,fragment.assets,{offset:{x:0,y:0}});expect(output(other,pasted,256,20)).toEqual([204,153,51,255]);
  e.select([id]);const region=await e.exportRasterSelection(id,selection,e.documentRevision);const [part]=await other.pasteDocument(region.document,region.assets);expect(other.document.nodes[part].mask!.data.pixelWidth).toBe(30);expect(output(other,part,6,20)).toEqual([204,153,51,255]);
  const prior=e.document,draft=e.rasterDraft(id).copySelection(selection,true);await e.commitRasterDraft(id,draft,e.documentRevision,{kind:'crop',offset:{x:250,y:0}});
  expect(e.document.nodes[id].mask!.data.pixelWidth).toBe(30);expect(output(e,id,6,20)).toEqual([204,153,51,255]);e.undo();expect(e.document).toEqual(prior);
 });
 it('rejects stale mask writes, invalid mask dimensions and legacy schema effects',async()=>{
  const {e,id}=await painted();e.createLayerMask(id);const d=e.rasterDraft(id,'mask'),rev=e.documentRevision;d.stroke({x:20.5,y:20.5},{x:20.5,y:20.5},brush);e.updateLayerMask(id,{density:.5});
  await expect(e.commitMaskDraft(id,d,rev)).rejects.toThrow(/changed/);
  const bad=structuredClone(e.document);bad.nodes[id].mask!.data.pixelWidth=42;expect(()=>validateDocument(bad)).toThrow(/dimensions/);
  const old={...createDocument(),schemaVersion:7};expect(migrateDocument(old).schemaVersion).toBe(10);
  const invalid={...structuredClone(e.document),schemaVersion:7};expect(()=>migrateDocument(invalid)).toThrow(/Unsupported node field/);
  e.removeLayerMask(id);expect(e.document.nodes[id].mask).toBeUndefined();
 });
 it('supports expanded blend modes only in schema 8',()=>{
  const e=new Editor(),id=e.create('rectangle');for(const mode of ['overlay','darken','lighten','color-dodge','color-burn','hard-light','soft-light','difference','exclusion','hue','saturation','color','luminosity'] as const)e.update(id,{blendMode:mode});
  validateDocument(e.document);expect(()=>migrateDocument({...structuredClone(e.document),schemaVersion:7})).toThrow(/appearance/);
 });
});
