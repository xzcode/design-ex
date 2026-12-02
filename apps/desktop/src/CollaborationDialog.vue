<script setup lang="ts">
import {ref,computed,watch,markRaw} from 'vue';
import {useI18n} from 'vue-i18n';
import {X,Copy,RefreshCw,Download,Users,Check,Upload} from '@lucide/vue';
import {collaborationEqual,mergeCollaboration,type SharedRoom,type SharedMember,type SharedConflict,type ChangeSummary} from '../../../packages/document-model/src/collaboration';
import {CollaborationConnection,CollaborationApiError,createSharedRoom,encodeShared,type LocalSnapshot,type SharedSnapshot,type SharedCopy,type SharedSession} from './collaboration';
import {saveDocument,writeClipboardText} from './platform';
import {sha256,encodeDocument} from '@design-ex/file-format';
import type {DesignDocument} from '@design-ex/document-model';
const props=defineProps<{docId:string;document:DesignDocument;revision:number;dirty:boolean;visible:boolean;capture:()=>LocalSnapshot;install:(snapshot:SharedSnapshot,expected:LocalSnapshot)=>Promise<void>}>();
const emit=defineEmits<{close:[];working:[boolean]}>();
const {t}=useI18n();
const origin=ref('http://127.0.0.1:18473'),key=ref(''),roomId=ref(''),roomName=ref(''),ownerName=ref(''),joinMode=ref<'join'|'create'>('join');
const session=ref<SharedSession>(),staged=ref<{session:SharedSession;expected:LocalSnapshot;remote:SharedCopy;merged?:SharedSnapshot;conflicts:SharedConflict[];summary?:ChangeSummary;joining:boolean}>(),working=ref(false),error=ref(''),message=ref(''),allowReplace=ref(false);
const members=ref<SharedMember[]>([]),newMemberName=ref(''),newMemberRole=ref<'editor'|'viewer'>('editor'),issuedKey=ref(''),issuedMember=ref('');
const role=computed(()=>session.value?.room.member.role),head=computed(()=>session.value?.room.head??0);
const localChanged=computed(()=>{props.revision;if(!session.value||props.docId!==session.value.base.document.id)return false;return !collaborationEqual(props.document,session.value.base.document);});
const canPublish=computed(()=>!!session.value&&role.value!=='viewer'&&localChanged.value&&!staged.value&&session.value.base.revision===head.value);
function clearStage(){staged.value=undefined;allowReplace.value=false;}
function disconnect(){session.value=undefined;members.value=[];issuedKey.value='';issuedMember.value='';key.value='';clearStage();}
watch(()=>props.docId,()=>{if(!working.value&&session.value&&session.value.base.document.id!==props.docId)disconnect();});
watch(()=>props.revision,()=>{if(!working.value)clearStage();});
async function act(fn:()=>Promise<void>){if(working.value)return;working.value=true;emit('working',true);error.value='';message.value='';try{await fn();}catch(e){error.value=e instanceof Error?e.message:String(e);}finally{working.value=false;emit('working',false);}}
function setSession(s:SharedSession){session.value=markRaw(s);roomId.value=s.room.id;members.value=[];}
function setInfo(info:SharedRoom){const s=session.value;if(s&&s.room.id===info.id)session.value=markRaw({...s,room:info});}
function current(s:SharedSession){if(props.docId!==s.base.document.id)throw Error(t('collabWrongDocument'));return props.capture();}
async function connect(){
 await act(async()=>{
  clearStage();issuedKey.value='';issuedMember.value='';
  if(joinMode.value==='create'){
   const captured=props.capture(),created=await createSharedRoom(origin.value,key.value.trim(),roomName.value,ownerName.value,captured);
   if(props.docId!==captured.document.id)throw Error(t('collabWrongDocument'));
   setSession(created.session);issuedKey.value=created.token;issuedMember.value=created.session.room.member.name;key.value='';message.value=t('collabCreated');return;
  }
  const expected=props.capture(),connection=new CollaborationConnection(origin.value,roomId.value.trim(),key.value.trim()),info=await connection.info(),remote=await connection.download(info,info.head);
  const s=markRaw({connection,room:info,base:remote});
  key.value='';staged.value=markRaw({session:s,expected,remote,merged:remote,conflicts:[],joining:true});
  message.value=t('collabOpenReview');
 });
}
async function refresh(){await act(async()=>{const s=session.value;if(!s)return;setInfo(await s.connection.info());if(role.value==='owner')members.value=await s.connection.members();message.value=t('collabRefreshed');});}
async function preparePull(){await act(async()=>{
 const s=session.value;if(!s)return;clearStage();const expected=current(s),info=await s.connection.info();setInfo(info);
 if(info.head===s.base.revision){message.value=t('collabCurrent');return;}
 const remote=await s.connection.download(info,info.head),result=mergeCollaboration(s.base.document,expected.document,remote.document);
 let merged:SharedSnapshot|undefined;
 if(result.ok){
  const assets=new Map<string,Uint8Array>();
  for(const id of Object.keys(result.document.assets)){
   const asset=result.document.assets[id],local=expected.document.assets[id],r=remote.document.assets[id];
   const bytes=local?.sha256===asset.sha256?expected.assets.get(id):r?.sha256===asset.sha256?remote.assets.get(id):undefined;
   if(!bytes)throw Error('Missing merged asset');assets.set(id,bytes);
  }
  merged={document:result.document,assets};
 }
 staged.value=markRaw({session:{...s,room:info},expected,remote,merged,conflicts:result.ok?[]:result.conflicts,summary:result.ok?result.summary:undefined,joining:false});
 message.value=result.ok?t('collabMergeReview'):t('collabConflict');
 });}
