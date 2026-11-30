<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { defaultGradient, type FillGradient, type GradientKind } from '@design-ex/document-model';
import CommitInput from './CommitInput.vue';
const {t}=useI18n();
const props=defineProps<{gradient?:FillGradient;fill:string;editing:boolean}>();
const emit=defineEmits<{change:[value:FillGradient|undefined];edit:[] }>();
function changeKind(e:Event){const kind=(e.target as HTMLSelectElement).value;if(kind==='solid'){emit('change',undefined);return;}
 const old=props.gradient;emit('change',old?{...defaultGradient(props.fill,kind as GradientKind),stops:old.stops}:defaultGradient(props.fill,kind as GradientKind));}
function updateStop(i:number,patch:{offset?:number;color?:string}){const g=props.gradient;if(!g)return;const stops=g.stops.map((s,j)=>i===j?{...s,...patch}:s).sort((a,b)=>a.offset-b.offset);emit('change',{...g,stops});}
function addStop(){const g=props.gradient;if(!g||g.stops.length>=32)return;
 let left=0;for(let i=1;i<g.stops.length-1;i++)if(g.stops[i+1].offset-g.stops[i].offset>g.stops[left+1].offset-g.stops[left].offset)left=i;
 const stops=[...g.stops];stops.splice(left+1,0,{offset:(stops[left].offset+stops[left+1].offset)/2,color:stops[left].color});emit('change',{...g,stops});}
function removeStop(i:number){const g=props.gradient;if(g&&g.stops.length>2)emit('change',{...g,stops:g.stops.filter((_,j)=>j!==i)});}
function coordinate(side:'start'|'end',axis:'x'|'y',event:Event){const g=props.gradient,v=(event.target as HTMLInputElement).valueAsNumber;if(g&&Number.isFinite(v))emit('change',{...g,[side]:{...g[side],[axis]:Math.max(-10,Math.min(10,v/100))}});}
</script>
<template>
 <div class="gradient-panel">
  <select class="full-width" :aria-label="t('fillType')" data-testid="gradient-kind" :value="gradient?.kind??'solid'" @change="changeKind"><option value="solid">{{t('solidFill')}}</option><option value="linear">{{t('linearGradient')}}</option><option value="radial">{{t('radialGradient')}}</option></select>
  <template v-if="gradient">
   <div class="gradient-preview" :style="{background:'linear-gradient(90deg,'+gradient.stops.map(s=>s.color+' '+s.offset*100+'%').join(',')+')'}"/>
   <button class="subtle-button full-width" data-testid="edit-gradient" :aria-pressed="editing" @click="emit('edit')">{{t(editing?'finishGradient':'editGradient')}}</button>
   <div class="gradient-stops" v-for="(stop,i) in gradient.stops" :key="i">
    <input type="color" :aria-label="t('stopColor')" :value="/^#[0-9a-f]{6}$/i.test(stop.color)?stop.color:'#ffffff'" @change="updateStop(i,{color:($event.target as HTMLInputElement).value})"/>
    <CommitInput :value="stop.color" :aria-label="t('stopColor')" :data-testid="`gradient-color-${i}`" @change="updateStop(i,{color:($event.target as HTMLInputElement).value})"/>
    <CommitInput type="number" min="0" max="100" :value="Math.round(stop.offset*1000)/10" :aria-label="t('stopPosition')" :data-testid="`gradient-offset-${i}`" @change="updateStop(i,{offset:Math.max(0,Math.min(1,($event.target as HTMLInputElement).valueAsNumber/100))})"/>
    <button class="icon-button" :disabled="gradient.stops.length<=2" :aria-label="t('delete')" @click="removeStop(i)">−</button>
   </div>
   <button class="subtle-button full-width" data-testid="add-gradient-stop" :disabled="gradient.stops.length>=32" @click="addStop">{{t('addStop')}}</button>
   <div class="field-grid gradient-coordinates"><label v-for="side in (['start','end'] as const)" :key="side" class="gradient-point">{{t(side==='start'?'gradientStart':'gradientEnd')}}<span v-for="axis in (['x','y'] as const)" :key="axis" class="number-field"><span>{{axis.toUpperCase()}}</span><CommitInput type="number" :value="+(gradient[side][axis]*100).toFixed(2)" :aria-label="side+' '+axis+' %'" @change="coordinate(side,axis,$event)"/><span>%</span></span></label></div>
  </template>
 </div>
</template>
