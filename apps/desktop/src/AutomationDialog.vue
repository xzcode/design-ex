<script setup lang="ts">
import {ref,computed,markRaw,watch,onBeforeUnmount} from 'vue';
import {useI18n} from 'vue-i18n';
import {X,Copy,FolderOpen,Play,Check,Trash2} from '@lucide/vue';
import {type AutomationPlugin,type Permission,type AutomationPlan,type DesignDocument,parseAutomationJSON,validateAutomationPlugin,exampleAutomation,MAX_AUTOMATION_BYTES,effectiveState} from '@design-ex/document-model';
import {type AutomationPreview} from '../../../packages/editor-core/src/automation';
import {readPreference,writePreference,writeClipboardText} from './platform';
const props=defineProps<{doc:DesignDocument;revision:number;pageId:string;selection:string[];preview:(plan:AutomationPlan)=>AutomationPreview;apply:(review:AutomationPreview,grants:Permission[])=>void;render:(review:AutomationPreview)=>Uint8Array}>();
const emit=defineEmits<{close:[]}>();
const {t}=useI18n();
const value=ref(''),file=ref<HTMLInputElement>(),message=ref(''),error=ref(''),review=ref<AutomationPreview>(),grants=ref<Permission[]>([]),imageUrl=ref('');
const plugins=ref<AutomationPlugin[]>([]);
const selectedPlugin=ref(''),selectedAction=ref('0'),pendingPlugin=ref<AutomationPlugin>();
const currentPlugin=computed(()=>plugins.value.find(p=>p.id===selectedPlugin.value));
const hasChanges=computed(()=>!!review.value&&(review.value.receipt.created+review.value.receipt.updated+review.value.receipt.deleted>0||review.value.receipt.renamedDocument));
const canApply=computed(()=>hasChanges.value&&!!review.value&&review.value.receipt.permissions.every(p=>grants.value.includes(p)));
function clearReview(){review.value=undefined;grants.value=[];if(imageUrl.value)URL.revokeObjectURL(imageUrl.value);imageUrl.value='';}
function reset(){clearReview();pendingPlugin.value=undefined;error.value='';message.value='';}
function act(fn:()=>void){error.value='';message.value='';try{fn();}catch(e){error.value=e instanceof Error?e.message:String(e);}}
function textOf(plan:AutomationPlan){return JSON.stringify(plan,null,2);}
function loadSaved(){
 try{const raw=readPreference('automationPlugins','[]');if(new TextEncoder().encode(raw).length>1024*1024)return;const list=JSON.parse(raw);if(!Array.isArray(list)||list.length>8)return;
 const ids=new Set<string>();for(const item of list){validateAutomationPlugin(item);if(ids.has(item.id))throw Error('Duplicate plugin');ids.add(item.id);}plugins.value=list;
 }catch{/* Never run or trust invalid persisted extensions. */}
}
function persist(next:AutomationPlugin[]){
 const raw=JSON.stringify(next);if(next.length>8||new TextEncoder().encode(raw).length>1024*1024)throw Error('Plugin library exceeds storage budget');
 writePreference('automationPlugins',raw);if(readPreference('automationPlugins','')!==raw)throw Error('Plugin library could not be saved');plugins.value=JSON.parse(raw);
}
loadSaved();
watch(value,reset,{flush:'sync'});
watch(()=>[props.revision,props.pageId,JSON.stringify(props.selection)],clearReview,{flush:'sync'});
watch(selectedPlugin,()=>{selectedAction.value='0';});
onBeforeUnmount(clearReview);
function parse(){return parseAutomationJSON(value.value);}
function preview(){act(()=>{
 clearReview();pendingPlugin.value=undefined;
 const data=parse();
 if('actions' in data){pendingPlugin.value=markRaw(data);return;}
 const r=markRaw(props.preview(data));review.value=r;
 try{const png=props.render(r);imageUrl.value=URL.createObjectURL(new Blob([new Uint8Array(png)],{type:'image/png'}));}catch(e){message.value=t('automationPreviewUnavailable')+': '+String(e);}
});}
function install(){act(()=>{
 const plugin=pendingPlugin.value;if(!plugin)return;
 if(plugins.value.some(p=>p.id===plugin.id))throw Error('Remove the installed plugin before replacing it');
 persist([...plugins.value,plugin]);selectedPlugin.value=plugin.id;pendingPlugin.value=undefined;message.value=t('automationInstalled');
});}
function loadAction(){act(()=>{
 const p=currentPlugin.value,action=p?.actions[Number(selectedAction.value)];if(!action)throw Error('Choose a plugin action');value.value=textOf(action);
});}
function removePlugin(){act(()=>{persist(plugins.value.filter(p=>p.id!==selectedPlugin.value));selectedPlugin.value='';clearReview();});}
function apply(){act(()=>{
 const r=review.value;if(!r||!canApply.value)return;
 props.apply(r,[...grants.value]);clearReview();message.value=t('automationApplied');emit('close');
});}
function toggle(p:Permission,checked:boolean){grants.value=checked?[...grants.value,p]:grants.value.filter(v=>v!==p);}
async function onFile(e:Event){const input=e.target as HTMLInputElement,f=input.files?.[0];input.value='';if(!f)return;
 try{if(f.size>MAX_AUTOMATION_BYTES)throw Error('Automation file exceeds 256 KiB');value.value=await f.text();preview();}catch(e){error.value=String(e);}}