async function applyStaged(force=false){await act(async()=>{
 const pending=staged.value;if(!pending)return;
 if((force||pending.joining&&props.dirty)&&!allowReplace.value)throw Error(t('collabReplaceWarning'));
 const loaded=force?pending.remote:pending.merged;if(!loaded)return;
 await props.install(loaded,pending.expected);
 setSession({...pending.session,base:pending.remote});clearStage();message.value=t('collabOpened');
 });}
async function publish(){await act(async()=>{
 const s=session.value;if(!s||!canPublish.value)return;
 const snapshot=current(s),bytes=await encodeShared(snapshot);
 try{
  const result=await s.connection.publish(s.base.revision,bytes);
  // Keep the exact submitted local revision as base even if head has moved.
  if(props.docId!==snapshot.document.id)throw Error(t('collabWrongDocument'));
  const accepted=result.room.history.find(v=>v.revision===result.acceptedRevision);
  if(!accepted)throw Error('Missing accepted revision');
  const base=result.acceptedRevision===s.base.revision?s.base:{...snapshot,revision:result.acceptedRevision,bytes};
  if(result.acceptedRevision!==s.base.revision&&accepted.sha256!==await sha256(bytes))throw Error('Accepted revision checksum mismatch');
  setSession({...s,room:result.room,base});message.value=t('collabPublished');
 }catch(e){
  if(e instanceof CollaborationApiError&&e.code==='REVISION_CONFLICT'){setInfo(await s.connection.info());message.value=t('collabConflict');return;}throw e;
 }
 });}
