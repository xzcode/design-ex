<script setup lang="ts">
import { computed,ref,watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { instanceRoot,componentRoot,subtree,type DesignDocument,type SceneNode,type OverrideGroup } from '@design-ex/document-model';
import { Diamond,Component,ExternalLink,RotateCcw,Unlink,Plus } from '@lucide/vue';
const {t}=useI18n();
const props=defineProps<{doc:DesignDocument;node:SceneNode}>();
const emit=defineEmits<{create:[];insert:[id:string];variant:[id:string,set:string,name:string];switch:[id:string,source:string];go:[id:string];reset:[id:string,group?:OverrideGroup];detach:[id:string];remove:[id:string]}>();
const root=computed(()=>instanceRoot(props.doc.nodes,props.node.id));
const source=computed(()=>props.node.componentLink?props.doc.nodes[props.node.componentLink.sourceId]:undefined);
const master=computed(()=>root.value?props.doc.nodes[root.value.instanceOf!]:undefined);
const enclosingMaster=computed(()=>componentRoot(props.doc.nodes,props.node.id));
const variants=computed(()=>master.value?.component?.variantSet?Object.values(props.doc.nodes).filter(n=>n.component?.variantSet===master.value!.component!.variantSet).sort((a,b)=>(a.component?.variantName??'').localeCompare(b.component?.variantName??'')):[]);
const variantSet=ref(''),variantName=ref('');
watch(()=>[props.node.id,props.node.component?.variantSet,props.node.component?.variantName],()=>{variantSet.value=props.node.component?.variantSet??'';variantName.value=props.node.component?.variantName??'';},{immediate:true});
const invalidVariant=computed(()=>!!variantSet.value.trim()!==!!variantName.value.trim());
const count=computed(()=>props.node.component?Object.values(props.doc.nodes).filter(n=>n.instanceOf===props.node.id).length:0);
const totalOverrides=computed(()=>root.value?subtree(props.doc.nodes,root.value.id).reduce((n,id)=>n+(props.doc.nodes[id].componentLink?.overrides.length??0),0):0);
</script>
<template>
 <section class="property-section component-section">
  <template v-if="node.component">
   <h3 class="component-heading"><Component :size="14"/>{{t('mainComponent')}}</h3>
   <div class="component-note">{{t('instanceCount',{count})}}</div>
   <button class="subtle-button full-width" data-testid="insert-instance" @click="emit('insert',node.id)"><Plus :size="14"/>{{t('insertInstance')}}</button>
   <div class="component-fields">
    <label>{{t('variantSet')}}<input v-model="variantSet" data-testid="variant-set" :placeholder="t('optional')" maxlength="256"/></label>
    <label>{{t('variantName')}}<input v-model="variantName" data-testid="variant-name" :placeholder="t('optional')" maxlength="256"/></label>
    <button class="subtle-button full-width" data-testid="save-variant" :disabled="invalidVariant" @click="emit('variant',node.id,variantSet,variantName)">{{t('applyVariant')}}</button>
   </div>
   <button class="subtle-button full-width" data-testid="remove-main-component" :disabled="count>0" @click="emit('remove',node.id)">{{t('removeComponent')}}</button>
  </template>
  <template v-else-if="root">
   <h3 class="component-heading"><Diamond :size="14"/>{{t(node.instanceOf?'componentInstance':'instanceLayer')}}</h3>
   <div class="component-reference"><span>{{master?.name}}</span><button class="icon-button small" data-testid="go-main-component" :title="t('goMainComponent')" :aria-label="t('goMainComponent')" @click="emit('go',source?.id??root.instanceOf!)"><ExternalLink :size="13"/></button></div>
   <label v-if="node.instanceOf&&variants.length>1" class="paragraph-field">{{t('variantName')}}<select data-testid="switch-variant" :value="node.instanceOf" @change="emit('switch',node.id,($event.target as HTMLSelectElement).value)"><option v-for="v in variants" :key="v.id" :value="v.id">{{v.component?.variantName}}</option></select></label>
   <div v-if="node.componentLink?.overrides.length" class="override-list"><div class="layout-subheading">{{t('overrides')}}</div>
    <div v-for="g in node.componentLink.overrides" :key="g" class="override-row"><span>{{t('override_'+g)}}</span><button class="icon-button small" :data-testid="`reset-override-${g}`" :title="t('resetOverride')" :aria-label="t('resetOverride')+' '+t('override_'+g)" @click="emit('reset',node.id,g)"><RotateCcw :size="12"/></button></div>
   </div>
   <button class="subtle-button full-width" data-testid="reset-all-overrides" :disabled="node.instanceOf?totalOverrides===0:!node.componentLink?.overrides.length" @click="emit('reset',node.id)">{{t('resetOverrides')}}</button>
   <button class="subtle-button full-width" data-testid="detach-instance" @click="emit('detach',root.id)"><Unlink :size="13"/>{{t('detachInstance')}}</button>
   <p class="hint compact">{{t('instanceStructureHint')}}</p>
  </template>
  <template v-else-if="enclosingMaster">
   <h3 class="component-heading"><Component :size="14"/>{{t('mainComponentLayer')}}</h3>
   <button class="subtle-button full-width" @click="emit('go',enclosingMaster.id)">{{t('goMainComponent')}}</button>
  </template>
  <template v-else>
   <h3>{{t('component')}}</h3><button class="subtle-button full-width" data-testid="create-component" @click="emit('create')"><Component :size="14"/>{{t('createComponent')}}</button>
  </template>
 </section>
</template>
