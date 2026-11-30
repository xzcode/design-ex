import { TILE_SIZE, createRasterData, tileDimensions, tileCoordinates, tileKey, selectionBounds, selectionContains, type PixelTile, type RasterData, type Point, type PixelSelection, type BrushSettings } from '@design-ex/document-model';
export const RASTER_WORKING_BYTES=128*1024*1024;
const alphaEmpty=(tile:PixelTile)=>{for(let i=3;i<tile.data.length;i+=4)if(tile.data[i])return false;return true;};
export { alphaEmpty };
export type TileReader=(key:string)=>PixelTile|undefined;
const clamp=(v:number,min:number,max:number)=>Math.min(max,Math.max(min,v));
function assertPoint(p:Point){if(!Number.isFinite(p.x)||!Number.isFinite(p.y))throw Error('Invalid pixel coordinates');}
function parseBrush(b:BrushSettings){
 if(!/^#[0-9a-fA-F]{6}$/.test(b.color)||!Number.isFinite(b.size)||b.size<1||b.size>512||!Number.isFinite(b.hardness)||b.hardness<0||b.hardness>1||!Number.isFinite(b.opacity)||b.opacity<0||b.opacity>1||!['brush','pencil','eraser'].includes(b.mode))throw Error('Invalid brush settings');
 return [parseInt(b.color.slice(1,3),16),parseInt(b.color.slice(3,5),16),parseInt(b.color.slice(5,7),16)];
}
function over(data:Uint8Array,i:number,r:number,g:number,b:number,a:number){
 const old=data[i+3]/255,out=a+old*(1-a);
 if(!out){data.fill(0,i,i+4);return;}
 data[i]=Math.round((r*a+data[i]*old*(1-a))/out);data[i+1]=Math.round((g*a+data[i+1]*old*(1-a))/out);data[i+2]=Math.round((b*a+data[i+2]*old*(1-a))/out);data[i+3]=Math.round(out*255);
 if(!data[i+3])data.fill(0,i,i+4);
}
/** Transient copy-on-write tiles. Authoritative pixels change only at commit. */
export class RasterDraft {
 readonly changed=new Map<string,PixelTile>();
 private bytes=0;
 constructor(readonly base:RasterData,private readonly reader:TileReader=()=>undefined,private readonly sampleReader:TileReader=reader){}
 get byteLength(){return this.bytes;}
 original(key:string):PixelTile|undefined{return this.reader(key);}
 setTile(key:string,tile:PixelTile):void{
  const d=tileDimensions(this.base,key);
  if(d.width<=0||d.height<=0||d.width!==tile.width||d.height!==tile.height||tile.data.length!==d.width*d.height*4)throw Error('Invalid draft tile');
  const previous=this.changed.get(key),next=this.bytes-(previous?.data.length??0)+tile.data.length;
  if(next>RASTER_WORKING_BYTES)throw Error('Pixel edit exceeds the 128 MiB working-tile budget');
  this.changed.set(key,{...tile,data:tile.data.slice()});this.bytes=next;
 }
 private mutable(key:string,allocate=true):PixelTile|undefined{
  const prior=this.changed.get(key);if(prior)return prior;
  const original=this.original(key);if(!original&&!allocate)return;
  const d=tileDimensions(this.base,key);if(d.width<=0||d.height<=0)return;
  const length=d.width*d.height*4;if(this.bytes+length>RASTER_WORKING_BYTES)throw Error('Pixel edit exceeds the 128 MiB working-tile budget');
  const tile={...d,data:original?original.data.slice():new Uint8Array(length)};
  this.changed.set(key,tile);this.bytes+=length;return tile;
 }
 private write(x:number,y:number,rgba:ArrayLike<number>,i:number,alpha=1,erase=false):void{
  if(x<0||y<0||x>=this.base.pixelWidth||y>=this.base.pixelHeight||alpha<=0)return;
  const tx=Math.floor(x/TILE_SIZE),ty=Math.floor(y/TILE_SIZE),tile=this.mutable(tileKey(tx,ty),!erase);if(!tile)return;
  const index=((y-ty*TILE_SIZE)*tile.width+x-tx*TILE_SIZE)*4;
  if(erase){tile.data[index+3]=Math.round(tile.data[index+3]*(1-alpha));if(!tile.data[index+3])tile.data.fill(0,index,index+4);}
  else over(tile.data,index,rgba[i],rgba[i+1],rgba[i+2],alpha);
 }
 stroke(from:Point,to:Point,brush:BrushSettings,selection:PixelSelection|null=null,includeStart=true,cloneOffset?:Point,heal=false):void{
  assertPoint(from);assertPoint(to);const rgb=parseBrush(brush);if(!brush.opacity)return;
  // Clone samples the immutable pre-stroke grid, never the draft; overlapping
  // strokes cannot feed newly written pixels back into themselves.
  if(cloneOffset&&(!Number.isInteger(cloneOffset.x)||!Number.isInteger(cloneOffset.y)||Math.abs(cloneOffset.x)>=this.base.pixelWidth||Math.abs(cloneOffset.y)>=this.base.pixelHeight||brush.mode!=='brush'))throw Error('Invalid clone source offset');
  if(cloneOffset&&!cloneOffset.x&&!cloneOffset.y)return;
  const sourceCache=new Map<string,PixelTile|undefined>();
  const sample=(x:number,y:number)=>{
   if(x<0||y<0||x>=this.base.pixelWidth||y>=this.base.pixelHeight)return;
   const tx=Math.floor(x/TILE_SIZE),ty=Math.floor(y/TILE_SIZE),key=tileKey(tx,ty);
   if(!sourceCache.has(key)){if(sourceCache.size>=8)sourceCache.delete(sourceCache.keys().next().value!);sourceCache.set(key,this.sampleReader(key));}
   const t=sourceCache.get(key);if(!t)return;
   const i=((y-ty*TILE_SIZE)*t.width+x-tx*TILE_SIZE)*4;
   return {data:t.data,i};
  };
  const radius=brush.size/2,hard=brush.mode==='pencil'?1:brush.hardness;
  const a={x:clamp(from.x,-radius,this.base.pixelWidth+radius),y:clamp(from.y,-radius,this.base.pixelHeight+radius)},b={x:clamp(to.x,-radius,this.base.pixelWidth+radius),y:clamp(to.y,-radius,this.base.pixelHeight+radius)};
  // Avoid painting along an artificial clipped edge if both points are entirely outside.
  if(Math.max(from.x,to.x)<-radius||Math.min(from.x,to.x)>this.base.pixelWidth+radius||Math.max(from.y,to.y)<-radius||Math.min(from.y,to.y)>this.base.pixelHeight+radius)return;
  const distance=Math.hypot(b.x-a.x,b.y-a.y),steps=Math.max(1,Math.ceil(distance/Math.max(.5,brush.size*.20)));
  if(!includeStart&&distance===0)return;
  for(let j=includeStart?0:1;j<=steps;j++){
   if(distance===0&&j>0)break;
   let cx=a.x+(b.x-a.x)*j/steps,cy=a.y+(b.y-a.y)*j/steps;
   if(brush.mode==='pencil'){cx=Math.floor(cx)+.5;cy=Math.floor(cy)+.5;}
   const correction=[0,0,0];
   if(heal&&cloneOffset){
    // Sample-based healing: transfer local low-frequency color while preserving
    // source detail. Transparent destinations fall back to ordinary cloning.
    const centerX=Math.floor(cx),centerY=Math.floor(cy),reach=Math.max(2,Math.round(radius));
    let weight=0;
    for(const [dx,dy] of [[-reach,0],[reach,0],[0,-reach],[0,reach],[-reach,-reach],[reach,-reach],[-reach,reach],[reach,reach]]){
      const d=sample(centerX+dx,centerY+dy),s=sample(centerX+dx+cloneOffset.x,centerY+dy+cloneOffset.y);
      if(!d||!s)continue;const w=Math.min(d.data[d.i+3],s.data[s.i+3])/255;if(!w)continue;
      for(let c=0;c<3;c++)correction[c]+=(d.data[d.i+c]-s.data[s.i+c])*w;weight+=w;
    }
    if(weight)for(let c=0;c<3;c++)correction[c]/=weight;
   }
   const left=Math.max(0,Math.floor(cx-radius)),top=Math.max(0,Math.floor(cy-radius)),right=Math.min(this.base.pixelWidth,Math.ceil(cx+radius)),bottom=Math.min(this.base.pixelHeight,Math.ceil(cy+radius));
   for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){
    const d=Math.hypot(x+.5-cx,y+.5-cy);if(d>radius+.5||!selectionContains(selection,x+.5,y+.5))continue;
    const falloff=hard===1?(brush.mode==='pencil'?+(d<=radius):clamp(radius+.5-d,0,1)):clamp((radius-d)/Math.max(.0001,radius*(1-hard)),0,1);
    if(cloneOffset){
     const src=sample(x+cloneOffset.x,y+cloneOffset.y);
     if(src&&src.data[src.i+3]){
      const color=heal?correction.map((v,c)=>clamp(src.data[src.i+c]+v,0,255)):src.data;
      this.write(x,y,color,heal?0:src.i,brush.opacity*falloff*src.data[src.i+3]/255);
     }
    }else this.write(x,y,rgb,0,brush.opacity*falloff,brush.mode==='eraser');
   }
  }
 }
 /** Read original nontransparent selected pixels by tile; no full image buffer. */
 private forSelection(selection:PixelSelection|null,visit:(x:number,y:number,data:Uint8Array,i:number)=>void):void{
  const b=selectionBounds(selection,this.base);if(!b.width||!b.height)return;
  for(const key of Object.keys(this.base.tiles)){
   const [tx,ty]=tileCoordinates(key),ox=tx*TILE_SIZE,oy=ty*TILE_SIZE,d=tileDimensions(this.base,key);
   const l=Math.max(0,b.x-ox),t=Math.max(0,b.y-oy),r=Math.min(d.width,b.x+b.width-ox),bt=Math.min(d.height,b.y+b.height-oy);
   if(l>=r||t>=bt)continue;
   const tile=this.original(key);if(!tile)throw Error('Missing original tile');
   for(let y=t;y<bt;y++)for(let x=l;x<r;x++){const i=(y*tile.width+x)*4;if(tile.data[i+3]&&selectionContains(selection,ox+x+.5,oy+y+.5))visit(ox+x,oy+y,tile.data,i);}
  }
 }
 /** Fill a bounded selection with opaque hidden coverage for a layer mask.
  * Transparent regions remain sparse. Reveal uses clearSelection instead. */
 fillSelection(selection:PixelSelection):void{
  const b=selectionBounds(selection,this.base),black=[0,0,0,255];
  if(b.width*b.height*4>RASTER_WORKING_BYTES)throw Error('Mask selection exceeds the working-tile budget');
  for(let y=b.y;y<b.y+b.height;y++)for(let x=b.x;x<b.x+b.width;x++)if(selectionContains(selection,x+.5,y+.5))this.write(x,y,black,0,1);
 }
 clearSelection(selection:PixelSelection|null):void{this.forSelection(selection,(x,y,data,i)=>this.write(x,y,data,i,1,true));}
 moveSelection(selection:PixelSelection,dx:number,dy:number):void{
  if(!Number.isInteger(dx)||!Number.isInteger(dy))throw Error('Pixel movement requires integer offsets');if(!dx&&!dy)return;
  this.clearSelection(selection);
  // Read only the immutable original tiles, so overlapping moves never smear.
  this.forSelection(selection,(x,y,data,i)=>this.write(x+dx,y+dy,data,i,data[i+3]/255));
 }
 copySelection(selection:PixelSelection|null,crop=false):RasterDraft{
  const b=selectionBounds(selection,this.base);if(!b.width||!b.height)throw Error('Empty pixel selection');
  const out=new RasterDraft(createRasterData(crop?b.width:this.base.pixelWidth,crop?b.height:this.base.pixelHeight));
  this.forSelection(selection,(x,y,data,i)=>out.write(x-(crop?b.x:0),y-(crop?b.y:0),data,i,data[i+3]/255));
  return out;
 }
}
