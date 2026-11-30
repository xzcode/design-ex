<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { containingScreen, prototypeScreens, screenFrame, playableScreen, type DesignDocument, type SceneNode, type PrototypeInteraction, type PrototypeTrigger, type PrototypeAction, type PrototypeTransition } from '@design-ex/document-model';
const props=defineProps<{doc:DesignDocument;node?:SceneNode|null}>();
const emit=defineEmits<{
 start:[id:string|null]; set:[source:string,trigger:PrototypeTrigger,settings:Omit<PrototypeInteraction,'id'|'sourceId'|'trigger'>];
 remove:[id:string]; go:[id:string]; preview:[id?:string]
}>();
const {t}=useI18n();
const screens=computed(()=>prototypeScreens(props.doc));
const sourceFrame=computed(()=>props.node?containingScreen(props.doc,props.node.id):undefined);
const isScreen=computed(()=>!!props.node&&!!screenFrame(props.doc,props.node.id));
const trigger=ref<PrototypeTrigger>('click'),action=ref<PrototypeAction>('navigate'),destination=ref(''),transition=ref<PrototypeTransition>('instant'),duration=ref(250),delay=ref(500);
const graph=computed(()=>props.doc.prototype);
const edges=computed(()=>graph.value?.interactions??[]);
const current=computed(()=>edges.value.find(e=>e.sourceId===props.node?.id&&e.trigger===trigger.value));
watch(()=>props.node?.id,()=>{trigger.value='click';},{immediate:true});
watch([current,()=>props.node?.id],()=>{
 const edge=current.value;action.value=edge?.action??'navigate';destination.value=edge?.targetId??screens.value.find(n=>n.id!==sourceFrame.value?.id)?.id??'';
 transition.value=edge?.transition??'instant';duration.value=edge?.durationMs??250;delay.value=edge?.delayMs??500;
},{immediate:true});
watch(isScreen,value=>{if(!value&&trigger.value==='delay')trigger.value='click';});
const valid=computed(()=>!!sourceFrame.value&&!!props.node&&(action.value==='back'||screens.value.some(n=>n.id===destination.value&&n.id!==sourceFrame.value?.id))&&Number.isInteger(duration.value)&&duration.value>=0&&duration.value<=2000&&(trigger.value!=='delay'||isScreen.value&&Number.isInteger(delay.value)&&delay.value>=100&&delay.value<=60000));
function save(){
 if(!props.node||!valid.value)return;
 emit('set',props.node.id,trigger.value,{action:action.value,transition:transition.value,durationMs:transition.value==='instant'?0:duration.value,...(action.value==='navigate'?{targetId:destination.value}:{}),...(trigger.value==='delay'?{delayMs:delay.value}:{})});
}
function name(id:string){const n=props.doc.nodes[id];return n?.name||id;}
</script>
<template>
 <div class="property-section prototype-panel">
  <h3>{{t('prototypeFlow')}}</h3>
  <label>{{t('prototypeStart')}}<select data-testid="prototype-start" :value="graph?.startFrameId??''" @change="emit('start',($event.target as HTMLSelectElement).value||null)"><option value="">{{t('prototypeAuto')}}</option><option v-for="n in screens" :key="n.id" :value="n.id">{{name(n.parentId!)}} / {{n.name}}</option></select></label>
  <button class="primary-button full-width" data-testid="preview-start" :disabled="!screens.some(n=>playableScreen(doc,n.id))" @click="emit('preview')">{{t('prototypePlay')}}</button>
  <button v-if="sourceFrame" class="subtle-button full-width" data-testid="preview-current" :disabled="!playableScreen(doc,sourceFrame.id)" @click="emit('preview',sourceFrame.id)">{{t('prototypePlayCurrent')}}</button>
  <p class="hint compact">{{t('prototypeScreenHint')}}</p>
 </div>
 <div v-if="sourceFrame&&node" class="property-section prototype-panel">
  <h3>{{t('prototypeInteraction')}}</h3>
  <p class="prototype-source">{{sourceFrame.name}} / {{node.name}}</p>
  <label>{{t('prototypeTrigger')}}<select v-model="trigger" data-testid="prototype-trigger"><option value="click">{{t('prototypeClick')}}</option><option value="hover">{{t('prototypeHover')}}</option><option value="delay" :disabled="!isScreen">{{t('prototypeDelay')}}</option></select></label>
  <label v-if="trigger==='delay'">{{t('prototypeDelay')}} (ms)<input v-model.number="delay" type="number" min="100" max="60000" data-testid="prototype-delay"/></label>
  <label>{{t('prototypeAction')}}<select v-model="action" data-testid="prototype-action"><option value="navigate">{{t('prototypeNavigate')}}</option><option value="back">{{t('prototypeBack')}}</option></select></label>
  <label v-if="action==='navigate'">{{t('prototypeDestination')}}<select v-model="destination" data-testid="prototype-destination"><option disabled value="">{{t('prototypeDestination')}}</option><option v-for="n in screens.filter(n=>n.id!==sourceFrame?.id)" :key="n.id" :value="n.id">{{name(n.parentId!)}} / {{n.name}}</option></select></label>
  <label>{{t('prototypeTransition')}}<select v-model="transition" data-testid="prototype-transition"><option value="instant">{{t('prototypeInstant')}}</option><option value="dissolve">{{t('prototypeDissolve')}}</option><option value="slide">{{t('prototypeSlide')}}</option></select></label>
  <label v-if="transition!=='instant'">{{t('prototypeDuration')}} (ms)<input v-model.number="duration" type="number" min="0" max="2000" data-testid="prototype-duration"/></label>
  <div class="format-buttons"><button class="primary-button" :disabled="!valid" data-testid="prototype-save-link" @click="save">{{t('save')}}</button><button v-if="current" class="subtle-button" data-testid="prototype-remove-link" @click="emit('remove',current.id)">{{t('delete')}}</button></div>
 </div>
 <div class="property-section prototype-panel">
  <h3>{{t('prototypeConnections')}} · {{edges.length}}</h3>
  <p v-if="!edges.length" class="hint">{{t('prototypeEmpty')}}</p>
  <div v-for="edge in edges" :key="edge.id" class="prototype-connection">
   <button class="subtle-button" :title="name(edge.sourceId)" @click="emit('go',edge.sourceId)">{{name(edge.sourceId)}}</button>
   <span>→</span>
   <button v-if="edge.targetId" class="subtle-button" :title="name(edge.targetId)" @click="emit('go',edge.targetId)">{{name(edge.targetId)}}</button><span v-else>{{t('prototypeBack')}}</span>
  </div>
 </div>
</template>
<style scoped>
.prototype-panel{display:flex;flex-direction:column;gap:8px}.prototype-panel label{display:flex;flex-direction:column;gap:4px;color:var(--muted);font-size:11px}.prototype-panel select,.prototype-panel input{width:100%;min-width:0}.prototype-panel h3{margin-bottom:0}.prototype-source{overflow-wrap:anywhere;color:var(--muted);font-size:11px}.prototype-connection{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:5px;font-size:11px}.prototype-connection button{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;text-align:start}
</style>
