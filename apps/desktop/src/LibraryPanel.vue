<script setup lang="ts">
import { computed,ref,watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Plus,Component,ExternalLink,Trash2,Palette,Type,Search } from '@lucide/vue';
import { FONT_FAMILIES,emptyDesignSystem,type DesignDocument,type SceneNode,type DesignVariable,type SharedTextStyle } from '@design-ex/document-model';
import CommitInput from './CommitInput.vue';
const {t}=useI18n();
const props=defineProps<{doc:DesignDocument;selected:SceneNode|null}>();
const emit=defineEmits<{insert:[id:string];go:[id:string];createComponent:[];createVariable:[name:string,kind:'color'|'number',value:string|number];updateVariable:[id:string,patch:{name?:string;value?:string|number}];createTextStyle:[name:string,id:string];updateTextStyle:[id:string,patch:Partial<SharedTextStyle>];remove:[id:string,kind:'variable'|'textStyle']}>();
const section=ref<'components'|'variables'|'textStyles'>('components'),query=ref('');
const library=computed(()=>props.doc.designSystem??emptyDesignSystem());
const matches=(s:string)=>s.toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase());
const masters=computed(()=>Object.values(props.doc.nodes).filter(n=>n.component&&matches([n.name,n.component.variantSet,n.component.variantName].filter(Boolean).join(' '))).sort((a,b)=>((a.component?.variantSet??a.name)+' '+(a.component?.variantName??'')).localeCompare((b.component?.variantSet??b.name)+' '+(b.component?.variantName??''))));
const variables=computed(()=>Object.values(library.value.variables).filter(v=>matches(v.name)).sort((a,b)=>a.name.localeCompare(b.name)));
const textStyles=computed(()=>Object.values(library.value.textStyles).filter(v=>matches(v.name)).sort((a,b)=>a.name.localeCompare(b.name)));
const variableName=ref(''),variableKind=ref<'color'|'number'>('color'),variableColor=ref('#6485e8'),variableNumber=ref('16'),styleName=ref('');
watch(()=>Object.keys(library.value.variables).length,(count,old)=>{if(count>old)variableName.value='';});
watch(()=>Object.keys(library.value.textStyles).length,(count,old)=>{if(count>old)styleName.value='';});
function addVariable(){const n=variableName.value.trim();if(!n)return;const value=variableKind.value==='color'?variableColor.value:Number(variableNumber.value);if(variableKind.value==='number'&&(!Number.isFinite(value)||!String(variableNumber.value).trim()))return;emit('createVariable',n,variableKind.value,value);}
function valueChange(v:DesignVariable,e:Event){const raw=(e.target as HTMLInputElement).value;emit('updateVariable',v.id,{value:v.kind==='color'?raw:Number(raw)});}
function addStyle(){if(props.selected?.type==='text'&&styleName.value.trim())emit('createTextStyle',styleName.value.trim(),props.selected.id);}
function uses(id:string){return Object.values(props.doc.nodes).filter(n=>Object.values(n.bindings??{}).includes(id)).length;}
</script>
<template>
 <div class="library-panel">
  <div class="library-sections" role="tablist" :aria-label="t('designLibrary')">
   <button :class="{active:section==='components'}" role="tab" :aria-selected="section==='components'" data-testid="library-components" @click="section='components'" :title="t('components')"><Component :size="13"/>{{t('components')}}</button>
   <button :class="{active:section==='variables'}" role="tab" :aria-selected="section==='variables'" data-testid="library-variables" @click="section='variables'" :title="t('variables')"><Palette :size="13"/>{{t('variables')}}</button>
   <button :class="{active:section==='textStyles'}" role="tab" :aria-selected="section==='textStyles'" data-testid="library-text-styles" @click="section='textStyles'" :title="t('textStyles')"><Type :size="13"/>{{t('textStyles')}}</button>
  </div>
  <label class="library-search"><Search :size="13"/><input v-model="query" :placeholder="t('searchLibrary')" data-testid="library-search"/></label>
  <template v-if="section==='components'">
   <button class="subtle-button full-width" data-testid="library-create-component" :disabled="!selected" @click="emit('createComponent')"><Plus :size="14"/>{{t('createComponent')}}</button>
   <p class="hint compact" v-if="!masters.length">{{t('emptyComponents')}}</p>
   <div v-for="n in masters" :key="n.id" class="library-entry component-card" :data-component-id="n.id">
    <div class="library-entry-title"><Component :size="15"/><div><strong>{{n.name}}</strong><small v-if="n.component?.variantSet">{{n.component.variantSet}} / {{n.component.variantName}}</small></div></div>
    <div class="library-entry-actions"><button class="subtle-button" :data-testid="`library-insert-${n.id}`" @click="emit('insert',n.id)"><Plus :size="12"/>{{t('insertInstance')}}</button><button class="icon-button" :title="t('goMainComponent')" :aria-label="t('goMainComponent')" @click="emit('go',n.id)"><ExternalLink :size="13"/></button></div>
   </div>
  </template>
  <template v-else-if="section==='variables'">
   <div class="library-create"><h3>{{t('newVariable')}}</h3><input v-model="variableName" data-testid="variable-name" :placeholder="t('name')" maxlength="256"/><select v-model="variableKind" data-testid="variable-kind"><option value="color">{{t('colorVariable')}}</option><option value="number">{{t('numberVariable')}}</option></select><input v-if="variableKind==='color'" v-model="variableColor" data-testid="variable-value" placeholder="#6485e8"/><input v-else v-model="variableNumber" data-testid="variable-value" type="number" min="0" max="1000000"/><button class="primary-button full-width" data-testid="create-variable" :disabled="!variableName.trim()" @click="addVariable"><Plus :size="14"/>{{t('addVariable')}}</button></div>
   <p class="hint compact" v-if="!variables.length">{{t('emptyVariables')}}</p>
   <div v-for="v in variables" :key="v.id" class="library-entry" :data-variable-id="v.id"><div class="library-entry-title"><span v-if="v.kind==='color'" class="variable-swatch" :style="{background:v.value}"/><span v-else class="variable-number">#</span><CommitInput :value="v.name" :aria-label="t('name')" :data-testid="`variable-name-${v.id}`" @change="emit('updateVariable',v.id,{name:($event.target as HTMLInputElement).value})"/><button class="icon-button small" :title="t('delete')" :disabled="uses(v.id)>0" :aria-label="t('delete')" @click="emit('remove',v.id,'variable')"><Trash2 :size="13"/></button></div>
    <CommitInput :type="v.kind==='number'?'number':'text'" :value="v.value" :data-testid="`variable-value-${v.id}`" :aria-label="t('variableValue')" @change="valueChange(v,$event)"/><small class="library-uses">{{t('bindingCount',{count:uses(v.id)})}}</small>
   </div>
  </template>
  <template v-else>
   <div class="library-create"><h3>{{t('newTextStyle')}}</h3><input v-model="styleName" :placeholder="t('name')" data-testid="text-style-name" maxlength="256"/><button class="primary-button full-width" data-testid="create-text-style" :disabled="selected?.type!=='text'||!styleName.trim()" @click="addStyle"><Plus :size="14"/>{{t('captureTextStyle')}}</button><p class="hint compact">{{t('textStyleCaptureHint')}}</p></div>
   <div v-for="style in textStyles" :key="style.id" class="library-entry" :data-style-id="style.id"><div class="library-entry-title"><Type :size="14"/><CommitInput :value="style.name" :aria-label="t('name')" @change="emit('updateTextStyle',style.id,{name:($event.target as HTMLInputElement).value})"/><button class="icon-button small" :title="t('delete')" :aria-label="t('delete')" :disabled="uses(style.id)>0" @click="emit('remove',style.id,'textStyle')"><Trash2 :size="13"/></button></div>
    <label class="library-field">{{t('fontFamilyLabel')}}<select :value="style.fontFamily" :data-testid="`style-font-${style.id}`" @change="emit('updateTextStyle',style.id,{fontFamily:($event.target as HTMLSelectElement).value})"><option v-if="!FONT_FAMILIES.some(f=>f===style.fontFamily)">{{style.fontFamily}}</option><option v-for="font in FONT_FAMILIES" :key="font">{{font}}</option></select></label>
    <label class="library-field">{{t('fontSize')}}<CommitInput type="number" min=".1" max="10000" :value="style.fontSize" :data-testid="`style-size-${style.id}`" @change="emit('updateTextStyle',style.id,{fontSize:($event.target as HTMLInputElement).valueAsNumber})"/></label>
    <label class="library-field">{{t('lineHeight')}}<CommitInput type="number" step=".1" min=".5" max="5" :value="style.paragraphFormat?.lineHeight??1.2" @change="emit('updateTextStyle',style.id,{paragraphFormat:{...style.paragraphFormat,lineHeight:($event.target as HTMLInputElement).valueAsNumber}})"/></label>
    <small class="library-uses">{{t('bindingCount',{count:uses(style.id)})}}</small>
   </div>
   <p v-if="!textStyles.length" class="hint compact">{{t('emptyTextStyles')}}</p>
  </template>
 </div>
</template>
