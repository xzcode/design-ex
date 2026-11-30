import type { AssetDescriptor, SceneNode } from './types';
import { createRasterData, tileDimensions, validateRasterData, type PixelTile, type RasterData, type RasterPreview } from './raster';
import { imageEffectsActive, imageEffectHalo, processImageTile, processedTileKeys, validateImageEffects, type ImageEffects, type EffectPreview } from './image-processing';

/** Independent, object-clipped sublayers. Ordered bottom to top. No external references. */
export interface AdjustmentLayer { id:string; name:string; visible:boolean; opacity:number; effects:ImageEffects }
export interface RetouchLayer { id:string; name:string; visible:boolean; opacity:number; data:RasterData }
export interface PhotoObject { adjustments:AdjustmentLayer[]; retouches:RetouchLayer[]; embeddedSource?:RasterData }
export const emptyPhoto=():PhotoObject=>({adjustments:[],retouches:[]});
export const MAX_PHOTO_LAYERS=24;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
function check(ok:unknown,message='Invalid photo object'):asserts ok{if(!ok)throw Error(message);}
export function validatePhotoObject(input:unknown,base:RasterData,assets:Record<string,AssetDescriptor>):asserts input is PhotoObject{
 check(record(input)&&Object.keys(input).every(k=>['adjustments','retouches','embeddedSource'].includes(k)));
 const p=input as unknown as PhotoObject;
 check(Array.isArray(p.adjustments)&&Array.isArray(p.retouches)&&p.adjustments.length+p.retouches.length<=MAX_PHOTO_LAYERS,'Photo sublayer budget exceeded');
 const ids=new Set<string>();
 const layer=(l:AdjustmentLayer|RetouchLayer,extra:string)=>{
  check(record(l)&&Object.keys(l).length===5&&Object.keys(l).every(k=>['id','name','visible','opacity',extra].includes(k)));
  check(typeof l.id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(l.id)&&!ids.has(l.id)&&!['__proto__','constructor','prototype'].includes(l.id));
  check(typeof l.name==='string'&&l.name.length>0&&l.name.length<=1024&&typeof l.visible==='boolean'&&typeof l.opacity==='number'&&Number.isFinite(l.opacity)&&l.opacity>=0&&l.opacity<=1);
  ids.add(l.id);
 };
 const grid=(data:RasterData)=>{validateRasterData(data,assets);check(data.pixelWidth===base.pixelWidth&&data.pixelHeight===base.pixelHeight,'Photo sublayer dimensions differ');};
 let halo=0,spatial=0;
 for(const a of p.adjustments){layer(a,'effects');validateImageEffects(a.effects);const h=imageEffectHalo({...a.effects,enabled:true});halo+=h;if(h)spatial++;}
 check(halo<=148&&spatial<=4,'Photo spatial filter budget exceeded (four stages, 148 px halo)');
 for(const r of p.retouches){layer(r,'data');grid(r.data);}
 if(Object.hasOwn(p,'embeddedSource'))grid(p.embeddedSource!);
}
export function freezePhoto(p:PhotoObject):void{
 const freezeGrid=(r:RasterData)=>{Object.freeze(r.tiles);Object.freeze(r);};
 for(const a of p.adjustments){Object.freeze(a.effects.levels);for(const point of a.effects.curve)Object.freeze(point);Object.freeze(a.effects.curve);Object.freeze(a.effects);Object.freeze(a);}
 for(const r of p.retouches){freezeGrid(r.data);Object.freeze(r);}
 if(p.embeddedSource)freezeGrid(p.embeddedSource);Object.freeze(p.adjustments);Object.freeze(p.retouches);Object.freeze(p);
}
export function mapPhotoGrids(p:PhotoObject,map:(r:RasterData)=>RasterData):PhotoObject{
 return {...p,retouches:p.retouches.map(r=>({...r,data:map(r.data)})),...(p.embeddedSource?{embeddedSource:map(p.embeddedSource)}:{})};
}
export type GridReader=(data:RasterData,key:string)=>PixelTile|undefined;
const clampByte=(v:number)=>Math.max(0,Math.min(255,Math.round(v)));
function blendPixel(out:Uint8Array,i:number,source:Uint8Array,opacity:number):void{
 const a=source[i+3]/255*opacity,b=out[i+3]/255,alpha=a+b*(1-a);
 if(!a||!alpha)return;
 for(let c=0;c<3;c++)out[i+c]=clampByte((source[i+c]*a+out[i+c]*b*(1-a))/alpha);
 out[i+3]=clampByte(alpha*255);
}
/** Raw source plus visible repair overlays, before adjustments and mask. */
export function compositePhotoTile(node:SceneNode,key:string,read:GridReader,preview?:RasterPreview):PixelTile|undefined{
 const base=node.raster!,draft=preview?.target!=='mask'&&preview?.target!=='retouch'?preview?.changed:undefined;
 const source=draft?.get(key)??read(base,key);
 const layers=(node.photo?.retouches??[]).filter(r=>r.visible&&r.opacity>0);
 if(!layers.length)return source;
 let out:PixelTile|undefined;
 for(const r of layers){
  const tile=(preview?.target==='retouch'&&preview.retouchId===r.id?preview.changed.get(key):undefined)??read(r.data,key);
  if(!tile)continue;
  if(!out){const d=tileDimensions(base,key);out={...d,data:source?source.data.slice():new Uint8Array(d.width*d.height*4)};}
  for(let i=0;i<out.data.length;i+=4)blendPixel(out.data,i,tile.data,r.opacity);
 }
 return out??source;
}
/** Premultiplied interpolation is necessary for partial-opacity blur on transparent edges. */
export function mixPhotoTile(base:RasterData,key:string,original:PixelTile|undefined,adjusted:PixelTile,opacity:number):PixelTile{
 if(opacity===1)return adjusted;
 const d=tileDimensions(base,key),out={...d,data:new Uint8Array(d.width*d.height*4)};
 for(let i=0;i<out.data.length;i+=4){
  const a=(original?.data[i+3]??0)*(1-opacity),b=adjusted.data[i+3]*opacity,alpha=a+b;
  if(!alpha)continue;
  for(let c=0;c<3;c++)out.data[i+c]=clampByte(((original?.data[i+c]??0)*a+adjusted.data[i+c]*b)/alpha);
  out.data[i+3]=clampByte(alpha);if(!out.data[i+3])out.data.fill(0,i,i+4);
 }
 return out;
}
/** Evaluation in intrinsic pixels. Bounded stage-local LRU avoids full-frame buffers.
 * Sparse candidate keys expand across every active spatial stage. */
