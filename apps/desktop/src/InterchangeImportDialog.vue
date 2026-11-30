<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { X } from '@lucide/vue';
import type { InputColorProfile } from '@design-ex/document-model';
import type { InterchangeImportOptions } from './interchange';
const props=defineProps<{name:string;busy:boolean;defaultProfile:InputColorProfile}>();
const emit=defineEmits<{close:[];import:[options:InterchangeImportOptions]}>();
const {t}=useI18n(),untaggedProfile=ref<InputColorProfile>(props.defaultProfile),assumeUnsupportedProfile=ref(false),dpi=ref(144),pages=ref(''),password=ref('');
function submit(){emit('import',{untaggedProfile:untaggedProfile.value,assumeUnsupportedProfile:assumeUnsupportedProfile.value,dpi:dpi.value,pages:pages.value,password:password.value});}
</script>
<template>
 <div class="modal-backdrop" @click.self="!busy&&emit('close')"><section class="modal export-modal" role="dialog" aria-modal="true" :aria-label="t('exchangeImport')" data-testid="interchange-import-dialog">
  <header><h2>{{t('exchangeImport')}}</h2><button class="icon-button" :disabled="busy" :aria-label="t('close')" @click="emit('close')"><X :size="17"/></button></header>
  <p class="exchange-filename">{{name}}</p><p class="hint">{{t('exchangeImportHint')}}</p>
  <template v-if="name.toLowerCase().endsWith('.pdf')">
   <label>{{t('pdfResolution')}}<select v-model.number="dpi" data-testid="pdf-import-dpi"><option v-for="value in [72,96,144,192,300]" :key="value" :value="value">{{value}} DPI</option></select></label>
   <label>{{t('pdfPages')}}<input v-model="pages" data-testid="pdf-import-pages" :placeholder="t('pdfPagesHint')" maxlength="1024"/></label>
   <label>{{t('pdfPassword')}}<input v-model="password" type="password" autocomplete="off" data-testid="pdf-import-password"/></label>
   <p class="hint">{{t('pdfImportHint')}}</p>
  </template>
  <template v-else>
   <label>{{t('untaggedProfile')}}<select v-model="untaggedProfile" data-testid="import-source-profile"><option value="srgb">sRGB</option><option value="display-p3">Display P3</option><option value="adobe-rgb">Adobe RGB (1998)</option></select></label>
   <p class="hint">{{t('colorConvertHint')}}</p>
   <label class="check-field"><input v-model="assumeUnsupportedProfile" type="checkbox" data-testid="import-assume-srgb"/>{{t('assumeSrgb')}}</label>
  </template>
  <button class="primary-button full-width" data-testid="confirm-interchange-import" :disabled="busy" @click="submit">{{t('exchangeImportNew')}}</button>
 </section></div>
</template>
