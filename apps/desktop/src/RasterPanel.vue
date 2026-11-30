<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { createRasterData, selectionBounds, type SceneNode, type PixelSelection, type BrushSettings } from '@design-ex/document-model';
export type PixelTool='brush'|'pencil'|'eraser'|'clone'|'heal'|'rectangle'|'ellipse'|'lasso'|'move'|'hand'|'select';
const props=defineProps<{node:SceneNode|null;brush:BrushSettings;tool:PixelTool;selection:PixelSelection|null;busy:boolean;target?:'pixels'|'mask'|'retouch';retouchName?:string}>();
const emit=defineEmits<{create:[w:number,h:number];convert:[];brush:[value:BrushSettings];tool:[value:PixelTool];source:[];operation:[kind:'clear'|'copy'|'crop'|'select-all'|'deselect'|'move',dx?:number,dy?:number]}>();
const {t}=useI18n();
const width=ref(1024),height=ref(768),dx=ref(0),dy=ref(0);
const validSize=computed(()=>{try{createRasterData(Number(width.value),Number(height.value));return true;}catch{return false;}});
const raster=computed(()=>props.node?.raster);
const bounds=computed(()=>raster.value&&props.selection?selectionBounds(props.selection,raster.value):null);
function update(patch:Partial<BrushSettings>){emit('brush',{...props.brush,...patch});}
function number(e:Event){return (e.target as HTMLInputElement).valueAsNumber;}
</script>
<template>
 <div class="property-section pixel-panel">
  <h3>{{t('pixelLayer')}}</h3>
  <template v-if="raster">
   <strong class="pixel-layer-name">{{node?.name}}</strong>
   <div class="pixel-stat"><span>{{t('pixelResolution')}}</span><code>{{raster.pixelWidth}} × {{raster.pixelHeight}}</code></div>
   <div class="pixel-stat"><span>{{t('pixelTiles')}}</span><code>{{Object.keys(raster.tiles).length}} / {{Math.ceil(raster.pixelWidth/256)*Math.ceil(raster.pixelHeight/256)}}</code></div>
  </template>
  <template v-else>
   <p class="hint">{{t('pixelChooseLayer')}}</p>
   <button v-if="node?.assetId&&(node.type==='image'||node.type==='raster')" class="primary-button full-width" data-testid="pixel-convert" :disabled="busy" @click="emit('convert')">{{t('pixelConvert')}}</button>
  </template>
  <label class="pixel-field"><span>{{t('pixelWidth')}} / {{t('pixelHeight')}}</span><div class="pixel-pair"><input v-model.number="width" type="number" min="1" max="32768" data-testid="pixel-new-width" :aria-label="t('pixelWidth')"/><input v-model.number="height" type="number" min="1" max="32768" data-testid="pixel-new-height" :aria-label="t('pixelHeight')"/></div></label>
  <button class="subtle-button full-width" data-testid="pixel-new-layer" :disabled="!validSize||busy" @click="emit('create',Number(width),Number(height))">{{t('pixelNewLayer')}}</button>
 </div>
 <div v-if="raster" class="property-section pixel-panel">
  <h3>{{t('pixelBrushSettings')}}</h3>
  <p v-if="target==='mask'" class="mask-paint-state" data-testid="mask-paint-state">{{t('maskPaintHint')}}</p>
  <p v-if="target==='retouch'" class="mask-paint-state" data-testid="retouch-paint-state">{{t('photoRetouch')}}: {{retouchName}}</p>
  <label v-if="target!=='mask'&&tool!=='clone'&&tool!=='heal'" class="pixel-field pixel-color"><span>{{t('pixelColor')}}</span><input type="color" :value="brush.color" data-testid="pixel-color" @input="update({color:($event.target as HTMLInputElement).value})"/><code>{{brush.color.toUpperCase()}}</code></label>
  <label class="pixel-field"><span>{{t('pixelSize')}} (px)</span><div class="pixel-slider"><input type="range" min="1" max="512" :value="brush.size" @input="update({size:number($event)})"/><input type="number" min="1" max="512" :value="brush.size" data-testid="pixel-brush-size" @change="update({size:Math.max(1,Math.min(512,number($event)||1))})"/></div></label>
  <label class="pixel-field"><span>{{t('pixelHardness')}} (%)</span><div class="pixel-slider"><input type="range" min="0" max="100" :value="Math.round(brush.hardness*100)" :disabled="tool==='pencil'" @input="update({hardness:number($event)/100})"/><input type="number" min="0" max="100" :disabled="tool==='pencil'" :value="Math.round(brush.hardness*100)" data-testid="pixel-hardness" @change="update({hardness:Math.max(0,Math.min(100,number($event)||0))/100})"/></div></label>
  <label class="pixel-field"><span>{{t('opacity')}} (%)</span><div class="pixel-slider"><input type="range" min="0" max="100" :value="Math.round(brush.opacity*100)" @input="update({opacity:number($event)/100})"/><input type="number" min="0" max="100" :value="Math.round(brush.opacity*100)" data-testid="pixel-opacity" @change="update({opacity:Math.max(0,Math.min(100,number($event)||0))/100})"/></div></label>
  <template v-if="tool==='clone'||tool==='heal'">
   <button class="subtle-button full-width" data-testid="clone-set-source" :disabled="busy||target==='mask'" @click="emit('source')">{{t('cloneSetSource')}}</button>
   <p class="hint compact">{{t(tool==='heal'?'photoHealHint':target==='retouch'?'photoSampleHint':'cloneHint')}}</p>
  </template>
  <p v-else class="hint compact">{{t('pixelBrushHint')}}</p>
 </div>
 <div v-if="raster" class="property-section pixel-panel">
  <h3>{{t('pixelSelection')}}</h3>
  <div class="pixel-stat"><span>{{t('pixelSelection')}}</span><code data-testid="pixel-selection-size">{{bounds?bounds.width+' × '+bounds.height:t('pixelNoSelection')}}</code></div>
  <div class="pixel-pair"><button class="subtle-button" data-testid="pixel-select-all" @click="emit('operation','select-all')">{{t('pixelSelectAll')}}</button><button class="subtle-button" data-testid="pixel-deselect" :disabled="!selection" @click="emit('operation','deselect')">{{t('pixelDeselect')}}</button></div>
  <div class="pixel-pair"><button class="subtle-button" data-testid="pixel-clear" :disabled="!selection||busy" @click="emit('operation','clear')">{{t(target==='mask'?'maskRevealSelection':'pixelClear')}}</button><button class="subtle-button" data-testid="pixel-copy" :disabled="target!=='pixels'||!selection||busy" @click="emit('operation','copy')">{{t('pixelCopyLayer')}}</button></div>
  <button class="subtle-button full-width" data-testid="pixel-crop" :disabled="target!=='pixels'||!!node?.photo&&selection?.kind!=='rectangle'||!bounds?.width||!bounds?.height||busy" @click="emit('operation','crop')">{{t('pixelCrop')}}</button>
  <label class="pixel-field"><span>{{t('pixelMove')}} (px)</span><div class="pixel-pair"><input v-model.number="dx" type="number" data-testid="pixel-move-x" aria-label="X"/><input v-model.number="dy" type="number" data-testid="pixel-move-y" aria-label="Y"/></div></label>
  <button class="subtle-button full-width" data-testid="pixel-move-apply" :disabled="target==='mask'||!selection||busy||!Number.isInteger(dx)||!Number.isInteger(dy)||(!dx&&!dy)" @click="emit('operation','move',dx,dy)">{{t('pixelMove')}}</button>
  <p class="hint compact">{{t('pixelSelectionHint')}}</p>
  <p v-if="node?.photo" class="hint compact">{{t('photoSelectionHint')}}</p>
 </div>
</template>
<style scoped>
.pixel-panel{display:flex;flex-direction:column;gap:9px}.pixel-panel h3{margin-bottom:0}.pixel-layer-name{overflow-wrap:anywhere}.pixel-stat{display:flex;justify-content:space-between;gap:8px;color:var(--muted);font-size:11px}.pixel-stat code{color:var(--text)}.pixel-field{display:flex;flex-direction:column;gap:5px;color:var(--muted);font-size:11px}.pixel-pair{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:6px}.pixel-slider{display:grid;grid-template-columns:minmax(0,1fr) 59px;align-items:center;gap:7px}.pixel-panel input{min-width:0;width:100%}.pixel-panel button{white-space:normal;min-width:0}.pixel-color{flex-direction:row;align-items:center}.pixel-color input{width:36px;min-height:26px;padding:2px}.pixel-color code{margin-inline-start:auto}
.mask-paint-state{color:#448ff0;font-size:11px;line-height:1.5;border:1px solid var(--border);border-radius:6px;padding:7px}</style>
