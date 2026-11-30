import type { AssetDescriptor, Point, SceneNode } from './types';
export const TILE_SIZE=256;
export const MAX_RASTER_PIXELS=64*1024*1024;
export interface RasterData { pixelWidth:number;pixelHeight:number;tiles:Record<string,string> }
export interface PixelTile { width:number;height:number;data:Uint8Array }
type SelectionRect={x:number;y:number;width:number;height:number};
export type PixelSelection=({kind:'rectangle'}&SelectionRect)|({kind:'ellipse'}&SelectionRect)|{kind:'lasso';points:Point[]};
export interface BrushSettings { color:string;size:number;hardness:number;opacity:number;mode:'brush'|'pencil'|'eraser' }
export interface RasterPreview { nodeId:string;data:RasterData;changed:ReadonlyMap<string,PixelTile>; target?:'pixels'|'mask'|'retouch';retouchId?:string }
export const tileKey=(x:number,y:number)=>x+','+y;
export function tileCoordinates(key:string):[number,number]{const [x,y]=key.split(',').map(Number);return [x,y];}
export function tileDimensions(r:RasterData,key:string){
 const [x,y]=tileCoordinates(key);return {width:Math.min(TILE_SIZE,r.pixelWidth-x*TILE_SIZE),height:Math.min(TILE_SIZE,r.pixelHeight-y*TILE_SIZE)};
}
export function createRasterData(pixelWidth:number,pixelHeight:number):RasterData{
 if(!Number.isInteger(pixelWidth)||!Number.isInteger(pixelHeight)||pixelWidth<1||pixelHeight<1||pixelWidth>32768||pixelHeight>32768||pixelWidth*pixelHeight>MAX_RASTER_PIXELS)throw Error('Invalid raster dimensions (64 megapixel budget)');
 return {pixelWidth,pixelHeight,tiles:{}};
}
export function nodeAssetIds(n:SceneNode):string[]{return [...(n.assetId?[n.assetId]:[]),...nodeTileAssetIds(n)];}
export function nodeTileAssetIds(n:SceneNode):string[]{return [...Object.values(n.raster?.tiles??{}),...Object.values(n.mask?.data.tiles??{}),...Object.values(n.photo?.embeddedSource?.tiles??{}),...(n.photo?.retouches??[]).flatMap(r=>Object.values(r.data.tiles))];}
export function validateRasterData(input:unknown,assets:Record<string,AssetDescriptor>):asserts input is RasterData{
 const fail=()=>{throw Error('Invalid raster tile grid');};
 if(!input||typeof input!=='object'||Array.isArray(input))fail();
 const r=input as RasterData;
 if(Object.keys(r).some(k=>!['pixelWidth','pixelHeight','tiles'].includes(k)))fail();
 createRasterData(r.pixelWidth,r.pixelHeight);
 if(!r.tiles||typeof r.tiles!=='object'||Array.isArray(r.tiles))fail();
 if(Object.keys(r.tiles).length>Math.ceil(r.pixelWidth/TILE_SIZE)*Math.ceil(r.pixelHeight/TILE_SIZE))fail();
 for(const [key,id] of Object.entries(r.tiles)){
  if(!/^(0|[1-9]\d{0,2}),(0|[1-9]\d{0,2})$/.test(key)||typeof id!=='string'||!Object.hasOwn(assets,id))fail();
  const a=assets[id],d=tileDimensions(r,key);
  if(d.width<=0||d.height<=0||a.mime!=='image/png'||a.width!==d.width||a.height!==d.height||a.byteLength>4*TILE_SIZE*TILE_SIZE+8192)fail();
 }
}
export function selectionBounds(s:PixelSelection|null,r:RasterData){
 let x=0,y=0,right=r.pixelWidth,bottom=r.pixelHeight;
 if(s?.kind==='lasso'){if(s.points.length<3)return {x:0,y:0,width:0,height:0};x=Math.min(...s.points.map(p=>p.x));y=Math.min(...s.points.map(p=>p.y));right=Math.max(...s.points.map(p=>p.x));bottom=Math.max(...s.points.map(p=>p.y));}
 else if(s){x=s.x;y=s.y;right=s.x+s.width;bottom=s.y+s.height;}
 x=Math.max(0,Math.min(r.pixelWidth,Math.floor(x)));y=Math.max(0,Math.min(r.pixelHeight,Math.floor(y)));
 right=Math.max(x,Math.min(r.pixelWidth,Math.ceil(right)));bottom=Math.max(y,Math.min(r.pixelHeight,Math.ceil(bottom)));
 return {x,y,width:right-x,height:bottom-y};
}
export function selectionContains(s:PixelSelection|null,x:number,y:number):boolean{
 if(!s)return true;
 if(s.kind==='rectangle')return x>=s.x&&x<s.x+s.width&&y>=s.y&&y<s.y+s.height;
 if(s.kind==='ellipse'){if(s.width<=0||s.height<=0)return false;return ((x-s.x-s.width/2)/(s.width/2))**2+((y-s.y-s.height/2)/(s.height/2))**2<=1;}
 let inside=false;for(let i=0,j=s.points.length-1;i<s.points.length;j=i++){
  const a=s.points[i],b=s.points[j];if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)inside=!inside;
 }return inside;
}
export function translateSelection(s:PixelSelection,dx:number,dy:number):PixelSelection{
 return s.kind==='lasso'?{kind:'lasso',points:s.points.map(p=>({x:p.x+dx,y:p.y+dy}))}:{...s,x:s.x+dx,y:s.y+dy};
}