export function createPhotoPipeline(node:SceneNode,read:GridReader,preview?:RasterPreview,effectPreview?:EffectPreview){
 const base=node.raster!,photo=node.photo??emptyPhoto();
 const keys=new Set(Object.keys(base.tiles));
 if(preview?.target!=='mask'&&preview?.target!=='retouch')for(const key of preview?.changed.keys()??[])keys.add(key);
 for(const r of photo.retouches)if(r.visible&&r.opacity>0){
  for(const key of Object.keys(r.data.tiles))keys.add(key);
  if(preview?.target==='retouch'&&preview.retouchId===r.id)for(const key of preview.changed.keys())keys.add(key);
 }
 let currentKeys=keys;
 let stage:(key:string)=>PixelTile|undefined=key=>compositePhotoTile(node,key,read,preview);
 const stages:{effects:ImageEffects;opacity:number}[]=[];
 const original=effectPreview&&!effectPreview.adjustmentId?effectPreview.effects:node.imageEffects;
 if(imageEffectsActive(original))stages.push({effects:original!,opacity:1});
 for(const a of photo.adjustments){
  const effects=effectPreview?.adjustmentId===a.id?effectPreview.effects:a.effects;
  if(a.visible&&a.opacity>0&&imageEffectsActive(effects))stages.push({effects,opacity:a.opacity});
 }
 // The global 48 MiB LRU bounds many color-only stages as well as spatial stages.
 const caches=new Map<string,PixelTile>();let cacheBytes=0;
 const cached=(stageIndex:number,key:string,compute:()=>PixelTile):PixelTile=>{
  const id=stageIndex+':'+key,old=caches.get(id);if(old){caches.delete(id);caches.set(id,old);return old;}
  const tile=compute();
  while(cacheBytes+tile.data.byteLength>48*1024*1024&&caches.size){const first=caches.keys().next().value!;cacheBytes-=caches.get(first)!.data.byteLength;caches.delete(first);}
  caches.set(id,tile);cacheBytes+=tile.data.byteLength;return tile;
 };
 for(const [index,item] of stages.entries()){
  const prior=stage,priorKeys=currentKeys;
  const expanded=processedTileKeys({...base,tiles:Object.fromEntries([...priorKeys].map(k=>[k,'']))},item.effects);
  currentKeys=expanded;
  const priorRead=(key:string)=>priorKeys.has(key)?prior(key):undefined;
  stage=key=>expanded.has(key)?cached(index,key,()=>mixPhotoTile(base,key,priorRead(key),processImageTile(base,key,priorRead,item.effects),item.opacity)):undefined;
 }
 const output=stage,finalKeys=currentKeys;
 return {keys:finalKeys,read(key:string):PixelTile|undefined{
  if(!finalKeys.has(key))return;
  const mask=node.mask;if(!mask?.enabled||!mask.density)return output(key);
  const readMask=(k:string)=>preview?.target==='mask'?(preview.changed.get(k)??read(mask.data,k)):read(mask.data,k);
  return processImageTile(base,key,output,undefined,mask,readMask);
 }};
}
