<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { useI18n } from 'vue-i18n';
import { Editor } from '@design-ex/editor-core';
import { initRenderer, type Renderer } from '@design-ex/render-engine';
import { applyMatrix, invert, multiply, worldMatrix, nodeBounds, documentBounds, localBounds, boundsFromPoints, topLevelSelection, boxSelect, hitTest, effectiveState, identity } from '@design-ex/document-model';
import type { Point, Matrix, SceneNode, Bounds, NodeKind } from '@design-ex/document-model';
export type Tool='select'|'frame'|'rectangle'|'ellipse'|'path'|'text'|'hand';
const props=defineProps<{editor:Editor;revision:number;tool:Tool;theme:string;backend:'auto'|'gpu'|'cpu';busy:boolean}>();
const emit=defineEmits<{tool:[Tool];zoom:[number];status:[Record<string,unknown>];drop:[File[]]}>();
const {t}=useI18n();
const wrapper=ref<HTMLElement>();const canvas=ref<HTMLCanvasElement>();
const viewport=reactive({x:80,y:80,zoom:1});const size=reactive({width:1,height:1});
const loading=ref(true),failure=ref(''),space=ref(false);const marquee=ref<Bounds|null>(null);
let renderer:Renderer|undefined,resizeObserver:ResizeObserver,animation=0,initGeneration=0,disposed=false;
let renderGeneration=0,lastDrawnGeneration=-1;
interface Drag {kind:'pan'|'move'|'draw'|'marquee'|'resize'|'rotate';start:Point;last:Point;initial:Point;nodes:SceneNode[];id?:string;corner?:number;inverse?:Matrix;center?:Point;angle?:number;selection?:string[];frameHit?:string;bounds?:Bounds;pointerId:number}
let drag:Drag|null=null;
const gridColors:Record<string,string>={black:'#2f333b',gray:'#414652',white:'#bbc2cf',soft:'#b2aea3'};
const colors:Record<string,string>={black:'#111214',gray:'#202226',white:'#e7e9ed',soft:'#dedbd4'};
const doc=computed(()=>{props.revision;return props.editor.document;});
const selected=computed(()=>{props.revision;return topLevelSelection(doc.value,props.editor.selection).filter(id=>effectiveState(doc.value,id).visible);});
function screen(p:Point):Point{return {x:p.x*viewport.zoom+viewport.x,y:p.y*viewport.zoom+viewport.y};}
function world(p:Point):Point{return {x:(p.x-viewport.x)/viewport.zoom,y:(p.y-viewport.y)/viewport.zoom};}
function eventPoint(e:PointerEvent|WheelEvent):Point{const b=wrapper.value!.getBoundingClientRect();return {x:e.clientX-b.left,y:e.clientY-b.top};}
const outlines=computed(()=>selected.value.map(id=>{
 const n=doc.value.nodes[id],m=worldMatrix(doc.value,id);
 const bounds=localBounds(doc.value,id),b=bounds;
 const points=[{x:b.x,y:b.y},{x:b.x+b.width,y:b.y},{x:b.x+b.width,y:b.y+b.height},{x:b.x,y:b.y+b.height}].map(p=>applyMatrix(m,p));
 return {id,node:n,bounds,points:points.map(screen)};
}));
const single=computed(()=>outlines.value.length===1?outlines.value[0]:null);
const rotatePoint=computed(()=>{if(!single.value)return null;const p=single.value.points;const x=(p[0].x+p[1].x)/2,y=(p[0].y+p[1].y)/2,dx=p[1].x-p[0].x,dy=p[1].y-p[0].y,l=Math.hypot(dx,dy)||1;return {x:x+dy/l*28,y:y-dx/l*28,base:{x,y}};});
const labels=computed(()=>doc.value.nodes[props.editor.pageId]?.children.map(id=>doc.value.nodes[id]).filter(n=>n.type==='frame'&&n.visible).map(n=>({id:n.id,name:n.name,p:screen(applyMatrix(worldMatrix(doc.value,n.id),{x:0,y:0}))}))??[]);
function renderFrame(){
 animation=0;if(!renderer||disposed)return;
 const activeRenderer=renderer,generation=renderGeneration,settling=generation===lastDrawnGeneration;
 try{
  activeRenderer.render(doc.value,props.editor.assets,viewport,{pageId:props.editor.pageId,background:colors[props.theme],grid:true,gridColor:gridColors[props.theme]});
  lastDrawnGeneration=generation;emit('status',{...activeRenderer.diagnostics,backend:activeRenderer.backend});
  // WebKit can present the previous WebGL buffer when an on-demand draw is the
  // final frame. Submit one matching frame after the latest change. Continuous
  // gestures still coalesce to one draw per animation frame; idle stops here.
  if(!disposed&&renderer===activeRenderer&&activeRenderer.backend==='gpu'&&!settling&&!animation)animation=requestAnimationFrame(renderFrame);
 }catch(e){failure.value=String(e);}
}
function schedule(){if(disposed)return;renderGeneration++;if(!animation)animation=requestAnimationFrame(renderFrame);}
function measure(){if(!wrapper.value)return;const b=wrapper.value.getBoundingClientRect();size.width=b.width;size.height=b.height;renderer?.resize(b.width,b.height,window.devicePixelRatio||1);schedule();}
async function initialize(){
 const gen=++initGeneration;loading.value=true;failure.value='';renderer?.dispose();renderer=undefined;
 try{const next=await initRenderer(canvas.value!,{wasmUrl:'/wasm/canvaskit.wasm',fontUrls:['/fonts/NotoSans-Regular.ttf','/fonts/NotoSansCJKsc-Regular.otf','/fonts/NotoSansArabic-Regular.ttf'],backend:props.backend,onStatus:s=>{if(gen===initGeneration){emit('status',{...s});if(s.state==='ready'&&renderer)schedule();if(s.state==='error')failure.value=s.message||t('renderingError');}}});
 if(disposed||gen!==initGeneration){next.dispose();return;}renderer=next;loading.value=false;measure();schedule();
 }catch(e){if(gen===initGeneration){failure.value=String(e);loading.value=false;}}
}
function zoomTo(value:number,anchor:Point={x:size.width/2,y:size.height/2}){const point=world(anchor);viewport.zoom=Math.max(0.02,Math.min(16,value));viewport.x=anchor.x-point.x*viewport.zoom;viewport.y=anchor.y-point.y*viewport.zoom;emit('zoom',viewport.zoom);schedule();}
function fit(){const b=documentBounds(doc.value,props.editor.pageId);if(b.width===0||b.height===0){viewport.x=80;viewport.y=80;viewport.zoom=1;}else{viewport.zoom=Math.min(1.5,Math.max(0.02,Math.min((size.width-120)/b.width,(size.height-120)/b.height)));viewport.x=(size.width-b.width*viewport.zoom)/2-b.x*viewport.zoom;viewport.y=(size.height-b.height*viewport.zoom)/2-b.y*viewport.zoom;}emit('zoom',viewport.zoom);schedule();}
function chooseParent(p:Point,type:Tool):string{
 if(type==='frame')return props.editor.pageId;
 const hit=hitTest(doc.value,props.editor.pageId,p,0);let n=hit?doc.value.nodes[hit]:undefined;
 while(n){if(n.type==='frame'&&!effectiveState(doc.value,n.id).locked)return n.id;n=n.parentId?doc.value.nodes[n.parentId]:undefined;}return props.editor.pageId;
}
function pointerDown(e:PointerEvent){
 if(props.busy||loading.value||failure.value||e.button===2)return;
 wrapper.value?.focus();e.preventDefault();const p=eventPoint(e),w=world(p),ed=props.editor;
 wrapper.value!.setPointerCapture(e.pointerId);
 if(e.button===1||space.value||props.tool==='hand'){drag={kind:'pan',start:p,last:p,initial:{x:viewport.x,y:viewport.y},nodes:[],pointerId:e.pointerId};return;}
 if(props.tool==='select'){
 let hit=hitTest(doc.value,ed.pageId,w,3/viewport.zoom);
 // Groups select as a unit; the platform modifier permits direct child selection.
 if(hit){let n=doc.value.nodes[hit];while(n?.parentId){if(doc.value.nodes[n.parentId].type==='group'&&!(e.ctrlKey||e.metaKey)){hit=n.parentId;}n=doc.value.nodes[n.parentId];}}
 const frameHit=hit&&doc.value.nodes[hit].type==='frame'&&!ed.selection.includes(hit)?hit:undefined;
 if(frameHit)hit=null;
 if(hit){const current=ed.selection;
  if(e.shiftKey){ed.select(current.includes(hit)?current.filter(id=>id!==hit):[...current,hit]);if(!ed.selection.includes(hit))return;}
  else if(!current.includes(hit))ed.select([hit]);
  const nodes=topLevelSelection(ed.document,ed.selection).map(id=>structuredClone(ed.document.nodes[id]));
  ed.beginTransaction('Move');drag={kind:'move',start:w,last:p,initial:p,nodes,pointerId:e.pointerId};
 }else{const before=e.shiftKey?[...ed.selection]:[];ed.select(before);drag={kind:'marquee',start:p,last:p,initial:w,nodes:[],selection:before,frameHit,pointerId:e.pointerId};marquee.value={x:p.x,y:p.y,width:0,height:0};}
 return;
 }
 const parentId=chooseParent(w,props.tool),inverse=invert(worldMatrix(doc.value,parentId)),local=applyMatrix(inverse,w);
 ed.beginTransaction('Create object');
 const opts:Partial<SceneNode>={parentId,name:t(props.tool),transform:[1,0,0,1,local.x,local.y],width:1,height:1};
 if(props.tool==='text'){Object.assign(opts,{text:t('newText'),width:260,height:64,fontSize:32});}
 if(props.tool==='frame'){Object.assign(opts,{fill:'#ffffff',clip:true});}
 const id=ed.create(props.tool as NodeKind,opts);
 drag={kind:'draw',start:local,last:p,initial:p,nodes:[],id,inverse,pointerId:e.pointerId};
}
function pointerMove(e:PointerEvent){
 if(!drag)return;const p=eventPoint(e),w=world(p),ed=props.editor;drag.last=p;
 if(drag.kind==='pan'){viewport.x=drag.initial.x+p.x-drag.start.x;viewport.y=drag.initial.y+p.y-drag.start.y;schedule();return;}
 if(drag.kind==='marquee'){marquee.value={x:Math.min(p.x,drag.start.x),y:Math.min(p.y,drag.start.y),width:Math.abs(p.x-drag.start.x),height:Math.abs(p.y-drag.start.y)};return;}
 if(drag.kind==='move'){
  let dx=w.x-drag.start.x,dy=w.y-drag.start.y;if(e.shiftKey){if(Math.abs(dx)>Math.abs(dy))dy=0;else dx=0;}
  for(const n of drag.nodes){const inv=n.parentId?invert(worldMatrix(doc.value,n.parentId)):identity();const matrix:Matrix=[...n.transform];matrix[4]+=inv[0]*dx+inv[2]*dy;matrix[5]+=inv[1]*dx+inv[3]*dy;ed.update(n.id,{transform:matrix});}return;
 }
 if(drag.kind==='draw'){
  const n=doc.value.nodes[drag.id!];if(n.type==='text')return;
  const local=applyMatrix(drag.inverse!,w);let dx=local.x-drag.start.x,dy=local.y-drag.start.y;
  if(e.shiftKey){const side=Math.max(Math.abs(dx),Math.abs(dy));dx=Math.sign(dx||1)*side;dy=Math.sign(dy||1)*side;}
  ed.update(n.id,{transform:[1,0,0,1,drag.start.x+Math.min(0,dx),drag.start.y+Math.min(0,dy)],width:Math.max(1,Math.abs(dx)),height:Math.max(1,Math.abs(dy))});return;
 }
 if(drag.kind==='resize'){
  const n=drag.nodes[0],local=applyMatrix(drag.inverse!,w),corner=drag.corner!,b=drag.bounds!;
  const anchor={x:corner===0||corner===3?b.x+b.width:b.x,y:corner===0||corner===1?b.y+b.height:b.y};
  let x=corner===0||corner===3?Math.min(local.x,anchor.x-1):Math.max(local.x,anchor.x+1);
  let y=corner===0||corner===1?Math.min(local.y,anchor.y-1):Math.max(local.y,anchor.y+1);
  if(e.shiftKey){const aspect=Math.max(1,b.width)/Math.max(1,b.height),ww=Math.max(Math.abs(x-anchor.x),Math.abs(y-anchor.y)*aspect);x=anchor.x+Math.sign(x-anchor.x)*ww;y=anchor.y+Math.sign(y-anchor.y)*ww/aspect;}
  const left=Math.min(anchor.x,x),top=Math.min(anchor.y,y),width=Math.abs(x-anchor.x),height=Math.abs(y-anchor.y);
  if(n.type==='group'){const sx=width/Math.max(1,b.width),sy=height/Math.max(1,b.height);const localScale:Matrix=[sx,0,0,sy,anchor.x*(1-sx),anchor.y*(1-sy)];ed.update(n.id,{transform:multiply(n.transform,localScale)});}
  else ed.update(n.id,{transform:multiply(n.transform,[1,0,0,1,left,top]),width,height});return;
 }
 if(drag.kind==='rotate'){
  const n=drag.nodes[0],c=drag.center!;let angle=Math.atan2(w.y-c.y,w.x-c.x)-drag.angle!;if(e.shiftKey)angle=Math.round(angle/(Math.PI/12))*Math.PI/12;
  const cos=Math.cos(angle),sin=Math.sin(angle),rot:Matrix=[cos,sin,-sin,cos,c.x-cos*c.x+sin*c.y,c.y-sin*c.x-cos*c.y];
  const parent=n.parentId?worldMatrix(doc.value,n.parentId):identity();ed.update(n.id,{transform:multiply(invert(parent),multiply(rot,multiply(parent,n.transform)))});
 }
}
function pointerUp(e:PointerEvent){
 if(!drag)return;const ed=props.editor;
 if(drag.kind==='marquee'&&marquee.value){const b=marquee.value,p=world({x:b.x,y:b.y});if(drag.frameHit&&b.width<3&&b.height<3)ed.select([...(drag.selection??[]),drag.frameHit]);else ed.select([...(drag.selection??[]),...boxSelect(doc.value,ed.pageId,{...p,width:b.width/viewport.zoom,height:b.height/viewport.zoom})]);}
 else if(drag.kind==='draw'){
  const n=doc.value.nodes[drag.id!];if(n&&Math.hypot(drag.last.x-drag.initial.x,drag.last.y-drag.initial.y)<3&&n.type!=='text')ed.update(n.id,{width:n.type==='frame'?800:160,height:n.type==='frame'?600:120});
  ed.commitTransaction();emit('tool','select');
 }else if(['move','resize','rotate'].includes(drag.kind))ed.commitTransaction();
 drag=null;marquee.value=null;if(wrapper.value?.hasPointerCapture(e.pointerId))wrapper.value.releasePointerCapture(e.pointerId);
}
function cancel(){if(drag&&props.editor.inTransaction)props.editor.cancelTransaction();drag=null;marquee.value=null;}
function startFrameDrag(e:PointerEvent,id:string){
 if(props.busy||loading.value||effectiveState(doc.value,id).locked)return;
 e.preventDefault();e.stopPropagation();wrapper.value?.focus();wrapper.value!.setPointerCapture(e.pointerId);
 const p=eventPoint(e);props.editor.select([id]);props.editor.beginTransaction('Move frame');
 drag={kind:'move',start:world(p),last:p,initial:p,nodes:[structuredClone(doc.value.nodes[id])],pointerId:e.pointerId};
}
function startHandle(e:PointerEvent,kind:'resize'|'rotate',corner=2){
 if(props.busy||!single.value)return;e.preventDefault();e.stopPropagation();wrapper.value?.focus();wrapper.value!.setPointerCapture(e.pointerId);
 const n=structuredClone(single.value.node),m=worldMatrix(doc.value,n.id),w=world(eventPoint(e));props.editor.beginTransaction(kind);
 const bounds=localBounds(doc.value,n.id),center=applyMatrix(m,{x:bounds.x+bounds.width/2,y:bounds.y+bounds.height/2});
 drag={kind,start:w,last:eventPoint(e),initial:eventPoint(e),nodes:[n],id:n.id,inverse:invert(m),corner,bounds,center,angle:Math.atan2(w.y-center.y,w.x-center.x),pointerId:e.pointerId};
}
function wheel(e:WheelEvent){e.preventDefault();if(e.shiftKey){viewport.x-=e.deltaY;viewport.y-=e.deltaX;schedule();}else zoomTo(viewport.zoom*Math.exp(-e.deltaY*(e.ctrlKey?0.008:0.0015)),eventPoint(e));}
function keyDown(e:KeyboardEvent){if((e.target as HTMLElement)?.matches('input,textarea,select,[contenteditable=true]'))return;if(e.code==='Space'){e.preventDefault();space.value=true;}if(e.key==='Escape')cancel();}
function keyUp(e:KeyboardEvent){if(e.code==='Space')space.value=false;}
function blur(){space.value=false;cancel();}
watch(()=>[props.revision,props.theme],schedule);
watch(()=>props.backend,()=>{if(canvas.value)void initialize();});
onMounted(async()=>{resizeObserver=new ResizeObserver(measure);resizeObserver.observe(wrapper.value!);window.addEventListener('keydown',keyDown);window.addEventListener('keyup',keyUp);window.addEventListener('blur',blur);window.addEventListener('resize',measure);await initialize();await nextTick();fit();});
onBeforeUnmount(()=>{disposed=true;initGeneration++;cancelAnimationFrame(animation);resizeObserver?.disconnect();renderer?.dispose();window.removeEventListener('keydown',keyDown);window.removeEventListener('keyup',keyUp);window.removeEventListener('blur',blur);window.removeEventListener('resize',measure);});
defineExpose({fit,zoomTo,cancel,viewport,getRenderer:()=>renderer,center:()=>world({x:size.width/2,y:size.height/2}),schedule});
</script>
<template>
 <div ref="wrapper" class="canvas-viewport" data-testid="canvas-viewport" tabindex="0" :class="{'pan-cursor':space||tool==='hand','draw-cursor':!['hand','select'].includes(tool)}"
  @pointerdown="pointerDown" @pointermove="pointerMove" @pointerup="pointerUp" @pointercancel="cancel" @lostpointercapture="cancel"
  @wheel="wheel" @dragover.prevent @drop.prevent="emit('drop',Array.from($event.dataTransfer?.files??[]))" @contextmenu.prevent>
  <canvas ref="canvas" class="artwork-canvas" data-testid="artwork-canvas" :aria-label="t('design')" />
  <svg class="canvas-overlay" :width="size.width" :height="size.height" :viewBox="`0 0 ${size.width} ${size.height}`">
   <text v-for="label in labels" :key="label.id" :x="label.p.x" :y="label.p.y-10" class="frame-label" @pointerdown.stop="startFrameDrag($event,label.id)">{{label.name}}</text>
   <polygon v-for="outline in outlines" :key="outline.id" :points="outline.points.map(p=>`${p.x},${p.y}`).join(' ')" class="selection-outline" />
   <template v-if="single&&tool==='select'">
    <line v-if="rotatePoint" :x1="rotatePoint.base.x" :y1="rotatePoint.base.y" :x2="rotatePoint.x" :y2="rotatePoint.y" class="selection-outline" />
    <circle v-if="rotatePoint" :cx="rotatePoint.x" :cy="rotatePoint.y" r="4.5" class="transform-handle rotation-handle" data-testid="rotate-handle" @pointerdown.stop="startHandle($event,'rotate')" />
    <rect v-for="(p,i) in single.points" :key="i" :x="p.x-4" :y="p.y-4" width="8" height="8" class="transform-handle" :style="{cursor:i%2?'nesw-resize':'nwse-resize'}" :data-testid="`resize-handle-${i}`" @pointerdown.stop="startHandle($event,'resize',i)" />
   </template>
   <rect v-if="marquee" v-bind="marquee" class="marquee" />
  </svg>
  <div v-if="!doc.nodes[editor.pageId]?.children.length&&!loading" class="canvas-empty"><span class="empty-symbol">＋</span><h2>{{t('empty')}}</h2><p>{{t('emptyHint')}}</p><div class="empty-keys"><kbd>F</kbd><kbd>R</kbd><kbd>O</kbd><kbd>T</kbd></div></div>
  <div v-if="loading" class="canvas-loading"><span class="spinner"/>{{t('loading')}}</div>
  <div v-if="failure" class="canvas-error"><strong>{{t('renderingError')}}</strong><p>{{failure}}</p><button @pointerdown.stop @click="initialize">{{t('retry')}}</button></div>
 </div>
</template>
