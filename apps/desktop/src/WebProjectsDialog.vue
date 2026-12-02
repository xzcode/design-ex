<script setup lang="ts">
import {computed,onMounted,ref} from 'vue';
import {useI18n} from 'vue-i18n';
import {X,Plus,FolderOpen,Download,Trash2,RefreshCw,HardDrive,ShieldCheck,Clock,Search} from '@lucide/vue';
import {webWorkspace,WorkspaceConflict,type WorkspaceEntry,type ProjectReference} from './web-workspace';
import {browserStorageInfo,requestPersistentStorage,networkOnline,offlineCache,updateWaiting,webInstallAvailable,installWebApp} from './web-runtime';
import {downloadBytes} from './platform';
const props=defineProps<{current:ProjectReference|null;dirty:boolean;opening:boolean}>();
const emit=defineEmits<{close:[];open:[entry:WorkspaceEntry];create:[];import:[];save:[];download:[]}>();
const {t}=useI18n(),entries=ref<WorkspaceEntry[]>([]),query=ref(''),tab=ref<'project'|'draft'>('project'),working=ref(false),error=ref(''),message=ref(''),removeTarget=ref<WorkspaceEntry>(),storage=ref<Awaited<ReturnType<typeof browserStorageInfo>>>();
const filtered=computed(()=>entries.value.filter(e=>e.kind===tab.value&&e.name.toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase())));
const draftCount=computed(()=>entries.value.filter(e=>e.kind==='draft').length);
const formatBytes=(n:number)=>n>=1024*1024?(n/(1024*1024)).toFixed(1)+' MiB':Math.max(0,n/1024).toFixed(1)+' KiB';
function labelError(e:unknown){return e instanceof WorkspaceConflict?t('webConflict'):e instanceof Error?e.message:String(e);}
async function refresh(){working.value=true;error.value='';try{entries.value=await webWorkspace.list();storage.value=await browserStorageInfo();}catch(e){error.value=labelError(e);}finally{working.value=false;}}
async function act(fn:()=>Promise<void>){if(working.value)return;working.value=true;error.value='';message.value='';try{await fn();}catch(e){error.value=labelError(e);}finally{working.value=false;}}
async function download(e:WorkspaceEntry){await act(async()=>{const data=await webWorkspace.read(e,e.kind);downloadBytes(data.bytes,(data.entry.name.replace(/[\\/:*?"<>|]/g,'_')||'Design')+'.exdesign','application/octet-stream');message.value=t('webDownloadStarted');});}
async function remove(){await act(async()=>{const e=removeTarget.value;if(!e||e.id===props.current?.id)return;await webWorkspace.remove(e,e.kind);removeTarget.value=undefined;entries.value=await webWorkspace.list();storage.value=await browserStorageInfo();});}
async function persist(){await act(async()=>{const result=await requestPersistentStorage();storage.value=await browserStorageInfo();message.value=t(result?'webPersistGranted':'webPersistDenied');});}
async function install(){await act(installWebApp);}
onMounted(async()=>{await refresh();if(!entries.value.some(e=>e.kind==='project')&&draftCount.value)tab.value='draft';});
</script>
<template>
 <div class="modal-backdrop" @click.self="!working&&!opening&&emit('close')">
  <section class="modal web-projects" role="dialog" aria-modal="true" :aria-label="t('webProjects')" data-testid="web-projects">
   <header class="web-project-header"><div class="web-brand"><img src="/ex-brand.png" alt=""/><div><h2>{{t('webProjects')}}</h2><p class="hint">{{t('webLocalOnly')}}</p></div></div><button class="icon-button" data-testid="web-projects-close" :aria-label="t('close')" :disabled="working||opening" @click="emit('close')"><X :size="19"/></button></header>
   <div class="web-project-grid">
    <aside class="web-project-nav">
     <button class="primary-button full-width" data-testid="web-new" :disabled="working||opening" @click="emit('create')"><Plus :size="16"/>{{t('new')}}</button>
     <button class="subtle-button full-width" data-testid="web-import" :disabled="working||opening" @click="emit('import')"><FolderOpen :size="15"/>{{t('webImportFile')}}</button>
     <button class="subtle-button full-width" data-testid="web-save-current" :disabled="working||opening" @click="emit('save')">{{t('webSaveCurrent')}}</button>
     <button class="subtle-button full-width" data-testid="web-download-current" :disabled="working||opening" @click="emit('download')"><Download :size="15"/>{{t('webDownload')}}</button>
     <hr/><button class="web-nav-button" :class="{active:tab==='project'}" data-testid="web-tab-projects" @click="tab='project';removeTarget=undefined"><FolderOpen :size="15"/>{{t('webProjects')}}<span>{{entries.filter(e=>e.kind==='project').length}}</span></button>
     <button class="web-nav-button" :class="{active:tab==='draft'}" data-testid="web-tab-drafts" @click="tab='draft';removeTarget=undefined"><Clock :size="15"/>{{t('webDrafts')}}<span>{{draftCount}}</span></button>
     <hr/><div class="web-storage"><h3><HardDrive :size="15"/>{{t('webStorage')}}</h3><p v-if="storage?.usage!==null&&storage?.usage!==undefined">{{formatBytes(storage.usage)}}<span v-if="storage.quota"> / {{formatBytes(storage.quota)}}</span></p><p class="hint">{{t(storage?.persisted?'webPersistGranted':'webStorageRisk')}}</p><button v-if="storage?.supported&&!storage.persisted" class="subtle-button full-width" :disabled="working" data-testid="web-persist" @click="persist"><ShieldCheck :size="14"/>{{t('webPersist')}}</button></div>
     <p class="web-network" data-testid="web-network">{{t(networkOnline?'webOnline':'webOffline')}} · {{t('webCache_'+offlineCache)}}</p><p v-if="updateWaiting" class="hint">{{t('webUpdateWaiting')}}</p><button v-if="webInstallAvailable" class="subtle-button full-width" @click="install">{{t('webInstall')}}</button>
    </aside>
    <div class="web-project-main">
     <div class="web-project-tools"><h3>{{t(tab==='project'?'webProjects':'webDrafts')}}</h3><label class="web-search"><Search :size="14"/><input v-model="query" :placeholder="t('search')" :aria-label="t('search')" data-testid="web-project-search"/></label><button class="icon-button" :aria-label="t('refresh')" :disabled="working" data-testid="web-refresh" @click="refresh"><RefreshCw :size="15"/></button></div>
     <p v-if="tab==='draft'" class="hint">{{t('webDraftHint')}}</p>
     <p v-if="error" role="alert" class="web-error" data-testid="web-project-error">{{error}}</p><p v-if="message" role="status" class="hint">{{message}}</p>
     <div v-if="!filtered.length&&!working" class="web-empty"><FolderOpen :size="32"/><strong>{{t(tab==='project'?'webNoProjects':'webNoDrafts')}}</strong><p class="hint">{{t('webLocalOnly')}}</p></div>
     <div v-for="entry in filtered" :key="entry.id" class="web-project-row" :data-testid="'web-'+entry.kind+'-row'">
      <button class="web-project-open" :disabled="working||opening" data-testid="web-open-entry" @click="emit('open',entry)"><span class="web-file-icon"><component :is="entry.kind==='draft'?Clock:FolderOpen" :size="21"/></span><span class="web-entry-title"><strong>{{entry.name}}</strong><small>{{new Date(entry.updatedAt).toLocaleString()}} · {{formatBytes(entry.size)}} · r{{entry.revision}}</small></span></button>
      <button class="icon-button" :aria-label="t('webDownload')" :disabled="working||opening" data-testid="web-download-entry" @click="download(entry)"><Download :size="16"/></button><button class="icon-button" :aria-label="t('delete')" :disabled="working||opening||entry.id===current?.id" data-testid="web-remove-entry" @click="removeTarget=entry"><Trash2 :size="15"/></button>
     </div>
     <div v-if="removeTarget" class="web-delete-confirm" data-testid="web-delete-confirm"><strong>{{t('webDeleteConfirm')}} {{removeTarget.name}}?</strong><div><button class="subtle-button" @click="removeTarget=undefined">{{t('cancel')}}</button><button class="primary-button" data-testid="web-confirm-delete" :disabled="working" @click="remove">{{t('delete')}}</button></div></div>
    </div>
   </div>
  </section>
 </div>
</template>
<style scoped>
.web-projects{width:min(1000px,96vw);max-width:96vw;height:min(650px,91vh);max-height:91vh;padding:0;display:flex;flex-direction:column;overflow:hidden;gap:0}.web-project-header{display:flex;align-items:center;justify-content:space-between;padding:18px 20px;border-bottom:1px solid var(--border);gap:12px}.web-brand{display:flex;align-items:center;gap:12px}.web-brand img{width:34px;height:34px}.web-brand h2{font-size:19px;margin:0 0 4px}.web-project-grid{display:grid;grid-template-columns:250px minmax(0,1fr);flex:1;min-height:0;overflow:hidden}.web-project-nav{display:flex;flex-direction:column;gap:9px;background:var(--panel-alt);border-inline-end:1px solid var(--border);padding:16px;overflow:auto}.web-project-main{display:flex;flex-direction:column;gap:9px;min-width:0;overflow:auto;padding:16px}.web-project-tools{display:flex;align-items:center;gap:8px;padding-bottom:6px}.web-project-tools h3{font-size:14px;flex:1}.web-search{display:flex;align-items:center;gap:4px;color:var(--muted);min-width:0}.web-search input{width:150px}.web-nav-button{display:flex;justify-content:flex-start;padding:9px;font-size:12px;gap:8px}.web-nav-button span{margin-inline-start:auto;color:var(--muted)}.web-nav-button.active{background:var(--accent-soft);color:var(--accent)}.web-storage{display:flex;flex-direction:column;gap:8px}.web-storage h3{font-size:12px;display:flex;gap:6px;align-items:center}.web-storage p,.web-network{font-size:11px;overflow-wrap:anywhere}.web-network{color:var(--muted);margin-top:auto}.web-project-row{display:flex;align-items:center;gap:5px;border:1px solid var(--border);border-radius:7px;padding:8px}.web-project-open{justify-content:flex-start;flex:1;min-width:0;text-align:start;padding:4px;gap:10px}.web-file-icon{width:40px;height:40px;border-radius:7px;display:grid;place-items:center;color:var(--accent);background:var(--accent-soft);flex-shrink:0}.web-entry-title{display:flex;flex-direction:column;gap:5px;min-width:0;overflow:hidden}.web-entry-title strong,.web-entry-title small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.web-entry-title small{color:var(--muted);font-size:11px}.web-empty{display:flex;flex:1;align-items:center;justify-content:center;flex-direction:column;gap:10px;color:var(--muted);padding:24px;text-align:center}.web-error{color:var(--danger);overflow-wrap:anywhere}.web-delete-confirm{border:1px solid var(--danger);padding:10px;border-radius:6px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}.web-delete-confirm>div{display:flex;gap:8px}@media(max-width:650px){.web-project-grid{grid-template-columns:1fr;overflow:auto}.web-project-nav{border:0;border-bottom:1px solid var(--border);overflow:visible}.web-project-main{overflow:visible;min-height:220px}.web-projects{width:96vw}.web-project-tools{flex-wrap:wrap}}
</style>
