<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount } from 'vue';
import { useI18n } from 'vue-i18n';
import { defaultImageEffects, validateImageEffects, blendModes, type SceneNode, type ImageEffects, type ImageLevels, type LayerMask, type BlendMode, type PixelSelection } from '@design-ex/document-model';
const props=defineProps<{node:SceneNode|null;busy:boolean;selection:PixelSelection|null;target:'pixels'|'mask'|'retouch';adjustmentName?:string}>();
const emit=defineEmits<{
 back:[];preview:[effects:ImageEffects|null];apply:[effects:ImageEffects|null];convert:[];
 createMask:[inverted:boolean];updateMask:[patch:Partial<Pick<LayerMask,'enabled'|'inverted'|'density'>>];removeMask:[];
 maskSelection:[reveal:boolean];editMask:[];blend:[mode:BlendMode]
}>();
const {t}=useI18n();
const draft=ref<ImageEffects>(defaultImageEffects()),showOriginal=ref(false),activePoint=ref(0);
const source=()=>props.node?.imageEffects?JSON.parse(JSON.stringify(props.node.imageEffects)) as ImageEffects:defaultImageEffects();
const dirty=computed(()=>JSON.stringify(draft.value)!==JSON.stringify(source()));
const raster=computed(()=>props.node?.raster);
const mask=computed(()=>props.node?.mask);
const valid=computed(()=>{try{validateImageEffects(draft.value);return true;}catch{return false;}});
const point=computed(()=>draft.value.curve[activePoint.value]??draft.value.curve[0]);
const controls=[
 {key:'brightness',min:-100,max:100,step:1},{key:'contrast',min:-100,max:100,step:1},{key:'exposure',min:-5,max:5,step:.1},
 {key:'hue',min:-180,max:180,step:1},{key:'saturation',min:-100,max:100,step:1},
 {key:'red',min:-100,max:100,step:1},{key:'green',min:-100,max:100,step:1},{key:'blue',min:-100,max:100,step:1},
 {key:'grayscale',min:0,max:100,step:1},{key:'blur',min:0,max:12,step:.25},{key:'sharpen',min:0,max:200,step:1}
] as const;
const levels=[
 {key:'black',min:0,max:254,step:1},{key:'white',min:1,max:255,step:1},{key:'gamma',min:.1,max:10,step:.05},
 {key:'outputBlack',min:0,max:255,step:1},{key:'outputWhite',min:0,max:255,step:1}
] as const;
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
function sync(){draft.value=source();activePoint.value=0;showOriginal.value=false;emit('preview',null);}
watch([()=>props.node?.id,()=>JSON.stringify(props.node?.imageEffects)],sync,{immediate:true});
function publish(){
 if(!raster.value)return;
 if(showOriginal.value){const f=source();f.enabled=false;emit('preview',f);return;}
 if(valid.value)emit('preview',JSON.parse(JSON.stringify(draft.value)));
}
function value(e:Event){return (e.target as HTMLInputElement).valueAsNumber;}
function change(key:typeof controls[number]['key'],n:number){if(!Number.isFinite(n))return;const c=controls.find(x=>x.key===key)!;draft.value={...draft.value,[key]:clamp(n,c.min,c.max)};publish();}
function level(key:keyof ImageLevels,n:number){
 if(!Number.isFinite(n))return;
 const l={...draft.value.levels},c=levels.find(x=>x.key===key)!;l[key]=clamp(n,c.min,c.max);
 if(key==='black')l.black=Math.min(l.black,l.white-1);if(key==='white')l.white=Math.max(l.white,l.black+1);
 if(key==='outputBlack')l.outputBlack=Math.min(l.outputBlack,l.outputWhite);if(key==='outputWhite')l.outputWhite=Math.max(l.outputWhite,l.outputBlack);
 draft.value={...draft.value,levels:l};publish();
}
function setFlag(key:'enabled'|'invert',v:boolean){draft.value={...draft.value,[key]:v};publish();}
function setCurve(x:number,y:number,index=activePoint.value){
 if(!Number.isFinite(x)||!Number.isFinite(y))return;
 const points=draft.value.curve.map(p=>({...p})),last=points.length-1;
 const lower=index===0?0:points[index-1].x+.002,upper=index===last?1:points[index+1].x-.002;
 points[index]={x:index===0?0:index===last?1:clamp(x,lower,upper),y:clamp(y,0,1)};
 draft.value={...draft.value,curve:points};publish();
}
const graph=ref<SVGSVGElement>();let dragIndex:number|null=null;
const plot=(x:number,y:number)=>[12+x*196,208-y*196];
const line=computed(()=>draft.value.curve.map((p,i)=>{const [x,y]=plot(p.x,p.y);return (i?'L ':'M ')+x+' '+y;}).join(' '));
function graphPoint(e:PointerEvent){const b=graph.value!.getBoundingClientRect();return {x:clamp(((e.clientX-b.left)/b.width*220-12)/196,0,1),y:clamp((208-(e.clientY-b.top)/b.height*220)/196,0,1)};}
function beginCurve(e:PointerEvent){
 if(props.busy||e.button!==0)return;e.preventDefault();const p=graphPoint(e),points=draft.value.curve.map(q=>({...q}));
 let index=points.findIndex(q=>Math.hypot(q.x-p.x,q.y-p.y)<.055);
 if(index<0){
  if(points.length>=16||p.x<.002||p.x>.998)return;
  index=points.findIndex(q=>q.x>p.x);if(index<1||p.x-points[index-1].x<.004||points[index].x-p.x<.004)return;
  points.splice(index,0,p);draft.value={...draft.value,curve:points};
 }
 activePoint.value=index;dragIndex=index;graph.value?.setPointerCapture(e.pointerId);setCurve(p.x,p.y,index);
}
function moveCurve(e:PointerEvent){if(dragIndex===null)return;const p=graphPoint(e);setCurve(p.x,p.y,dragIndex);}
function endCurve(){dragIndex=null;}
function removePoint(){if(activePoint.value===0||activePoint.value===draft.value.curve.length-1)return;const curve=draft.value.curve.filter((_,i)=>i!==activePoint.value);draft.value={...draft.value,curve};activePoint.value=Math.max(0,activePoint.value-1);publish();}
function reset(){draft.value=defaultImageEffects();activePoint.value=0;showOriginal.value=false;publish();}
function apply(){if(!valid.value||props.busy)return;showOriginal.value=false;emit('apply',JSON.parse(JSON.stringify(draft.value)));emit('preview',null);}
function cancel(){sync();}
watch(showOriginal,publish);
onBeforeUnmount(()=>emit('preview',null));
</script>
<template>
 <div class="property-section processing-panel">
  <h3>{{t('imageAdjustments')}}</h3>
  <p v-if="!raster" class="hint">{{t('imageConvertHint')}}</p>
  <button v-if="!raster&&node?.assetId&&(node.type==='image'||node.type==='raster')" class="primary-button full-width" data-testid="adjust-convert" :disabled="busy" @click="emit('convert')">{{t('pixelConvert')}}</button>
  <template v-if="raster">
   <strong class="processing-layer">{{adjustmentName??node?.name}}</strong>
   <button v-if="adjustmentName" class="subtle-button" data-testid="photo-back" @click="emit('back')">{{t('photoStack')}}</button>
   <label class="processing-check"><input type="checkbox" :checked="draft.enabled" data-testid="effects-enabled" @change="setFlag('enabled',($event.target as HTMLInputElement).checked)"/>{{t('effectsEnabled')}}</label>
   <label class="processing-check"><input type="checkbox" v-model="showOriginal" data-testid="effects-original"/>{{t('effectsOriginal')}}</label>
   <div class="processing-actions">
    <button class="subtle-button" data-testid="effects-reset" @click="reset">{{t('reset')}}</button>
    <button class="subtle-button" data-testid="effects-cancel" @click="cancel">{{t('cancel')}}</button>
    <button class="primary-button" data-testid="effects-apply" :disabled="busy||!valid||!dirty" @click="apply">{{t('effectsApply')}}</button>
   </div>
   <p class="hint compact" data-testid="effects-state">{{t(dirty?'effectsUnapplied':'effectsSaved')}}</p>
   <label v-if="!adjustmentName" class="processing-field"><span>{{t('blend')}}</span><select data-testid="adjust-blend" :value="node?.blendMode" @change="emit('blend',($event.target as HTMLSelectElement).value as BlendMode)"><option v-for="mode in blendModes" :key="mode" :value="mode">{{t('blend_'+mode)}}</option></select></label>
  </template>
 </div>
 <template v-if="raster">
  <div v-if="!adjustmentName" class="property-section processing-panel">
   <h3>{{t('maskTitle')}}</h3>
   <template v-if="mask">
    <label class="processing-check"><input type="checkbox" data-testid="mask-enabled" :checked="mask.enabled" @change="emit('updateMask',{enabled:($event.target as HTMLInputElement).checked})"/>{{t('effectsEnabled')}}</label>
    <label class="processing-check"><input type="checkbox" data-testid="mask-inverted" :checked="mask.inverted" @change="emit('updateMask',{inverted:($event.target as HTMLInputElement).checked})"/>{{t('maskInvert')}}</label>
    <label class="processing-field"><span>{{t('maskDensity')}} (%)</span><input type="range" min="0" max="100" :value="mask.density*100" data-testid="mask-density" @change="emit('updateMask',{density:value($event)/100})"/></label>
    <div class="processing-actions"><button class="primary-button" data-testid="mask-edit" :disabled="!mask.enabled||busy" @click="emit('editMask')">{{t('maskEdit')}}</button><button class="subtle-button" data-testid="mask-remove" :disabled="busy" @click="emit('removeMask')">{{t('delete')}}</button></div>
   </template>
   <div v-else class="processing-actions"><button class="subtle-button" data-testid="mask-reveal-all" @click="emit('createMask',false)">{{t('maskRevealAll')}}</button><button class="subtle-button" data-testid="mask-hide-all" @click="emit('createMask',true)">{{t('maskHideAll')}}</button></div>
   <div class="processing-actions"><button class="subtle-button" data-testid="mask-show-selection" :disabled="!selection||busy" @click="emit('maskSelection',true)">{{t('maskRevealSelection')}}</button><button class="subtle-button" data-testid="mask-hide-selection" :disabled="!selection||busy" @click="emit('maskSelection',false)">{{t('maskHideSelection')}}</button></div>
   <p class="hint compact">{{t('maskHint')}}</p>
  </div>
  <div class="property-section processing-panel">
   <h3>{{t('effectsTone')}}</h3>
   <label v-for="c in controls.slice(0,3)" :key="c.key" class="processing-field"><span>{{t('fx_'+c.key)}}</span><div class="processing-slider"><input type="range" :min="c.min" :max="c.max" :step="c.step" :value="draft[c.key]" :data-testid="'effect-slider-'+c.key" @input="change(c.key,value($event))"/><input type="number" :min="c.min" :max="c.max" :step="c.step" :value="draft[c.key]" :data-testid="'effect-'+c.key" @change="change(c.key,value($event))"/></div></label>
  </div>
  <div class="property-section processing-panel">
   <h3>{{t('effectsColor')}}</h3>
   <label v-for="c in controls.slice(3,8)" :key="c.key" class="processing-field"><span>{{t('fx_'+c.key)}}</span><div class="processing-slider"><input type="range" :min="c.min" :max="c.max" :step="c.step" :value="draft[c.key]" @input="change(c.key,value($event))"/><input type="number" :min="c.min" :max="c.max" :step="c.step" :value="draft[c.key]" :data-testid="'effect-'+c.key" @change="change(c.key,value($event))"/></div></label>
  </div>
  <div class="property-section processing-panel">
   <h3>{{t('effectsLevels')}}</h3>
   <label v-for="c in levels" :key="c.key" class="processing-field"><span>{{t('fx_'+c.key)}}</span><div class="processing-slider"><input type="range" :min="c.min" :max="c.max" :step="c.step" :value="draft.levels[c.key]" @input="level(c.key,value($event))"/><input type="number" :min="c.min" :max="c.max" :step="c.step" :value="draft.levels[c.key]" :data-testid="'level-'+c.key" @change="level(c.key,value($event))"/></div></label>
  </div>
  <div class="property-section processing-panel">
   <h3>{{t('effectsCurve')}}</h3>
   <svg ref="graph" viewBox="0 0 220 220" class="tone-curve" data-testid="effect-curve" @pointerdown="beginCurve" @pointermove="moveCurve" @pointerup="endCurve" @pointercancel="endCurve" @lostpointercapture="endCurve">
    <rect x="12" y="12" width="196" height="196" rx="2" fill="var(--field)" stroke="var(--border-strong)"/>
    <g v-for="i in [1,2,3]" :key="i" stroke="var(--border)"><path :d="'M '+(12+i*49)+' 12 V 208 M 12 '+(12+i*49)+' H 208'"/></g>
    <path d="M 12 208 L 208 12" fill="none" stroke="var(--muted)" stroke-dasharray="4 4"/>
    <path :d="line" fill="none" stroke="#448ff0" stroke-width="2"/>
    <circle v-for="(p,i) in draft.curve" :key="i" :cx="plot(p.x,p.y)[0]" :cy="plot(p.x,p.y)[1]" r="5" :fill="activePoint===i?'#448ff0':'var(--panel)'" stroke="#448ff0"/>
   </svg>
   <div class="processing-actions"><label class="processing-field">X<input type="number" min="0" max="1" step=".01" :disabled="activePoint===0||activePoint===draft.curve.length-1" :value="+point.x.toFixed(3)" data-testid="curve-x" @change="setCurve(value($event),point.y)"/></label><label class="processing-field">Y<input type="number" min="0" max="1" step=".01" :value="+point.y.toFixed(3)" data-testid="curve-y" @change="setCurve(point.x,value($event))"/></label><button class="subtle-button" :disabled="activePoint===0||activePoint===draft.curve.length-1" data-testid="curve-delete" @click="removePoint">{{t('delete')}}</button></div>
   <p class="hint compact">{{t('curveHint')}}</p>
  </div>
  <div class="property-section processing-panel">
   <h3>{{t('effectsFilters')}}</h3>
   <label v-for="c in controls.slice(8)" :key="c.key" class="processing-field"><span>{{t('fx_'+c.key)}}</span><div class="processing-slider"><input type="range" :min="c.min" :max="c.max" :step="c.step" :value="draft[c.key]" @input="change(c.key,value($event))"/><input type="number" :min="c.min" :max="c.max" :step="c.step" :value="draft[c.key]" :data-testid="'effect-'+c.key" @change="change(c.key,value($event))"/></div></label>
   <label class="processing-check"><input type="checkbox" :checked="draft.invert" data-testid="effect-invert" @change="setFlag('invert',($event.target as HTMLInputElement).checked)"/>{{t('fx_invert')}}</label>
   <button class="primary-button full-width" :disabled="busy||!dirty||!valid" data-testid="effects-apply-bottom" @click="apply">{{t('effectsApply')}}</button>
  </div>
 </template>
</template>
<style scoped>
.processing-panel{display:flex;flex-direction:column;gap:9px}.processing-panel h3{margin-bottom:0}.processing-layer{overflow-wrap:anywhere}.processing-field{display:flex;flex-direction:column;min-width:0;gap:5px;color:var(--muted);font-size:11px}.processing-slider{display:grid;grid-template-columns:minmax(0,1fr) 59px;align-items:center;gap:7px}.processing-panel input:not([type=checkbox]),.processing-panel select{width:100%;min-width:0}.processing-check{display:flex;align-items:center;gap:6px;color:var(--text);font-size:11px}.processing-check input{margin:0}.processing-actions{display:flex;align-items:end;gap:5px;flex-wrap:wrap}.processing-actions>*{flex:1;min-width:0}.processing-panel button{white-space:normal;min-width:0}.tone-curve{width:100%;max-width:260px;align-self:center;touch-action:none;cursor:crosshair;user-select:none}
</style>
