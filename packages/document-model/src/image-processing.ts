import type { AssetDescriptor, SceneNode, Point } from './types';
import { TILE_SIZE, tileKey, tileCoordinates, tileDimensions, validateRasterData, type RasterData, type PixelTile } from './raster';

export const blendModes=['normal','multiply','screen','overlay','darken','lighten','color-dodge','color-burn','hard-light','soft-light','difference','exclusion','hue','saturation','color','luminosity'] as const;
export type BlendMode=typeof blendModes[number];
export interface ImageLevels { black:number;white:number;gamma:number;outputBlack:number;outputWhite:number }
export interface ImageEffects {
 enabled:boolean;
 brightness:number;contrast:number;exposure:number;hue:number;saturation:number;
 red:number;green:number;blue:number;
 levels:ImageLevels;curve:Point[];
 grayscale:number;invert:boolean;blur:number;sharpen:number;
}
/** Sparse alpha stores hidden coverage. Missing samples have coverage zero. */
export interface LayerMask { enabled:boolean;inverted:boolean;density:number;data:RasterData }
export interface EffectPreview { nodeId:string;effects:ImageEffects;adjustmentId?:string }
export const defaultImageEffects=():ImageEffects=>({
 enabled:true,brightness:0,contrast:0,exposure:0,hue:0,saturation:0,red:0,green:0,blue:0,
 levels:{black:0,white:255,gamma:1,outputBlack:0,outputWhite:255},curve:[{x:0,y:0},{x:1,y:1}],
 grayscale:0,invert:false,blur:0,sharpen:0
});
const rec=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const num=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const strict=(v:unknown,keys:string[]):v is Record<string,unknown>=>rec(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export function validateImageEffects(input:unknown):asserts input is ImageEffects{
 const fail=()=>{throw Error('Invalid image effects');};
 const keys=Object.keys(defaultImageEffects());
 if(!strict(input,keys))return fail();
 const f=input as unknown as ImageEffects;
 if(typeof f.enabled!=='boolean'||typeof f.invert!=='boolean'||!num(f.brightness,-100,100)||!num(f.contrast,-100,100)||!num(f.exposure,-5,5)||!num(f.hue,-180,180)||!num(f.saturation,-100,100)||!num(f.red,-100,100)||!num(f.green,-100,100)||!num(f.blue,-100,100)||!num(f.grayscale,0,100)||!num(f.blur,0,12)||!num(f.sharpen,0,200))fail();
 const l=f.levels;if(!strict(l,['black','white','gamma','outputBlack','outputWhite'])||!num(l.black,0,254)||!num(l.white,1,255)||l.white<=l.black||!num(l.gamma,.1,10)||!num(l.outputBlack,0,255)||!num(l.outputWhite,0,255)||l.outputBlack>l.outputWhite)fail();
 if(!Array.isArray(f.curve)||f.curve.length<2||f.curve.length>16)fail();
 let previous=-1;for(const p of f.curve){if(!strict(p,['x','y'])||!num(p.x,0,1)||!num(p.y,0,1)||p.x<=previous)fail();previous=p.x;}
 if(f.curve[0].x!==0||f.curve.at(-1)!.x!==1)fail();
}
export function validateLayerMask(input:unknown,raster:RasterData,assets:Record<string,AssetDescriptor>):asserts input is LayerMask{
 if(!strict(input,['enabled','inverted','density','data']))throw Error('Invalid layer mask');
 const m=input as unknown as LayerMask;
 if(typeof m.enabled!=='boolean'||typeof m.inverted!=='boolean'||!num(m.density,0,1))throw Error('Invalid layer mask');
 validateRasterData(m.data,assets);
 if(m.data.pixelWidth!==raster.pixelWidth||m.data.pixelHeight!==raster.pixelHeight)throw Error('Mask and layer pixel dimensions differ');
}
export function imageEffectsActive(f?:ImageEffects):boolean{
 if(!f?.enabled)return false;
 const l=f.levels;
 return !!(f.brightness||f.contrast||f.exposure||f.hue||f.saturation||f.red||f.green||f.blue||f.grayscale||f.invert||f.blur||f.sharpen||l.black||l.white!==255||l.gamma!==1||l.outputBlack||l.outputWhite!==255||f.curve.some(p=>p.x!==p.y));
}
export const maskActive=(m?:LayerMask):boolean=>!!m?.enabled&&m.density>0;
export function imageEffectHalo(f?:ImageEffects):number{return f?.enabled?Math.ceil(f.blur*3)+(f.sharpen>0?1:0):0;}
const clamp=(v:number,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
const byte=(v:number)=>Math.min(255,Math.round(clamp(v)*255+1e-8));
function curveAt(curve:Point[],x:number):number{
 let i=1;while(i<curve.length-1&&x>curve[i].x)i++;
 const a=curve[i-1],b=curve[i];return a.y+(b.y-a.y)*(x-a.x)/(b.x-a.x);
}
/** Color transforms are in sRGB sample space, not a color-managed linear-light workflow. */
export function colorTransform(f?:ImageEffects):(r:number,g:number,b:number)=>[number,number,number]{
 if(!f?.enabled)return (r,g,b)=>[r/255,g/255,b/255];
 const ev=2**f.exposure,contrast=f.contrast>=0?1+f.contrast/50:1+f.contrast/100;
 const l=f.levels,angle=f.hue*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
 const sat=1+f.saturation/100,gray=f.grayscale/100;
 const table=new Float64Array(4097);
 for(let i=0;i<table.length;i++){let v=clamp((i/4096*255-l.black)/(l.white-l.black));v=Math.pow(v,1/l.gamma);v=(l.outputBlack+(l.outputWhite-l.outputBlack)*v)/255;table[i]=curveAt(f.curve,v);}
 const tone=(v:number)=>{const p=clamp(v)*4096,i=Math.floor(p);return i===4096?table[i]:table[i]+(table[i+1]-table[i])*(p-i);};
 return (r0,g0,b0)=>{
  let r=(r0/255*ev-.5)*contrast+.5+f.brightness/100+f.red/100;
  let g=(g0/255*ev-.5)*contrast+.5+f.brightness/100+f.green/100;
  let b=(b0/255*ev-.5)*contrast+.5+f.brightness/100+f.blue/100;
  // SVG-style hue rotation, then luminance-preserving saturation.
  if(f.hue){
   const rr=(.213+c*.787-s*.213)*r+(.715-c*.715-s*.715)*g+(.072-c*.072+s*.928)*b;
   const gg=(.213-c*.213+s*.143)*r+(.715+c*.285+s*.140)*g+(.072-c*.072-s*.283)*b;
   const bb=(.213-c*.213-s*.787)*r+(.715-c*.715+s*.715)*g+(.072+c*.928+s*.072)*b;r=rr;g=gg;b=bb;
  }
  const lum=.2126*r+.7152*g+.0722*b;r=tone(lum+(r-lum)*sat);g=tone(lum+(g-lum)*sat);b=tone(lum+(b-lum)*sat);
  if(gray){const y=.2126*r+.7152*g+.0722*b;r+=(y-r)*gray;g+=(y-g)*gray;b+=(y-b)*gray;}
  if(f.invert){r=1-r;g=1-g;b=1-b;}return [clamp(r),clamp(g),clamp(b)];
 };
}
export type ProcessingTileReader=(key:string)=>PixelTile|undefined;
/** Candidate output tiles include neighboring tiles reached by a Gaussian halo.
 * Mask-only data cannot produce color where source content is absent. */
export function processedTileKeys(raster:RasterData,f?:ImageEffects,changed?:ReadonlyMap<string,PixelTile>):Set<string>{
 const keys=new Set([...Object.keys(raster.tiles),...(changed?.keys()??[])]),halo=imageEffectHalo(f);
 if(!halo)return keys;
 const cols=Math.ceil(raster.pixelWidth/TILE_SIZE),rows=Math.ceil(raster.pixelHeight/TILE_SIZE),reach=Math.ceil(halo/TILE_SIZE);
 for(const key of [...keys]){const [tx,ty]=tileCoordinates(key);for(let y=Math.max(0,ty-reach);y<=Math.min(rows-1,ty+reach);y++)for(let x=Math.max(0,tx-reach);x<=Math.min(cols-1,tx+reach);x++)keys.add(tileKey(x,y));}
 return keys;
}
/** Exact separable Gaussian over premultiplied RGBA. A local halo is sampled
 * across tile boundaries, so edges are identical to a contiguous image.
 * Outside the layer is transparent. Sharpen changes straight color, not alpha.
 * Mask coverage is applied after adjustments and filters. */
export function processImageTile(raster:RasterData,key:string,read:ProcessingTileReader,f?:ImageEffects,mask?:LayerMask,readMask?:ProcessingTileReader):PixelTile{
 const d=tileDimensions(raster,key),[tx,ty]=tileCoordinates(key),ox=tx*TILE_SIZE,oy=ty*TILE_SIZE;
 const out:PixelTile={...d,data:new Uint8Array(d.width*d.height*4)};
 const active=imageEffectsActive(f),masked=maskActive(mask);
 const blur=active&&f!.blur>0?Math.max(.001,f!.blur):0,sharp=active?f!.sharpen/100:0,rad=Math.ceil(blur*3),pad=rad+(sharp?1:0),w=d.width+2*pad,h=d.height+2*pad;
 const transform=active?colorTransform(f):undefined,maskTile=masked?readMask?.(key):undefined;
 const applyMask=(index:number,a:number)=>{
  if(!masked)return a;const hidden=(maskTile?.data[index+3]??0)/255;
  return a*(1-mask!.density*(mask!.inverted?1-hidden:hidden));
 };
 if(!pad){
  const source=read(key);if(!source)return out;
  for(let i=0;i<out.data.length;i+=4){const a=applyMask(i,source.data[i+3]/255);if(a<=0)continue;
   if(transform){const rgb=transform(source.data[i],source.data[i+1],source.data[i+2]);out.data[i]=byte(rgb[0]);out.data[i+1]=byte(rgb[1]);out.data[i+2]=byte(rgb[2]);}
   else out.data.set(source.data.subarray(i,i+3),i);
   out.data[i+3]=byte(a);if(!out.data[i+3])out.data.fill(0,i,i+4);
  }return out;
 }
 const input=new Float32Array(w*h*4),left=ox-pad,top=oy-pad;
 let any=false;
 // Load a neighbor once, and copy only the overlapping part of its pixels.
 for(let sy=Math.max(0,Math.floor(top/TILE_SIZE));sy<=Math.min(Math.ceil(raster.pixelHeight/TILE_SIZE)-1,Math.floor((top+h-1)/TILE_SIZE));sy++)
  for(let sx=Math.max(0,Math.floor(left/TILE_SIZE));sx<=Math.min(Math.ceil(raster.pixelWidth/TILE_SIZE)-1,Math.floor((left+w-1)/TILE_SIZE));sx++){
   const tile=read(tileKey(sx,sy));if(!tile)continue;
   const x0=Math.max(left,sx*TILE_SIZE),y0=Math.max(top,sy*TILE_SIZE),x1=Math.min(left+w,sx*TILE_SIZE+tile.width),y1=Math.min(top+h,sy*TILE_SIZE+tile.height);
   for(let gy=y0;gy<y1;gy++)for(let gx=x0;gx<x1;gx++){
    const i=((gy-sy*TILE_SIZE)*tile.width+gx-sx*TILE_SIZE)*4,a=tile.data[i+3]/255;if(!a)continue;
    const rgb=transform?transform(tile.data[i],tile.data[i+1],tile.data[i+2]):[tile.data[i]/255,tile.data[i+1]/255,tile.data[i+2]/255],j=((gy-top)*w+gx-left)*4;
    input[j]=rgb[0]*a;input[j+1]=rgb[1]*a;input[j+2]=rgb[2]*a;input[j+3]=a;any=true;
   }
  }
 if(!any)return out;
 let pixels=input;
 if(rad){
  const kernel=new Float32Array(rad*2+1);let total=0;for(let k=-rad;k<=rad;k++){const v=Math.exp(-k*k/(2*blur*blur));kernel[k+rad]=v;total+=v;}for(let i=0;i<kernel.length;i++)kernel[i]/=total;
  const tmp=new Float32Array(input.length),dst=new Float32Array(input.length);
  for(let y=0;y<h;y++)for(let x=rad;x<w-rad;x++){const i=(y*w+x)*4;for(let k=-rad;k<=rad;k++){const j=i+k*4,t=kernel[k+rad];tmp[i]+=input[j]*t;tmp[i+1]+=input[j+1]*t;tmp[i+2]+=input[j+2]*t;tmp[i+3]+=input[j+3]*t;}}
  for(let y=rad;y<h-rad;y++)for(let x=rad;x<w-rad;x++){const i=(y*w+x)*4;for(let k=-rad;k<=rad;k++){const j=i+k*w*4,t=kernel[k+rad];dst[i]+=tmp[j]*t;dst[i+1]+=tmp[j+1]*t;dst[i+2]+=tmp[j+2]*t;dst[i+3]+=tmp[j+3]*t;}}
  pixels=dst;
 }
 for(let y=0;y<d.height;y++)for(let x=0;x<d.width;x++){
  const j=(y*d.width+x)*4,i=((y+pad)*w+x+pad)*4,a=pixels[i+3],maskedAlpha=applyMask(j,a);
  if(a<=1e-7||maskedAlpha<=0)continue;
  for(let ch=0;ch<3;ch++){
   let v=pixels[i+ch]/a;
   if(sharp){let sum=0;for(const k of [i-4,i+4,i-w*4,i+w*4])sum+=pixels[k+3]>1e-7?pixels[k+ch]/pixels[k+3]:v;v+=sharp*(v-sum/4);}
   out.data[j+ch]=byte(v);
  }
  out.data[j+3]=byte(maskedAlpha);if(!out.data[j+3])out.data.fill(0,j,j+4);
 }
 return out;
}
/** Cache key includes every source tile touched by the filter's halo and the
 * mask tile; any pixel/parameter change invalidates exactly the affected result. */
export function processedTileSignature(node:SceneNode,key:string,f?:ImageEffects,assetIdentity:(id:string)=>string=id=>id):string{
 const r=node.raster!,[tx,ty]=tileCoordinates(key),reach=Math.ceil(imageEffectHalo(f)/TILE_SIZE),parts:string[]=[];
 for(let y=Math.max(0,ty-reach);y<=Math.min(Math.ceil(r.pixelHeight/TILE_SIZE)-1,ty+reach);y++)for(let x=Math.max(0,tx-reach);x<=Math.min(Math.ceil(r.pixelWidth/TILE_SIZE)-1,tx+reach);x++){const k=tileKey(x,y);parts.push(k+':'+(r.tiles[k]?assetIdentity(r.tiles[k]):''));}
 const m=node.mask;
 return JSON.stringify([r.pixelWidth,r.pixelHeight,key,f??null,m?[m.enabled,m.inverted,m.density,m.data.tiles[key]?assetIdentity(m.data.tiles[key]):'']:null,parts]);
}
