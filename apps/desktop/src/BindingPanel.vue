<script setup lang="ts">
import {computed} from 'vue';
import {useI18n} from 'vue-i18n';
import {Link2,Library} from '@lucide/vue';
import {emptyDesignSystem,type DesignDocument,type SceneNode,type BindingField} from '@design-ex/document-model';
const {t}=useI18n(),props=defineProps<{doc:DesignDocument;node:SceneNode}>();
const emit=defineEmits<{bind:[field:BindingField,id:string|null];library:[]}>();
const lib=computed(()=>props.doc.designSystem??emptyDesignSystem());
const fields=computed(()=>{
 const n=props.node,paint=['frame','rectangle','ellipse','path','text'].includes(n.type);
 const result:{field:BindingField;label:string;entries:{id:string;name:string}[]}[]=[];
 const vars=Object.values(lib.value.variables),colors=vars.filter(v=>v.kind==='color'),numbers=vars.filter(v=>v.kind==='number');
 if(paint)result.push({field:'fill',label:'fill',entries:colors},{field:'stroke',label:'stroke',entries:colors},{field:'strokeWidth',label:'strokeWidth',entries:numbers.filter(v=>Number(v.value)<=10000)});
 result.push({field:'opacity',label:'opacity',entries:numbers.filter(v=>Number(v.value)<=1)});
 if(['rectangle','frame'].includes(n.type))result.push({field:'cornerRadius',label:'radius',entries:numbers});
 if(n.type==='text')result.push({field:'textStyle',label:'typography',entries:Object.values(lib.value.textStyles)});
 return result.filter(row=>row.entries.length||n.bindings?.[row.field]);
});
</script>
<template>
 <section class="property-section binding-section">
  <h3><Link2 :size="13"/>{{t('styleBindings')}}<button class="icon-button small" :title="t('designLibrary')" :aria-label="t('designLibrary')" @click="emit('library')"><Library :size="13"/></button></h3>
  <p v-if="!fields.length" class="hint compact">{{t('bindingHint')}}</p>
  <label v-for="f in fields" :key="f.field" class="paragraph-field">{{t(f.label)}}<select :data-testid="`bind-${f.field}`" :value="node.bindings?.[f.field]??''" @change="emit('bind',f.field,($event.target as HTMLSelectElement).value||null)"><option value="">{{t('unbound')}}</option><option v-for="entry in f.entries" :key="entry.id" :value="entry.id">{{entry.name}}</option></select></label>
 </section>
</template>
