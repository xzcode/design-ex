<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount } from 'vue';
import { useI18n } from 'vue-i18n';
import { X, Plus, Trash2, ChevronUp, ChevronDown, Download, Play, Pause, Image, Grid2X2 } from '@lucide/vue';
import { emptyGame, newId, uniqueGameName, validateGameSettings, topLevelSelection, type DesignDocument, type GameSettings, type GameSprite, type GameAnimation, type Bounds, type PixelTile } from '@design-ex/document-model';
import type { AtlasResult, SpritePixels } from '../../../packages/file-format/src/game-atlas';
import { nineSlicePreview, spritePng } from './game-workflow';
const props=defineProps<{doc:DesignDocument;selection:string[];busy:boolean;canUndo:boolean;canRedo:boolean;exportError:string;bounds:(s:GameSprite)=>Bounds;render:(s:GameSprite)=>SpritePixels;atlas:()=>AtlasResult}>();
const emit=defineEmits<{close:[];change:[settings:GameSettings];export:[];undo:[];redo:[];preset:[kind:'button'|'health'|'inventory'] }>();
const {t}=useI18n();
const game=computed(()=>props.doc.game??emptyGame()),selected=ref(''),clip=ref(''),search=ref(''),error=ref(''),rows=ref(2),columns=ref(4);
const active=computed(()=>game.value.sprites.find(s=>s.id===selected.value)),animation=computed(()=>game.value.animations.find(a=>a.id===clip.value));
const filtered=computed(()=>game.value.sprites.filter(s=>(s.name+' '+s.category+' '+props.doc.nodes[s.nodeId]?.name).toLowerCase().includes(search.value.toLowerCase())));
const dimensions=ref<{width:number;height:number}>(),url=ref(''),previewKind=ref<'sprite'|'atlas'|'slice'|'animation'>('sprite'),stats=ref<{width:number;height:number;used:number;duplicates:number;warnings:string[]}>(),playing=ref(false),frameIndex=ref(0),previewW=ref(240),previewH=ref(120);
let timer:ReturnType<typeof setInterval>|undefined,urls:string[]=[];
function cleanup(){if(timer!==undefined)clearInterval(timer);timer=undefined;playing.value=false;for(const u of urls)URL.revokeObjectURL(u);urls=[];url.value='';stats.value=undefined;dimensions.value=undefined;}
function pngUrl(p:PixelTile){const u=URL.createObjectURL(new Blob([new Uint8Array(spritePng(p))],{type:'image/png'}));urls.push(u);return u;}
function act(fn:()=>void){error.value='';try{fn();}catch(e){cleanup();error.value=e instanceof Error?e.message:String(e);}}
function change(fn:(g:GameSettings)=>void){act(()=>{const next=structuredClone(game.value);fn(next);validateGameSettings(next,props.doc);emit('change',next);});}
function updateSprite(p:Partial<GameSprite>){if(active.value)change(g=>{const i=g.sprites.findIndex(s=>s.id===selected.value);g.sprites[i]={...g.sprites[i],...p};});}
function inputNumber(e:Event){return (e.target as HTMLInputElement).valueAsNumber;}
function inputString(e:Event){return (e.target as HTMLInputElement).value;}
function inputChecked(e:Event){return (e.target as HTMLInputElement).checked;}
function selectSprite(s:GameSprite){cleanup();selected.value=s.id;previewKind.value='sprite';}
function addSources(grid=false){
 act(()=>{
  const ids=topLevelSelection(props.doc,props.selection);if(!ids.length)throw Error(t('gameChooseSource'));
  const next=structuredClone(game.value),names=()=>next.sprites.map(s=>s.name);
  let last='';
  for(const id of ids){
   const node=props.doc.nodes[id],base:GameSprite={id:newId(),nodeId:id,name:uniqueGameName(node.name,names()),category:''};
   if(grid){
    const b=props.bounds(base),r=rows.value,c=columns.value;
    if(!Number.isInteger(r)||!Number.isInteger(c)||r<1||c<1||r*c>512||b.width%c||b.height%r)throw Error(t('gameGridInvalid'));
    const w=b.width/c,h=b.height/r;
    for(let y=0;y<r;y++)for(let x=0;x<c;x++){
     const s:GameSprite={...base,id:newId(),name:uniqueGameName(base.name+'_'+String(y*c+x+1).padStart(2,'0'),names()),region:{x:x*w,y:y*h,width:w,height:h}};next.sprites.push(s);last=s.id;
    }
   }else{next.sprites.push(base);last=base.id;}
  }
  validateGameSettings(next,props.doc);emit('change',next);selected.value=last;
 });
}
function removeSprite(id:string){change(g=>{g.sprites=g.sprites.filter(s=>s.id!==id);g.animations=g.animations.map(a=>({...a,frames:a.frames.filter(f=>f!==id)})).filter(a=>a.frames.length);});}
function toggleRegion(enabled:boolean){
 act(()=>{if(!active.value)return;const s=active.value,b=props.bounds({...s,region:undefined});updateSprite({region:enabled?{x:0,y:0,width:b.width,height:b.height}:undefined});});
}
function setRegion(key:'x'|'y'|'width'|'height',value:number){if(active.value?.region)updateSprite({region:{...active.value.region,[key]:value}});}
function toggleSlice(enabled:boolean){if(active.value)updateSprite({nineSlice:enabled?{left:0,top:0,right:0,bottom:0}:undefined});}
function setSlice(key:'left'|'top'|'right'|'bottom',value:number){if(active.value?.nineSlice)updateSprite({nineSlice:{...active.value.nineSlice,[key]:value}});}
function updateAtlas(p:Partial<GameSettings['atlas']>){change(g=>{g.atlas={...g.atlas,...p};});}
function toggleScale(scale:1|2|3,on:boolean){const scales=on?[...game.value.atlas.scales,scale].sort((a,b)=>a-b):game.value.atlas.scales.filter(s=>s!==scale);updateAtlas({scales});}
function createClip(){
 if(!active.value)return;
 const id=newId(),spriteId=active.value.id;
 change(g=>{g.animations.push({id,name:uniqueGameName('animation',g.animations.map(a=>a.name),'animation'),fps:12,loop:true,frames:[spriteId]});});clip.value=id;
}
function updateClip(p:Partial<GameAnimation>){if(animation.value)change(g=>{const i=g.animations.findIndex(a=>a.id===clip.value);g.animations[i]={...g.animations[i],...p};});}
function moveFrame(i:number,d:number){const a=animation.value;if(!a)return;const f=[...a.frames],j=i+d;if(j<0||j>=f.length)return;[f[i],f[j]]=[f[j],f[i]];updateClip({frames:f});}
function removeFrame(i:number){const a=animation.value;if(!a)return;if(a.frames.length===1){change(g=>{g.animations=g.animations.filter(c=>c.id!==a.id);});return;}updateClip({frames:a.frames.filter((_,j)=>i!==j)});}
function previewSprite(slice=false){act(()=>{cleanup();if(!active.value)return;const b=props.bounds(active.value);if(b.width*b.height>16*1024*1024)throw Error('Sprite preview exceeds 16 megapixels');const p=props.render(active.value).image;previewKind.value=slice?'slice':'sprite';const image=slice&&active.value.nineSlice?nineSlicePreview(p,active.value.nineSlice,previewW.value,previewH.value):p;dimensions.value={width:image.width,height:image.height};url.value=pngUrl(image);});}
const guideLines=computed(()=>{
 const n=active.value?.nineSlice,d=dimensions.value;if(!n||!d||!['sprite','slice'].includes(previewKind.value))return [];
 return [{axis:'x',pos:n.left/d.width*100},{axis:'x',pos:(d.width-n.right)/d.width*100},{axis:'y',pos:n.top/d.height*100},{axis:'y',pos:(d.height-n.bottom)/d.height*100}];
});
function seekFrame(i:number){act(()=>{cleanup();const id=animation.value?.frames[i],sprite=game.value.sprites.find(s=>s.id===id);if(!sprite)return;const b=props.bounds(sprite);if(b.width*b.height>16*1024*1024)throw Error('Frame preview exceeds 16 megapixels');previewKind.value='animation';frameIndex.value=i;url.value=pngUrl(props.render(sprite).image);});}
function previewAtlas(){act(()=>{cleanup();const a=props.atlas();previewKind.value='atlas';stats.value={width:a.image.width,height:a.image.height,used:a.usedPixels/(a.image.width*a.image.height),duplicates:a.duplicates,warnings:a.warnings};url.value=pngUrl(a.image);});}
function play(){
 if(playing.value){cleanup();return;}
 act(()=>{
  cleanup();const a=animation.value;if(!a)return;
  const frames=new Map<string,string>();let pixels=0;
  for(const id of new Set(a.frames)){const s=game.value.sprites.find(s=>s.id===id)!;const b=props.bounds(s);pixels+=b.width*b.height;if(pixels>16*1024*1024)throw Error('Animation preview exceeds 16 megapixels');frames.set(id,pngUrl(props.render(s).image));}
  previewKind.value='animation';frameIndex.value=0;url.value=frames.get(a.frames[0])!;playing.value=true;
  timer=setInterval(()=>{let i=frameIndex.value+1;if(i>=a.frames.length){if(!a.loop){clearInterval(timer);timer=undefined;playing.value=false;return;}i=0;}frameIndex.value=i;url.value=frames.get(a.frames[i])!;},1000/a.fps);
 });
}
watch(()=>props.doc,()=>{cleanup();if(!active.value)selected.value=game.value.sprites[0]?.id??'';if(!animation.value)clip.value=game.value.animations[0]?.id??'';},{immediate:true});
watch(clip,()=>cleanup());
onBeforeUnmount(cleanup);
</script>
<template>
 <div class="modal-backdrop" @click.self="!busy&&emit('close')">
  <section class="modal game-dialog" role="dialog" aria-modal="true" :aria-label="t('gameAssets')" data-testid="game-dialog">
   <header class="game-header"><div><h2>{{t('gameAssets')}}</h2><p class="hint">{{t('gameHint')}}</p></div><button class="subtle-button" :disabled="!canUndo||busy" data-testid="game-undo" @click="emit('undo')">{{t('undo')}}</button><button class="subtle-button" :disabled="!canRedo||busy" data-testid="game-redo" @click="emit('redo')">{{t('redo')}}</button><button class="icon-button" :disabled="busy" data-testid="game-close" :aria-label="t('close')" @click="emit('close')"><X :size="18"/></button></header>
   <div v-if="error||exportError" class="game-error" role="alert" data-testid="game-error">{{error||exportError}}</div>
   <div class="game-grid">
    <aside class="game-pane">
     <h3>{{t('gameSprites')}} <small>{{game.sprites.length}}</small></h3>
     <button class="primary-button full-width" data-testid="game-add-selection" :disabled="busy||!selection.length" @click="addSources()"><Plus :size="14"/>{{t('gameAddSelection')}}</button>
     <div class="game-two"><label>{{t('gameRows')}}<input type="number" min="1" max="512" v-model.number="rows" data-testid="game-rows"/></label><label>{{t('gameColumns')}}<input type="number" min="1" max="512" v-model.number="columns" data-testid="game-columns"/></label></div>
     <button class="subtle-button full-width" :disabled="busy||!selection.length" data-testid="game-slice-grid" @click="addSources(true)"><Grid2X2 :size="14"/>{{t('gameSliceGrid')}}</button>
     <input v-model="search" :placeholder="t('search')" :aria-label="t('search')" data-testid="game-search"/>
     <div v-for="s in filtered" :key="s.id" class="sprite-row" :class="{active:s.id===selected}" data-testid="game-sprite-row">
      <button class="sprite-name" :aria-pressed="s.id===selected" @click="selectSprite(s)"><strong>{{s.name}}</strong><small>{{doc.nodes[s.nodeId]?.name}} · {{s.region?s.region.width+' × '+s.region.height:t('gameWholeSource')}}</small></button>
      <button class="icon-button" :disabled="busy" :aria-label="t('delete')" data-testid="game-remove-sprite" @click="removeSprite(s.id)"><Trash2 :size="14"/></button>
     </div>
     <p v-if="!game.sprites.length" class="hint">{{t('gameChooseSource')}}</p>
     <h3>{{t('gamePresets')}}</h3>
     <button v-for="kind in (['button','health','inventory'] as const)" :key="kind" class="subtle-button full-width" :data-testid="'game-preset-'+kind" :disabled="busy" @click="emit('preset',kind)">{{t('gamePreset_'+kind)}}</button>
    </aside>
    <div class="game-pane game-center">
     <h3>{{t('gamePreview')}}</h3>
     <div class="game-preview-actions"><button class="subtle-button" :disabled="!active||busy" data-testid="game-preview-sprite" @click="previewSprite()">{{t('gameSprites')}}</button><button class="subtle-button" :disabled="!game.sprites.length||busy" data-testid="game-preview-atlas" @click="previewAtlas()">{{t('gameAtlas')}}</button><button class="subtle-button" :disabled="!active?.nineSlice||busy" data-testid="game-preview-nine" @click="previewSprite(true)">{{t('gameNineSlice')}}</button></div>
     <div class="game-preview" data-testid="game-preview"><div v-if="url" class="game-image-wrap"><img :src="url" :alt="t('gamePreview')" data-testid="game-preview-image"/><div v-for="(line,i) in guideLines" :key="i" class="game-guide" :class="line.axis" :style="line.axis==='x'?{left:line.pos+'%'}:{top:line.pos+'%'}" data-testid="game-nine-guide"/></div><div v-else class="hint"><Image :size="30"/>{{t('gamePreviewHint')}}</div></div>
     <div v-if="stats" class="game-stats" data-testid="game-atlas-stats">1× · {{stats.width}} × {{stats.height}} · {{(stats.used*100).toFixed(1)}}% {{t('gameUtilization')}} · {{stats.duplicates}} {{t('gameDuplicates')}}<p v-for="w in stats.warnings" :key="w" class="hint">{{w}}</p></div>
     <template v-if="active?.nineSlice"><div class="game-two"><label>{{t('width')}}<input v-model.number="previewW" type="number" min="1" max="2048" data-testid="game-preview-width"/></label><label>{{t('height')}}<input v-model.number="previewH" type="number" min="1" max="2048" data-testid="game-preview-height"/></label></div></template>
     <h3>{{t('gameAnimations')}}</h3>
     <div class="game-line"><select v-model="clip" :aria-label="t('gameAnimations')" data-testid="game-animation-select"><option value="">—</option><option v-for="a in game.animations" :value="a.id" :key="a.id">{{a.name}}</option></select><button class="icon-button" :disabled="!active||busy" :title="t('new')" data-testid="game-new-animation" @click="createClip"><Plus :size="17"/></button><button class="icon-button" :disabled="!animation||busy" :title="t('delete')" @click="change(g=>{g.animations=g.animations.filter(a=>a.id!==clip)})"><Trash2 :size="15"/></button></div>
     <template v-if="animation">
      <div class="game-two"><label>{{t('rename')}}<input :value="animation.name" data-testid="game-animation-name" @change="updateClip({name:inputString($event)})"/></label><label>FPS<input type="number" min="1" max="120" :value="animation.fps" data-testid="game-animation-fps" @change="updateClip({fps:inputNumber($event)})"/></label></div>
      <div class="game-line"><label class="game-check"><input type="checkbox" :checked="animation.loop" @change="updateClip({loop:inputChecked($event)})"/>{{t('gameLoop')}}</label><button class="subtle-button" :disabled="!active" data-testid="game-add-frame" @click="updateClip({frames:[...animation.frames,active!.id]})"><Plus :size="13"/>{{t('gameAddFrame')}}</button><button class="subtle-button" data-testid="game-play" @click="play"><component :is="playing?Pause:Play" :size="14"/>{{t(playing?'gamePause':'gamePlay')}}</button></div>
      <div v-for="(id,i) in animation.frames" :key="i" class="game-frame" :class="{active:previewKind==='animation'&&frameIndex===i}" data-testid="game-frame-row"><button class="game-frame-label" @click="seekFrame(i)" :aria-label="t('gamePreview')+' '+(i+1)">{{i+1}}. {{game.sprites.find(s=>s.id===id)?.name}}</button><button class="icon-button" :disabled="i===0" @click="moveFrame(i,-1)" :aria-label="t('up')"><ChevronUp :size="14"/></button><button class="icon-button" :disabled="i===animation.frames.length-1" @click="moveFrame(i,1)" :aria-label="t('down')"><ChevronDown :size="14"/></button><button class="icon-button" @click="removeFrame(i)" :aria-label="t('delete')"><Trash2 :size="14"/></button></div>
     </template>
    </div>
    <aside class="game-pane">
     <template v-if="active">
      <h3>{{t('gameSpriteProperties')}}</h3>
      <label>{{t('rename')}}<input :value="active.name" data-testid="game-sprite-name" maxlength="96" title="A–Z, 0–9, _, -, ." @change="updateSprite({name:inputString($event)})"/></label>
      <label>{{t('gameCategory')}}<input :value="active.category" maxlength="96" @change="updateSprite({category:inputString($event)})"/></label>
      <label class="game-check"><input type="checkbox" :checked="!!active.region" data-testid="game-region-enabled" @change="toggleRegion(inputChecked($event))"/>{{t('gameRegion')}}</label>
      <div v-if="active.region" class="game-two"><label v-for="k in (['x','y','width','height'] as const)" :key="k">{{k==='x'||k==='y'?k.toUpperCase():t(k)}}<input type="number" :min="k==='x'||k==='y'?0:1" max="16384" :value="active.region[k]" :data-testid="'game-region-'+k" @change="setRegion(k,inputNumber($event))"/></label></div>
      <label class="game-check"><input type="checkbox" :checked="!!active.nineSlice" data-testid="game-nine-enabled" @change="toggleSlice(inputChecked($event))"/>{{t('gameNineSlice')}}</label>
      <div v-if="active.nineSlice" class="game-two"><label v-for="k in (['left','top','right','bottom'] as const)" :key="k">{{t('gameSide_'+k)}}<input type="number" min="0" max="16383" :value="active.nineSlice[k]" :data-testid="'game-nine-'+k" @change="setSlice(k,inputNumber($event))"/></label></div>
     </template>
     <h3>{{t('gameAtlas')}}</h3>
     <label>{{t('gameEngine')}}<select :value="game.atlas.target" data-testid="game-engine" @change="updateAtlas({target:inputString($event) as GameSettings['atlas']['target']})"><option value="phaser">Phaser</option><option value="godot">Godot 4</option><option value="unity">Unity</option><option value="cocos">Cocos Creator</option><option value="unreal">Unreal Paper2D</option><option value="generic">{{t('gameGeneric')}}</option></select></label>
     <label>{{t('gameMaxSize')}}<select :value="game.atlas.maxSize" data-testid="game-max-size" @change="updateAtlas({maxSize:Number(inputString($event)) as GameSettings['atlas']['maxSize']})"><option v-for="n in [512,1024,2048,4096]" :key="n" :value="n">{{n}} × {{n}}</option></select></label>
     <div class="game-two"><label>{{t('gameGap')}}<input type="number" min="0" max="32" :value="game.atlas.gap" @change="updateAtlas({gap:inputNumber($event)})"/></label><label>{{t('gameExtrude')}}<input type="number" min="0" max="8" :value="game.atlas.extrude" @change="updateAtlas({extrude:inputNumber($event)})"/></label></div>
     <label class="game-check"><input type="checkbox" :checked="game.atlas.trim" data-testid="game-trim" :disabled="['godot','unity','cocos','unreal'].includes(game.atlas.target)" @change="updateAtlas({trim:inputChecked($event)})"/>{{t('gameTrim')}}</label>
     <label class="game-check"><input type="checkbox" :checked="game.atlas.rotate" :disabled="game.atlas.target!=='generic'" data-testid="game-rotate" @change="updateAtlas({rotate:inputChecked($event)})"/>{{t('gameRotate')}}</label>
     <label class="game-check"><input type="checkbox" :checked="game.atlas.deduplicate" @change="updateAtlas({deduplicate:inputChecked($event)})"/>{{t('gameDeduplicate')}}</label>
     <label class="game-check"><input type="checkbox" :checked="game.atlas.loose" data-testid="game-loose" @change="updateAtlas({loose:inputChecked($event)})"/>{{t('gameLoose')}}</label>
     <div class="game-line"><label v-for="n in ([1,2,3] as const)" :key="n" class="game-check"><input type="checkbox" :checked="game.atlas.scales.includes(n)" :data-testid="'game-scale-'+n" @change="toggleScale(n,inputChecked($event))"/>{{n}}×</label></div>
     <p class="hint">{{t('gameExportHint')}}</p>
     <button class="primary-button full-width" :disabled="busy||!game.sprites.length" data-testid="game-export" @click="emit('export')"><Download :size="15"/>{{t('gameExportZip')}}</button>
    </aside>
   </div>
  </section>
 </div>