async function copyContext(){
 error.value='';message.value='';
 try{
  // Only the active page, no asset bytes, paths, hidden layers or other pages.
  const nodes:{id:string;parentId:string|null;name:string;type:string;width:number;height:number;x:number;y:number;locked:boolean;fill:string;opacity:number;text?:string}[]=[];
  const visit=(id:string)=>{const n=props.doc.nodes[id];if(!n||!effectiveState(props.doc,id).visible||nodes.length>=512)return;
   nodes.push({id,parentId:n.parentId,name:n.name,type:n.type,width:n.width,height:n.height,x:n.transform[4],y:n.transform[5],locked:effectiveState(props.doc,id).locked,fill:n.fill,opacity:n.opacity,...(n.type==='text'?{text:n.text?.slice(0,512)}:{})});for(const child of n.children)visit(child);};
  visit(props.pageId);
  const data=JSON.stringify({document:props.doc.name,pageId:props.pageId,selection:props.selection,nodes,scope:'active-visible-page',truncated:nodes.length>=512},null,2);
  if(new TextEncoder().encode(data).length>MAX_AUTOMATION_BYTES)throw Error('Context exceeds 256 KiB');
  const copied=await writeClipboardText(data);message.value=copied.system?t('automationCopied'):t('automationCopyUnavailable');
 }catch(e){error.value=String(e);}
}
</script>
<template>
 <div class="modal-backdrop" @click.self="emit('close')">
  <section class="modal automation-dialog" role="dialog" aria-modal="true" :aria-label="t('automation')" data-testid="automation-dialog">
   <header class="auto-header"><div><h2>{{t('automation')}}</h2><p class="hint">{{t('automationHint')}}</p></div><button class="icon-button" :aria-label="t('close')" data-testid="automation-close" @click="emit('close')"><X :size="18"/></button></header>
   <div class="auto-body">
    <div class="auto-pane">
     <h3>{{t('automationPlan')}}</h3>
     <div class="auto-actions"><button class="subtle-button" data-testid="automation-example" @click="value=textOf(exampleAutomation())">{{t('example')}}</button><button class="subtle-button" data-testid="automation-import" @click="file?.click()"><FolderOpen :size="14"/>{{t('import')}}</button><button class="subtle-button" data-testid="automation-copy-context" @click="copyContext"><Copy :size="14"/>{{t('automationCopyContext')}}</button></div>
     <input ref="file" type="file" accept=".json,application/json" class="hidden-input" data-testid="automation-file-input" @change="onFile"/>
     <textarea v-model="value" spellcheck="false" :placeholder="t('automationPaste')" :aria-label="t('automationPlan')" data-testid="automation-json"/>
     <button class="primary-button full-width" :disabled="!value.trim()" data-testid="automation-preview" @click="preview"><Play :size="14"/>{{t('automationReview')}}</button>
     <h3>{{t('automationPlugins')}}</h3>
     <div class="auto-actions"><select v-model="selectedPlugin" :aria-label="t('automationPlugins')" data-testid="automation-plugin-select"><option value="">—</option><option v-for="p in plugins" :key="p.id" :value="p.id">{{p.name}}</option></select><button class="icon-button" :disabled="!currentPlugin" :aria-label="t('delete')" data-testid="automation-plugin-remove" @click="removePlugin"><Trash2 :size="15"/></button></div>
     <div v-if="currentPlugin" class="auto-actions"><select v-model="selectedAction" :aria-label="t('automationPlan')" data-testid="automation-action-select"><option v-for="(a,i) in currentPlugin.actions" :value="String(i)" :key="a.name">{{a.name}}</option></select><button class="subtle-button" data-testid="automation-load-action" @click="loadAction">{{t('automationLoad')}}</button></div>
    </div>
    <div class="auto-pane auto-review">
     <p v-if="error" class="auto-error" role="alert" data-testid="automation-error">{{error}}</p><p v-if="message" class="hint" role="status">{{message}}</p>
     <template v-if="pendingPlugin">
      <h3>{{pendingPlugin.name}}</h3><p>{{pendingPlugin.description}}</p><p>{{t('automationPermissions')}}: {{pendingPlugin.permissions.join(', ')}}</p>
      <p>{{t('automationInstallHint')}}</p><button class="primary-button" data-testid="automation-install" @click="install">{{t('automationInstall')}}</button>
     </template>
     <template v-else-if="review">
      <h3>{{review.receipt.name}}</h3>
      <div class="auto-stats" data-testid="automation-receipt"><div><strong>{{review.receipt.created}}</strong><small>{{t('automationCreated')}}</small></div><div><strong>{{review.receipt.updated}}</strong><small>{{t('automationUpdated')}}</small></div><div><strong>{{review.receipt.deleted}}</strong><small>{{t('automationDeleted')}}</small></div></div>
      <p v-if="review.receipt.renamedDocument" class="hint">{{doc.name}} → {{review.document.name}}</p>
      <div class="auto-image"><img v-if="imageUrl" :src="imageUrl" :alt="t('automationReview')" data-testid="automation-preview-image"/><p v-else class="hint">{{t('automationPreviewUnavailable')}}</p></div>
      <details class="auto-changes"><summary>{{t('automationCreated')}} / {{t('automationUpdated')}} / {{t('automationDeleted')}}</summary><div v-for="c in review.receipt.changes" :key="c.id" class="auto-change-row"><span>{{t(c.kind==='created'?'automationCreated':c.kind==='updated'?'automationUpdated':'automationDeleted')}}</span><span>{{c.name}}</span></div></details>
      <div v-if="review.receipt.removedSprites||review.receipt.removedAnimations||review.receipt.removedAnimationFrames||review.receipt.removedPrototypeLinks" class="auto-dependencies" data-testid="automation-dependencies">
       <p class="hint">{{t('automationDeleted')}}:</p><p v-if="review.receipt.removedSprites">{{t('gameSprites')}}: {{review.receipt.removedSprites}}</p><p v-if="review.receipt.removedAnimations">{{t('gameAnimations')}}: {{review.receipt.removedAnimations}}</p><p v-if="review.receipt.removedAnimationFrames">{{t('automationFrames')}}: {{review.receipt.removedAnimationFrames}}</p><p v-if="review.receipt.removedPrototypeLinks">{{t('automationPrototypeLinks')}}: {{review.receipt.removedPrototypeLinks}}</p>
      </div>
      <h3>{{t('automationPermissions')}}</h3>
      <label v-for="p in review.receipt.permissions" :key="p" class="auto-permission"><input type="checkbox" :checked="grants.includes(p)" :data-testid="'automation-grant-'+p" @change="toggle(p,($event.target as HTMLInputElement).checked)"/>{{t('automationPermission_'+p)}}</label>
      <p v-if="!hasChanges" class="hint">{{t('automationNoChanges')}}</p><button class="primary-button full-width" :disabled="!canApply" data-testid="automation-apply" @click="apply"><Check :size="15"/>{{t('automationApply')}}</button>
     </template>
     <p v-else class="hint">{{t('automationReviewHint')}}</p>
    </div>
   </div>
  </section>
 </div>
