<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { defaultFrameLayout, defaultLayoutItem, defaultConstraints, supportsFlexibleSizing, type SceneNode, type FrameLayout, type LayoutItem, type FrameConstraints, type SizingMode, type ConstraintMode } from '@design-ex/document-model';
import CommitInput from './CommitInput.vue';
const {t}=useI18n();
const props=defineProps<{node:SceneNode;parent?:SceneNode;flowIndex:number;flowCount:number}>();
const emit=defineEmits<{change:[Partial<SceneNode>];reorder:[number]}>();
const item=computed(()=>props.node.layoutItem??defaultLayoutItem()),constraints=computed(()=>props.node.constraints??defaultConstraints());
const flow=computed(()=>!!props.parent?.layout&&item.value.position!=='absolute');
const canHug=computed(()=>props.node.type==='frame'&&!!props.node.layout),canFill=computed(()=>flow.value&&supportsFlexibleSizing(props.node));
const axisOptions=['start','center','end','stretch','scale'] as const;
function number(e:Event){return (e.target as HTMLInputElement).valueAsNumber;}
function layout(patch:Partial<FrameLayout>){if(props.node.layout)emit('change',{layout:{...props.node.layout,...patch}});}
function toggleLayout(){emit('change',props.node.layout?{layout:undefined,layoutItem:{...item.value,width:item.value.width==='hug'?'fixed':item.value.width,height:item.value.height==='hug'?'fixed':item.value.height}}:{layout:defaultFrameLayout()});}
function setItem(patch:Partial<LayoutItem>){emit('change',{layoutItem:{...item.value,...patch}});}
function sizing(axis:'width'|'height',e:Event){setItem({[axis]:(e.target as HTMLSelectElement).value as SizingMode});}
function limit(key:'minWidth'|'maxWidth'|'minHeight'|'maxHeight',e:Event){const input=e.target as HTMLInputElement;const value=input.value.trim()===''?undefined:Number(input.value);
 if(value===undefined||Number.isFinite(value))setItem({[key]:value===undefined?undefined:Math.max(1,Math.min(1e6,value))});}