</template>
<style scoped>
.game-dialog{width:min(1120px,96vw);max-width:96vw;max-height:90vh;display:flex;flex-direction:column;padding:0;gap:0;overflow:hidden}.game-header{padding:12px 16px;border-bottom:1px solid var(--border);display:flex;gap:8px;align-items:center}.game-header>div{flex:1;min-width:0}.game-header h2,.game-header p{margin:0}.game-header p{margin-top:4px}.game-grid{display:grid;grid-template-columns:minmax(190px,1fr) minmax(260px,1.65fr) minmax(200px,1fr);min-height:0;overflow:auto;flex:1}.game-pane{display:flex;flex-direction:column;gap:8px;padding:13px;min-width:0;max-height:76vh;overflow:auto;border-right:1px solid var(--border)}.game-pane:last-child{border-right:0}.game-pane h3{font-size:12px;margin:6px 0 2px;font-weight:650}.game-pane h3 small{color:var(--muted)}.game-pane label{display:flex;flex-direction:column;gap:4px;font-size:11px;min-width:0}.game-pane input:not([type=checkbox]),.game-pane select{width:100%;min-width:0;padding:6px}.game-two{display:grid;grid-template-columns:1fr 1fr;gap:8px}.game-line,.game-preview-actions{display:flex;align-items:center;gap:5px;flex-wrap:wrap}.game-line select{flex:1}.game-pane .game-check{display:flex;flex-direction:row;align-items:center;gap:6px}.game-check input{margin:0}.sprite-row,.game-frame{display:flex;align-items:center;gap:4px;padding:5px 6px;border:1px solid var(--border);border-radius:6px}.sprite-row.active,.game-frame.active{border-color:var(--accent);background:var(--hover)}.sprite-name{display:flex;flex-direction:column;align-items:flex-start;gap:3px;flex:1;min-width:0;overflow:hidden}.sprite-name strong,.sprite-name small,.game-frame span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}.sprite-name small{color:var(--muted);font-size:10px}.game-frame span{flex:1;font-size:11px}.game-preview{min-height:175px;height:230px;flex-shrink:0;display:flex;align-items:center;justify-content:center;border:1px solid var(--border);border-radius:6px;overflow:hidden;background-color:var(--panel);background-image:conic-gradient(var(--hover) 25%,transparent 0 50%,var(--hover) 0 75%,transparent 0);background-size:16px 16px}.game-preview img{object-fit:contain;max-width:100%;max-height:100%;image-rendering:pixelated}.game-preview .hint{display:flex;flex-direction:column;align-items:center;gap:8px}.game-stats,.game-error{font-size:11px;overflow-wrap:anywhere}.game-error{padding:8px 12px;color:#e36f6f}.game-dialog button{white-space:normal}.game-pane .icon-button{flex-shrink:0}
.game-image-wrap{position:relative;display:flex;align-items:center;justify-content:center;max-width:100%;max-height:100%;line-height:0}.game-image-wrap img{display:block;max-height:228px;max-width:100%;height:auto;width:auto}.game-guide{position:absolute;pointer-events:none;border-color:#00b8d9;border-style:dashed}.game-guide.x{top:0;bottom:0;border-width:0 0 0 1px}.game-guide.y{left:0;right:0;border-width:1px 0 0 0}.game-frame-label{flex:1;min-width:0;justify-content:flex-start;overflow:hidden;text-overflow:ellipsis;white-space:nowrap!important;font-size:11px}</style>
