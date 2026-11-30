<script setup lang="ts">
import { ref, computed, watch, markRaw, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { useI18n } from 'vue-i18n';
import { MousePointer2, Frame, Square, Circle, PenTool, Type, Hand, ImagePlus, Undo2, Redo2, Download, FolderOpen, Save, Plus, ChevronDown, ChevronRight, Layers, Eye, EyeOff, LockKeyhole, LockKeyholeOpen, SlidersHorizontal, X, Minus, Maximize2, Scan, Copy, Trash2, Group, Ungroup, ArrowUp, ArrowDown, Keyboard, Image, FilePlus2, Check, CircleHelp, Palette, Globe, Grid2X2, MoreHorizontal, Cpu, RotateCw } from '@lucide/vue';
import { Editor } from '@design-ex/editor-core';
import { exportBounds } from '@design-ex/render-engine';
import { createDocument, createSampleDocument, worldMatrix, invert, applyMatrix, multiply, nodeBounds, localBounds, unionBounds, topLevelSelection, effectiveState } from '@design-ex/document-model';
import type { SceneNode, Matrix, Point } from '@design-ex/document-model';
import { encodeDocument, decodeDocument, validateImageBytes as inspectImage } from '@design-ex/file-format';
import EditorCanvas from './EditorCanvas.vue';
import type { Tool } from './EditorCanvas.vue';
import { initialLanguage, resolveLocale, languageOptions } from './i18n';
import { native, openNativeDocument, importNativeImage, saveDocument, exportImage, loadRecovery, writeRecovery, clearRecovery, readPreference, writePreference } from './platform';
const {t,locale}=useI18n();
const editor=markRaw(new Editor(createDocument(t('untitled'))));
const revision=ref(0),stage=ref<InstanceType<typeof EditorCanvas>>(),tool=ref<Tool>('select'),zoom=ref(1);
const theme=ref(readPreference('theme','gray')),language=ref(initialLanguage),backend=ref<'auto'|'gpu'|'cpu'>(['auto','gpu','cpu'].includes(readPreference('backend','auto'))?readPreference('backend','auto') as 'auto'|'gpu'|'cpu':'auto');
// The macOS native WebView initializes WebGL but its first canvas presentation
// remains unverified. M0 automatic mode therefore uses software rendering;
// an explicit GPU preference remains available for target-machine validation.
const automaticBackend:'auto'|'cpu'=native&&/^Mac/i.test(navigator.platform)?'cpu':'auto';
const resolvedBackend=computed(()=>backend.value==='auto'?automaticBackend:backend.value);
if(!['black','gray','white','soft'].includes(theme.value))theme.value='gray';
const leftWidth=ref(Math.max(185,Math.min(400,Number(readPreference('leftWidth','236'))||236)));
const rightWidth=ref(Math.max(240,Math.min(420,Number(readPreference('rightWidth','278'))||278)));
const leftTab=ref<'layers'|'assets'>('layers'),collapsed=ref(new Set<string>()),showFile=ref(false),showSettings=ref(false),showHelp=ref(false),showDiagnostics=ref(false),showExport=ref(false);
const busy=ref(false),saving=ref(false),toast=ref(''),error=ref(''),diagnostics=ref<Record<string,unknown>>({}),currentPath=ref<string|null>(null);
const recoveryStatus=ref(false),recoveryCandidate=ref<Uint8Array|null>(null),recoveryPrompt=ref(false),confirmPrompt=ref(false);
let pendingAction:(()=>void|Promise<void>)|null=null,autosaveTimer:ReturnType<typeof setTimeout>|undefined,toastTimer:ReturnType<typeof setTimeout>|undefined,recoveryReady=false,recoveryEpoch=0,lastRevision=-1,recoveryQueue=Promise.resolve(),unlistenClose:(()=>void)|undefined;
const fileInput=ref<HTMLInputElement>(),imageInput=ref<HTMLInputElement>(),exportScale=ref(1),exportTarget=ref<'page'|'selection'>('page');
const tools=[{id:'select',icon:MousePointer2,key:'V'},{id:'frame',icon:Frame,key:'F'},{id:'rectangle',icon:Square,key:'R'},{id:'ellipse',icon:Circle,key:'O'},{id:'path',icon:PenTool,key:'P'},{id:'text',icon:Type,key:'T'},{id:'hand',icon:Hand,key:'H'}] as const;
const doc=computed(()=>{revision.value;return editor.document;}),selection=computed(()=>{revision.value;return editor.selection;}),dirty=computed(()=>{revision.value;return editor.isDirty;}),canUndo=computed(()=>{revision.value;return editor.canUndo;}),canRedo=computed(()=>{revision.value;return editor.canRedo;});
const single=computed(()=>selection.value.length===1?doc.value.nodes[selection.value[0]]:null);
const displayedSize=computed(()=>single.value?.type==='group'?localBounds(doc.value,single.value.id):single.value);
const rotation=computed(()=>single.value?Math.atan2(single.value.transform[1],single.value.transform[0])*180/Math.PI:0);
const nodeCount=computed(()=>Object.values(doc.value.nodes).filter(n=>n.type!=='page').length);
const layerRows=computed(()=>{const result:{node:SceneNode;depth:number;visible:boolean;locked:boolean}[]=[];const walk=(id:string,depth:number)=>{const node=doc.value.nodes[id];if(!node)return;const state=effectiveState(doc.value,id);result.push({node,depth,...state});if(!collapsed.value.has(id))for(const child of [...node.children].reverse())walk(child,depth+1);};for(const id of [...(doc.value.nodes[editor.pageId]?.children??[])].reverse())walk(id,0);return result;});
const assetUrls=new Map<string,string>();
const assetList=computed(()=>{revision.value;return Object.values(doc.value.assets).map(asset=>{if(!assetUrls.has(asset.id)){const bytes=editor.assets.get(asset.id);if(bytes)assetUrls.set(asset.id,URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:asset.mime})));}return {...asset,url:assetUrls.get(asset.id)};});});
function clearAssetUrls(){for(const url of assetUrls.values())URL.revokeObjectURL(url);assetUrls.clear();}
function notify(message:string){toast.value=message;clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.value='',3600);}
function fail(reason:unknown){error.value=reason instanceof Error?reason.message:String(reason);}
function safe(action:()=>unknown){try{action();}catch(e){fail(e);}}
function queueRecovery(task:()=>Promise<void>){recoveryQueue=recoveryQueue.then(task).catch(e=>{recoveryStatus.value=false;error.value=`${t('storageError')} ${e instanceof Error?e.message:String(e)}`;});return recoveryQueue;}
function invalidateRecovery(){recoveryEpoch++;clearTimeout(autosaveTimer);lastRevision=-1;recoveryStatus.value=false;return queueRecovery(()=>clearRecovery());}
function scheduleRecovery(){
 if(!recoveryReady||editor.inTransaction||editor.documentRevision===lastRevision||!editor.isDirty)return;
 recoveryStatus.value=false;const rev=editor.documentRevision;lastRevision=rev;clearTimeout(autosaveTimer);const epoch=recoveryEpoch;
 autosaveTimer=setTimeout(()=>{
  const snapshot=editor.document,assets=new Map(editor.assets);
  void queueRecovery(async()=>{const bytes=await encodeDocument(snapshot,assets);if(epoch!==recoveryEpoch||snapshot.id!==editor.document.id||editor.documentRevision!==rev)return;await writeRecovery(bytes);recoveryStatus.value=epoch===recoveryEpoch&&snapshot.id===editor.document.id&&editor.documentRevision===rev;});
 },650);
}
const unsubscribe=editor.subscribe(()=>{revision.value++;scheduleRecovery();});
watch(theme,v=>{document.documentElement.dataset.theme=v;writePreference('theme',v);},{immediate:true});
watch(language,v=>{locale.value=resolveLocale(v);writePreference('locale',v);},{immediate:true});
watch(locale,v=>{document.documentElement.lang=v;document.documentElement.dir=v==='ar'?'rtl':'ltr';},{immediate:true});
watch(backend,v=>writePreference('backend',v));
watch([leftWidth,rightWidth],([l,r])=>{writePreference('leftWidth',String(l));writePreference('rightWidth',String(r));});
function chooseTool(value:Tool){stage.value?.cancel();tool.value=value;showFile.value=false;}
function toggleCollapse(id:string){const next=new Set(collapsed.value);next.has(id)?next.delete(id):next.add(id);collapsed.value=next;}
function selectLayer(id:string,e:MouseEvent){if(e.shiftKey)editor.select(selection.value.includes(id)?selection.value.filter(x=>x!==id):[...selection.value,id]);else editor.select([id]);}
function iconFor(type:string){return ({frame:Frame,group:Group,rectangle:Square,ellipse:Circle,path:PenTool,text:Type,image:Image,raster:Grid2X2} as Record<string,unknown>)[type]??Square;}
function update(patch:Partial<SceneNode>){if(single.value)safe(()=>editor.update(single.value!.id,patch));}
function numeric(e:Event){const value=(e.target as HTMLInputElement).valueAsNumber;return Number.isFinite(value)?value:0;}
function setPosition(axis:4|5,value:number){if(!single.value)return;const matrix:Matrix=[...single.value.transform];matrix[axis]=value;update({transform:matrix});}
function setRotation(degrees:number){if(!single.value)return;const n=single.value,m=n.transform,r=degrees*Math.PI/180,sx=Math.hypot(m[0],m[1]),sy=Math.hypot(m[2],m[3])*(m[0]*m[3]-m[1]*m[2]<0?-1:1);update({transform:[Math.cos(r)*sx,Math.sin(r)*sx,-Math.sin(r)*sy,Math.cos(r)*sy,m[4],m[5]]});}
function fillInput(e:Event,field:'fill'|'stroke'){update({[field]:(e.target as HTMLInputElement).value});}
function beginProperty(label:string){if(!editor.inTransaction)editor.beginTransaction(label);}
function endProperty(){editor.commitTransaction();}
function newDocument(example=false){if(busy.value)return;showFile.value=false;void withUnsaved(async()=>{await invalidateRecovery();clearAssetUrls();editor.replaceDocument(example?createSampleDocument():createDocument(t('untitled')));currentPath.value=null;collapsed.value=new Set();if(example)editor.markUnsaved();await nextTick();stage.value?.fit();});}
async function withUnsaved(action:()=>void|Promise<void>){stage.value?.cancel();if(editor.isDirty){pendingAction=action;confirmPrompt.value=true;}else await action();}
async function finishConfirm(choice:'save'|'discard'|'cancel'){
 if(choice==='cancel'){confirmPrompt.value=false;pendingAction=null;return;}
 if(choice==='save'&&!await save(false))return;
 const action=pendingAction;pendingAction=null;confirmPrompt.value=false;await action?.();
}
async function open(){if(busy.value)return;showFile.value=false;if(native){try{const file=await openNativeDocument();if(file)await openBytes(file.bytes,file.path);}catch(e){fail(e);}}else fileInput.value?.click();}
async function openBytes(bytes:Uint8Array,path:string|null){
 if(busy.value)return;
 try{const loaded=await decodeDocument(bytes);await withUnsaved(async()=>{await invalidateRecovery();clearAssetUrls();editor.replaceDocument(loaded.document,loaded.assets);currentPath.value=path;collapsed.value=new Set();await nextTick();stage.value?.fit();});}catch(e){fail(e);}
}
async function onFile(e:Event){const input=e.target as HTMLInputElement,file=input.files?.[0];input.value='';if(file)await openBytes(new Uint8Array(await file.arrayBuffer()),null);}
async function save(as=false):Promise<boolean>{
 if(saving.value)return false;stage.value?.cancel();showFile.value=false;saving.value=true;
 const revision=editor.documentRevision,id=editor.document.id,snapshot=editor.document,assets=new Map(editor.assets),savePath=as?null:currentPath.value;
 try{const bytes=await encodeDocument(snapshot,assets);const path=await saveDocument(bytes,snapshot.name,savePath);
 if(path===null)return false;if(editor.document.id===id){if(native)currentPath.value=path;const clean=editor.markSavedRevision(revision);if(clean)await invalidateRecovery();notify(t(native?'saveDone':'savedBrowser'));return clean;}return false;
 }catch(e){fail(e);return false;}finally{saving.value=false;}
}
async function importImage(){showFile.value=false;if(native){try{const file=await importNativeImage();if(file)await insertImage(file.bytes,file.name);}catch(e){fail(e);}}else imageInput.value?.click();}
async function insertImage(bytes:Uint8Array,name:string){
 if(busy.value)return;busy.value=true;
 try{const mime=bytes[0]===0x89?'image/png':bytes[0]===0xff?'image/jpeg':null;if(!mime)throw new Error(t('invalidImage'));
 const dims=inspectImage(bytes,mime);const p=stage.value?.center()??{x:80,y:80};
 editor.beginTransaction('Import image');
 try{const id=await editor.importImage(bytes,name,mime,dims.width,dims.height);const n=editor.document.nodes[id];editor.update(id,{transform:[1,0,0,1,p.x-n.width/2,p.y-n.height/2]});editor.commitTransaction();}catch(e){editor.cancelTransaction();throw e;}
 notify(t('imported'));tool.value='select';
 }catch(e){fail(e);}finally{busy.value=false;}
}
async function onImage(e:Event){const input=e.target as HTMLInputElement,files=Array.from(input.files??[]);input.value='';for(const file of files)await insertImage(new Uint8Array(await file.arrayBuffer()),file.name);}
async function dropped(files:File[]){for(const file of files){const bytes=new Uint8Array(await file.arrayBuffer());if(file.name.toLowerCase().endsWith('.exdesign')){await openBytes(bytes,null);break;}await insertImage(bytes,file.name);}}
async function exportPng(){
 const renderer=stage.value?.getRenderer();if(!renderer)return;busy.value=true;
 try{const bytes=renderer.exportPNG(editor.document,editor.assets,{pageId:editor.pageId,nodeIds:exportTarget.value==='selection'?[...selection.value]:undefined,scale:exportScale.value});const result=await exportImage(bytes,editor.document.name);if(result!==null){showExport.value=false;notify(t('exportDone'));}}catch(e){fail(e);}finally{busy.value=false;}
}
async function rasterize(){
 const renderer=stage.value?.getRenderer();if(!renderer||!selection.value.length||busy.value)return;busy.value=true;
 try{
  if(!editor.canRasterizeSelection)throw new Error(t('rasterScope'));
  const ids=topLevelSelection(editor.document,selection.value),bounds=exportBounds(editor.document,editor.pageId,new Set(ids));
  const png=renderer.exportPNG(editor.document,editor.assets,{pageId:editor.pageId,nodeIds:ids,bounds,scale:1});
  const dimensions=inspectImage(png,'image/png');
  await editor.replaceSelectionWithRaster(png,dimensions.width,dimensions.height,bounds,t('raster'));
 }catch(e){fail(e);}finally{busy.value=false;}
}
async function resolveRecovery(resume:boolean){
 try{if(resume&&recoveryCandidate.value){const loaded=await decodeDocument(recoveryCandidate.value);clearAssetUrls();editor.replaceDocument(loaded.document,loaded.assets);editor.markUnsaved();notify(t('restoreDone'));}
 else await invalidateRecovery();recoveryCandidate.value=null;recoveryPrompt.value=false;recoveryReady=true;lastRevision=-1;scheduleRecovery();await nextTick();stage.value?.fit();
 }catch(e){fail(e);}
}
function nudge(dx:number,dy:number){safe(()=>{editor.beginTransaction('Nudge');try{for(const id of topLevelSelection(editor.document,selection.value)){const n=editor.document.nodes[id],p=n.parentId?invert(worldMatrix(editor.document,n.parentId)):[1,0,0,1,0,0] as Matrix;editor.update(id,{transform:[n.transform[0],n.transform[1],n.transform[2],n.transform[3],n.transform[4]+p[0]*dx+p[2]*dy,n.transform[5]+p[1]*dx+p[3]*dy]});}editor.commitTransaction();}catch(e){editor.cancelTransaction();throw e;}});}
function keydown(e:KeyboardEvent){
 if(e.defaultPrevented||busy.value||recoveryPrompt.value||confirmPrompt.value)return;
 const input=(e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable=true]');
 if(e.key==='Escape'){stage.value?.cancel();if(editor.inTransaction)editor.cancelTransaction();showFile.value=false;showSettings.value=false;showExport.value=false;showHelp.value=false;if(!input)editor.select([]);return;}
 const key=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;
 if(mod&&(key==='s'||key==='o')){e.preventDefault();if(editor.inTransaction)editor.commitTransaction();if(key==='s')void save(e.shiftKey);else void open();return;}
 if(input)return;
 if(mod){const handled=['s','o','n','z','y','d','g','a'].includes(key);if(handled)e.preventDefault();
 if(key==='s')void save(e.shiftKey);else if(key==='o')void open();else if(key==='n')newDocument();else if(key==='z')e.shiftKey?editor.redo():editor.undo();else if(key==='y')editor.redo();else if(key==='d')editor.duplicateSelection();else if(key==='g')safe(()=>e.shiftKey?editor.ungroupSelection():editor.groupSelection());else if(key==='a')editor.select(editor.document.nodes[editor.pageId].children);return;}
 if(showHelp.value||showExport.value||showSettings.value)return;
 const shortcut=tools.find(item=>item.key.toLowerCase()===key);if(shortcut){chooseTool(shortcut.id);return;}
 if(key==='delete'||key==='backspace'){e.preventDefault();editor.deleteSelection();}
 else if(key==='0'){stage.value?.fit();}else if(key==='1'){stage.value?.zoomTo(1);}
 else if(key.startsWith('arrow')){e.preventDefault();const step=e.shiftKey?10:1;nudge(key==='arrowleft'?-step:key==='arrowright'?step:0,key==='arrowup'?-step:key==='arrowdown'?step:0);}
}
function panelResize(e:PointerEvent,side:'left'|'right'){
 e.preventDefault();const start=e.clientX,width=side==='left'?leftWidth.value:rightWidth.value;
 const move=(p:PointerEvent)=>{const delta=(p.clientX-start)*(side==='left'?1:-1);if(side==='left')leftWidth.value=Math.max(185,Math.min(400,width+delta));else rightWidth.value=Math.max(240,Math.min(420,width+delta));};
 const end=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',end);window.removeEventListener('pointercancel',end);};window.addEventListener('pointermove',move);window.addEventListener('pointerup',end);window.addEventListener('pointercancel',end);
}
function beforeUnload(e:BeforeUnloadEvent){if(editor.isDirty){e.preventDefault();e.returnValue='';}}
async function windowAction(action:'minimize'|'maximize'|'close'){const {getCurrentWindow}=await import('@tauri-apps/api/window');const win=getCurrentWindow();if(action==='minimize')await win.minimize();else if(action==='maximize')await win.toggleMaximize();else await win.close();}
const shortcuts=computed(()=>[[t('helpSelect'),'V'],[t('helpDraw'),'R · O · P · T · F'],[t('helpPan'),'Space + drag / H'],[t('helpZoom'),'0'],[t('helpSave'),'⌘ / Ctrl + S'],[t('helpOpen'),'⌘ / Ctrl + O'],[t('helpUndo'),'⌘ / Ctrl + Z · ⇧ Z'],[t('helpGroup'),'⌘ / Ctrl + G · ⇧ G'],[t('helpDuplicate'),'⌘ / Ctrl + D'],[t('helpDelete'),'⌫ / Delete'],[t('helpNudge'),'↑ ↓ ← → / ⇧'],[t('helpCancel'),'Esc']]);
onMounted(async()=>{
 window.addEventListener('keydown',keydown);window.addEventListener('beforeunload',beforeUnload);
 if(native){const {getCurrentWindow}=await import('@tauri-apps/api/window');const win=getCurrentWindow();unlistenClose=await win.onCloseRequested(async event=>{if(editor.isDirty){event.preventDefault();await withUnsaved(async()=>{await invalidateRecovery();await win.destroy();});}});}
 try{const bytes=await loadRecovery();if(bytes){recoveryCandidate.value=bytes;recoveryPrompt.value=true;}else recoveryReady=true;}catch(e){recoveryReady=true;fail(e);}
 if(import.meta.env.VITE_DESIGN_EX_TEST==='1')Object.assign(window,{__DESIGN_EX__:{editor,getStage:()=>stage.value,encode:()=>encodeDocument(editor.document,editor.assets),openBytes,resolveRecovery}});
});
onBeforeUnmount(()=>{unsubscribe();unlistenClose?.();clearTimeout(autosaveTimer);clearTimeout(toastTimer);clearAssetUrls();window.removeEventListener('keydown',keydown);window.removeEventListener('beforeunload',beforeUnload);});
</script>