async function invite(){await act(async()=>{const s=session.value;if(!s||role.value!=='owner')return;const result=await s.connection.invite(newMemberName.value,newMemberRole.value);issuedKey.value=result.token;issuedMember.value=result.member.name;newMemberName.value='';members.value=await s.connection.members();message.value=t('collabInvited');});}
async function revoke(id:string){await act(async()=>{const s=session.value;if(!s)return;await s.connection.revoke(id);members.value=await s.connection.members();message.value=t('collabRevoked');});}
async function copyKey(){if(!issuedKey.value)return;await act(async()=>{const result=await writeClipboardText(issuedKey.value);message.value=result.system?t('automationCopied'):t('automationCopyUnavailable');});}
async function download(revision:number){await act(async()=>{const s=session.value??staged.value?.session;if(!s)return;const copy=await s.connection.download(s.room,revision);const path=await saveDocument(copy.bytes,s.room.name+'-r'+revision,null);if(path!==null)message.value=t('saveDone');});}
async function saveLocal(){await act(async()=>{const snapshot=props.capture(),bytes=await encodeDocument(snapshot.document,snapshot.assets),path=await saveDocument(bytes,snapshot.document.name+'-local',null);if(path!==null)message.value=t('saveDone');});}
</script>
<template>
 <div class="modal-backdrop" @click.self="!working&&emit('close')">
  <section class="modal collab-dialog" role="dialog" aria-modal="true" :aria-label="t('collaboration')" data-testid="collab-dialog">
   <header class="collab-header"><div><h2>{{t('collaboration')}}</h2><p class="hint">{{t('collabHint')}}</p></div><button class="icon-button" :disabled="working" :aria-label="t('close')" data-testid="collab-close" @click="emit('close')"><X :size="18"/></button></header>
   <div v-if="error" class="collab-error" role="alert" data-testid="collab-error">{{error}}</div><p v-if="message" class="collab-message hint" role="status" data-testid="collab-message">{{message}}</p>
   <div class="collab-grid">
    <aside class="collab-pane">
     <template v-if="!session&&!staged">
      <div class="collab-actions"><button class="subtle-button" :class="{active:joinMode==='join'}" :disabled="working" data-testid="collab-mode-join" @click="joinMode='join'">{{t('collabJoin')}}</button><button class="subtle-button" :class="{active:joinMode==='create'}" :disabled="working" data-testid="collab-mode-create" @click="joinMode='create'">{{t('collabCreate')}}</button></div>
      <label>{{t('collabServer')}}<input v-model="origin" data-testid="collab-server" :disabled="working" autocomplete="off"/></label>
      <template v-if="joinMode==='join'"><label>{{t('collabRoomId')}}<input v-model="roomId" data-testid="collab-room-id" :disabled="working" autocomplete="off"/></label></template>
      <template v-else><label>{{t('collabRoomName')}}<input v-model="roomName" maxlength="96" data-testid="collab-room-name" :disabled="working"/></label><label>{{t('collabMemberName')}}<input v-model="ownerName" maxlength="96" data-testid="collab-owner-name" :disabled="working"/></label></template>
      <label>{{t(joinMode==='create'?'collabCreateKey':'collabAccessKey')}}<input v-model="key" type="password" maxlength="64" autocomplete="off" data-testid="collab-key" :disabled="working"/></label>
      <p class="hint">{{t('collabPrivacy')}}</p>
      <button class="primary-button full-width" :disabled="working||!key||!origin||(joinMode==='join'?!roomId:!roomName||!ownerName)" data-testid="collab-connect" @click="connect">{{t(joinMode==='create'?'collabCreate':'collabJoin')}}</button>
     </template>
     <template v-if="session">
      <h3>{{session.room.name}}</h3><span class="hint">{{session.connection.origin}}</span><label>{{t('collabRoomId')}}<input readonly :value="session.room.id" data-testid="collab-connected-id"/></label>
      <p class="collab-role" data-testid="collab-role">{{session.room.member.name}} · {{t('collabRole_'+role)}}</p>
      <div class="collab-metrics"><div><small>{{t('collabLocalBase')}}</small><strong data-testid="collab-base">{{session.base.revision}}</strong></div><div><small>{{t('collabHead')}}</small><strong data-testid="collab-head">{{head}}</strong></div></div>
      <p class="hint" data-testid="collab-local-status">{{t(localChanged?'collabLocalChanges':'collabNoChanges')}}</p>
      <button class="subtle-button full-width" :disabled="working" data-testid="collab-refresh" @click="refresh"><RefreshCw :size="14"/>{{t('refresh')}}</button>
      <button class="subtle-button full-width" :disabled="working||!!staged" data-testid="collab-pull" @click="preparePull"><Download :size="14"/>{{t('collabPull')}}</button>
      <button class="primary-button full-width" :disabled="working||!canPublish" data-testid="collab-publish" @click="publish"><Upload :size="14"/>{{t('collabPublish')}}</button>
      <button class="subtle-button full-width" :disabled="working" data-testid="collab-disconnect" @click="disconnect">{{t('collabDisconnect')}}</button>
     </template>
     <template v-if="issuedKey"><h3>{{t('collabAccessKey')}} · {{issuedMember}}</h3><p class="hint">{{t('collabKeyWarning')}}</p><input readonly :value="issuedKey" data-testid="collab-issued-key" autocomplete="off"/><button class="subtle-button full-width" :disabled="working" @click="copyKey"><Copy :size="14"/>{{t('copy')}}</button><button class="subtle-button full-width" @click="issuedKey='';issuedMember=''">{{t('close')}}</button></template>
    </aside>
    <div class="collab-pane">
     <template v-if="staged">
      <h3>{{t('collabReview')}} · r{{staged.remote.revision}}</h3><p class="hint">{{t('collabHistoryReset')}}</p>
      <p>{{staged.remote.document.name}} · {{Object.keys(staged.remote.document.nodes).length}} {{t('layers')}}</p>
      <div v-if="staged.summary" class="collab-summary" data-testid="collab-merge-summary">{{t('automationCreated')}} {{staged.summary.created}} · {{t('automationUpdated')}} {{staged.summary.updated}} · {{t('automationDeleted')}} {{staged.summary.deleted}}</div>
      <template v-if="staged.conflicts.length"><p class="collab-error" data-testid="collab-conflicts">{{t('collabConflict')}}</p><div v-for="c in staged.conflicts" :key="c.path" class="collab-conflict">{{c.path}} · {{c.reason}}</div></template>
      <button class="subtle-button full-width" data-testid="collab-save-local" :disabled="working" @click="saveLocal">{{t('collabSaveLocal')}}</button>
      <button class="subtle-button full-width" :disabled="working" @click="download(staged.remote.revision)">{{t('collabDownload')}}</button>
      <label v-if="staged.conflicts.length||staged.joining&&dirty" class="collab-check"><input v-model="allowReplace" type="checkbox" data-testid="collab-allow-replace" :disabled="working"/>{{t('collabReplaceWarning')}}</label>
      <button v-if="staged.merged" class="primary-button full-width" :disabled="working||staged.joining&&dirty&&!allowReplace" data-testid="collab-apply" @click="applyStaged()"><Check :size="14"/>{{t('collabApply')}}</button>
      <button v-else class="subtle-button full-width" :disabled="working||!allowReplace" data-testid="collab-use-remote" @click="applyStaged(true)">{{t('collabUseRemote')}}</button>
      <button class="subtle-button full-width" :disabled="working" data-testid="collab-cancel-review" @click="clearStage">{{t('cancel')}}</button>
     </template>
     <template v-else-if="session">
      <h3>{{t('collabHistory')}}</h3>
      <div v-for="v in session.room.history" :key="v.revision" class="collab-history" data-testid="collab-history-row"><div><strong>r{{v.revision}} · {{v.actorName}}</strong><small>{{new Date(v.createdAt).toLocaleString()}} · {{(v.bytes/1024).toFixed(1)}} KiB</small><small>+{{v.summary.created}} · ~{{v.summary.updated}} · −{{v.summary.deleted}} · {{t('assets')}} {{v.summary.assetsChanged}}</small></div><button class="icon-button" :disabled="working" :aria-label="t('collabDownload')" @click="download(v.revision)"><Download :size="15"/></button></div>
     </template>
     <p v-else class="hint">{{t('collabEmpty')}}</p>
    </div>
    <aside class="collab-pane" v-if="session&&role==='owner'">
     <h3><Users :size="15"/> {{t('collabMembers')}}</h3>
     <button class="subtle-button full-width" :disabled="working" @click="refresh">{{t('refresh')}}</button>
     <div v-for="m in members" :key="m.id" class="collab-member" data-testid="collab-member"><div><strong>{{m.name}}</strong><small>{{t('collabRole_'+m.role)}} <span v-if="m.revoked">· {{t('collabRevoked')}}</span></small></div><button v-if="m.role!=='owner'&&!m.revoked" class="subtle-button" :disabled="working" data-testid="collab-revoke" @click="revoke(m.id)">{{t('collabRevoke')}}</button></div>
     <label>{{t('collabMemberName')}}<input v-model="newMemberName" data-testid="collab-member-name" maxlength="96" :disabled="working"/></label>
     <label>{{t('collabRole')}}<select v-model="newMemberRole" data-testid="collab-member-role" :disabled="working"><option value="editor">{{t('collabRole_editor')}}</option><option value="viewer">{{t('collabRole_viewer')}}</option></select></label>
     <button class="primary-button full-width" :disabled="working||!newMemberName.trim()" data-testid="collab-invite" @click="invite">{{t('collabInvite')}}</button>
    </aside>
   </div>
  </section>
 </div>
