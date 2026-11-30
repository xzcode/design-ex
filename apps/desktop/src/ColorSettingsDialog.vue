<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { X } from '@lucide/vue';
import { defaultColorSettings, type ColorSettings, type InputColorProfile } from '@design-ex/document-model';
const props=defineProps<{settings?:ColorSettings}>(),emit=defineEmits<{close:[];change:[settings:ColorSettings]}>(),{t}=useI18n();
const settings=computed(()=>props.settings??defaultColorSettings());
function change(event:Event){emit('change',{...settings.value,untaggedProfile:(event.target as HTMLSelectElement).value as InputColorProfile});}
</script>
<template>
 <div class="modal-backdrop" @click.self="emit('close')"><section class="modal export-modal" role="dialog" aria-modal="true" :aria-label="t('colorSettings')" data-testid="color-settings-dialog">
  <header><h2>{{t('colorSettings')}}</h2><button class="icon-button" data-testid="color-settings-close" :aria-label="t('close')" @click="emit('close')"><X :size="17"/></button></header>
  <dl class="exchange-facts"><div><dt>{{t('workingProfile')}}</dt><dd>sRGB</dd></div><div><dt>{{t('renderingIntent')}}</dt><dd>{{t('relativeColorimetric')}}</dd></div></dl>
  <label>{{t('untaggedProfile')}}<select :value="settings.untaggedProfile" data-testid="document-source-profile" @change="change"><option value="srgb">sRGB</option><option value="display-p3">Display P3</option><option value="adobe-rgb">Adobe RGB (1998)</option></select></label>
  <p class="hint">{{t('profilePreferenceHint')}}</p>
  <template v-if="settings.source"><h3>{{t('sourceProfile')}}</h3><p data-testid="source-profile-name">{{settings.source.name}}</p><p class="hint">{{t(settings.source.treatment==='converted'?'profileConverted':'profileAssumed')}}</p><p v-if="settings.source.iccBase64" class="hint">{{t('profileRetained')}}</p></template>
  <p class="hint">{{t('colorScope')}}</p>
  <button class="primary-button full-width" @click="emit('close')">{{t('close')}}</button>
 </section></div>
</template>