function padding(side:keyof FrameLayout['padding'],e:Event){if(!props.node.layout)return;layout({padding:{...props.node.layout.padding,[side]:Math.max(0,Math.min(1e5,number(e)))}});}
function constraint(axis:'horizontal'|'vertical',e:Event){emit('change',{constraints:{...constraints.value,[axis]:(e.target as HTMLSelectElement).value as ConstraintMode}});}
</script>
<template>
 <section v-if="node.type==='frame'" class="property-section layout-section">
  <h3>{{t('autoLayout')}}<button class="icon-button small" data-testid="toggle-auto-layout" :aria-label="t(node.layout?'removeAutoLayout':'addAutoLayout')" :title="t(node.layout?'removeAutoLayout':'addAutoLayout')" @click="toggleLayout">{{node.layout?'−':'+'}}</button></h3>
  <button v-if="!node.layout" class="subtle-button full-width" data-testid="add-auto-layout" @click="toggleLayout">{{t('addAutoLayout')}}</button>
  <template v-else>
   <div class="format-buttons">
    <button class="subtle-button" data-testid="layout-horizontal" :aria-pressed="node.layout.direction==='horizontal'" @click="layout({direction:'horizontal'})">↔ {{t('layoutHorizontal')}}</button>
    <button class="subtle-button" data-testid="layout-vertical" :aria-pressed="node.layout.direction==='vertical'" @click="layout({direction:'vertical'})">↕ {{t('layoutVertical')}}</button>
   </div>
   <label class="paragraph-field">{{t('layoutGap')}}<CommitInput type="number" min="0" max="100000" step="1" :value="node.layout.gap" data-testid="layout-gap" @change="layout({gap:Math.max(0,Math.min(1e5,number($event)))})"/></label>
   <label class="paragraph-field">{{t('layoutAlign')}}<select data-testid="layout-align" :value="node.layout.align" @change="layout({align:($event.target as HTMLSelectElement).value as FrameLayout['align']})"><option v-for="v in ['start','center','end','stretch']" :key="v" :value="v">{{t('layout_'+v)}}</option></select></label>
   <label class="paragraph-field">{{t('layoutJustify')}}<select data-testid="layout-justify" :value="node.layout.justify" @change="layout({justify:($event.target as HTMLSelectElement).value as FrameLayout['justify']})"><option v-for="v in ['start','center','end','space-between']" :key="v" :value="v">{{t('layout_'+v)}}</option></select></label>
   <div class="layout-subheading">{{t('layoutPadding')}}</div>
   <div class="field-grid">
    <label v-for="side in (['top','right','bottom','left'] as const)" :key="side" class="number-field"><span>{{{top:'↑',right:'→',bottom:'↓',left:'←'}[side]}}</span><CommitInput type="number" min="0" max="100000" :aria-label="t('layoutPadding')+' '+side" :value="node.layout.padding[side]" :data-testid="`padding-${side}`" @change="padding(side,$event)"/></label>
   </div>
  </template>
 </section>
 <section v-if="node.layout||parent?.layout||node.layoutItem" class="property-section layout-section">
  <h3>{{t('layoutSizing')}}</h3>
  <label v-if="parent?.layout" class="paragraph-field">{{t('layoutPosition')}}<select data-testid="layout-position" :value="item.position" @change="setItem({position:($event.target as HTMLSelectElement).value as LayoutItem['position']})"><option value="flow">{{t('layoutFlow')}}</option><option value="absolute">{{t('layoutAbsolute')}}</option></select></label>
  <label v-for="axis in (['width','height'] as const)" :key="axis" class="paragraph-field">{{t(axis)}}<select :data-testid="`layout-size-${axis}`" :value="item[axis]" @change="sizing(axis,$event)"><option value="fixed">{{t('layoutFixed')}}</option><option v-if="canHug||item[axis]==='hug'" value="hug" :disabled="!canHug">{{t('layoutHug')}}</option><option v-if="canFill||item[axis]==='fill'" value="fill" :disabled="!canFill">{{t('layoutFill')}}</option></select></label>
  <details v-if="supportsFlexibleSizing(node)" class="layout-limits"><summary>{{t('layoutLimits')}}</summary><div class="field-grid">
   <label v-for="key in (['minWidth','maxWidth','minHeight','maxHeight'] as const)" :key="key" class="number-field"><span>{{t(key)}}</span><CommitInput type="text" inputmode="decimal" :placeholder="t('auto')" :value="item[key]??''" :data-testid="`layout-${key}`" @change="limit(key,$event)"/></label>
  </div></details>
  <div v-if="flow" class="format-buttons"><button class="subtle-button" data-testid="layout-earlier" :disabled="flowIndex<=0" @click="emit('reorder',flowIndex-1)">← {{t('layoutEarlier')}}</button><button class="subtle-button" data-testid="layout-later" :disabled="flowIndex>=flowCount-1" @click="emit('reorder',flowIndex+1)">{{t('layoutLater')}} →</button></div>
  <p v-if="flow" class="hint compact">{{t('layoutFlowHint')}}</p>
 </section>
 <section v-if="parent?.type==='frame'&&!flow" class="property-section layout-section">
  <h3>{{t('responsiveConstraints')}}</h3>
  <label class="paragraph-field">{{t('layoutHorizontal')}}<select data-testid="constraint-horizontal" :value="constraints.horizontal" @change="constraint('horizontal',$event)"><option v-for="v in axisOptions" :key="v" :value="v">{{t('constraint_'+v)}}</option></select></label>
  <label class="paragraph-field">{{t('layoutVertical')}}<select data-testid="constraint-vertical" :value="constraints.vertical" @change="constraint('vertical',$event)"><option v-for="v in axisOptions" :key="v" :value="v">{{t('constraint_'+v)}}</option></select></label>
  <p class="hint compact">{{t('constraintHint')}}</p>
 </section>
</template>
