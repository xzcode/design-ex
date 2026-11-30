<script setup lang="ts">
import { computed, nextTick, onMounted, onBeforeUnmount, ref, markRaw } from 'vue';
import { useI18n } from 'vue-i18n';
import { PrototypeSession, prototypeHit, prototypeScene, type DesignDocument, type PrototypeInteraction } from '@design-ex/document-model';
const props=defineProps<{doc:DesignDocument;startId:string;render:(doc:DesignDocument,width:number,height:number,scale:number)=>Uint8Array}>();
const emit=defineEmits<{close:[]}>();
const {t}=useI18n();
const session=markRaw(new PrototypeSession(props.doc,props.startId));
const frameId=ref(session.frameId),generation=ref(0),url=ref(''),failure=ref(''),transition=ref('instant'),duration=ref(0),showHotspots=ref(false),pointer=ref(false),arrived=ref(false),host=ref<HTMLElement>(),closeButton=ref<HTMLButtonElement>();
const size=ref({width:1,height:1});let observer:ResizeObserver|undefined,timer:ReturnType<typeof setTimeout>|undefined,arrivalTimer:ReturnType<typeof setTimeout>|undefined;
const frame=computed(()=>props.doc.nodes[frameId.value]);
const canBack=computed(()=>{generation.value;return session.canBack;});
const links=computed(()=>{generation.value;return session.interactions.filter(e=>e.trigger!=='delay');});
const fit=computed(()=>Math.max(.000001,Math.min(1,(size.value.width-32)/frame.value.width,(size.value.height-32)/frame.value.height)));
function clearTimer(){if(timer!==undefined)clearTimeout(timer);timer=undefined;if(arrivalTimer!==undefined)clearTimeout(arrivalTimer);arrivalTimer=undefined;}
function paint(edge?:PrototypeInteraction){
 clearTimer();const old=url.value;url.value='';frameId.value=session.frameId;generation.value++;transition.value=edge?.transition??'instant';duration.value=edge?.durationMs??0;failure.value='';pointer.value=false;arrived.value=false;
 try{
  const n=frame.value,scale=Math.min(2,4096/Math.max(n.width,n.height));
  const bytes=props.render(prototypeScene(props.doc,n.id),n.width,n.height,scale);
  url.value=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:'image/png'}));
 }catch(e){failure.value=e instanceof Error?e.message:String(e);}
 finally{if(old)URL.revokeObjectURL(old);}
}
function loaded(event:Event){
 const img=event.currentTarget as HTMLImageElement;if(img.src!==url.value)return;
 const gen=generation.value;
 const ready=()=>{if(gen!==generation.value)return;arrived.value=true;const delay=session.interactions.find(e=>e.trigger==='delay');if(delay)timer=setTimeout(()=>dispatch(delay),delay.delayMs);};
 const ms=transition.value==='instant'||window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:duration.value;
 if(ms>0)arrivalTimer=setTimeout(ready,ms);else ready();
}
function dispatch(edge:PrototypeInteraction){if(session.dispatch(edge.id))paint(edge);}
function back(){if(session.back())paint();}
function restart(){session.restart();paint();}
function hit(e:PointerEvent|MouseEvent,trigger:'click'|'hover'){
 if(!arrived.value)return;
 const bounds=(e.currentTarget as HTMLElement).getBoundingClientRect();
 if(!bounds.width||!bounds.height)return;
 const point={x:(e.clientX-bounds.left)/bounds.width*frame.value.width,y:(e.clientY-bounds.top)/bounds.height*frame.value.height};
 const edge=prototypeHit(session,point,trigger);
 if(trigger==='hover'){pointer.value=!!edge||!!prototypeHit(session,point,'click');if(e instanceof PointerEvent&&e.pointerType==='touch')return;}
 if(edge)dispatch(edge);
}
function keydown(e:KeyboardEvent){if(e.key==='Escape'){e.preventDefault();e.stopPropagation();emit('close');}else if(e.key==='Tab'){const focusable=host.value?.closest('.prototype-preview')?.querySelectorAll<HTMLElement>('button:not(:disabled)');if(!focusable?.length)return;const first=focusable[0],last=focusable[focusable.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}}
onMounted(()=>{
 if(host.value){observer=new ResizeObserver(()=>{if(host.value)size.value={width:host.value.clientWidth,height:host.value.clientHeight};});observer.observe(host.value);}
 paint();void nextTick(()=>closeButton.value?.focus());
});
onBeforeUnmount(()=>{clearTimer();observer?.disconnect();if(url.value)URL.revokeObjectURL(url.value);});
</script>
<template>
 <div class="prototype-preview" role="dialog" aria-modal="true" :aria-label="t('prototypePlay')" data-testid="prototype-preview" @keydown="keydown">
  <header class="prototype-preview-toolbar">
   <strong>{{t('prototypePlay')}}</strong><span class="prototype-preview-title" data-testid="prototype-frame-name">{{frame.name}}</span><span class="prototype-preview-size">{{Math.round(frame.width)}} × {{Math.round(frame.height)}}</span>
   <span class="toolbar-spacer"/><button class="subtle-button" data-testid="prototype-back" :disabled="!canBack" @click="back">{{t('prototypeBack')}}</button><button class="subtle-button" data-testid="prototype-restart" @click="restart">{{t('prototypeRestart')}}</button><button class="subtle-button" :aria-pressed="showHotspots" @click="showHotspots=!showHotspots">{{t('prototypeHotspots')}}</button><button ref="closeButton" class="primary-button" data-testid="prototype-close" @click="emit('close')">{{t('close')}}</button>
  </header>
  <div class="prototype-preview-body">
   <div ref="host" class="prototype-preview-host">
    <div v-if="failure" role="alert" class="prototype-preview-error">{{failure}}</div>
    <div v-else-if="url" class="prototype-screen" :style="{width:frame.width*fit+'px',height:frame.height*fit+'px',cursor:pointer?'pointer':'default'}" data-testid="prototype-screen" :data-ready="arrived" @click="hit($event,'click')" @pointermove="hit($event,'hover')" @pointerleave="pointer=false">
     <img :key="generation" :src="url" :alt="frame.name" draggable="false" @load="loaded" :class="'prototype-'+transition" :style="{animationDuration:duration+'ms'}"/>
    </div>
   </div>
   <aside v-if="showHotspots" class="prototype-preview-links"><h3>{{t('prototypeHotspots')}}</h3><button v-for="edge in links" :key="edge.id" class="subtle-button" :data-testid="'prototype-activate-'+edge.id" @click="dispatch(edge)">{{doc.nodes[edge.sourceId].name}} → {{edge.targetId?doc.nodes[edge.targetId].name:t('prototypeBack')}}</button><p v-if="!links.length" class="hint">{{t('prototypeEmpty')}}</p></aside>
  </div>
 </div>
</template>
<style scoped>
.prototype-preview{position:fixed;inset:0;z-index:1000;background:var(--panel);color:var(--text);display:flex;flex-direction:column;user-select:none}.prototype-preview-toolbar{min-height:50px;border-bottom:1px solid var(--border);display:flex;align-items:center;gap:10px;padding:8px 14px;flex-wrap:wrap}.prototype-preview-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:30vw}.prototype-preview-size{font:11px var(--font-mono);color:var(--muted)}.prototype-preview-body{display:flex;flex:1;min-height:0}.prototype-preview-host{flex:1;min-width:0;display:grid;place-items:center;overflow:hidden;background:var(--bg)}.prototype-screen{overflow:hidden;flex-shrink:0;background:white;box-shadow:0 6px 35px #0003;touch-action:manipulation}.prototype-screen img{display:block;width:100%;height:100%;object-fit:fill;pointer-events:none}.prototype-dissolve{animation:prototype-fade both}.prototype-slide{animation:prototype-slide-in both}.prototype-preview-links{width:240px;max-width:38vw;border-inline-start:1px solid var(--border);padding:12px;overflow:auto;display:flex;flex-direction:column;gap:8px}.prototype-preview-links button{white-space:normal;overflow-wrap:anywhere;text-align:start}.prototype-preview-error{padding:20px;color:var(--danger)}@keyframes prototype-fade{from{opacity:0}to{opacity:1}}@keyframes prototype-slide-in{from{transform:translateX(100%)}to{transform:translateX(0)}}@media(prefers-reduced-motion:reduce){.prototype-screen img{animation:none!important}}
</style>
