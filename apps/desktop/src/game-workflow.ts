import { effectiveState, type DesignDocument, type AssetStore, type GameSprite, type Bounds, type PixelTile, type GameSettings, descendants } from '@design-ex/document-model';
import { exportBounds, type Renderer } from '@design-ex/render-engine';
import { buildAtlas, gameBundle, GAME_PIXELS, type SpritePixels } from '../../../packages/file-format/src/game-atlas';
import { encodeRgbaPNG } from '../../../packages/file-format/src/raster-png';

export function spritePage(doc:DesignDocument,sprite:GameSprite):string{
 let n=doc.nodes[sprite.nodeId];if(!n)throw Error('Sprite source no longer exists');
 while(n.parentId)n=doc.nodes[n.parentId];
 if(n.type!=='page')throw Error('Sprite source is not on a page');return n.id;
}
export function spriteBounds(doc:DesignDocument,sprite:GameSprite):Bounds{
 const pageId=spritePage(doc,sprite);
 if(!effectiveState(doc,sprite.nodeId).visible)throw Error('Hidden sprite source: '+sprite.name);
 const bounds=exportBounds(doc,pageId,new Set([sprite.nodeId])),r=sprite.region;
 if(!r)return bounds;
 if(r.x+r.width>bounds.width||r.y+r.height>bounds.height)throw Error('Sprite slice no longer fits: '+sprite.name);
 return {x:bounds.x+r.x,y:bounds.y+r.y,width:r.width,height:r.height};
}
/** Render only the selected subtree through the normal clipping/effects pipeline. */
export function renderSprite(renderer:Pick<Renderer,'exportRGBA'>,doc:DesignDocument,assets:AssetStore,sprite:GameSprite,scale:number):SpritePixels{
 const b=spriteBounds(doc,sprite),w=b.width*scale,h=b.height*scale,n=sprite.nineSlice;
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>16384||h>16384||w*h>GAME_PIXELS)throw Error('Sprite exceeds pixel budget: '+sprite.name);
 if(n&&(n.left+n.right>=b.width||n.top+n.bottom>=b.height))throw Error('Nine-slice has no center: '+sprite.name);
 const data=new Uint8Array(w*h*4),pageId=spritePage(doc,sprite);
 for(let y=0;y<h;y+=256)for(let x=0;x<w;x+=256){
  const tw=Math.min(256,w-x),th=Math.min(256,h-y);
  // Tile coordinates are expressed in logical units. Power-of-two fractional
  // rounding at scale 3 can otherwise turn a 256 px tile into 257 px.
  const tile=renderer.exportRGBA(doc,assets,{pageId,nodeIds:[sprite.nodeId],bounds:{x:b.x+x/scale,y:b.y+y/scale,width:(tw-1e-7)/scale,height:(th-1e-7)/scale},scale});
  if(tile.length!==tw*th*4)throw Error('Unexpected sprite tile size');
  for(let row=0;row<th;row++)data.set(tile.subarray(row*tw*4,(row+1)*tw*4),((y+row)*w+x)*4);
 }
 return {sprite,image:{width:w,height:h,data}};
}
export function preflightGame(doc:DesignDocument,g:GameSettings,scales:number[]){
 let count=0;
 for(const scale of scales)for(const s of g.sprites){
  const b=spriteBounds(doc,s);const w=b.width*scale,h=b.height*scale;
  if(w>16384||h>16384||w*h>GAME_PIXELS)throw Error('Sprite exceeds pixel budget: '+s.name);
  count+=w*h;if(count>GAME_PIXELS)throw Error('All source sprites exceed 64 megapixels');
 }
 return count;
}
export function renderGameAtlas(renderer:Pick<Renderer,'exportRGBA'>,doc:DesignDocument,assets:AssetStore,scale:number){
 const g=doc.game;if(!g?.sprites.length)throw Error('Add at least one sprite');
 const pixels=preflightGame(doc,g,[scale]),inputs=g.sprites.map(s=>renderSprite(renderer,doc,assets,s,scale));
 const result=buildAtlas(inputs,g.atlas,scale);
 for(const s of g.sprites){
  const nodes=[doc.nodes[s.nodeId],...descendants(doc,s.nodeId).map(id=>doc.nodes[id])];
  let parent=doc.nodes[s.nodeId].parentId;while(parent){nodes.push(doc.nodes[parent]);parent=doc.nodes[parent].parentId;}
  if(nodes.some(n=>n.blendMode!=='normal'))result.warnings.push('Sprite '+s.name+' is rendered independently; blends depending on external artwork may differ.');
 }
 if(pixels+result.image.width*result.image.height>GAME_PIXELS)throw Error('Source and atlas exceed 64 megapixels');
 return {inputs,result};
}
export function exportGame(renderer:Pick<Renderer,'exportRGBA'>,doc:DesignDocument,assets:AssetStore){
 const g=doc.game;if(!g?.sprites.length)throw Error('Add at least one sprite');
 let total=preflightGame(doc,g,g.atlas.scales);
 const outputs=g.atlas.scales.map(scale=>{
  const out=renderGameAtlas(renderer,doc,assets,scale);
  total+=out.result.image.width*out.result.image.height;if(total>GAME_PIXELS)throw Error('All sources and atlases exceed 64 megapixels');
  return out;
 });
 return gameBundle(doc,outputs);
}
export { nineSlicePreview } from '../../../packages/file-format/src/game-atlas';
export const spritePng=(p:PixelTile)=>encodeRgbaPNG(p);
