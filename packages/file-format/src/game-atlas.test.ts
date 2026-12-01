import {describe,it,expect} from 'vitest';
import {buildAtlas,phaserAtlas,phaserAnimations,unityMetadata,cocosPlist,paper2dAtlas,gameBundle,type SpritePixels} from './game-atlas';
import {createDocument,createNode,emptyGame,type GameSprite,type PixelTile} from '@design-ex/document-model';
import {strFromU8,unzipSync} from 'fflate';
const sprite=(name:string,w:number,h:number,color:number[],border=0):SpritePixels=>{
 const s:GameSprite={id:'id-'+name,nodeId:'n',name,category:'actors'};
 const data=new Uint8Array(w*h*4);for(let y=border;y<h-border;y++)for(let x=border;x<w-border;x++)data.set(color,(y*w+x)*4);
 return {sprite:s,image:{width:w,height:h,data}};
};
const pixel=(p:PixelTile,x:number,y:number)=>[...p.data.subarray((y*p.width+x)*4,(y*p.width+x)*4+4)];
describe('M11 texture atlas',()=>{
 it('packs trim offsets, extrusion and transparent gap; deduplicates equal pixels without losing source size',()=>{
  const a=sprite('hero',12,10,[10,20,30,255],2),b=sprite('hero2',12,10,[10,20,30,255],2),c=sprite('button',9,7,[90,80,70,200],1);
  c.sprite.nineSlice={left:2,top:2,right:2,bottom:2};
  const settings=emptyGame().atlas,result=buildAtlas([a,b,c],settings),[f,g,n]=result.frames;
  expect(f.spriteSourceSize).toEqual({x:2,y:2,w:8,h:6});expect(f.sourceSize).toEqual({w:12,h:10});expect(f.trimmed).toBe(true);
  expect(g.duplicateOf).toBe('hero');expect(g.frame).toEqual(f.frame);expect(result.duplicates).toBe(1);
  expect(n.trimmed).toBe(false);expect(n.nineSlice).toEqual(c.sprite.nineSlice);
  expect(pixel(result.image,f.frame.x,f.frame.y)).toEqual([10,20,30,255]);expect(pixel(result.image,f.frame.x-1,f.frame.y)).toEqual([10,20,30,255]);expect(pixel(result.image,f.frame.x-2,f.frame.y)).toEqual([0,0,0,0]);
  expect(pixel(result.image,n.frame.x,n.frame.y)).toEqual([0,0,0,0]);
  expect(buildAtlas([a,b,c],settings)).toEqual(result);
 });
 it('rotates generic sprites clockwise, keeps nine-slice full, and rejects overflow',()=>{
  const a=sprite('wide',40,10,[1,2,3,255]);a.image.data.set([254,12,14,255],0);
  const opts={...emptyGame().atlas,target:'generic' as const,rotate:true,gap:0,extrude:0,trim:false};
  const r=buildAtlas([a],opts),f=r.frames[0];expect(f.rotated).toBe(true);expect(f.frame.w).toBe(10);expect(f.frame.h).toBe(40);
  expect(pixel(r.image,f.frame.x+9,f.frame.y)).toEqual([254,12,14,255]);
  const large=sprite('too_big',520,4,[1,2,3,255]);expect(()=>buildAtlas([large],{...opts,maxSize:512})).toThrow(/fit/);
  a.sprite.nineSlice={left:2,right:2,top:1,bottom:1};expect(buildAtlas([a],opts).frames[0].rotated).toBe(false);
  expect(()=>buildAtlas([a,{...a,sprite:{...a.sprite,name:'WIDE'}}],opts)).toThrow(/duplicate/);
  expect(()=>buildAtlas([{...a,sprite:{...a.sprite,name:'../escape'}}],opts)).toThrow(/name/);
 });
 it('checks every unique packed rectangle and round trips source pixels in a diverse atlas',()=>{
  const inputs=Array.from({length:60},(_,i)=>sprite('s'+i,5+(i*17)%44,6+(i*23)%37,[i,75,180,255]));
  const r=buildAtlas(inputs,{...emptyGame().atlas,target:'generic',rotate:true,deduplicate:false},1);
  for(const [i,a] of r.frames.entries()){
   const p=inputs[i].image,f=a.frame;expect(f.x+f.w).toBeLessThanOrEqual(r.image.width);expect(f.y+f.h).toBeLessThanOrEqual(r.image.height);
   expect(pixel(r.image,f.x,f.y)).toEqual(pixel(p,0,0));
   for(const b of r.frames.slice(i+1)){const x=b.frame;expect(f.x+f.w<=x.x||x.x+x.w<=f.x||f.y+f.h<=x.y||x.y+x.h<=f.y).toBe(true);}
  }
 });
 it('writes per-scale PNGs and real engine metadata, never conflating Unity/Phaser coordinates',()=>{
  const doc=createDocument(),p=doc.nodes[doc.pageIds[0]],n=createNode('rectangle',{id:'n',parentId:p.id,width:10,height:8});p.children=[n.id];doc.nodes[n.id]=n;
  const input=sprite('button',10,8,[200,50,30,255]);input.sprite.nineSlice={left:1,right:2,top:2,bottom:1};
  const g=doc.game=emptyGame();g.sprites=[input.sprite];g.animations=[{id:'a',name:'idle',fps:8,loop:true,frames:[input.sprite.id,input.sprite.id]}];g.atlas.loose=true;
  for(const target of ['phaser','godot','unity','cocos','unreal','generic'] as const){
   g.atlas.target=target;
   const r=buildAtlas([input],g.atlas),files=unzipSync(gameBundle(doc,[{result:r,inputs:[input]}])),manifest=JSON.parse(strFromU8(files['1x/manifest.json']));
   expect(files['1x/atlas.png'].subarray(0,8)).toEqual(Uint8Array.of(137,80,78,71,13,10,26,10));expect(files['1x/sprites/button.png']).toBeDefined();
   expect(manifest.animations[0].frames).toEqual(['button','button']);
   if(target==='phaser'){expect(JSON.parse(strFromU8(files['1x/atlas.json']))).toEqual(phaserAtlas(r));expect(phaserAnimations(g,'design-ex-1x').anims[0].frames[0]).toEqual({key:'design-ex-1x',frame:'button'});}
   if(target==='godot'){expect(strFromU8(files['1x/textures/button.tres'])).toContain('res://design-ex-assets/1x/atlas.png');expect(strFromU8(files['1x/animations.tres'])).toContain('type="SpriteFrames"');}
   if(target==='unity'){const m=unityMetadata(r).sprites[0];expect(m.y).toBe(r.image.height-r.frames[0].frame.y-r.frames[0].frame.h);expect(m.bottom).toBe(1);expect(strFromU8(files['1x/DesignExSprites.cs'])).toContain('Sprite.Create');}
   if(target==='cocos'){expect(strFromU8(files['1x/atlas.plist'])).toEqual(cocosPlist(r));expect(cocosPlist(r)).toContain('<key>button.png</key>');}
   if(target==='unreal'){expect(JSON.parse(strFromU8(files['1x/atlas.paper2dsprites']))).toEqual(paper2dAtlas(r));}
  }
 });
});
