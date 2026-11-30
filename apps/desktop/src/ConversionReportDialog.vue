<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { X } from '@lucide/vue';
import type { ConversionReport } from './interchange';
defineProps<{report:ConversionReport}>();
const emit=defineEmits<{close:[]}>(),{t}=useI18n();
</script>
<template>
 <div class="modal-backdrop" @click.self="emit('close')"><section class="modal exchange-report" role="dialog" aria-modal="true" :aria-label="t('conversionReport')" data-testid="conversion-report">
  <header><h2>{{t('conversionReport')}}</h2><button class="icon-button" data-testid="close-conversion-report" :aria-label="t('close')" @click="emit('close')"><X :size="17"/></button></header>
  <p class="exchange-filename">{{report.name}}</p>
  <dl class="exchange-facts"><div><dt>{{t('exportFormat')}}</dt><dd>{{report.format.toUpperCase()}} · {{t(report.direction==='import'?'exchangeImport':'export')}}</dd></div><div><dt>{{t('pages')}}</dt><dd>{{report.pages}}</dd></div><div><dt>{{t('layers')}}</dt><dd>{{report.layers}}</dd></div><div><dt>{{t('workingProfile')}}</dt><dd>sRGB</dd></div></dl>
  <p class="hint">{{t('conversionReportHint')}}</p>
  <ul v-if="report.warnings.length" class="exchange-warning-list"><li v-for="(item,index) in report.warnings" :key="index"><strong v-if="item.layer">{{item.layer}}</strong><p>{{item.message}}</p><code>{{item.code}}</code></li></ul>
  <p v-else class="hint">{{t('exchangeNoWarnings')}}</p>
  <button class="primary-button full-width" @click="emit('close')">{{t('close')}}</button>
 </section></div>
</template>