</template>
<style scoped>
.automation-dialog{width:min(1040px,96vw);max-width:96vw;max-height:90vh;padding:0;overflow:hidden;display:flex;flex-direction:column;gap:0}.auto-header{display:flex;align-items:center;gap:8px;padding:12px 16px;border-bottom:1px solid var(--border)}.auto-header>div{flex:1}.auto-header h2,.auto-header p{margin:0}.auto-header p{margin-top:4px}.auto-body{display:grid;grid-template-columns:1fr 1fr;min-height:0;overflow:auto}.auto-pane{display:flex;flex-direction:column;gap:9px;padding:14px;min-width:0;max-height:76vh;overflow:auto}.auto-review{border-left:1px solid var(--border)}.auto-pane h3{font-size:13px;margin:4px 0}.auto-actions{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.auto-actions select{flex:1;min-width:100px}.auto-pane textarea{min-height:270px;resize:vertical;font:12px/1.5 ui-monospace,monospace;white-space:pre;tab-size:2;width:100%;padding:10px;border:1px solid var(--border);color:var(--text);background:var(--panel);border-radius:6px}.auto-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:5px}.auto-stats>div{display:flex;flex-direction:column;padding:10px;border:1px solid var(--border);border-radius:6px}.auto-stats strong{font-size:22px}.auto-stats small{color:var(--muted)}.auto-image{display:flex;justify-content:center;align-items:center;background:var(--hover);border:1px solid var(--border);border-radius:6px;min-height:170px;max-height:300px;overflow:hidden}.auto-image img{max-height:280px;max-width:100%;object-fit:contain}.auto-permission{display:flex;align-items:center;gap:8px;font-size:12px}.auto-error{color:#e36f6f;overflow-wrap:anywhere}.auto-pane button{white-space:normal}
.auto-changes{font-size:12px;border:1px solid var(--border);border-radius:6px;padding:8px;max-height:180px;overflow:auto}.auto-changes summary{cursor:pointer}.auto-change-row{display:flex;gap:10px;justify-content:space-between;margin-top:5px;overflow-wrap:anywhere}.auto-change-row span:first-child{color:var(--muted);flex-shrink:0}.auto-dependencies{border:1px solid var(--border);padding:8px;font-size:12px}.auto-dependencies p{margin:3px 0}</style>