<template>
 <main class="application" :style="{'--left-width':`${leftWidth}px`,'--right-width':`${rightWidth}px`}">
  <header class="titlebar" data-tauri-drag-region>
   <div class="wordmark" data-tauri-drag-region>Design EX</div><span class="title-divider"/>
   <div class="file-control"><button class="text-button" data-testid="file-menu" @click="showFile=!showFile;showSettings=false">{{t('file')}}<ChevronDown :size="12"/></button>
    <div v-if="showFile" class="popover file-menu">
     <button data-testid="new-document" @click="newDocument()"><FilePlus2/><span>{{t('new')}}</span><kbd>⌘ N</kbd></button>
     <button data-testid="open-document" @click="open"><FolderOpen/><span>{{t('open')}}</span><kbd>⌘ O</kbd></button>
     <hr/><button data-testid="save-document" @click="save(false)"><Save/><span>{{t('save')}}</span><kbd>⌘ S</kbd></button>
     <button @click="save(true)"><Save/><span>{{t('saveAs')}}</span></button><hr/>
     <button @click="importImage"><ImagePlus/><span>{{t('import')}}</span></button>
     <button @click="showExport=true;showFile=false"><Download/><span>{{t('export')}}</span></button>
     <hr/><button data-testid="open-example" @click="newDocument(true)"><Grid2X2/><span>{{t('example')}}</span></button>
    </div>
   </div>
   <div class="document-title" data-tauri-drag-region><input :value="doc.name" :aria-label="t('fileName')" data-testid="document-name" @change="safe(()=>editor.renameDocument(($event.target as HTMLInputElement).value||t('untitled')))"/><span v-if="dirty" class="dirty-dot" :title="t('unsaved')"/></div>
   <div class="title-actions"><span class="preview-badge">{{t('preview')}}</span><button class="icon-button" :aria-label="t('help')" @click="showHelp=true"><Keyboard :size="17"/></button><button class="icon-button" data-testid="settings" :aria-label="t('theme')" @click="showSettings=!showSettings;showFile=false"><SlidersHorizontal :size="17"/></button>
    <template v-if="native"><span class="title-divider"/><button class="window-button" :aria-label="t('minimize')" @click="windowAction('minimize')"><Minus :size="14"/></button><button class="window-button" :aria-label="t('maximize')" @click="windowAction('maximize')"><Maximize2 :size="12"/></button><button class="window-button window-close" :aria-label="t('close')" @click="windowAction('close')"><X :size="16"/></button></template>
   </div>
  </header>
  <section class="toolbar">
   <div class="workspace-label"><span class="workspace-dot"/>{{t('design')}}</div><span class="toolbar-divider"/>
   <div class="tool-buttons"><button v-for="item in tools" :key="item.id" class="tool-button" :class="{active:tool===item.id}" :data-testid="`tool-${item.id}`" :aria-label="t(item.id)" :title="`${t(item.id)} (${item.key})`" @click="chooseTool(item.id)"><component :is="item.icon" :size="18"/></button></div>
   <span class="toolbar-divider"/><button class="tool-button" data-testid="import-image" :title="t('import')" :aria-label="t('import')" @click="importImage"><ImagePlus :size="18"/></button>
   <div class="toolbar-spacer"/><button class="tool-button" data-testid="undo" :title="t('undo')" :aria-label="t('undo')" :disabled="!canUndo" @click="editor.undo()"><Undo2 :size="17"/></button><button class="tool-button" data-testid="redo" :title="t('redo')" :aria-label="t('redo')" :disabled="!canRedo" @click="editor.redo()"><Redo2 :size="17"/></button>
   <span class="toolbar-divider"/><button class="subtle-button save-button" :disabled="saving" data-testid="save" @click="save(false)"><Save :size="15"/>{{t(saving?'saving':'save')}}</button>
   <button class="primary-button export-button" data-testid="export" @click="showExport=true"><Download :size="15"/>{{t('export')}}</button>
  </section>
  <section class="workbench">
   <aside class="left-panel">
    <div class="panel-tabs"><button :class="{active:leftTab==='layers'}" @click="leftTab='layers'"><Layers :size="14"/>{{t('layers')}}</button><button :class="{active:leftTab==='assets'}" @click="leftTab='assets'"><Grid2X2 :size="14"/>{{t('assets')}}</button></div>
    <template v-if="leftTab==='layers'">
     <div class="section-heading"><span>{{t('pages')}}</span><button class="icon-button small" data-testid="add-page" :aria-label="t('addPage')" @click="editor.addPage(t('pageName',{number:doc.pageIds.length+1}))"><Plus :size="14"/></button></div>
     <div class="pages-list"><button v-for="id in doc.pageIds" :key="id" :class="{active:editor.pageId===id}" :data-testid="`page-${doc.pageIds.indexOf(id)}`" @click="editor.setPage(id);stage?.fit()"><span class="page-indicator"/>{{doc.nodes[id].name}}<Check v-if="editor.pageId===id" :size="13"/></button></div>
     <div class="section-heading layer-heading"><span>{{t('layers')}}</span><span class="muted">{{layerRows.length}}</span></div>
     <div class="layer-list" data-testid="layer-list">
      <div v-if="!layerRows.length" class="empty-small">{{t('emptyPage')}}</div>
      <div v-for="row in layerRows" :key="row.node.id" class="layer-row" :class="{selected:selection.includes(row.node.id),dim:!row.visible||row.locked}" :style="{paddingInlineStart:`${8+row.depth*15}px`}" :data-testid="`layer-${row.node.type}`" :data-node-id="row.node.id" @click="selectLayer(row.node.id,$event)">
       <button v-if="row.node.children.length" class="expand-button" @click.stop="toggleCollapse(row.node.id)"><ChevronRight v-if="collapsed.has(row.node.id)" :size="12"/><ChevronDown v-else :size="12"/></button><span v-else class="expand-spacer"/>
       <component :is="iconFor(row.node.type)" :size="14" class="layer-icon"/><span class="layer-name" :title="row.node.name">{{row.node.name}}</span>
       <div class="layer-actions"><button :aria-label="t('visible')" @click.stop="safe(()=>{editor.update(row.node.id,{visible:!row.node.visible});if(row.node.visible)editor.select(selection.filter(id=>id!==row.node.id));})"><Eye v-if="row.node.visible" :size="12"/><EyeOff v-else :size="12"/></button><button :aria-label="t('lock')" @click.stop="safe(()=>{editor.update(row.node.id,{locked:!row.node.locked});if(!row.node.locked)editor.select(selection.filter(id=>id!==row.node.id));})"><LockKeyhole v-if="row.node.locked" :size="12"/><LockKeyholeOpen v-else :size="12"/></button></div>
      </div>
     </div>
     <div class="layer-footer"><button class="icon-button" :title="t('group')" :disabled="selection.length<2" @click="safe(()=>editor.groupSelection())"><Group :size="16"/></button><button class="icon-button" :title="t('ungroup')" :disabled="single?.type!=='group'" @click="safe(()=>editor.ungroupSelection())"><Ungroup :size="16"/></button><span class="toolbar-spacer"/><button class="icon-button" :title="t('delete')" :disabled="!selection.length" @click="editor.deleteSelection()"><Trash2 :size="15"/></button></div>
    </template>
    <div v-else class="assets-panel"><button class="subtle-button full-width" @click="importImage"><Plus :size="15"/>{{t('import')}}</button><p class="hint">{{t('assetHint')}}</p><div v-if="!assetList.length" class="empty-small">{{t('noAssets')}}</div><button v-for="asset in assetList" :key="asset.id" class="asset-card" @click="insertImage(editor.assets.get(asset.id)!,asset.name)"><img :src="asset.url" :alt="asset.name"/><span>{{asset.name}}</span><small>{{asset.width}} × {{asset.height}}</small></button></div>
   </aside>
   <div class="panel-resizer left-resizer" @pointerdown="panelResize($event,'left')"/>
   <section class="canvas-section"><EditorCanvas :key="backend" ref="stage" :editor="editor" :revision="revision" :tool="tool" :theme="theme" :backend="resolvedBackend" :busy="busy||recoveryPrompt||confirmPrompt" @tool="tool=$event" @zoom="zoom=$event" @status="diagnostics=$event" @drop="dropped"/>
    <div class="canvas-bottom-tools"><button class="icon-button" :title="t('fit')" data-testid="fit-canvas" @click="stage?.fit()"><Scan :size="15"/></button><span class="zoom-divider"/><button class="icon-button" :aria-label="t('zoom')+' −'" @click="stage?.zoomTo(zoom/1.2)"><Minus :size="14"/></button><input :value="Math.round(zoom*100)+'%'" :aria-label="t('zoom')" @change="stage?.zoomTo(parseFloat(($event.target as HTMLInputElement).value)/100||1)"/><button class="icon-button" :aria-label="t('zoom')+' +'" @click="stage?.zoomTo(zoom*1.2)"><Plus :size="14"/></button></div>
   </section>
   <div class="panel-resizer right-resizer" @pointerdown="panelResize($event,'right')"/>
   <aside class="right-panel" data-testid="properties-panel">
    <div class="properties-heading"><span>{{t('properties')}}</span><SlidersHorizontal :size="14"/></div>
    <div v-if="!selection.length" class="properties-empty"><MousePointer2 :size="28" stroke-width="1.2"/><p>{{t('noSelection')}}</p><div class="document-summary"><span>{{t('localOnly')}}</span><strong>{{doc.name}}</strong><span>{{t('objects',{count:nodeCount})}} · sRGB</span></div></div>
    <template v-else-if="single">
     <div class="property-section"><div class="object-name"><component :is="iconFor(single.type)" :size="15"/><input :value="single.name" :aria-label="t('name')" data-testid="node-name" @change="update({name:($event.target as HTMLInputElement).value})"/></div>
      <div class="property-actions"><button class="icon-button" :title="t('duplicate')" data-testid="duplicate" @click="editor.duplicateSelection()"><Copy :size="14"/></button><button class="icon-button" :title="t('up')" @click="editor.reorder(single!.id,'up')"><ArrowUp :size="14"/></button><button class="icon-button" :title="t('down')" @click="editor.reorder(single!.id,'down')"><ArrowDown :size="14"/></button><span class="toolbar-spacer"/><button class="icon-button" :title="t('delete')" @click="editor.deleteSelection()"><Trash2 :size="14"/></button></div>
     </div>
     <div class="property-section"><h3>{{t('position')}}</h3><div class="field-grid">
      <label class="number-field"><span>X</span><input type="number" step="1" :value="+single.transform[4].toFixed(2)" aria-label="X" data-testid="property-x" @change="setPosition(4,numeric($event))"/></label>
      <label class="number-field"><span>Y</span><input type="number" step="1" :value="+single.transform[5].toFixed(2)" aria-label="Y" data-testid="property-y" @change="setPosition(5,numeric($event))"/></label>
      <label class="number-field"><span>W</span><input type="number" min="1" step="1" :value="+(displayedSize?.width??single.width).toFixed(2)" :disabled="single.type==='group'" :aria-label="t('width')" data-testid="property-width" @change="update({width:Math.max(1,numeric($event))})"/></label>
      <label class="number-field"><span>H</span><input type="number" min="1" step="1" :value="+(displayedSize?.height??single.height).toFixed(2)" :disabled="single.type==='group'" :aria-label="t('height')" data-testid="property-height" @change="update({height:Math.max(1,numeric($event))})"/></label>
      <label class="number-field"><RotateCw :size="12"/><input type="number" step="1" :value="+rotation.toFixed(1)" :aria-label="t('rotation')" @change="setRotation(numeric($event))"/><span>°</span></label>
      <label v-if="single.type==='rectangle'||single.type==='frame'" class="number-field"><span>⌜</span><input type="number" min="0" :value="single.cornerRadius??0" :aria-label="t('radius')" @change="update({cornerRadius:Math.max(0,numeric($event))})"/></label>
     </div><label v-if="single.type==='frame'" class="check-field"><input type="checkbox" :checked="single.clip" @change="update({clip:($event.target as HTMLInputElement).checked})"/>{{t('clip')}}</label></div>
     <div class="property-section"><h3>{{t('appearance')}}</h3><div class="appearance-row"><select :value="single.blendMode" :aria-label="t('blend')" @change="update({blendMode:($event.target as HTMLSelectElement).value as SceneNode['blendMode']})"><option value="normal">{{t('normal')}}</option><option value="multiply">{{t('multiply')}}</option><option value="screen">{{t('screen')}}</option></select><label class="number-field opacity-field"><input type="number" min="0" max="100" :value="Math.round(single.opacity*100)" :aria-label="t('opacity')" @change="update({opacity:Math.max(0,Math.min(100,numeric($event)))/100})"/><span>%</span></label></div></div>
     <div v-if="!['image','raster','group'].includes(single.type)" class="property-section"><h3>{{t('fill')}}<button class="icon-button small" :title="t('clearFill')" @click="update({fill:'transparent'})"><Minus :size="13"/></button></h3><div class="color-field"><input type="color" :value="single.fill==='transparent'?'#ffffff':single.fill.slice(0,7)" :aria-label="t('fill')" data-testid="fill-picker" @change="fillInput($event,'fill')"/><input :value="single.fill" :aria-label="t('fill')+' HEX'" data-testid="fill-hex" @change="fillInput($event,'fill')"/><span class="color-opacity">{{single.fill==='transparent'?'0%':'100%'}}</span></div></div>
     <div v-if="!['image','raster','group'].includes(single.type)" class="property-section"><h3>{{t('stroke')}}<button class="icon-button small" :title="t('clearStroke')" @click="update({stroke:'transparent',strokeWidth:0})"><Minus :size="13"/></button></h3><div class="color-field"><input type="color" :value="single.stroke==='transparent'?'#1b1b1b':single.stroke.slice(0,7)" :aria-label="t('stroke')" @change="update({stroke:($event.target as HTMLInputElement).value,strokeWidth:single!.strokeWidth||1})"/><input :value="single.stroke" :aria-label="t('stroke')+' HEX'" @change="fillInput($event,'stroke')"/><input type="number" class="stroke-width" min="0" :value="single.strokeWidth" :aria-label="t('strokeWidth')" @change="update({strokeWidth:Math.max(0,numeric($event))})"/></div></div>
     <div v-if="single.type==='text'" class="property-section"><h3>{{t('typography')}}</h3><select class="full-width" :value="single.fontFamily" @change="update({fontFamily:($event.target as HTMLSelectElement).value})"><option>Noto Sans</option><option>Noto Sans CJK SC</option><option>Noto Sans Arabic</option></select><label class="number-field font-size"><Type :size="13"/><input type="number" min="1" :value="single.fontSize" :aria-label="t('fontSize')" @change="update({fontSize:Math.max(1,numeric($event))})"/></label><textarea :value="single.text" :aria-label="t('content')" data-testid="text-content" @focus="beginProperty('Edit text')" @input="update({text:($event.target as HTMLTextAreaElement).value})" @blur="endProperty"/></div>
     <div class="property-section secondary-actions"><button class="subtle-button full-width" data-testid="rasterize" @click="rasterize"><Grid2X2 :size="14"/>{{t('rasterize')}}</button><button class="subtle-button full-width" @click="exportTarget='selection';showExport=true"><Download :size="14"/>{{t('exportSelection')}}</button></div>
    </template>
    <div v-else class="multi-selection"><Layers :size="24"/><h3>{{t('selection',{count:selection.length})}}</h3><button class="subtle-button full-width" @click="safe(()=>editor.groupSelection())"><Group :size="15"/>{{t('group')}}</button><button class="subtle-button full-width" @click="editor.duplicateSelection()"><Copy :size="15"/>{{t('duplicate')}}</button><button class="subtle-button full-width" @click="rasterize"><Grid2X2 :size="15"/>{{t('rasterize')}}</button></div>
   </aside>
  </section>
  <footer class="statusbar"><span class="status-indicator" :class="{dirty}"/><span data-testid="save-status">{{t(saving?'saving':dirty?'unsaved':'saved')}}</span><span v-if="recoveryStatus" class="recovery-status" :title="t('recoverySaved')"><Check :size="12"/></span><span class="status-separator">/</span><span>{{t('objects',{count:nodeCount})}}</span><span class="toolbar-spacer"/><span class="status-hint">{{t('panHint')}}</span><span class="status-separator">·</span><span>sRGB</span><button class="renderer-status" @click="showDiagnostics=!showDiagnostics"><span class="renderer-dot"/>Skia · {{t(diagnostics.backend==='gpu'?'gpu':'cpu')}}</button></footer>
  <div v-if="showFile||showSettings||showDiagnostics" class="popover-dismiss" @click="showFile=false;showSettings=false;showDiagnostics=false"/>
  <div v-if="showSettings" class="popover settings-popover"><h3><Palette :size="15"/>{{t('theme')}}</h3><div class="theme-options"><button v-for="value in ['black','gray','white','soft']" :key="value" :class="{active:theme===value}" :data-testid="`theme-${value}`" @click="theme=value"><span class="theme-swatch" :data-swatch="value"><i/><b/></span>{{t(value)}}</button></div><h3><Globe :size="15"/>{{t('language')}}</h3><select v-model="language" data-testid="language-select"><option v-for="[value,label] in languageOptions" :key="value" :value="value">{{value==='system'?t('system'):label}}</option></select><h3><Cpu :size="15"/>{{t('backend')}}</h3><select v-model="backend" data-testid="backend-select"><option value="auto">{{t('automatic')}}</option><option value="cpu">{{t('cpu')}}</option><option value="gpu">{{t('gpu')}}</option></select></div>
  <div v-if="showDiagnostics" class="popover diagnostics-popover"><h3>{{t('renderInfo')}}</h3><div v-for="(value,key) in diagnostics" :key="key" class="diagnostic-row"><span>{{key}}</span><code>{{value}}</code></div></div>
  <div v-if="toast" class="toast" role="status"><Check :size="15"/>{{toast}}</div>
  <div v-if="error" class="error-toast" role="alert"><div><strong>{{t('error')}}</strong><p>{{error}}</p></div><button class="icon-button" :aria-label="t('close')" @click="error=''"><X :size="15"/></button></div>
  <div v-if="busy" class="busy-shield"/><div v-if="busy" class="busy-indicator"><span class="spinner"/>{{t('working')}}</div>
  <div v-if="showHelp" class="modal-backdrop" @click.self="showHelp=false"><section class="modal shortcut-modal"><header><h2>{{t('help')}}</h2><button class="icon-button" :aria-label="t('close')" @click="showHelp=false"><X :size="17"/></button></header><div class="shortcut-row" v-for="[label,key] in shortcuts" :key="label"><span>{{label}}</span><kbd>{{key}}</kbd></div><p class="hint">{{t('helpNote')}}</p></section></div>
  <div v-if="showExport" class="modal-backdrop" @click.self="showExport=false"><section class="modal export-modal"><header><h2>{{t('export')}}</h2><button class="icon-button" :aria-label="t('close')" @click="showExport=false"><X :size="17"/></button></header><p class="hint">{{t('exportHint')}}</p><label>{{t('exportPage')}}<select v-model="exportTarget"><option value="page">{{t('exportPage')}}</option><option value="selection" :disabled="!selection.length">{{t('exportSelection')}}</option></select></label><label>{{t('exportScale')}}<select v-model="exportScale"><option :value="1">1×</option><option :value="2">2×</option><option :value="3">3×</option></select></label><button class="primary-button full-width" data-testid="confirm-export" :disabled="busy||!nodeCount" @click="exportPng"><Download :size="16"/>{{t('export')}}</button></section></div>
  <div v-if="confirmPrompt" class="modal-backdrop"><section class="modal confirm-modal"><h2>{{t('confirmClose')}}</h2><p>{{t('confirmDetail')}}</p><div class="modal-actions"><button class="subtle-button" data-testid="cancel-changes" @click="finishConfirm('cancel')">{{t('cancel')}}</button><button class="subtle-button" data-testid="discard-changes" @click="finishConfirm('discard')">{{t('discard')}}</button><button class="primary-button" :disabled="saving" @click="finishConfirm('save')">{{t('save')}}</button></div></section></div>
  <div v-if="recoveryPrompt" class="modal-backdrop"><section class="modal confirm-modal"><h2>{{t('recovery')}}</h2><p>{{t('recoveryDetail')}}</p><div class="modal-actions"><button class="subtle-button" data-testid="discard-recovery" @click="resolveRecovery(false)">{{t('discard')}}</button><button class="primary-button" data-testid="resume-recovery" @click="resolveRecovery(true)">{{t('resume')}}</button></div></section></div>
  <input ref="fileInput" type="file" accept=".exdesign" class="hidden-input" data-testid="document-file-input" @change="onFile"/>
  <input ref="imageInput" type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" multiple class="hidden-input" data-testid="image-file-input" @change="onImage"/>
 </main>
</template>
