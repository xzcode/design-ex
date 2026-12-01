import type { DesignDocument } from './types';

export interface SpriteRegion {x:number;y:number;width:number;height:number}
export interface SliceInsets {left:number;top:number;right:number;bottom:number}
export interface GameSprite {id:string;nodeId:string;name:string;category:string;region?:SpriteRegion;nineSlice?:SliceInsets}
export interface GameAnimation {id:string;name:string;fps:number;loop:boolean;frames:string[]}
export interface GameSettings {
 sprites:GameSprite[];animations:GameAnimation[];
 atlas:{maxSize:512|1024|2048|4096;gap:number;extrude:number;trim:boolean;rotate:boolean;deduplicate:boolean;scales:(1|2|3)[];loose:boolean;target:'generic'|'phaser'|'godot'|'unity'|'cocos'|'unreal'};
}
export const MAX_GAME_SPRITES=512,MAX_GAME_ANIMATIONS=128,MAX_GAME_FRAMES=4096;
export const emptyGame=():GameSettings=>({sprites:[],animations:[],atlas:{maxSize:2048,gap:2,extrude:1,trim:true,rotate:false,deduplicate:true,scales:[1],loose:false,target:'phaser'}});
export function safeGameName(v:unknown):v is string {
 return typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/.test(v)&&!/[.]$/.test(v)&&!['constructor','prototype','__proto__'].includes(v.toLowerCase())&&!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(v);
}
export function uniqueGameName(value:string,names:Iterable<string>,fallback='sprite'):string{
 let base=value.normalize('NFKD').replace(/[^a-zA-Z0-9_.-]+/g,'_').replace(/^[^a-zA-Z0-9]+|[.]+$/g,'').slice(0,80).replace(/[.]+$/g,'');
 if(!safeGameName(base))base=fallback;
 const taken=new Set([...names].map(n=>n.toLowerCase()));let name=base,i=2;
 while(taken.has(name.toLowerCase()))name=base+'_'+i++;
 return name;
}
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
function ensure(ok:unknown,message='Invalid game asset metadata'):asserts ok{if(!ok)throw Error(message);}
const integer=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const id=(v:unknown)=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const fields=(v:unknown,required:string[],optional:string[]=[]):v is Record<string,unknown>=>record(v)&&required.every(k=>Object.hasOwn(v,k))&&Object.keys(v).every(k=>required.includes(k)||optional.includes(k));
export function validateGameSettings(input:unknown,doc:DesignDocument):asserts input is GameSettings{
 ensure(fields(input,['sprites','animations','atlas']));const g=input as unknown as GameSettings;
 ensure(Array.isArray(g.sprites)&&g.sprites.length<=MAX_GAME_SPRITES&&Array.isArray(g.animations)&&g.animations.length<=MAX_GAME_ANIMATIONS,'Game resource budget exceeded');
 const ids=new Set<string>(),names=new Set<string>();
 for(const s of g.sprites){
  ensure(fields(s,['id','nodeId','name','category'],['region','nineSlice']));
  ensure(id(s.id)&&!ids.has(s.id)&&safeGameName(s.name)&&!names.has(s.name.toLowerCase()));
  ensure(id(s.nodeId)&&Object.hasOwn(doc.nodes,s.nodeId)&&doc.nodes[s.nodeId].type!=='page','Sprite source is missing');
  ensure(typeof s.category==='string'&&s.category.length<=96&&!/[\u0000-\u001f]/.test(s.category));
  ids.add(s.id);names.add(s.name.toLowerCase());
  if(s.region!==undefined){const r=s.region;ensure(fields(r,['x','y','width','height'])&&integer(r.x,0,16383)&&integer(r.y,0,16383)&&integer(r.width,1,16384)&&integer(r.height,1,16384)&&r.x+r.width<=16384&&r.y+r.height<=16384&&r.width*r.height<=64*1024*1024,'Invalid sprite region');}
  if(s.nineSlice!==undefined){const n=s.nineSlice;ensure(fields(n,['left','top','right','bottom'])&&Object.values(n).every(v=>integer(v,0,16383)),'Invalid nine-slice insets');if(s.region)ensure(n.left+n.right<s.region.width&&n.top+n.bottom<s.region.height,'Nine-slice has no center');}
 }
 const clipIds=new Set<string>(),clipNames=new Set<string>();let frameCount=0;
 for(const a of g.animations){
  ensure(fields(a,['id','name','fps','loop','frames'])&&id(a.id)&&!clipIds.has(a.id)&&safeGameName(a.name)&&!clipNames.has(a.name.toLowerCase())&&integer(a.fps,1,120)&&typeof a.loop==='boolean'&&Array.isArray(a.frames)&&a.frames.length>0&&a.frames.every(f=>ids.has(f)),'Invalid animation');
  frameCount+=a.frames.length;ensure(frameCount<=MAX_GAME_FRAMES,'Animation frame budget exceeded');clipIds.add(a.id);clipNames.add(a.name.toLowerCase());
 }
 const a=g.atlas;
 ensure(fields(a,['maxSize','gap','extrude','trim','rotate','deduplicate','scales','loose','target'])&&[512,1024,2048,4096].includes(a.maxSize)&&integer(a.gap,0,32)&&integer(a.extrude,0,8)&&typeof a.trim==='boolean'&&typeof a.rotate==='boolean'&&typeof a.deduplicate==='boolean'&&typeof a.loose==='boolean'&&['generic','phaser','godot','unity','cocos','unreal'].includes(a.target)&&Array.isArray(a.scales)&&a.scales.length>0&&a.scales.length<=3&&a.scales.every(v=>[1,2,3].includes(v))&&new Set(a.scales).size===a.scales.length,'Invalid atlas settings');
}
export function freezeGameSettings(g:GameSettings):void{
 for(const s of g.sprites){if(s.region)Object.freeze(s.region);if(s.nineSlice)Object.freeze(s.nineSlice);Object.freeze(s);}
 for(const a of g.animations){Object.freeze(a.frames);Object.freeze(a);}
 Object.freeze(g.sprites);Object.freeze(g.animations);Object.freeze(g.atlas.scales);Object.freeze(g.atlas);Object.freeze(g);
}
/** Source deletion removes its sprite definitions and orphan frames atomically. */
export function pruneGameSettings(doc:DesignDocument):DesignDocument{
 const g=doc.game;if(!g)return doc;
 const sprites=g.sprites.filter(s=>Object.hasOwn(doc.nodes,s.nodeId)&&doc.nodes[s.nodeId].type!=='page');
 if(sprites.length===g.sprites.length)return doc;
 const ids=new Set(sprites.map(s=>s.id)),animations=g.animations.map(a=>({...a,frames:a.frames.filter(f=>ids.has(f))})).filter(a=>a.frames.length);
 return {...doc,game:{...g,sprites,animations}};
}
