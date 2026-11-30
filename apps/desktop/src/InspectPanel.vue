<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { type DesignDocument, type SceneNode } from '@design-ex/document-model';
import { inspectNode } from './inspect';
import { writeClipboardText } from './platform';
const props=defineProps<{doc:DesignDocument;node?:SceneNode|null}>();
const {t}=useI18n();
const result=computed(()=>props.node?inspectNode(props.doc,props.node):null);
const mode=ref<'css'|'json'>('css'),status=ref('');
const code=computed(()=>result.value?.[mode.value]??'');
async function copy(){
 status.value='';try{const outcome=await writeClipboardText(code.value);status.value=t(outcome.system?'prototypeCopied':'prototypeCopyManual');}catch{status.value=t('prototypeCopyManual');}
}
</script>
<template>
 <div class="property-section inspect-panel">
  <h3>{{t('prototypeInspect')}}</h3>
  <p v-if="!result" class="hint">{{t('noSelection')}}</p>
  <template v-else>
   <strong>{{node?.name}}</strong>
   <div class="inspect-row"><span>{{t('position')}}</span><code>{{Number(result.properties.worldBounds.x.toFixed(2))}}, {{Number(result.properties.worldBounds.y.toFixed(2))}}</code></div>
   <div class="inspect-row"><span>{{t('frame')}}</span><code>{{Number(result.properties.width.toFixed(2))}} × {{Number(result.properties.height.toFixed(2))}}</code></div>
   <div class="inspect-row"><span>{{t('fill')}}</span><code>{{result.properties.fill}}</code></div>
   <div class="inspect-row"><span>{{t('opacity')}}</span><code>{{Math.round(result.properties.opacity*100)}}%</code></div>
   <div class="format-buttons"><button class="subtle-button" :class="{active:mode==='css'}" data-testid="inspect-css" @click="mode='css';status=''">CSS</button><button class="subtle-button" :class="{active:mode==='json'}" data-testid="inspect-json" @click="mode='json';status=''">JSON</button><button class="subtle-button" data-testid="inspect-copy" @click="copy">{{t('copy')}}</button></div>
   <textarea :value="code" readonly data-testid="inspect-code" :aria-label="mode.toUpperCase()" spellcheck="false"/>
   <p v-if="status" role="status" class="hint">{{status}}</p><p class="hint">{{t('prototypeInspectHint')}}</p>
  </template>
 </div>
</template>
<style scoped>
.inspect-panel{display:flex;flex-direction:column;gap:9px}.inspect-row{display:flex;justify-content:space-between;gap:8px;font-size:11px;color:var(--muted)}.inspect-row code{color:var(--text)}.inspect-panel textarea{width:100%;min-height:240px;resize:vertical;user-select:text;font:11px/1.6 var(--font-mono);white-space:pre;overflow:auto;padding:8px}.inspect-panel strong{overflow-wrap:anywhere}
</style>
