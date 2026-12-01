import type { GameSettings, GameSprite, PixelTile, SliceInsets } from '@design-ex/document-model';
import { safeGameName, validateGameSettings, type DesignDocument } from '@design-ex/document-model';
import { encodeRgbaPNG } from './raster-png';
import { zipSync, strToU8 } from 'fflate';
export const GAME_PIXELS=64*1024*1024;
export type Rect={x:number;y:number;w:number;h:number};
export interface SpritePixels {sprite:GameSprite;image:PixelTile}
export interface AtlasFrame {
 name:string;category:string;frame:Rect;rotated:boolean;trimmed:boolean;
 spriteSourceSize:Rect;sourceSize:{w:number;h:number};nineSlice?:SliceInsets;duplicateOf?:string;
}
export interface AtlasResult {image:PixelTile;frames:AtlasFrame[];usedPixels:number;duplicates:number;scale:number;warnings:string[]}
type Piece={name:string;image:PixelTile;trim:Rect;source:SpritePixels;rotatable:boolean;placement?:Rect;rotated?:boolean;duplicate?:Piece};
function check(ok:unknown,message:string):asserts ok{if(!ok)throw Error(message);}
function checkImage(image:PixelTile){
 check(Number.isInteger(image.width)&&Number.isInteger(image.height)&&image.width>0&&image.height>0&&image.width<=16384&&image.height<=16384&&image.width*image.height<=GAME_PIXELS&&image.data instanceof Uint8Array&&image.data.length===image.width*image.height*4,'Invalid sprite pixels');
}
function trimImage(source:PixelTile,trim:boolean):{image:PixelTile;trim:Rect}{
 const {width:w,height:h,data}=source;
 if(!trim)return {image:source,trim:{x:0,y:0,w,h}};
 let left=w,top=h,right=-1,bottom=-1;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(data[(y*w+x)*4+3]){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
 if(right<0)return {image:{width:1,height:1,data:new Uint8Array(4)},trim:{x:0,y:0,w:1,h:1}};
 const width=right-left+1,height=bottom-top+1;
 if(width===w&&height===h)return {image:source,trim:{x:0,y:0,w,h}};
 const out=new Uint8Array(width*height*4);
 for(let y=0;y<height;y++)out.set(data.subarray(((top+y)*w+left)*4,((top+y)*w+left+width)*4),y*width*4);
 return {image:{width,height,data:out},trim:{x:left,y:top,w:width,h:height}};
}
function hash(p:Piece):string{
 let v=2166136261;for(const x of p.image.data)v=Math.imul(v^x,16777619);
 return p.image.width+':'+p.image.height+':'+p.rotatable+':'+(v>>>0);
}
function same(a:Piece,b:Piece):boolean{return a.image.data.length===b.image.data.length&&a.image.data.every((v,i)=>v===b.image.data[i]);}
function overlaps(a:Rect,b:Rect){return a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h;}
function contains(a:Rect,b:Rect){return a.x<=b.x&&a.y<=b.y&&a.x+a.w>=b.x+b.w&&a.y+a.h>=b.y+b.h;}
/** Deterministic MaxRects best short-side-fit. All allocations include extrusion and gap. */
function pack(pieces:Piece[],w:number,h:number,border:number,allowRotation:boolean){
 let free:Rect[]=[{x:0,y:0,w,h}];const placements:{rect:Rect;rotated:boolean}[]=[];
 for(const p of pieces){
  let best:{rect:Rect;rotated:boolean;score:number[]}|undefined;
  for(const f of free)for(const rotated of (allowRotation&&p.rotatable&&p.image.width!==p.image.height?[false,true]:[false])){
   const pw=(rotated?p.image.height:p.image.width)+2*border,ph=(rotated?p.image.width:p.image.height)+2*border;
   if(pw>f.w||ph>f.h)continue;
   const score=[Math.min(f.w-pw,f.h-ph),Math.max(f.w-pw,f.h-ph),f.y,f.x,Number(rotated)];
   if(!best||score.some((v,i)=>v<best!.score[i]&&score.slice(0,i).every((x,j)=>x===best!.score[j])))best={rect:{x:f.x,y:f.y,w:pw,h:ph},rotated,score};
  }
  if(!best)return;
  const r=best.rect;placements.push({rect:r,rotated:best.rotated});
  const next:Rect[]=[];
  for(const f of free){
   if(!overlaps(f,r)){next.push(f);continue;}
   const fr=f.x+f.w,fb=f.y+f.h,rr=r.x+r.w,rb=r.y+r.h;
   if(r.x>f.x)next.push({...f,w:r.x-f.x});
   if(rr<fr)next.push({x:rr,y:f.y,w:fr-rr,h:f.h});
   if(r.y>f.y)next.push({...f,h:r.y-f.y});
   if(rb<fb)next.push({x:f.x,y:rb,w:f.w,h:fb-rb});
  }
  free=next.filter((f,i)=>!next.some((g,j)=>i!==j&&contains(g,f)&&(!contains(f,g)||j<i)));
  if(free.length>8192)throw Error('Atlas packing complexity exceeds budget; split the sprite set');
 }
 return placements;
}
export function buildAtlas(inputs:SpritePixels[],settings:GameSettings['atlas'],scale=1):AtlasResult{
 check(inputs.length>0&&inputs.length<=512,'Choose between 1 and 512 sprites');
 check([1,2,3].includes(scale),'Invalid export scale');
 check([512,1024,2048,4096].includes(settings.maxSize)&&Number.isInteger(settings.gap)&&settings.gap>=0&&settings.gap<=32&&Number.isInteger(settings.extrude)&&settings.extrude>=0&&settings.extrude<=8,'Invalid atlas settings');
 const names=new Set<string>();let total=0;
 const warnings:string[]=[],allowRotation=settings.rotate&&settings.target==='generic',allowTrim=settings.trim&&!['godot','unity','cocos','unreal'].includes(settings.target);
 if(settings.rotate&&!allowRotation)warnings.push('Rotation disabled for the selected engine adapter.');
 if(settings.trim&&!allowTrim)warnings.push('Trimming disabled to preserve the selected engine adapter’s source rectangle.');
 const pieces=inputs.map(source=>{
  checkImage(source.image);total+=source.image.width*source.image.height;check(total<=GAME_PIXELS,'Sprite input exceeds 64 megapixels');
  check(safeGameName(source.sprite.name)&&!names.has(source.sprite.name.toLowerCase()),'Invalid or duplicate sprite name');names.add(source.sprite.name.toLowerCase());
  const n=source.sprite.nineSlice;if(n)check((n.left+n.right)*scale<source.image.width&&(n.top+n.bottom)*scale<source.image.height,'Nine-slice has no center: '+source.sprite.name);
  const trimmed=trimImage(source.image,allowTrim&&!n);
  return {name:source.sprite.name,source,rotatable:!n,...trimmed} as Piece;
 });
 const buckets=new Map<string,Piece[]>(),unique:Piece[]=[];
 for(const p of pieces){
  if(settings.deduplicate){const key=hash(p),bucket=buckets.get(key)??[],prior=bucket.find(q=>same(p,q));if(prior){p.duplicate=prior;continue;}bucket.push(p);buckets.set(key,bucket);}
  unique.push(p);
 }
 unique.sort((a,b)=>Math.max(b.image.width,b.image.height)-Math.max(a.image.width,a.image.height)||b.image.width*b.image.height-a.image.width*a.image.height||(a.name<b.name?-1:a.name>b.name?1:0));
 const border=settings.gap+settings.extrude,area=unique.reduce((n,p)=>n+(p.image.width+2*border)*(p.image.height+2*border),0);
 const candidates:{w:number;h:number}[]=[];
 for(let w=16;w<=settings.maxSize;w*=2)for(let h=16;h<=settings.maxSize;h*=2)if(w*h>=area)candidates.push({w,h});
 candidates.sort((a,b)=>a.w*a.h-b.w*b.h||Math.max(a.w,a.h)-Math.max(b.w,b.h)||a.w-b.w);
 let size:{w:number;h:number}|undefined,placements:ReturnType<typeof pack>;
 for(const c of candidates){placements=pack(unique,c.w,c.h,border,allowRotation);if(placements){size=c;break;}}
 check(size&&placements,'Sprites do not fit in one atlas; reduce scale, padding or sprite count, or raise the maximum size');
 const data=new Uint8Array(size.w*size.h*4);
 for(const [i,p] of unique.entries()){
  const place=placements[i],r=place.rect,rotated=place.rotated,w=rotated?p.image.height:p.image.width,h=rotated?p.image.width:p.image.height;
  const x=r.x+border,y=r.y+border;p.placement={x,y,w,h};p.rotated=rotated;
  const ex=settings.extrude;
  for(let dy=-ex;dy<h+ex;dy++)for(let dx=-ex;dx<w+ex;dx++){
   const u=Math.max(0,Math.min(w-1,dx)),v=Math.max(0,Math.min(h-1,dy));
   const sx=rotated?v:u,sy=rotated?p.image.height-1-u:v,src=(sy*p.image.width+sx)*4,dst=((y+dy)*size.w+x+dx)*4;
   data.set(p.image.data.subarray(src,src+4),dst);
  }
 }
 const frames=pieces.map(p=>{
  const target=p.duplicate??p,n=p.source.sprite.nineSlice;
  return {name:p.name,category:p.source.sprite.category,frame:target.placement!,rotated:!!target.rotated,trimmed:p.trim.x!==0||p.trim.y!==0||p.trim.w!==p.source.image.width||p.trim.h!==p.source.image.height,
    spriteSourceSize:p.trim,sourceSize:{w:p.source.image.width,h:p.source.image.height},
    ...(n?{nineSlice:{left:n.left*scale,top:n.top*scale,right:n.right*scale,bottom:n.bottom*scale}}:{}),...(p.duplicate?{duplicateOf:p.duplicate.name}:{})};
 });
 return {image:{width:size.w,height:size.h,data},frames,usedPixels:unique.reduce((n,p)=>n+p.image.width*p.image.height,0),duplicates:pieces.length-unique.length,scale,warnings};
}
const json=(value:unknown)=>strToU8(JSON.stringify(value,null,2)+'\n');
/** Standard Phaser JSON hash; nine-slice is carried in the companion manifest. */
export function phaserAtlas(result:AtlasResult){
 const frames=Object.fromEntries(result.frames.map(({name,frame,rotated,trimmed,spriteSourceSize,sourceSize})=>[name,{frame,rotated,trimmed,spriteSourceSize,sourceSize}]));
 return {frames,meta:{app:'Design EX',version:'1.0',image:'atlas.png',format:'RGBA8888',size:{w:result.image.width,h:result.image.height},scale:'1'}};
}
export function phaserAnimations(settings:GameSettings,textureKey:string){
 const names=new Map(settings.sprites.map(s=>[s.id,s.name]));
 return {anims:settings.animations.map(a=>({key:a.name,type:'frame',frameRate:a.fps,repeat:a.loop?-1:0,frames:a.frames.map(id=>({key:textureKey,frame:names.get(id)!}))})),globalTimeScale:1};
}
function godotResources(result:AtlasResult,settings:GameSettings,dir:string):Record<string,Uint8Array>{
 const files:Record<string,Uint8Array>={},root='res://design-ex-assets/'+dir,ref=(s:string)=>JSON.stringify(s);
 for(const f of result.frames){
  const r=f.frame;
  files['textures/'+f.name+'.tres']=strToU8('[gd_resource type="AtlasTexture" load_steps=2 format=3]\n\n[ext_resource type="Texture2D" path='+ref(root+'/atlas.png')+' id="1"]\n\n[resource]\natlas = ExtResource("1")\nregion = Rect2('+[r.x,r.y,r.w,r.h].join(', ')+')\nfilter_clip = true\n');
 }
 if(settings.animations.length){
  const idBySprite=new Map(settings.sprites.map((s,i)=>[s.id,String(i+1)])),used=new Set(settings.animations.flatMap(a=>a.frames));
  const ext=settings.sprites.filter(s=>used.has(s.id)).map(s=>'[ext_resource type="Texture2D" path='+ref(root+'/textures/'+s.name+'.tres')+' id="'+idBySprite.get(s.id)+'"]');
  const animations=settings.animations.map(a=>'{\n"frames": ['+a.frames.map(id=>'{"duration": 1.0, "texture": ExtResource("'+idBySprite.get(id)+'")}').join(', ')+'],\n"loop": '+String(a.loop)+',\n"name": &'+ref(a.name)+',\n"speed": '+a.fps+'.0\n}');
  files['animations.tres']=strToU8('[gd_resource type="SpriteFrames" load_steps='+(ext.length+1)+' format=3]\n\n'+ext.join('\n')+'\n\n[resource]\nanimations = ['+animations.join(',\n')+']\n');
 }
 return files;
}
/** Cocos2d-x plist format 3; full-size, unrotated frames for Creator. */
export function cocosPlist(result:AtlasResult):string{
 const frames=result.frames.map(f=>{
  const {x,y,w,h}=f.frame;
  return '<key>'+f.name+'.png</key><dict><key>aliases</key><array/><key>spriteOffset</key><string>{0,0}</string><key>spriteSize</key><string>{'+w+','+h+'}</string><key>spriteSourceSize</key><string>{'+f.sourceSize.w+','+f.sourceSize.h+'}</string><key>textureRect</key><string>{{'+x+','+y+'},{'+w+','+h+'}}</string><key>textureRotated</key><false/></dict>';
 });
 return '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict><key>frames</key><dict>'+frames.join('\n')+'</dict><key>metadata</key><dict><key>format</key><integer>3</integer><key>realTextureFileName</key><string>atlas.png</string><key>textureFileName</key><string>atlas.png</string><key>size</key><string>{'+result.image.width+','+result.image.height+'}</string></dict></dict></plist>\n';
}
/** Paper2D TexturePacker-style hash descriptor; no automatic flipbook edits. */
export function paper2dAtlas(result:AtlasResult){
 const {frames,meta}=phaserAtlas(result);
 return {frames:Object.fromEntries(Object.entries(frames).map(([name,frame])=>[name,{...frame,pivot:{x:.5,y:.5}}])),meta};
}
export function unityMetadata(result:AtlasResult){
 return {sprites:result.frames.map(f=>({name:f.name,x:f.frame.x,y:result.image.height-f.frame.y-f.frame.h,width:f.frame.w,height:f.frame.h,left:f.nineSlice?.left??0,bottom:f.nineSlice?.bottom??0,right:f.nineSlice?.right??0,top:f.nineSlice?.top??0}))};
}
/** Runtime helper uses documented Sprite.Create API, no automatic editor import. */
const UNITY_HELPER=`using System;
using UnityEngine;
using System.Collections.Generic;
public static class DesignExSprites {
 [Serializable] private class Entry { public string name; public int x,y,width,height,left,bottom,right,top; }
 [Serializable] private class Manifest { public Entry[] sprites; }
 public static Dictionary<string,Sprite> Load(Texture2D atlas, TextAsset metadata, float pixelsPerUnit=100f) {
  if (atlas==null || metadata==null || pixelsPerUnit<=0) throw new ArgumentException("Invalid atlas input");
  var result=new Dictionary<string,Sprite>();
  var manifest=JsonUtility.FromJson<Manifest>(metadata.text);
  foreach(var e in manifest.sprites) {
   var sprite=Sprite.Create(atlas,new Rect(e.x,e.y,e.width,e.height),new Vector2(.5f,.5f),pixelsPerUnit,0,SpriteMeshType.FullRect,new Vector4(e.left,e.bottom,e.right,e.top));
   sprite.name=e.name; result.Add(e.name,sprite);
  }
  return result;
 }
}
`;
export function gameBundle(doc:DesignDocument,outputs:{result:AtlasResult;inputs:SpritePixels[]}[]):Uint8Array{
 validateGameSettings(doc.game,doc);const g=doc.game!;
 const files:Record<string,Uint8Array>={};let bytes=0,pixels=0;
 const put=(path:string,data:Uint8Array)=>{bytes+=data.length;check(bytes<=240*1024*1024,'Game export exceeds ZIP byte budget');files[path]=data;};
 check(outputs.length===g.atlas.scales.length&&new Set(outputs.map(o=>o.result.scale)).size===outputs.length&&outputs.every(o=>g.atlas.scales.includes(o.result.scale as 1|2|3)),'Missing export scale');
 for(const {result,inputs} of outputs){
  const dir=result.scale+'x';pixels+=result.image.width*result.image.height+inputs.reduce((n,p)=>n+p.image.width*p.image.height,0);check(pixels<=GAME_PIXELS,'All export scales exceed the 64 megapixel budget');
  put(dir+'/atlas.png',encodeRgbaPNG(result.image));
  put(dir+'/manifest.json',json({version:1,colorSpace:'srgb',scale:result.scale,texture:'atlas.png',width:result.image.width,height:result.image.height,frames:result.frames,animations:g.animations.map(a=>({...a,frames:a.frames.map(id=>g.sprites.find(s=>s.id===id)!.name)})),utilization:result.usedPixels/(result.image.width*result.image.height),duplicates:result.duplicates,warnings:result.warnings}));
  if(g.atlas.target==='phaser'){
   put(dir+'/atlas.json',json(phaserAtlas(result)));put(dir+'/animations.json',json(phaserAnimations(g,'design-ex-'+dir)));
  }else if(g.atlas.target==='godot'){
   for(const [path,data] of Object.entries(godotResources(result,g,dir)))put(dir+'/'+path,data);
  }else if(g.atlas.target==='cocos'){
   put(dir+'/atlas.plist',strToU8(cocosPlist(result)));
  }else if(g.atlas.target==='unreal'){
   put(dir+'/atlas.paper2dsprites',json(paper2dAtlas(result)));
  }else if(g.atlas.target==='unity'){
   put(dir+'/unity-sprites.json',json(unityMetadata(result)));put(dir+'/DesignExSprites.cs',strToU8(UNITY_HELPER));
  }
  if(g.atlas.loose)for(const p of inputs)put(dir+'/sprites/'+p.sprite.name+'.png',encodeRgbaPNG(p.image));
 }
 put('README.txt',strToU8('Design EX game resources — sRGB. Each scale is a separate bundle.\nPhaser: load.atlas("design-ex-1x", "1x/atlas.png", "1x/atlas.json"); load.animation("design-ex-anims", "1x/animations.json"); change key/paths consistently for other scales. Nine-slice uses manifest.json pixel insets.\nGodot 4: extract into res://design-ex-assets/; textures/*.tres are AtlasTexture resources, animations.tres is SpriteFrames. Nine-slice insets are in manifest.json.\nUnity: copy only one scale’s DesignExSprites.cs into Assets, use the matching atlas and JSON as Texture2D/TextAsset. Runtime helper creates Sprites with borders; animations are metadata, not AnimationClip assets.\nGeneric: manifest.json stores clockwise rotation, trim offsets, original size, insets and frame order. Cocos Creator: import atlas.plist and atlas.png together. Unreal Paper2D: import atlas.paper2dsprites with atlas.png beside it. Engine-native animations other than Phaser/Godot require consuming manifest.json. Engine importers have not been universally verified.\n'));
 const out=zipSync(files,{level:0});check(out.length<=256*1024*1024,'Game export exceeds ZIP limit');return out;
}

/** Nine-slice preview stretches the center and edges without distorting corner pixels. */
export function nineSlicePreview(source:PixelTile,insets:SliceInsets,width:number,height:number):PixelTile{
 const {left:l,top:t,right:r,bottom:b}=insets;
 if(![l,t,r,b,width,height].every(Number.isInteger)||Math.min(l,t,r,b)<0||l+r>=source.width||t+b>=source.height||width<=l+r||height<=t+b||width>2048||height>2048)throw Error('Invalid nine-slice preview dimensions');
 const data=new Uint8Array(width*height*4),map=(v:number,size:number,original:number,a:number,z:number)=>v<a?v:v>=size-z?original-(size-v):a+Math.min(original-a-z-1,Math.floor((v-a)*(original-a-z)/(size-a-z)));
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const sx=map(x,width,source.width,l,r),sy=map(y,height,source.height,t,b),i=(sy*source.width+sx)*4;
  data.set(source.data.subarray(i,i+4),(y*width+x)*4);
 }
 return {width,height,data};
}
