<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Eye, EyeOff, ChevronUp, ChevronDown, Trash2, Plus, SlidersHorizontal, Brush, Image } from '@lucide/vue';
import { MAX_PHOTO_LAYERS, type SceneNode, type AdjustmentLayer } from '@design-ex/document-model';
const props=defineProps<{node:SceneNode|null;busy:boolean;adjustmentId?:string;retouchId?:string}>();
const emit=defineEmits<{
 add:[kind:'adjustment'|'retouch'];editAdjustment:[id?:string];editRetouch:[id:string];
 update:[id:string,patch:Partial<Pick<AdjustmentLayer,'name'|'visible'|'opacity'>>];
 reorder:[id:string,direction:-1|1];remove:[id:string];source:[action:'embed'|'edit'|'restore'|'replace'|'release'|'convert']
}>();
const {t}=useI18n();
const a=computed(()=>props.node?.photo?.adjustments??[]),r=computed(()=>props.node?.photo?.retouches??[]);
const sections=computed(()=>[{kind:'adjustment' as const,rows:[...a.value].reverse()},{kind:'retouch' as const,rows:[...r.value].reverse()}]);
const full=computed(()=>a.value.length+r.value.length>=MAX_PHOTO_LAYERS);
function rename(id:string,e:Event,old:string){const input=e.target as HTMLInputElement,v=input.value.trim();if(v)emit('update',id,{name:v});else input.value=old;}
function opacity(id:string,e:Event){const n=(e.target as HTMLInputElement).valueAsNumber;if(Number.isFinite(n))emit('update',id,{opacity:Math.max(0,Math.min(1,n/100))});}
</script>
<template>
 <div class="property-section photo-panel">
  <h3>{{t('photoSource')}}</h3>
  <p v-if="!node?.raster" class="hint">{{t('imageConvertHint')}}</p>
  <button v-if="!node?.raster&&node?.assetId&&(node.type==='image'||node.type==='raster')" class="primary-button" :disabled="busy" data-testid="photo-convert" @click="emit('source','convert')">{{t('pixelConvert')}}</button>
  <template v-if="node?.raster">
   <div class="photo-source-title"><Image :size="15"/><strong>{{node.name}}</strong><small>{{node.raster.pixelWidth}} × {{node.raster.pixelHeight}}</small></div>
   <template v-if="node.photo?.embeddedSource">
    <p class="hint">{{t('photoEmbeddedHint')}}</p>
    <div class="photo-actions"><button class="primary-button" :disabled="busy" data-testid="photo-edit-source" @click="emit('source','edit')">{{t('photoEditSource')}}</button><button class="subtle-button" :disabled="busy" data-testid="photo-restore-source" @click="emit('source','restore')">{{t('photoRestore')}}</button></div>
    <button class="subtle-button" :disabled="busy" data-testid="photo-replace-source" @click="emit('source','replace')">{{t('photoReplace')}}</button>
    <button class="subtle-button" :disabled="busy" data-testid="photo-release-source" @click="emit('source','release')">{{t('photoRelease')}}</button>
   </template>
   <button v-else class="primary-button" :disabled="busy" data-testid="photo-embed-source" @click="emit('source','embed')">{{t('photoEmbed')}}</button>
  </template>
 </div>
 <template v-if="node?.raster">
  <div v-for="section in sections" :key="section.kind" class="property-section photo-panel">
   <div class="photo-heading"><h3>{{t(section.kind==='adjustment'?'photoAdjustments':'photoRetouches')}}</h3><button class="icon-button" :disabled="busy||full" :data-testid="'photo-add-'+section.kind" :aria-label="t(section.kind==='adjustment'?'photoAddAdjustment':'photoAddRetouch')" :title="t(section.kind==='adjustment'?'photoAddAdjustment':'photoAddRetouch')" @click="emit('add',section.kind)"><Plus :size="16"/></button></div>
   <p class="hint compact">{{t(section.kind==='adjustment'?'photoAdjustmentHint':'photoRetouchHint')}}</p>
   <div v-for="(layer,i) in section.rows" :key="layer.id" class="photo-layer" :class="{active:layer.id===(section.kind==='adjustment'?adjustmentId:retouchId)}" :data-testid="'photo-'+section.kind" :data-layer-id="layer.id">
    <div class="photo-row">
     <button class="icon-button" :disabled="busy" :aria-label="t(layer.visible?'hide':'show')" data-testid="photo-visible" @click="emit('update',layer.id,{visible:!layer.visible})"><component :is="layer.visible?Eye:EyeOff" :size="14"/></button>
     <input :value="layer.name" maxlength="1024" :disabled="busy" :aria-label="t('rename')" data-testid="photo-layer-name" @change="rename(layer.id,$event,layer.name)"/>
     <button class="icon-button" :disabled="busy" :aria-label="t('delete')" data-testid="photo-delete" @click="emit('remove',layer.id)"><Trash2 :size="14"/></button>
    </div>
    <div class="photo-row">
     <button class="subtle-button photo-edit" data-testid="photo-edit-layer" :disabled="busy||section.kind==='retouch'&&!layer.visible" @click="section.kind==='adjustment'?emit('editAdjustment',layer.id):emit('editRetouch',layer.id)"><component :is="section.kind==='adjustment'?SlidersHorizontal:Brush" :size="14"/>{{t('edit')}}</button>
     <input type="number" min="0" max="100" step="1" :disabled="busy" :value="Math.round(layer.opacity*100)" :aria-label="t('opacity')"  :title="t('opacity')+' (%)'" data-testid="photo-opacity" @change="opacity(layer.id,$event)"/>
     <button class="icon-button" :disabled="busy||i===0" :aria-label="t('up')" data-testid="photo-up" @click="emit('reorder',layer.id,1)"><ChevronUp :size="14"/></button>
     <button class="icon-button" :disabled="busy||i===section.rows.length-1" :aria-label="t('down')" data-testid="photo-down" @click="emit('reorder',layer.id,-1)"><ChevronDown :size="14"/></button>
    </div>
   </div>
   <button v-if="section.kind==='adjustment'" class="subtle-button" :disabled="busy" data-testid="photo-base-adjustments" @click="emit('editAdjustment')">{{t('photoBaseAdjustments')}}</button>
   <button v-if="section.kind==='retouch'" class="subtle-button" :disabled="busy" data-testid="photo-paint-source" @click="emit('source','edit')">{{t('photoEditSource')}}</button>
  </div>
  <p v-if="full" class="hint">{{t('photoLayerLimit')}}</p>
 </template>
</template>
<style scoped>
.photo-panel{display:flex;flex-direction:column;gap:8px}.photo-panel h3{margin:0}.photo-heading,.photo-source-title,.photo-row{display:flex;align-items:center;gap:5px}.photo-heading h3,.photo-source-title strong{flex:1;min-width:0;overflow-wrap:anywhere}.photo-source-title small{color:var(--muted);font-size:10px}.photo-actions{display:grid;grid-template-columns:1fr 1fr;gap:6px}.photo-panel button{min-width:0;white-space:normal}.photo-layer{border:1px solid var(--border);border-radius:6px;padding:6px;display:flex;flex-direction:column;gap:5px}.photo-layer.active{border-color:#448ff0}.photo-row input{flex:1;min-width:0;width:0;padding:4px;font-size:11px}.photo-row input[type=number]{flex:0 0 47px;width:47px}.photo-edit{display:flex;align-items:center;justify-content:center;gap:5px;flex:1}.photo-row .icon-button{width:24px;height:24px;padding:3px;flex-shrink:0}
</style>