</template>
<style scoped>
.collab-dialog{width:min(1100px,96vw);max-width:96vw;max-height:90vh;padding:0;display:flex;flex-direction:column;gap:0;overflow:hidden}.collab-header{display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid var(--border)}.collab-header>div{flex:1}.collab-header h2,.collab-header p{margin:0}.collab-header p{margin-top:4px}.collab-grid{display:grid;grid-template-columns:minmax(220px,1fr) minmax(280px,1.5fr) minmax(0,1fr);overflow:auto;min-height:0}.collab-pane{display:flex;flex-direction:column;gap:9px;padding:14px;min-width:0;max-height:74vh;overflow:auto;border-right:1px solid var(--border)}.collab-pane:last-child{border:0}.collab-grid:has(> :nth-child(2):last-child){grid-template-columns:minmax(230px,1fr) minmax(300px,1.6fr)}.collab-pane h3{font-size:13px;margin:3px 0;display:flex;align-items:center;gap:4px}.collab-pane label{display:flex;flex-direction:column;gap:5px;font-size:12px}.collab-pane input:not([type=checkbox]),.collab-pane select{width:100%;min-width:0;padding:6px}.collab-pane .collab-check{flex-direction:row;align-items:flex-start;gap:7px}.collab-actions{display:flex;gap:6px}.collab-actions .active{color:var(--accent);background:var(--hover)}.collab-metrics{display:grid;grid-template-columns:1fr 1fr;gap:6px}.collab-metrics>div{padding:10px;border:1px solid var(--border);border-radius:6px;display:flex;flex-direction:column;gap:4px}.collab-metrics strong{font-size:22px}.collab-metrics small,.collab-history small,.collab-member small{color:var(--muted);font-size:11px}.collab-history,.collab-member{display:flex;align-items:center;justify-content:space-between;gap:7px;padding:7px;border:1px solid var(--border);border-radius:6px}.collab-history>div,.collab-member>div{display:flex;flex-direction:column;gap:4px;overflow-wrap:anywhere;min-width:0}.collab-error{color:#dc6666;overflow-wrap:anywhere;font-size:12px}.collab-dialog>.collab-error,.collab-message{padding:8px 14px;margin:0}.collab-conflict,.collab-summary,.collab-role{font-size:12px;overflow-wrap:anywhere}.collab-pane button{white-space:normal}
</style>
