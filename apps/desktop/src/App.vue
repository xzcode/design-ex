<script setup lang="ts">
import { ref, computed, watch, markRaw, onMounted, onBeforeUnmount, nextTick } from 'vue';
import productPackage from '../package.json';
import { useI18n } from 'vue-i18n';
import { MousePointer2, MousePointerClick, AlignLeft, AlignCenter, AlignRight, AlignJustify, Frame, Square, Circle, Spline, PenTool, Type, Hand, ImagePlus, Undo2, Redo2, Download, FolderOpen, Save, Plus, ChevronDown, ChevronRight, Layers, Eye, EyeOff, LockKeyhole, LockKeyholeOpen, SlidersHorizontal, X, Minus, Maximize2, Scan, Copy, Trash2, Group, Ungroup, ArrowUp, ArrowDown, Keyboard, Image, FilePlus2, Check, Palette, Globe, Grid2X2, MoreHorizontal, Cpu, RotateCw, MoveRight, Triangle, Pentagon, Star, AlignStartVertical, AlignCenterVertical, AlignEndVertical, AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal, AlignHorizontalDistributeCenter, AlignVerticalDistributeCenter, FlipHorizontal2, FlipVertical2, Search, Ruler, Component, Diamond, Library, Play, Brush, Pencil, Eraser, Lasso, Move, Stamp, Bandage } from '@lucide/vue';
import { Editor } from '@design-ex/editor-core';
import { exportBounds } from '@design-ex/render-engine';
import { createDocument, createSampleDocument, worldMatrix, invert, applyMatrix, multiply, nodeBounds, localBounds, unionBounds, topLevelSelection, effectiveState, pathKinds, editableContours, FONT_FAMILIES, FRAME_PRESETS, isFlowChild, instanceRoot, componentRoot, type CharacterStyle, type ParagraphFormat } from '@design-ex/document-model';
import type { SceneNode, Matrix, Point, BooleanOperation, LayoutDirection, BindingField, OverrideGroup, SharedTextStyle } from '@design-ex/document-model';
import { encodeDocument, decodeDocument, FILE_LIMITS, validateImageBytes as inspectImage } from '@design-ex/file-format';
import EditorCanvas from './EditorCanvas.vue';
import type { Tool, CanvasContextMenu } from './EditorCanvas.vue';
import ActionMenu from './ActionMenu.vue';
import CommitInput from './CommitInput.vue';
import GradientPanel from './GradientPanel.vue';
import LayoutPanel from './LayoutPanel.vue';
import ComponentPanel from './ComponentPanel.vue';
import LibraryPanel from './LibraryPanel.vue';
import BindingPanel from './BindingPanel.vue';
import PrototypePanel from './PrototypePanel.vue';
import PrototypePreview from './PrototypePreview.vue';
import InspectPanel from './InspectPanel.vue';
import RasterPanel from './RasterPanel.vue';
import ImageProcessingPanel from './ImageProcessingPanel.vue';
import PhotoPanel from './PhotoPanel.vue';
import InterchangeImportDialog from './InterchangeImportDialog.vue';
import ConversionReportDialog from './ConversionReportDialog.vue';
import ColorSettingsDialog from './ColorSettingsDialog.vue';
import GameAssetDialog from './GameAssetDialog.vue';
import AutomationDialog from './AutomationDialog.vue';
import CollaborationDialog from './CollaborationDialog.vue';
import WebProjectsDialog from './WebProjectsDialog.vue';
import {webWorkspace,WorkspaceConflict,type ProjectReference,type WorkspaceEntry} from './web-workspace';
import {webProduct,networkOnline,offlineCache} from './web-runtime';
import {LAYER_ROW_HEIGHT,LAYER_VIRTUAL_THRESHOLD,layerWindow,layerReveal} from './virtual-layers';
import {installModalFocus} from './modal-focus';
import type {SharedSnapshot,LocalSnapshot} from './collaboration';
import { previewAutomation, applyAutomation, type AutomationPreview } from '../../../packages/editor-core/src/automation';
import type { AutomationPlan, Permission } from '@design-ex/document-model';
import { exportGame, renderGameAtlas, renderSprite, spriteBounds } from './game-workflow';
import type { GameSprite } from '@design-ex/document-model';
import { importInterchange, exportInterchange, interchangeFormat, type ConversionReport, type InterchangeImportOptions } from './interchange';
import { INTERCHANGE_LIMITS } from '../../../packages/file-format/src/interchange-types';
import { embedPngSrgb } from '../../../packages/file-format/src/color-profile';
import type { PixelTool } from './RasterPanel.vue';
import { imageTiles } from './raster-import';
import { createRasterData, TILE_SIZE, tileKey, tileDimensions, blendModes, validatePhotoObject, type AdjustmentLayer, type PixelTile, type BrushSettings, type PixelSelection, type ImageEffects, type LayerMask, type EffectPreview } from '@design-ex/document-model';
import { defaultPrototypeFrame, playableScreen, type DesignDocument, type AssetStore } from '@design-ex/document-model';
import { importSvg, exportSvg, MAX_SVG_BYTES } from './svg-exchange';
import type { MenuItem } from './ActionMenu.vue';
import { encodeSelectionClipboard, decodeSelectionClipboard, CLIPBOARD_PREFIX } from './clipboard';
import { initialLanguage, resolveLocale, languageOptions } from './i18n';
import { native, openNativeDocument, importNativeImage, saveDocument, exportImage, loadRecovery, writeRecovery, clearRecovery, readPreference, writePreference, readClipboardText, writeClipboardText, importNativeSvg, exportSvgFile, importNativeInterchange, exportInterchangeFile, exportGameFile } from './platform';
const {t,locale}=useI18n();
const productVersion=productPackage.version;
const modifierKey=/Mac|iPhone|iPad|iPod/i.test(navigator.platform)?'⌘':'Ctrl';
const showWebProjects=ref(false),webOpening=ref(false),webProject=ref<ProjectReference|null>(null);
let webDraft:ProjectReference|null=null;
const showAutomation=ref(false),showCollaboration=ref(false),collaborationMounted=ref(false),collaborationWorking=ref(false);
const showGame=ref(false),gameExportError=ref('');
const panelMode=ref<'design'|'prototype'|'inspect'|'pixel'>('design');
const pixelPanel=ref<'paint'|'adjust'|'photo'>('paint'),pixelTarget=ref<'pixels'|'mask'|'retouch'>('pixels'),effectPreview=ref<EffectPreview>();
const adjustmentId=ref<string>(),retouchId=ref<string>(),photoInput=ref<HTMLInputElement>();
let replacementTarget:{id:string;revision:number}|undefined;
const pixelTool=ref<PixelTool>('brush'),pixelSelection=ref<PixelSelection|null>(null),brush=ref<BrushSettings>({color:'#3366cc',size:24,hardness:1,opacity:1,mode:'brush'});
const preview=ref<{doc:DesignDocument;startId:string;assets:AssetStore}|null>(null);
let previousFocus:HTMLElement|null=null;
const editor=markRaw(new Editor(createDocument(t('untitled'))));
const revision=ref(0),stage=ref<InstanceType<typeof EditorCanvas>>(),tool=ref<Tool>('select'),zoom=ref(1);
const theme=ref(readPreference('theme','gray')),language=ref(initialLanguage),backend=ref<'auto'|'gpu'|'cpu'>(['auto','gpu','cpu'].includes(readPreference('backend','auto'))?readPreference('backend','auto') as 'auto'|'gpu'|'cpu':'auto');
// The macOS native WebView initializes WebGL but its first canvas presentation
// remains unverified. Automatic mode therefore uses software rendering;
// an explicit GPU preference remains available for target-machine validation.
const automaticBackend:'auto'|'cpu'=native&&/^Mac/i.test(navigator.platform)?'cpu':'auto';
const resolvedBackend=computed(()=>backend.value==='auto'?automaticBackend:backend.value);
if(!['black','gray','white','soft'].includes(theme.value))theme.value='gray';
const leftWidth=ref(Math.max(185,Math.min(400,Number(readPreference('leftWidth','236'))||236)));
const rightWidth=ref(Math.max(240,Math.min(420,Number(readPreference('rightWidth','278'))||278)));
const leftTab=ref<'layers'|'assets'|'library'>('layers'),collapsed=ref(new Set<string>()),showFile=ref(false),showSettings=ref(false),showHelp=ref(false),showDiagnostics=ref(false),showExport=ref(false);
function booleanPreference(key:string,fallback:boolean){const value=ref(readPreference(key,String(fallback))==='true');watch(value,v=>writePreference(key,String(v)));return value;}
const showRulers=booleanPreference('rulers',true),showGuides=booleanPreference('guides',true),showGrid=booleanPreference('grid',true),snapEnabled=booleanPreference('snap',true),snapObjects=booleanPreference('snapObjects',true),snapGuides=booleanPreference('snapGuides',true),snapGrid=booleanPreference('snapGrid',false),guidesLocked=booleanPreference('guidesLocked',false);
const polygonSides=ref(Math.max(3,Math.min(12,Number(readPreference('polygonSides','6'))||6))),starPoints=ref(Math.max(3,Math.min(12,Number(readPreference('starPoints','5'))||5)));
watch(polygonSides,v=>writePreference('polygonSides',String(v)));watch(starPoints,v=>writePreference('starPoints',String(v)));
const layerSearch=ref(''),renameTarget=ref<{kind:'page'|'layer';id:string}|null>(null);
type MenuContext={kind:'edit'|'view'|'canvas'|'layer'|'page';x:number;y:number;pageId?:string;world?:Point;guideId?:string};
const menu=ref<MenuContext|null>(null),layerDrop=ref<{id:string;placement:'before'|'after'|'inside'}|null>(null);
let draggedLayers:string[]=[];
const layerList=ref<HTMLElement>(),layerScroll=ref(0),layerHeight=ref(480),dragSource=ref<string|null>(null);
let layerResize:ResizeObserver|undefined;
const busy=ref(false),saving=ref(false),toast=ref(''),error=ref(''),diagnostics=ref<Record<string,unknown>>({}),currentPath=ref<string|null>(null);
const recoveryStatus=ref(false),recoveryCandidate=ref<Uint8Array|null>(null),recoveryPrompt=ref(false),confirmPrompt=ref(false);
let pendingAction:(()=>void|Promise<void>)|null=null,autosaveTimer:ReturnType<typeof setTimeout>|undefined,toastTimer:ReturnType<typeof setTimeout>|undefined,recoveryReady=false,recoveryEpoch=0,lastRevision=-1,recoveryQueue=Promise.resolve(),unlistenClose:(()=>void)|undefined;
const fileInput=ref<HTMLInputElement>(),imageInput=ref<HTMLInputElement>(),svgInput=ref<HTMLInputElement>(),exportFormat=ref<'png'|'svg'|'psd'|'ora'|'pdf'>('png'),exportScale=ref(1),exportTarget=ref<'page'|'selection'|'all'>('page');
const interchangeInput=ref<HTMLInputElement>(),interchangePending=ref<{bytes:Uint8Array;name:string}|null>(null),conversionReport=ref<ConversionReport|null>(null),showConversionReport=ref(false),showColorSettings=ref(false);
watch(exportFormat,v=>{if(v!=='pdf'&&exportTarget.value==='all')exportTarget.value='page';});
const tools=[{id:'select',icon:MousePointer2,key:'V'},{id:'frame',icon:Frame,key:'F'},{id:'rectangle',icon:Square,key:'R'},{id:'ellipse',icon:Circle,key:'O'},{id:'line',icon:Minus,key:'L'},{id:'arrow',icon:MoveRight,key:'A'},{id:'triangle',icon:Triangle,key:''},{id:'polygon',icon:Pentagon,key:''},{id:'star',icon:Star,key:''},{id:'path',icon:Spline,key:''},{id:'pen',icon:PenTool,key:'P'},{id:'nodes',icon:MousePointerClick,key:'N'},{id:'text',icon:Type,key:'T'},{id:'hand',icon:Hand,key:'H'}] as const;
const pixelTools=[{id:'select',icon:MousePointer2,key:'V'},{id:'brush',icon:Brush,key:'B'},{id:'pencil',icon:Pencil,key:'N'},{id:'eraser',icon:Eraser,key:'E'},{id:'clone',icon:Stamp,key:'S'},{id:'heal',icon:Bandage,key:'J'},{id:'rectangle',icon:Square,key:'R'},{id:'ellipse',icon:Circle,key:'O'},{id:'lasso',icon:Lasso,key:'L'},{id:'move',icon:Move,key:'M'},{id:'hand',icon:Hand,key:'H'}] as const;
const textAlignIcons={left:AlignLeft,center:AlignCenter,right:AlignRight,justify:AlignJustify};
const alignButtons=[{id:'left',label:'alignLeft',icon:AlignStartVertical},{id:'center',label:'alignCenter',icon:AlignCenterVertical},{id:'right',label:'alignRight',icon:AlignEndVertical},{id:'top',label:'alignTop',icon:AlignStartHorizontal},{id:'middle',label:'alignMiddle',icon:AlignCenterHorizontal},{id:'bottom',label:'alignBottom',icon:AlignEndHorizontal}] as const;
const doc=computed(()=>{revision.value;return editor.document;}),selection=computed(()=>{revision.value;return editor.selection;}),dirty=computed(()=>{revision.value;return editor.isDirty;}),canUndo=computed(()=>{revision.value;return editor.canUndo;}),canRedo=computed(()=>{revision.value;return editor.canRedo;});
const single=computed(()=>selection.value.length===1?doc.value.nodes[selection.value[0]]:null);
watch(()=>single.value?.id,()=>{pixelTarget.value='pixels';effectPreview.value=undefined;adjustmentId.value=undefined;retouchId.value=undefined;});
const activeAdjustment=computed(()=>single.value?.photo?.adjustments.find(a=>a.id===adjustmentId.value));
const activeRetouch=computed(()=>single.value?.photo?.retouches.find(a=>a.id===retouchId.value));
const imagePanelNode=computed(()=>single.value&&activeAdjustment.value?{...single.value,imageEffects:activeAdjustment.value.effects}:single.value);
watch(activeAdjustment,v=>{if(!v){adjustmentId.value=undefined;effectPreview.value=undefined;}});
watch(activeRetouch,v=>{if(!v?.visible&&pixelTarget.value==='retouch'){pixelTarget.value='pixels';retouchId.value=undefined;}});
watch(()=>single.value?.mask?.enabled,v=>{if(!v&&pixelTarget.value==='mask')pixelTarget.value='pixels';});
const selectedParent=computed(()=>single.value?.parentId?doc.value.nodes[single.value.parentId]:undefined);
const flowSiblings=computed(()=>selectedParent.value?.children.filter(id=>doc.value.nodes[id]?.visible&&isFlowChild(doc.value.nodes,id))??[]);
const selectedFlow=computed(()=>!!single.value&&isFlowChild(doc.value.nodes,single.value.id));
const framePreset=ref('');
function createFramePreset(e:Event){
 const value=(e.target as HTMLSelectElement).value,preset=FRAME_PRESETS.find(p=>p.id===value);if(!preset)return;
 safe(()=>{stage.value?.cancel();const center=stage.value?.center()??{x:400,y:300};editor.create('frame',{name:t('preset_'+preset.id)+' · '+preset.width+' × '+preset.height,width:preset.width,height:preset.height,fill:'#ffffff',clip:true,transform:[1,0,0,1,center.x-preset.width/2,center.y-preset.height/2]});tool.value='select';stage.value?.fitSelection();});framePreset.value='';(e.target as HTMLSelectElement).value='';
}
function wrapLayout(direction:LayoutDirection='vertical'){safe(()=>{stage.value?.cancel();editor.wrapAutoLayout(direction);tool.value='select';});}
function createMainComponent(){safe(()=>{stage.value?.cancel();editor.createComponent();tool.value='select';});}
function insertComponent(id:string){safe(()=>{stage.value?.cancel();const parent=single.value?.type==='frame'&&!single.value.component&&!single.value.componentLink?single.value.id:undefined;
 editor.createInstance(id,{parentId:parent,at:stage.value?.center()??{x:200,y:200}});tool.value='select';leftTab.value='layers';});}
function goComponentNode(id:string){safe(()=>{stage.value?.cancel();let n=editor.document.nodes[id];if(!n)return;const parents:string[]=[];while(n.parentId){parents.push(n.parentId);n=editor.document.nodes[n.parentId];}if(n.type!=='page')return;if(n.id!==editor.pageId)editor.setPage(n.id);collapsed.value=new Set([...collapsed.value].filter(p=>!parents.includes(p)));editor.select([id]);leftTab.value='layers';tool.value='select';void nextTick(()=>stage.value?.fitSelection());});}
function applyBinding(field:BindingField,id:string|null){if(single.value)safe(()=>editor.bindStyle(single.value!.id,field,id));}
function setVariant(id:string,set:string,name:string){safe(()=>editor.setComponentVariant(id,set,name));}
function switchVariant(id:string,source:string){safe(()=>editor.switchInstanceVariant(id,source));}
function resetOverrides(id:string,group?:OverrideGroup){safe(()=>editor.resetInstanceOverrides(id,group));}
function createVariable(name:string,kind:'color'|'number',value:string|number){safe(()=>editor.createVariable(name,kind,value));}
function updateVariable(id:string,patch:{name?:string;value?:string|number}){safe(()=>editor.updateVariable(id,patch));}
function createTextStyle(name:string,id:string){safe(()=>editor.createTextStyle(name,id));}
function updateTextStyle(id:string,patch:Partial<SharedTextStyle>){safe(()=>editor.updateTextStyle(id,patch));}
const selectedRoots=computed(()=>topLevelSelection(doc.value,selection.value));
const canBoolean=computed(()=>{
 const nodes=selectedRoots.value.map(id=>doc.value.nodes[id]),parent=doc.value.nodes[nodes[0]?.parentId??''];
 if(nodes.length<2||!parent||nodes.some(n=>n.parentId!==parent.id||!pathKinds.has(n.type)))return false;
 const ids=parent.children.filter(id=>selectedRoots.value.includes(id)),first=parent.children.indexOf(ids[0]);
 if(ids.some((id,i)=>parent.children[first+i]!==id))return false;
 try{return nodes.every(n=>{const contours=editableContours(n);return contours.length>0&&contours.every(c=>c.closed&&c.anchors.length>=2);});}catch{return false;}
});
const selectionBounds=computed(()=>unionBounds(selectedRoots.value.map(id=>nodeBounds(doc.value,id))));
const canAlign=computed(()=>!selectedRoots.value.some(id=>isFlowChild(doc.value.nodes,id))&&(selectedRoots.value.length>1||(selectedRoots.value.length===1&&doc.value.nodes[doc.value.nodes[selectedRoots.value[0]].parentId!]?.type==='frame')));
const currentGuides=computed(()=>doc.value.nodes[editor.pageId]?.guides??[]);
const commonFill=computed(()=>{const values=selection.value.map(id=>doc.value.nodes[id].fill);return values.every(v=>v===values[0])?values[0]:'';});
const commonOpacity=computed(()=>{const values=selection.value.map(id=>doc.value.nodes[id].opacity);return values.every(v=>v===values[0])?Math.round(values[0]*100):'';});
const displayedSize=computed(()=>single.value?.type==='group'?selectionBounds.value:single.value);
const rotation=computed(()=>single.value?Math.atan2(single.value.transform[1],single.value.transform[0])*180/Math.PI:0);
const nodeCount=computed(()=>Object.values(doc.value.nodes).filter(n=>n.type!=='page').length);
const visiblePageId=computed(()=>{revision.value;return editor.pageId;});
const layerRows=computed(()=>{
 const result:{node:SceneNode;depth:number;visible:boolean;locked:boolean}[]=[],query=layerSearch.value.trim().toLocaleLowerCase(),matches=new Set<string>();
 if(query)for(const node of Object.values(doc.value.nodes))if(`${node.name} ${node.type} ${t(node.type)}`.toLocaleLowerCase().includes(query)){let n:SceneNode|undefined=node;while(n&&n.type!=='page'){matches.add(n.id);n=n.parentId?doc.value.nodes[n.parentId]:undefined;}}
 const page=doc.value.nodes[visiblePageId.value];
 const walk=(id:string,depth:number,visible:boolean,locked:boolean)=>{const node=doc.value.nodes[id];if(!node||(query&&!matches.has(id)))return;visible=visible&&node.visible;locked=locked||node.locked;result.push({node,depth,visible,locked});if(query||!collapsed.value.has(id))for(let i=node.children.length-1;i>=0;i--)walk(node.children[i],depth+1,visible,locked);};
 if(page)for(let i=page.children.length-1;i>=0;i--)walk(page.children[i],0,page.visible,page.locked);return result;
});
const layerIndices=computed(()=>new Map(layerRows.value.map((row,index)=>[row.node.id,index])));
const virtualLayers=computed(()=>layerRows.value.length>LAYER_VIRTUAL_THRESHOLD);
const visibleLayerRows=computed(()=>{
 const pinned=[renameTarget.value?.kind==='layer'?layerIndices.value.get(renameTarget.value.id)??-1:-1,dragSource.value?layerIndices.value.get(dragSource.value)??-1:-1];
 return layerWindow(layerRows.value.length,layerScroll.value,layerHeight.value,pinned).map(index=>({...layerRows.value[index],index}));
});
function measureLayers(){if(layerList.value){layerHeight.value=layerList.value.clientHeight;layerScroll.value=layerList.value.scrollTop;}}
function revealLayer(id:string){const index=layerIndices.value.get(id);if(index===undefined||!layerList.value||!virtualLayers.value)return;const el=layerList.value;el.scrollTop=layerReveal(index,el.scrollTop,el.clientHeight);measureLayers();}
watch(layerList,el=>{layerResize?.disconnect();if(el){layerResize=new ResizeObserver(measureLayers);layerResize.observe(el);measureLayers();}},{flush:'post'});
watch(layerSearch,()=>{if(layerList.value)layerList.value.scrollTop=0;layerScroll.value=0;});
watch(()=>{revision.value;return editor.pageId;},()=>{if(layerList.value)layerList.value.scrollTop=0;layerScroll.value=0;});
watch(()=>selection.value.length===1?selection.value[0]:null,id=>{if(id)void nextTick(()=>revealLayer(id));},{flush:'post'});
const assetUrls=new Map<string,string>();
const assetList=computed(()=>{revision.value;const visibleIds=new Set(Object.values(doc.value.nodes).flatMap(n=>n.assetId?[n.assetId]:[]));for(const [id,url] of assetUrls)if(!visibleIds.has(id)){URL.revokeObjectURL(url);assetUrls.delete(id);}return Object.values(doc.value.assets).filter(asset=>visibleIds.has(asset.id)).map(asset=>{if(!assetUrls.has(asset.id)){const bytes=editor.assets.get(asset.id);if(bytes)assetUrls.set(asset.id,URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:asset.mime})));}return {...asset,url:assetUrls.get(asset.id)};});});
function clearAssetUrls(){for(const url of assetUrls.values())URL.revokeObjectURL(url);assetUrls.clear();}
function notify(message:string){toast.value=message;clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.value='',3600);}
function fail(reason:unknown){error.value=reason instanceof Error?reason.message:String(reason);}
function safe(action:()=>unknown){try{action();}catch(e){fail(e);}}
function queueRecovery(task:()=>Promise<void>){recoveryQueue=recoveryQueue.then(task).catch(e=>{recoveryStatus.value=false;error.value=`${t('storageError')} ${e instanceof Error?e.message:String(e)}`;});return recoveryQueue;}
async function clearOwnRecovery(){
 if(!webProduct){await clearRecovery();return;}
 const draft=webDraft;webDraft=null;
 if(draft)try{await webWorkspace.remove(draft,'draft');}catch(e){if(!(e instanceof WorkspaceConflict))throw e;}
}
function invalidateRecovery(){recoveryEpoch++;clearTimeout(autosaveTimer);lastRevision=-1;recoveryStatus.value=false;return queueRecovery(clearOwnRecovery);}
function scheduleRecovery(){
 if(!recoveryReady||editor.inTransaction)return;
 if(!editor.isDirty){if(webDraft||lastRevision!==-1||recoveryStatus.value)void invalidateRecovery();return;}
 if(editor.documentRevision===lastRevision||!editor.isDirty)return;
 recoveryStatus.value=false;const rev=editor.documentRevision;lastRevision=rev;clearTimeout(autosaveTimer);const epoch=recoveryEpoch;
 autosaveTimer=setTimeout(()=>{
  const snapshot=editor.document,assets=new Map(editor.assets);
  void queueRecovery(async()=>{try{if(epoch!==recoveryEpoch||snapshot.id!==editor.document.id||editor.documentRevision!==rev||!editor.isDirty)return;const bytes=await encodeDocument(snapshot,assets);if(epoch!==recoveryEpoch||snapshot.id!==editor.document.id||editor.documentRevision!==rev||!editor.isDirty)return;if(webProduct){
    try{webDraft=await webWorkspace.saveEncoded(snapshot,bytes,'draft',webDraft);}
    catch(e){if(e instanceof WorkspaceConflict){webDraft=await webWorkspace.saveEncoded(snapshot,bytes,'draft',null);}else{lastRevision=-1;throw e;}}
   }else await writeRecovery(bytes);
   recoveryStatus.value=epoch===recoveryEpoch&&snapshot.id===editor.document.id&&editor.documentRevision===rev;
  }catch(e){if(epoch===recoveryEpoch&&editor.documentRevision===rev)lastRevision=-1;throw e;}});
 },650);
}
const unsubscribe=editor.subscribe(()=>{revision.value++;scheduleRecovery();});
watch(theme,v=>{document.documentElement.dataset.theme=v;writePreference('theme',v);},{immediate:true});
watch(language,v=>{locale.value=resolveLocale(v);writePreference('locale',v);},{immediate:true});
watch(locale,v=>{document.documentElement.lang=v;document.documentElement.dir=v==='ar'?'rtl':'ltr';},{immediate:true});
watch(backend,v=>writePreference('backend',v));
watch([leftWidth,rightWidth],([l,r])=>{writePreference('leftWidth',String(l));writePreference('rightWidth',String(r));});
function connectPrototype(sourceId:string,targetId:string){
 safe(()=>{const old=editor.document.prototype?.interactions.find(e=>e.sourceId===sourceId&&e.trigger==='click');
 editor.setPrototypeInteraction(sourceId,'click',{action:'navigate',targetId,transition:old?.transition??'instant',durationMs:old?.durationMs??0});});
}
function openPreview(id?:string){
 if(busy.value||recoveryPrompt.value||confirmPrompt.value||preview.value)return;
 stage.value?.cancel();if(editor.inTransaction)editor.commitTransaction();
 const doc=editor.document,startId=id??defaultPrototypeFrame(doc);
 if(!startId||!playableScreen(doc,startId)||!stage.value?.getRenderer()){fail(t('prototypeUnavailable'));return;}
 previousFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;
 menu.value=null;showSettings.value=false;showFile.value=false;showExport.value=false;showHelp.value=false;showDiagnostics.value=false;
 preview.value=markRaw({doc,startId,assets:new Map(editor.assets)});
}
function closePreview(){preview.value=null;void nextTick(()=>previousFocus?.focus());}
function renderPreview(doc:DesignDocument,width:number,height:number,scale:number){
 const renderer=stage.value?.getRenderer();if(!renderer||!preview.value)throw new Error(t('prototypeUnavailable'));
 return renderer.exportPNG(doc,preview.value.assets,{pageId:doc.pageIds[0],bounds:{x:0,y:0,width,height},scale});
}
function setPanelMode(mode:typeof panelMode.value){
 if(mode===panelMode.value)return;
 stage.value?.cancel();effectPreview.value=undefined;panelMode.value=mode;if(mode==='pixel'){tool.value='select';leftTab.value='layers';}else pixelTarget.value='pixels';
}
function setPixelPanel(value:'paint'|'adjust'|'photo'){
 if(value===pixelPanel.value)return;
 stage.value?.cancel();effectPreview.value=undefined;pixelPanel.value=value;
}
function previewEffects(effects:ImageEffects|null){
 const n=single.value,a=activeAdjustment.value;
 if(!effects||!n?.raster){effectPreview.value=undefined;return;}
 try{
  if(a&&n.photo)validatePhotoObject({...n.photo,adjustments:n.photo.adjustments.map(l=>l.id===a.id?{...l,effects}:l)},n.raster,editor.document.assets);
  effectPreview.value={nodeId:n.id,effects,...(a?{adjustmentId:a.id}:{})};
 }catch{effectPreview.value=undefined;}
}
function applyEffects(effects:ImageEffects|null){const n=single.value,a=activeAdjustment.value;if(n?.raster)safe(()=>{if(a&&effects)editor.updatePhotoLayer(n.id,a.id,{effects});else if(!a)editor.setImageEffects(n.id,effects);});effectPreview.value=undefined;}
function editAdjustment(id?:string){stage.value?.cancel();effectPreview.value=undefined;adjustmentId.value=id;setPixelPanel('adjust');}
function editRetouch(id:string){const n=single.value;if(!n?.photo?.retouches.some(r=>r.id===id&&r.visible))return;stage.value?.cancel();retouchId.value=id;pixelTarget.value='retouch';pixelTool.value='clone';setPixelPanel('paint');}
function addPhotoLayer(kind:'adjustment'|'retouch'){const n=single.value;if(!n?.raster||busy.value)return;safe(()=>{if(kind==='adjustment'){const id=editor.addAdjustmentLayer(n.id,t('photoAdjustment')+' '+((n.photo?.adjustments.length??0)+1));adjustmentId.value=id;}else{const id=editor.addRetouchLayer(n.id,t('photoRetouch')+' '+((n.photo?.retouches.length??0)+1));retouchId.value=id;}});}
function updatePhotoLayer(id:string,patch:Partial<Pick<AdjustmentLayer,'name'|'visible'|'opacity'>>){const n=single.value;if(n?.raster)safe(()=>editor.updatePhotoLayer(n.id,id,patch));}
function reorderPhotoLayer(id:string,direction:-1|1){const n=single.value;if(n?.raster)safe(()=>editor.reorderPhotoLayer(n.id,id,direction));}
function removePhotoLayer(id:string){const n=single.value;if(n?.raster)safe(()=>editor.removePhotoLayer(n.id,id));}
async function replaceEmbeddedBytes(bytes:Uint8Array,target:{id:string;revision:number}){
 const n=editor.document.nodes[target.id];if(!n?.raster||editor.documentRevision!==target.revision||single.value?.id!==target.id)throw Error(t('operationChanged'));
 const mime=bytes[0]===137?'image/png':'image/jpeg';inspectImage(bytes,mime);
 const base=createRasterData(n.raster.pixelWidth,n.raster.pixelHeight);
 await editor.replacePhotoSource(n.id,base,imageTiles(bytes,mime,base,true),target.revision);
}
async function photoSource(action:'embed'|'edit'|'restore'|'replace'|'release'|'convert'){
 const n=single.value;if(busy.value||!n)return;
 if(action==='convert'){await convertPixelLayer();return;}
 if(!n.raster)return;stage.value?.cancel();
 if(action==='edit'){pixelTarget.value='pixels';retouchId.value=undefined;pixelTool.value='brush';setPixelPanel('paint');return;}
 if(action==='embed'){safe(()=>editor.embedPhotoSource(n.id));return;}
 if(action==='restore'){safe(()=>editor.restorePhotoSource(n.id));return;}
 if(action==='release'){safe(()=>editor.releasePhotoSource(n.id));return;}
 const target={id:n.id,revision:editor.documentRevision};
 if(native){busy.value=true;try{const file=await importNativeImage();if(file)await replaceEmbeddedBytes(file.bytes,target);}catch(e){fail(e);}finally{busy.value=false;}}
 else{replacementTarget=target;photoInput.value?.click();}
}
async function onPhotoFile(e:Event){
 const input=e.target as HTMLInputElement,file=input.files?.[0],target=replacementTarget;input.value='';replacementTarget=undefined;
 if(!file||!target||busy.value)return;
 busy.value=true;try{if(file.size>128*1024*1024)throw Error('Image exceeds 128 MiB');await replaceEmbeddedBytes(new Uint8Array(await file.arrayBuffer()),target);}catch(e){fail(e);}finally{busy.value=false;}
}
function createMask(inverted:boolean){const n=single.value;if(n?.raster)safe(()=>editor.createLayerMask(n.id,inverted));}
function updateMask(patch:Partial<Pick<LayerMask,'enabled'|'inverted'|'density'>>){const n=single.value;if(n?.mask)safe(()=>editor.updateLayerMask(n.id,patch));}
function removeMask(){const n=single.value;if(n?.mask){safe(()=>editor.removeLayerMask(n.id));pixelTarget.value='pixels';}}
function editMask(){
 if(!single.value?.mask?.enabled)return;stage.value?.cancel();pixelTarget.value='mask';pixelTool.value='brush';setPixelPanel('paint');
}
async function maskFromSelection(reveal:boolean){
 const n=single.value,region=pixelSelection.value;if(!n?.raster||!region||busy.value)return;
 stage.value?.cancel();busy.value=true;
 try{await editor.maskFromSelection(n.id,JSON.parse(JSON.stringify(region)),reveal,editor.documentRevision);}
 catch(error){fail(error);}finally{busy.value=false;}
}
function setPixelTool(value:PixelTool){if(pixelTarget.value==='mask'&&(value==='clone'||value==='heal'||value==='move'))return;stage.value?.cancel();pixelTool.value=value;}
function createPixelLayer(width:number,height:number){
 if(busy.value)return;
 safe(()=>{const p=stage.value?.center()??{x:400,y:300};const parent=editor.document.nodes[editor.pageId],local=applyMatrix(invert(worldMatrix(editor.document,parent.id)),p);
 editor.createRasterLayer(width,height,{name:t('pixelLayer'),at:{x:local.x-width/2,y:local.y-height/2}});pixelTool.value='brush';leftTab.value='layers';void nextTick(()=>stage.value?.fitSelection());});
}
async function convertPixelLayer(){
 const n=single.value;if(!n?.assetId||busy.value)return;
 const a=editor.document.assets[n.assetId],bytes=editor.assets.get(n.assetId);if(!a||!bytes)return;
 busy.value=true;const rev=editor.documentRevision;
 try{const base=createRasterData(a.width,a.height);await editor.convertRasterLayer(n.id,base,imageTiles(bytes,a.mime,base),rev);pixelTool.value='brush';}
 catch(error){fail(error);}finally{busy.value=false;}
}
function pixelOperation(kind:'clear'|'copy'|'crop'|'select-all'|'deselect'|'move',dx?:number,dy?:number){void stage.value?.pixelOperation(kind,dx,dy);}
function chooseTool(value:Tool){stage.value?.cancel();tool.value=value;showFile.value=false;menu.value=null;}
function toggleCollapse(id:string){const next=new Set(collapsed.value);next.has(id)?next.delete(id):next.add(id);collapsed.value=next;}
function selectLayer(id:string,e:MouseEvent){if(e.shiftKey)editor.select(selection.value.includes(id)?selection.value.filter(x=>x!==id):[...selection.value,id]);else editor.select([id]);}
function iconFor(type:string){return ({frame:Frame,group:Group,rectangle:Square,ellipse:Circle,path:PenTool,text:Type,image:Image,raster:Grid2X2} as Record<string,unknown>)[type]??Square;}
function update(patch:Partial<SceneNode>){if(single.value)safe(()=>editor.update(single.value!.id,patch));}
function numeric(e:Event){const value=(e.target as HTMLInputElement).valueAsNumber;return Number.isFinite(value)?value:0;}
function setPosition(axis:4|5,value:number){if(!single.value)return;const matrix:Matrix=[...single.value.transform];matrix[axis]=value;update({transform:matrix});}
function setRotation(degrees:number){if(!single.value)return;const m=single.value.transform,delta=degrees*Math.PI/180-Math.atan2(m[1],m[0]),c=Math.cos(delta),s=Math.sin(delta);update({transform:[c*m[0]-s*m[1],s*m[0]+c*m[1],c*m[2]-s*m[3],s*m[2]+c*m[3],m[4],m[5]]});}
const textRange=ref<{id:string;start:number;end:number}|null>(null);
const activeCharacter=computed(()=>{const n=single.value;if(!n||n.type!=='text')return {};const r=textRange.value;return {...n.characterStyle,...(r?.id===n.id?n.textRuns?.find(run=>run.start<=r.start&&run.end>=r.end)?.style:{})};});
const hasTextRange=computed(()=>!!single.value&&textRange.value?.id===single.value.id&&textRange.value.end>textRange.value.start);
watch(()=>single.value?.id,()=>{textRange.value=null;});
function captureTextRange(e:Event){const el=e.target as HTMLTextAreaElement;if(single.value?.type==='text')textRange.value={id:single.value.id,start:el.selectionStart,end:el.selectionEnd};}
function characterEdit(patch:CharacterStyle){
 const n=single.value;if(!n||n.type!=='text')return;
 if(hasTextRange.value){safe(()=>editor.styleText(n.id,textRange.value!.start,textRange.value!.end,patch));return;}
 const next:Partial<SceneNode>={},base={...n.characterStyle};
 if(patch.fontFamily!==undefined){next.fontFamily=patch.fontFamily;delete base.fontFamily;}
 if(patch.fontSize!==undefined){next.fontSize=patch.fontSize;delete base.fontSize;}
 if(patch.color!==undefined){next.fill=patch.color;delete base.color;}
 if(patch.underline!==undefined)base.underline=patch.underline;
 if(patch.strike!==undefined)base.strike=patch.strike;
 next.characterStyle=base;update(next);
}
function paragraphEdit(patch:ParagraphFormat){if(single.value?.type==='text')update({paragraphFormat:{...single.value.paragraphFormat,...patch}});}
function fillInput(e:Event,field:'fill'|'stroke'){const value=(e.target as HTMLInputElement).value;if(field==='fill'&&single.value?.type==='text')characterEdit({color:value});else update(field==='fill'?{fill:value,fillGradient:undefined}:{stroke:value});}

function beginProperty(label:string){if(!editor.inTransaction)editor.beginTransaction(label);}
function endProperty(){editor.commitTransaction();}
function updateSelection(patch:Partial<SceneNode>){safe(()=>{editor.beginTransaction('Update selection');try{for(const id of selectedRoots.value){const node=editor.document.nodes[id];if((patch.fill!==undefined||patch.stroke!==undefined)&&['group','image','raster'].includes(node.type))continue;editor.update(id,patch.fill!==undefined?{...patch,fillGradient:undefined}:patch);}editor.commitTransaction();}catch(e){editor.cancelTransaction();throw e;}});}
function setSelectionBounds(field:'x'|'y'|'width'|'height',value:number){
 if(!selectedRoots.value.length||!Number.isFinite(value))return;const b=selectionBounds.value;let matrix:Matrix=[1,0,0,1,0,0];
 if(field==='x')matrix[4]=value-b.x;else if(field==='y')matrix[5]=value-b.y;
 else if(field==='width'&&b.width>0){const scale=Math.max(1,value)/b.width;matrix=[scale,0,0,1,b.x*(1-scale),0];}
 else if(field==='height'&&b.height>0){const scale=Math.max(1,value)/b.height;matrix=[1,0,0,scale,0,b.y*(1-scale)];}
 safe(()=>editor.transformSelection(matrix));
}
async function editText(id:string){editor.select([id]);await nextTick();const field=document.querySelector<HTMLTextAreaElement>('[data-testid="text-content"]');field?.focus();field?.select();}
function startRename(kind:'page'|'layer',id:string){if(kind==='layer')revealLayer(id);renameTarget.value={kind,id};void nextTick(()=>{const field=document.querySelector<HTMLInputElement>('[data-testid="rename-input"]');field?.focus();field?.select();});}
function finishRename(event:Event){const target=renameTarget.value;if(!target)return;const name=(event.target as HTMLInputElement).value.trim();renameTarget.value=null;if(name)safe(()=>target.kind==='page'?editor.renamePage(target.id,name):editor.update(target.id,{name}));}
function renameKey(event:KeyboardEvent){if(event.key==='Escape'){event.preventDefault();event.stopPropagation();renameTarget.value=null;}else if(event.key==='Enter'){event.preventDefault();event.stopPropagation();(event.target as HTMLInputElement).blur();}}
function selectPage(id:string){stage.value?.cancel();editor.setPage(id);layerSearch.value='';menu.value=null;stage.value?.fit();}
function openMenu(kind:'edit'|'view',event:MouseEvent){const box=(event.currentTarget as HTMLElement).getBoundingClientRect();const same=menu.value?.kind===kind;showFile.value=false;showSettings.value=false;menu.value=same?null:{kind,x:box.left,y:box.bottom+5};}
function canvasMenu(event:CanvasContextMenu){showFile.value=false;showSettings.value=false;menu.value={kind:'canvas',x:event.clientX,y:event.clientY,world:event.world,guideId:event.guideId};}
function layerMenu(id:string,event:MouseEvent){if((event.target as HTMLElement).closest('input'))return;event.preventDefault();if(!selection.value.includes(id))editor.select([id]);showFile.value=false;menu.value={kind:'layer',x:event.clientX,y:event.clientY};}
function pageMenu(id:string,event:MouseEvent){event.preventDefault();menu.value={kind:'page',x:event.clientX,y:event.clientY,pageId:id};showFile.value=false;}
const menuItems=computed<MenuItem[]>(()=>{
 const context=menu.value;if(!context)return[];const item=(id:string,label=id,disabled=false,shortcut?:string):MenuItem=>({id,label:t(label),disabled,shortcut}),sep=(id:string):MenuItem=>({id,separator:true});
 if(context.kind==='page'){const index=doc.value.pageIds.indexOf(context.pageId!);return[item('pageRename'),item('pageDuplicate'),sep('page-position'),item('pageMoveUp','pageMoveUp',index===0),item('pageMoveDown','pageMoveDown',index===doc.value.pageIds.length-1),sep('page-delete'),item('pageDelete','pageDelete',doc.value.pageIds.length===1)];}
 if(context.kind==='view')return[
  {id:'rulers',label:t('rulers'),checked:showRulers.value,shortcut:'⇧ R'},{id:'guides',label:t('guides'),checked:showGuides.value},{id:'showGrid',label:t('showGrid'),checked:showGrid.value},sep('snapping'),
  {id:'snap',label:t('snap'),checked:snapEnabled.value,shortcut:'⇧ S'},{id:'snapObjects',label:t('snapObjects'),checked:snapObjects.value},{id:'snapGuides',label:t('snapGuides'),checked:snapGuides.value},{id:'snapGrid',label:t('snapGrid'),checked:snapGrid.value},sep('guide-actions'),
  {id:'lockGuides',label:t('lockGuides'),checked:guidesLocked.value},item('clearGuides','clearGuides',guidesLocked.value||!currentGuides.value.length),sep('fit-actions'),item('fit','fit',false,'0'),item('fitSelection','fitSelection',!selection.value.length,'⇧ 2')];
 if(context.guideId)return[item('deleteGuide','deleteGuide',guidesLocked.value),{id:'lockGuides',label:t('lockGuides'),checked:guidesLocked.value},item('clearGuides','clearGuides',guidesLocked.value||!currentGuides.value.length)];
 const empty=!selection.value.length,parent=single.value?.parentId?doc.value.nodes[single.value.parentId]:null;
 return[
  ...(context.kind==='edit'?[item('undo','undo',!canUndo.value,'⌘/Ctrl Z'),item('redo','redo',!canRedo.value,'⌘/Ctrl ⇧ Z'),sep('history')]:[]),
  item('cut','cut',empty,'⌘/Ctrl X'),item('copy','copy',empty,'⌘/Ctrl C'),item('paste','paste',false,'⌘/Ctrl V'),item('pasteInPlace','pasteInPlace',false,'⌘/Ctrl ⇧ V'),item('duplicate','duplicate',empty,'⌘/Ctrl D'),sep('structure'),
  item('createComponent','createComponent',empty,'⌘/Ctrl Alt K'),item('wrapLayout','wrapLayout',empty,'⇧ A'),item('group','group',selectedRoots.value.length<2,'⌘/Ctrl G'),item('ungroup','ungroup',!selection.value.some(id=>doc.value.nodes[id].type==='group'),'⌘/Ctrl ⇧ G'),item('rename','rename',!single.value,'F2'),
  item('selectParent','selectParent',!parent||parent.type==='page'),item('moveOut','moveOut',!parent||parent.type==='page'),item('moveToPage','moveToPage',empty||selectedRoots.value.every(id=>doc.value.nodes[id].parentId===editor.pageId)),sep('stacking'),
  item('bringToFront','bringToFront',empty),item('up','up',empty),item('down','down',empty),item('sendToBack','sendToBack',empty),sep('selection'),item('selectAll','selectAll',false,'⌘/Ctrl A'),item('delete','delete',empty,'⌫ / Delete')];
});
async function copySelection(cut=false){
 if(panelMode.value==='pixel'){
  if(pixelTarget.value!=='pixels'){notify(t('photoClipboardHint'));return;}
  const n=single.value,region=pixelSelection.value;if(!n?.raster||!region||busy.value)return;
  stage.value?.cancel();const snapshot=editor.document,revision=editor.documentRevision,pageId=editor.pageId;
  busy.value=true;
  try{const fragment=await editor.exportRasterSelection(n.id,region,revision),text=await encodeSelectionClipboard(fragment.document,fragment.assets),result=await writeClipboardText(text);
   if(cut&&result.system){if(editor.document!==snapshot||editor.documentRevision!==revision||editor.pageId!==pageId||editor.selection.length!==1||editor.selection[0]!==n.id){notify(t('operationChanged'));return;}const draft=editor.rasterDraft(n.id);draft.clearSelection(region);await editor.commitRasterDraft(n.id,draft,revision);}
   notify(result.system?t(cut?'clipboardCut':'clipboardCopied',{count:1}):t('clipboardLocal'));
  }catch(e){fail(e);}finally{busy.value=false;}
  return;
 }
 if(busy.value||!selection.value.length)return;stage.value?.cancel();const snapshot=editor.document,revision=editor.documentRevision,ids=[...editor.selection];busy.value=true;
 try{const fragment=editor.exportSelection();if(!fragment)return;const text=await encodeSelectionClipboard(fragment.document,fragment.assets);const result=await writeClipboardText(text);
  // An in-window browser copy is useful for Paste but is not durable enough to
  // justify removing the source. Native writes resolve only after OS success.
  if(cut&&!result.system){notify(t('clipboardLocal'));return;}
  if(cut){if(editor.document!==snapshot||editor.documentRevision!==revision||editor.inTransaction||editor.selection.join('\0')!==ids.join('\0')){notify(t('operationChanged'));return;}editor.deleteSelection();}
  notify(result.system?t(cut?'clipboardCut':'clipboardCopied',{count:fragment.document.nodes[fragment.document.pageIds[0]].children.length}):t('clipboardLocal'));
 }catch(e){fail(e);}finally{busy.value=false;}
}
async function pasteSelection(inPlace=false,at?:Point,eventText?:string){
 if(panelMode.value==='pixel'&&pixelTarget.value!=='pixels'){notify(t('photoClipboardHint'));return;}
 if(busy.value)return;stage.value?.cancel();const snapshot=editor.document,revision=editor.documentRevision,pageId=editor.pageId;busy.value=true;
 try{const text=eventText??await readClipboardText();if(!text){notify(t('clipboardEmpty'));return;}if(!text.startsWith(CLIPBOARD_PREFIX)){notify(t('clipboardInvalid'));return;}
  const fragment=await decodeSelectionClipboard(text);if(editor.document!==snapshot||editor.documentRevision!==revision||editor.pageId!==pageId||editor.inTransaction){notify(t('operationChanged'));return;}
  const ids=await editor.pasteDocument(fragment.document,fragment.assets,inPlace?{offset:{x:0,y:0}}:{at:at??stage.value?.center()??{x:80,y:80}});tool.value='select';notify(t('clipboardPasted',{count:ids.length}));
 }catch(e){fail(e);}finally{busy.value=false;}
}
async function menuAction(id:string){
 const context=menu.value;menu.value=null;if(!context)return;
 try{
  const toggles:Record<string,{value:boolean}>={rulers:showRulers,guides:showGuides,showGrid,snap:snapEnabled,snapObjects,snapGuides,snapGrid,lockGuides:guidesLocked};
  if(toggles[id]){toggles[id].value=!toggles[id].value;return;}
  if(id==='copy'||id==='cut'){await copySelection(id==='cut');return;}if(id==='paste'||id==='pasteInPlace'){await pasteSelection(id==='pasteInPlace',context.world);return;}
  if(id==='pageRename'){startRename('page',context.pageId!);return;}if(id==='pageDuplicate'){editor.duplicatePage(context.pageId!);stage.value?.fit();return;}
  if(id==='pageDelete'){editor.deletePage(context.pageId!);stage.value?.fit();return;}
  if(id==='pageMoveUp'||id==='pageMoveDown'){editor.reorderPage(context.pageId!,doc.value.pageIds.indexOf(context.pageId!)+(id==='pageMoveUp'?-1:1));return;}
  if(id==='rename'&&single.value){startRename('layer',single.value.id);return;}
  if(id==='deleteGuide'&&context.guideId){editor.removeGuide(context.guideId);return;}
  if(id==='clearGuides'){editor.clearGuides();return;}if(id==='fit'){stage.value?.fit();return;}if(id==='fitSelection'){stage.value?.fitSelection();return;}
  if(id==='createComponent'){createMainComponent();return;}if(id==='wrapLayout'){wrapLayout();return;}if(id==='undo')editor.undo();else if(id==='redo')editor.redo();else if(id==='duplicate')editor.duplicateSelection();else if(id==='delete'){if(panelMode.value==='pixel'&&context.kind!=='layer')pixelOperation('clear');else editor.deleteSelection();}else if(id==='group')editor.groupSelection();else if(id==='ungroup')editor.ungroupSelection();else if(id==='selectAll')editor.select(doc.value.nodes[editor.pageId].children);
  else if(id==='bringToFront'||id==='sendToBack'||id==='up'||id==='down')editor.reorderSelection(({bringToFront:'front',sendToBack:'back',up:'forward',down:'backward'} as const)[id]);
  else if(id==='moveToPage')editor.moveSelectionToParent(editor.pageId);
  else if(id==='selectParent'&&single.value?.parentId)editor.select([single.value.parentId]);
  else if(id==='moveOut'&&single.value?.parentId){const parent=doc.value.nodes[single.value.parentId];if(parent.parentId)editor.moveSelectionToParent(parent.parentId);}
 }catch(e){fail(e);}
}
function dragLayer(id:string,event:DragEvent){if((event.target as HTMLElement).closest('input')){event.preventDefault();return;}if(!selection.value.includes(id))editor.select([id]);draggedLayers=[...selectedRoots.value];if(!draggedLayers.length){event.preventDefault();return;}dragSource.value=id;event.dataTransfer!.effectAllowed='move';event.dataTransfer!.setData('application/x-design-ex-layer',id);}
function dragOverLayer(id:string,event:DragEvent){
 if(!draggedLayers.length)return;event.preventDefault();const node=doc.value.nodes[id],rect=(event.currentTarget as HTMLElement).getBoundingClientRect(),fraction=(event.clientY-rect.top)/rect.height;
 const placement=(node.type==='group'||node.type==='frame')&&fraction>.25&&fraction<.75?'inside':fraction<.5?'before':'after';layerDrop.value={id,placement};event.dataTransfer!.dropEffect='move';
}
function dropLayer(event:DragEvent){
 event.preventDefault();const target=layerDrop.value,ids=draggedLayers;layerDrop.value=null;draggedLayers=[];dragSource.value=null;if(!target||!ids.length)return;
 safe(()=>{const node=doc.value.nodes[target.id];editor.select(ids);if(target.placement==='inside'){editor.moveSelectionToParent(node.id);collapsed.value=new Set([...collapsed.value].filter(id=>id!==node.id));}
 else if(node.parentId){const siblings=doc.value.nodes[node.parentId].children,index=siblings.indexOf(node.id);/* The layer list displays stacking order in reverse. */editor.moveSelectionToParent(node.parentId,index+(target.placement==='before'?1:0));}});
}
function addGuide(axis:'x'|'y'){if(guidesLocked.value)return;showGuides.value=true;safe(()=>editor.addGuide(axis,Math.round((stage.value?.center()??{x:0,y:0})[axis])));}
function editableTarget(target:EventTarget|null){return target instanceof HTMLElement&&!!target.closest('input,textarea,select,[contenteditable=true]');}
// Cocoa's native Edit menu dispatches clipboard events as well as keyboard
// shortcuts. Preserve native text editing; handle only the object clipboard.
function clipboardEvent(event:ClipboardEvent){
 if(preview.value||editableTarget(event.target)||editableTarget(document.activeElement)||confirmPrompt.value||recoveryPrompt.value||showHelp.value||showExport.value||!!interchangePending.value||showConversionReport.value||showColorSettings.value||showGame.value||showAutomation.value||showCollaboration.value||showWebProjects.value)return;
 event.preventDefault();if(busy.value)return;
 if(event.type==='paste')void pasteSelection(false,undefined,event.clipboardData?.getData('text/plain')||undefined);else void copySelection(event.type==='cut');
}
function clipboardAvailability(event:Event){
 if(preview.value||busy.value||confirmPrompt.value||recoveryPrompt.value||showHelp.value||showExport.value||!!interchangePending.value||showConversionReport.value||showColorSettings.value||showGame.value||showAutomation.value||showCollaboration.value||showWebProjects.value||editableTarget(event.target)||editableTarget(document.activeElement))return;
 if(event.type==='beforepaste'||selection.value.length)event.preventDefault();
}
function newDocument(example=false){if(busy.value||saving.value)return;showFile.value=false;showWebProjects.value=false;void withUnsaved(async()=>{busy.value=true;try{await invalidateRecovery();clearAssetUrls();webProject.value=null;editor.replaceDocument(example?createSampleDocument():createDocument(t('untitled')));currentPath.value=null;collapsed.value=new Set();if(example)editor.markUnsaved();await nextTick();stage.value?.fit();}catch(e){fail(e);}finally{busy.value=false;}});}
async function withUnsaved(action:()=>void|Promise<void>){stage.value?.cancel();if(editor.isDirty){pendingAction=action;confirmPrompt.value=true;}else await action();}
async function finishConfirm(choice:'save'|'discard'|'cancel'){
 if(choice==='cancel'){confirmPrompt.value=false;pendingAction=null;return;}
 if(saving.value||busy.value)return;
 if(choice==='save'&&!await save(false))return;
 const action=pendingAction;pendingAction=null;confirmPrompt.value=false;try{await action?.();}catch(e){fail(e);}
}
async function open(){if(busy.value||saving.value)return;showFile.value=false;if(webProduct){openWebProjects();return;}if(native){try{const file=await openNativeDocument();if(file)await openBytes(file.bytes,file.path);}catch(e){fail(e);}}else fileInput.value?.click();}
async function openBytes(bytes:Uint8Array,path:string|null){
 if(busy.value||saving.value)return;busy.value=true;
 try{const loaded=await decodeDocument(bytes);busy.value=false;await withUnsaved(async()=>{
  busy.value=true;try{await invalidateRecovery();clearAssetUrls();webProject.value=null;editor.replaceDocument(loaded.document,loaded.assets);currentPath.value=path;collapsed.value=new Set();await nextTick();stage.value?.fit();}finally{busy.value=false;}
 });}catch(e){fail(e);}finally{busy.value=false;}
}
async function onFile(e:Event){const input=e.target as HTMLInputElement,file=input.files?.[0];input.value='';if(file){if(file.size>FILE_LIMITS.archiveBytes){fail(t('exchangeFileLimit'));return;}showWebProjects.value=false;await openBytes(new Uint8Array(await file.arrayBuffer()),null);}}
function openWebProjects(){if(!webProduct||busy.value||saving.value||recoveryPrompt.value||confirmPrompt.value)return;stage.value?.cancel();showFile.value=false;menu.value=null;showWebProjects.value=true;}
async function openWebEntry(entry:WorkspaceEntry){
 if(!webProduct||webOpening.value||busy.value||saving.value)return;webOpening.value=true;
 try{
  const loaded=await webWorkspace.read(entry,entry.kind);showWebProjects.value=false;
  await withUnsaved(async()=>{
   busy.value=true;try{await invalidateRecovery();clearAssetUrls();webProject.value=null;editor.replaceDocument(loaded.snapshot.document,loaded.snapshot.assets);currentPath.value=null;collapsed.value=new Set();panelMode.value='design';tool.value='select';
    if(entry.kind==='project')webProject.value={id:loaded.entry.id,revision:loaded.entry.revision};else editor.markUnsaved();
    notify(t(entry.kind==='draft'?'restoreDone':'webOpened'));await nextTick();stage.value?.fit();
   }finally{busy.value=false;}
  });
 }catch(e){fail(e instanceof WorkspaceConflict?t('webConflict'):e);}finally{webOpening.value=false;}
}
async function downloadWebCopy(){
 if(busy.value||saving.value)return;stage.value?.cancel();showWebProjects.value=false;showFile.value=false;busy.value=true;
 try{const snapshot=editor.document,bytes=await encodeDocument(snapshot,new Map(editor.assets));await saveDocument(bytes,snapshot.name,null);notify(t('webDownloadStarted'));}
 catch(e){fail(e);}finally{busy.value=false;}
}
function importWebFile(){if(busy.value||saving.value)return;showFile.value=false;fileInput.value?.click();}
function saveWebCurrent(){showWebProjects.value=false;void save(false);}
async function save(as=false):Promise<boolean>{
 if(saving.value||busy.value)return false;if(stage.value&&!stage.value.finishPen())return false;stage.value?.cancel();showFile.value=false;saving.value=true;if(webProduct)busy.value=true;
 const revision=editor.documentRevision,id=editor.document.id,snapshot=editor.document,assets=new Map(editor.assets),savePath=as?null:currentPath.value;
 try{const bytes=await encodeDocument(snapshot,assets);
 if(webProduct){
  const saved=await webWorkspace.saveEncoded(snapshot,bytes,'project',as?null:webProject.value);
  if(editor.document.id!==id)return false;
  webProject.value={id:saved.id,revision:saved.revision};const clean=editor.markSavedRevision(revision);
  if(clean)await invalidateRecovery();notify(t('webSaved'));return clean;
 }
 const path=await saveDocument(bytes,snapshot.name,savePath);
 if(path===null)return false;if(editor.document.id===id){if(native)currentPath.value=path;const clean=editor.markSavedRevision(revision);if(clean)await invalidateRecovery();notify(t(native?'saveDone':'savedBrowser'));return clean;}return false;
 }catch(e){fail(e instanceof WorkspaceConflict?t('webConflict'):e);return false;}finally{saving.value=false;if(webProduct)busy.value=false;}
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
async function importSvgBytes(bytes:Uint8Array,name:string){
 if(busy.value)return;stage.value?.cancel();busy.value=true;
 try{const fragment=await importSvg(bytes,name.replace(/\.svg$/i,''));const center=stage.value?.center()??{x:100,y:100};await editor.pasteDocument(fragment.document,fragment.assets,{at:center});tool.value='select';stage.value?.fitSelection();notify(t('svgImported'));}
 catch(error){fail(error);}finally{busy.value=false;}
}
async function importSvgFile(){showFile.value=false;if(native){try{const file=await importNativeSvg();if(file)await importSvgBytes(file.bytes,file.name);}catch(error){fail(error);}}else svgInput.value?.click();}
async function onSvg(e:Event){const input=e.target as HTMLInputElement,file=input.files?.[0];input.value='';if(file){if(file.size>MAX_SVG_BYTES){fail(t('svgTooLarge'));return;}await importSvgBytes(new Uint8Array(await file.arrayBuffer()),file.name);}}
function stageInterchange(bytes:Uint8Array,name:string){
 if(busy.value)return;if(!interchangeFormat(name)||bytes.length>INTERCHANGE_LIMITS.fileBytes){fail(t('exchangeFileLimit'));return;}
 stage.value?.cancel();showFile.value=false;error.value='';interchangePending.value={bytes:markRaw(bytes),name};
}
async function chooseInterchange(){
 showFile.value=false;if(native){try{const file=await importNativeInterchange();if(file)stageInterchange(file.bytes,file.name);}catch(e){fail(e);}}else interchangeInput.value?.click();
}
async function onInterchange(e:Event){
 const input=e.target as HTMLInputElement,file=input.files?.[0];input.value='';if(!file)return;
 if(file.size>INTERCHANGE_LIMITS.fileBytes){fail(t('exchangeFileLimit'));return;}stageInterchange(new Uint8Array(await file.arrayBuffer()),file.name);
}
async function confirmInterchangeImport(options:InterchangeImportOptions){
 const file=interchangePending.value;if(!file||busy.value)return;error.value='';busy.value=true;
 try{
  const loaded=await importInterchange(file.bytes,file.name,options);
  interchangePending.value=null;busy.value=false;
  await withUnsaved(async()=>{
   busy.value=true;
   try{await invalidateRecovery();clearAssetUrls();webProject.value=null;editor.replaceDocument(loaded.document,loaded.assets);editor.markUnsaved();currentPath.value=null;collapsed.value=new Set();panelMode.value='design';tool.value='select';conversionReport.value=loaded.report;showConversionReport.value=true;await nextTick();stage.value?.fit();}
   catch(e){fail(e);}finally{busy.value=false;}
  });
 }catch(e){fail(e);}finally{busy.value=false;}
}
function openCollaboration(){if(busy.value||saving.value||recoveryPrompt.value||confirmPrompt.value)return;stage.value?.cancel();showFile.value=false;menu.value=null;collaborationMounted.value=true;showCollaboration.value=true;}
function captureCollaboration():LocalSnapshot{if(editor.inTransaction)throw Error('Finish the active edit first');return {document:editor.document,assets:new Map(Object.keys(editor.document.assets).map(id=>[id,editor.assets.get(id)!])),revision:editor.documentRevision};}
async function installCollaboration(snapshot:SharedSnapshot,expected:LocalSnapshot){
 if(editor.document!==expected.document||editor.documentRevision!==expected.revision||editor.inTransaction)throw Error('Local document changed; review again');
 stage.value?.cancel();busy.value=true;
 try{
  await invalidateRecovery();
  if(editor.document!==expected.document||editor.documentRevision!==expected.revision)throw Error('Local document changed; review again');
  clearAssetUrls();webProject.value=null;editor.replaceDocument(snapshot.document,snapshot.assets);currentPath.value=null;collapsed.value=new Set();editor.markUnsaved();panelMode.value='design';tool.value='select';await nextTick();stage.value?.fit();
 }catch(e){scheduleRecovery();throw e;}finally{busy.value=false;}
}
function openAutomation(){if(busy.value)return;stage.value?.cancel();showFile.value=false;menu.value=null;showAutomation.value=true;}
function automationPreview(plan:AutomationPlan){return previewAutomation(editor,plan);}
function automationApply(review:AutomationPreview,grants:Permission[]){applyAutomation(editor,review,grants);}
function automationRender(review:AutomationPreview){
 const renderer=stage.value?.getRenderer();if(!renderer)throw Error(t('renderingError'));
 const bounds=exportBounds(review.document,review.pageId),scale=Math.min(1,800/Math.max(bounds.width,bounds.height));
 return renderer.exportPNG(review.document,editor.assets,{pageId:review.pageId,bounds,scale});
}
function openGame(){if(busy.value)return;stage.value?.cancel();showFile.value=false;menu.value=null;gameExportError.value='';showGame.value=true;}
function gameRenderer(){const renderer=stage.value?.getRenderer();if(!renderer)throw Error(t('renderingError'));return renderer;}
function gameBounds(s:GameSprite){return spriteBounds(editor.document,s);}
function gameRender(s:GameSprite){return renderSprite(gameRenderer(),editor.document,editor.assets,s,1);}
function gameAtlas(){return renderGameAtlas(gameRenderer(),editor.document,editor.assets,1).result;}
async function saveGameBundle(){
 if(busy.value)return;busy.value=true;gameExportError.value='';
 try{await nextTick();const bytes=exportGame(gameRenderer(),editor.document,new Map(editor.assets)),path=await exportGameFile(bytes,editor.document.name);if(path!==null)notify(t('gameExportDone'));}
 catch(e){gameExportError.value=e instanceof Error?e.message:String(e);fail(e);}finally{busy.value=false;}
}
function gamePreset(kind:'button'|'health'|'inventory'){
 safe(()=>{
  stage.value?.cancel();editor.beginTransaction('Game UI preset');
  try{
   const center=stage.value?.center()??{x:400,y:300},w=kind==='inventory'?232:240,h=kind==='inventory'?120:kind==='health'?32:64;
   const frame=editor.create('frame',{name:t('gamePreset_'+kind),width:w,height:h,fill:'transparent',clip:true,transform:[1,0,0,1,center.x-w/2,center.y-h/2]});
   const rect=(name:string,x:number,y:number,width:number,height:number,fill:string,radius=6)=>editor.create('rectangle',{name,parentId:frame,width,height,fill,cornerRadius:radius,transform:[1,0,0,1,x,y]});
   if(kind==='button'){rect('Background',0,0,w,h,'#183045',12);rect('Face',3,3,w-6,h-9,'#347fb0',10);editor.create('text',{parentId:frame,name:'Label',text:t('gamePreset_button'),fontSize:20,fill:'#ffffff',width:w-24,height:28,transform:[1,0,0,1,12,18]});}
   else if(kind==='health'){rect('Track',0,0,w,h,'#182331');rect('Fill',4,4,Math.round((w-8)*.72),h-8,'#43b66a');}
   else for(let y=0;y<2;y++)for(let x=0;x<4;x++){rect('Slot '+(y*4+x+1),x*58+3,y*58+3,52,52,'#35485f',6);}
   editor.select([frame]);editor.commitTransaction();showGame.value=false;void nextTick(()=>stage.value?.fitSelection());
  }catch(e){editor.cancelTransaction();throw e;}
 });
}
async function exportArtwork(){
 if(exportFormat.value==='png'){await exportPng();return;}if(busy.value)return;const renderer=stage.value?.getRenderer();
 if(!renderer){fail(t('renderingError'));return;}
 if(exportFormat.value!=='svg'){
  busy.value=true;stage.value?.cancel();
  try{const format=exportFormat.value,result=await exportInterchange(renderer,editor.document,new Map(editor.assets),format,{pageId:editor.pageId,nodeIds:exportTarget.value==='selection'?[...selection.value]:undefined,allPages:exportTarget.value==='all',scale:exportScale.value});
   const path=await exportInterchangeFile(result.bytes,editor.document.name,format);if(path!==null){showExport.value=false;conversionReport.value=result.report;showConversionReport.value=true;notify(t('exchangeExported'));}
  }catch(e){fail(e);}finally{busy.value=false;}return;
 }
 busy.value=true;try{const bytes=exportSvg(editor.document,editor.assets,editor.pageId,exportTarget.value==='selection'?[...selection.value]:undefined,n=>renderer.svgTextLines(n));
 const result=await exportSvgFile(bytes,editor.document.name);if(result!==null){showExport.value=false;notify(t('svgExported'));}}catch(error){fail(error);}finally{busy.value=false;}
}
async function dropped(files:File[]){for(const file of files){if(file.size>INTERCHANGE_LIMITS.fileBytes){fail(t('exchangeFileLimit'));return;}const bytes=new Uint8Array(await file.arrayBuffer());if(interchangeFormat(file.name)){stageInterchange(bytes,file.name);break;}if(file.name.toLowerCase().endsWith('.exdesign')){await openBytes(bytes,null);break;}if(file.name.toLowerCase().endsWith('.svg'))await importSvgBytes(bytes,file.name);else await insertImage(bytes,file.name);}}
async function exportPng(){
 const renderer=stage.value?.getRenderer();if(!renderer)return;busy.value=true;
 try{const bytes=embedPngSrgb(renderer.exportPNG(editor.document,editor.assets,{pageId:editor.pageId,nodeIds:exportTarget.value==='selection'?[...selection.value]:undefined,scale:exportScale.value}));const result=await exportImage(bytes,editor.document.name);if(result!==null){showExport.value=false;notify(t('exportDone'));}}catch(e){fail(e);}finally{busy.value=false;}
}
async function rasterize(){
 const renderer=stage.value?.getRenderer();if(!renderer||!selection.value.length||busy.value)return;busy.value=true;
 try{
  if(!editor.canRasterizeSelection)throw new Error(t('rasterScope'));
  const ids=topLevelSelection(editor.document,selection.value),bounds=exportBounds(editor.document,editor.pageId,new Set(ids));
  const snapshot=editor.document,assets=new Map(editor.assets),pageId=editor.pageId,base=createRasterData(Math.ceil(bounds.width),Math.ceil(bounds.height));
  async function* regions():AsyncGenerator<[string,PixelTile]>{
   for(let y=0;y<Math.ceil(base.pixelHeight/TILE_SIZE);y++)for(let x=0;x<Math.ceil(base.pixelWidth/TILE_SIZE);x++){
    const key=tileKey(x,y),d=tileDimensions(base,key);
    const data=renderer!.exportRGBA(snapshot,assets,{pageId,nodeIds:ids,bounds:{x:bounds.x+x*TILE_SIZE,y:bounds.y+y*TILE_SIZE,...d},scale:1});
    yield [key,{...d,data}];
   }
  }
  await editor.replaceSelectionWithEditableRaster(base,regions(),bounds,t('raster'));
 }catch(e){fail(e);}finally{busy.value=false;}
}
async function resolveRecovery(resume:boolean){
 try{if(resume&&recoveryCandidate.value){const loaded=await decodeDocument(recoveryCandidate.value);clearAssetUrls();webProject.value=null;editor.replaceDocument(loaded.document,loaded.assets);editor.markUnsaved();notify(t('restoreDone'));}
 else await invalidateRecovery();recoveryCandidate.value=null;recoveryPrompt.value=false;recoveryReady=true;lastRevision=-1;scheduleRecovery();await nextTick();stage.value?.fit();
 }catch(e){fail(e);}
}
function nudge(dx:number,dy:number){safe(()=>{editor.beginTransaction('Nudge');try{for(const id of topLevelSelection(editor.document,selection.value)){const n=editor.document.nodes[id],p=n.parentId?invert(worldMatrix(editor.document,n.parentId)):[1,0,0,1,0,0] as Matrix;editor.update(id,{transform:[n.transform[0],n.transform[1],n.transform[2],n.transform[3],n.transform[4]+p[0]*dx+p[2]*dy,n.transform[5]+p[1]*dx+p[3]*dy]});}editor.commitTransaction();}catch(e){editor.cancelTransaction();throw e;}});}
function keydown(e:KeyboardEvent){
 if(preview.value){if(e.key==='Escape'&&!e.defaultPrevented){e.preventDefault();closePreview();}return;}
 if(e.defaultPrevented||busy.value||recoveryPrompt.value||confirmPrompt.value)return;
 if(showWebProjects.value){if(e.key==='Escape'&&!webOpening.value){e.preventDefault();showWebProjects.value=false;}return;}
 if(showCollaboration.value){if(e.key==='Escape'&&!collaborationWorking.value){e.preventDefault();showCollaboration.value=false;}return;}
 if(showAutomation.value){if(e.key==='Escape'){e.preventDefault();showAutomation.value=false;}return;}
 if(showGame.value){if(e.key==='Escape'){e.preventDefault();showGame.value=false;}return;}
 if(interchangePending.value||showConversionReport.value||showColorSettings.value){if(e.key==='Escape'){e.preventDefault();interchangePending.value=null;showConversionReport.value=false;showColorSettings.value=false;}return;}
 const input=(e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable=true]');
 if(!input&&stage.value?.handlePathKey(e)){e.preventDefault();e.stopImmediatePropagation();return;}
 if(e.key==='Escape'&&!input&&panelMode.value==='pixel'){e.preventDefault();if(stage.value?.hasPixelGesture())stage.value.cancel();else pixelOperation('deselect');return;}
 if(e.key==='Escape'){stage.value?.cancel();if(editor.inTransaction)editor.cancelTransaction();showFile.value=false;showSettings.value=false;showExport.value=false;showHelp.value=false;menu.value=null;if(!input)editor.select([]);return;}
 const key=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;
 if(mod&&(key==='s'||key==='o')){e.preventDefault();if(editor.inTransaction)editor.commitTransaction();if(key==='s')void save(e.shiftKey);else void open();return;}
 if(input)return;
 if(panelMode.value==='pixel'){
  if(mod&&(key==='z'||key==='y')&&stage.value?.hasPixelGesture()){e.preventDefault();stage.value.cancel();return;}
  if(mod&&key==='a'){e.preventDefault();pixelOperation('select-all');return;}
  if(mod&&key==='d'&&!e.shiftKey){e.preventDefault();pixelOperation('deselect');return;}
  if(!mod&&(key==='delete'||key==='backspace')){e.preventDefault();pixelOperation('clear');return;}
  if(!mod&&key.startsWith('arrow')&&pixelSelection.value){e.preventDefault();const step=e.shiftKey?10:1;pixelOperation('move',key==='arrowleft'?-step:key==='arrowright'?step:0,key==='arrowup'?-step:key==='arrowdown'?step:0);return;}
  if(!mod){const pixelKey=pixelTools.find(item=>item.key.toLowerCase()===key);if(pixelKey){e.preventDefault();setPixelTool(pixelKey.id);return;}}
  if(!mod&&key!=='0'&&key!=='1')return;
 }
 if(mod&&e.altKey&&key==='k'){e.preventDefault();if(selection.value.length)createMainComponent();return;}
 if(mod){const handled=['s','o','n','z','y','d','g','a','c','x','v','[',']'].includes(key);if(handled){e.preventDefault();menu.value=null;}
 if(key==='s')void save(e.shiftKey);else if(key==='o')void open();else if(key==='n')newDocument();else if(key==='z')e.shiftKey?editor.redo():editor.undo();else if(key==='y')editor.redo();else if(key==='d')safe(()=>editor.duplicateSelection());else if(key==='g')safe(()=>e.shiftKey?editor.ungroupSelection():editor.groupSelection());else if(key==='a')editor.select(editor.document.nodes[editor.pageId].children);
 else if(key==='c'||key==='x')void copySelection(key==='x');else if(key==='v')void pasteSelection(e.shiftKey);else if(key==='['||key===']')safe(()=>editor.reorderSelection(key==='['?(e.shiftKey?'back':'backward'):(e.shiftKey?'front':'forward')));return;}
 if(showHelp.value||showExport.value||showSettings.value)return;
 if(e.shiftKey){if(key==='a'){e.preventDefault();if(selection.value.length)wrapLayout();return;}if(key==='r'){e.preventDefault();showRulers.value=!showRulers.value;return;}if(key==='s'){e.preventDefault();snapEnabled.value=!snapEnabled.value;return;}if(key==='h'||key==='v'){e.preventDefault();safe(()=>editor.flipSelection(key==='h'?'horizontal':'vertical'));return;}if(key==='@'||key==='2'){stage.value?.fitSelection();return;}}
 if(key==='f2'&&single.value){e.preventDefault();startRename('layer',single.value.id);return;}
 const shortcut=tools.find(item=>item.key.toLowerCase()===key);if(shortcut){chooseTool(shortcut.id);return;}
 if(key==='delete'||key==='backspace'){e.preventDefault();if(stage.value?.getActiveGuide())stage.value.deleteGuide();else safe(()=>editor.deleteSelection());}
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
const shortcuts=computed(()=>[[t('helpSelect'),'V'],[t('helpDraw'),'R · O · L · A · P · T · F'],[t('helpPan'),'Space + drag / H'],[t('helpZoom'),'0'],[t('fitSelection'),'⇧ 2'],[t('helpSave'),modifierKey+' + S'],[t('helpOpen'),modifierKey+' + O'],[t('helpUndo'),modifierKey+' + Z · ⇧ Z'],[t('helpGroup'),modifierKey+' + G · ⇧ G'],[t('wrapLayout'),'⇧ A'],[t('createComponent'),modifierKey+' + Alt + K'],[t('helpCopy'),modifierKey+' + C · X · V'],[t('helpPastePlace'),modifierKey+' + ⇧ V'],[t('helpDuplicate'),modifierKey+' + D'],[t('helpDuplicateDrag'),'Alt + drag'],[t('helpRulers'),'⇧ R'],[t('helpSnapping'),'⇧ S'],[t('helpBypassSnap'),modifierKey],[t('helpFlip'),'⇧ H · ⇧ V'],[t('rename'),'F2'],[t('helpDelete'),'⌫ / Delete'],[t('helpNudge'),'↑ ↓ ← → / ⇧'],[t('helpCancel'),'Esc']]);
let modalFocus:ReturnType<typeof installModalFocus>|undefined;
watch(()=>[showWebProjects.value,showCollaboration.value,showAutomation.value,showGame.value,showColorSettings.value,confirmPrompt.value,recoveryPrompt.value,showHelp.value,showExport.value,!!interchangePending.value,showConversionReport.value],()=>modalFocus?.refresh(),{flush:'post'});
onMounted(async()=>{
 modalFocus=installModalFocus();
 window.addEventListener('keydown',keydown);window.addEventListener('beforeunload',beforeUnload);for(const name of ['copy','cut','paste'] as const)window.addEventListener(name,clipboardEvent);for(const name of ['beforecopy','beforecut','beforepaste'])window.addEventListener(name,clipboardAvailability);
 if(native){const {getCurrentWindow}=await import('@tauri-apps/api/window');const win=getCurrentWindow();unlistenClose=await win.onCloseRequested(async event=>{if(busy.value||collaborationWorking.value){event.preventDefault();return;}if(preview.value)closePreview();if(editor.isDirty){event.preventDefault();await withUnsaved(async()=>{await invalidateRecovery();await win.destroy();});}});}
 if(webProduct){recoveryReady=true;showWebProjects.value=true;}else try{const bytes=await loadRecovery();if(bytes){recoveryCandidate.value=bytes;recoveryPrompt.value=true;}else recoveryReady=true;}catch(e){recoveryReady=true;fail(e);}
 if(import.meta.env.VITE_DESIGN_EX_TEST==='1')Object.assign(window,{__DESIGN_EX__:{editor,getStage:()=>stage.value,encode:()=>encodeDocument(editor.document,editor.assets),openBytes,resolveRecovery}});
});
onBeforeUnmount(()=>{modalFocus?.dispose();layerResize?.disconnect();unsubscribe();unlistenClose?.();clearTimeout(autosaveTimer);clearTimeout(toastTimer);clearAssetUrls();window.removeEventListener('keydown',keydown);window.removeEventListener('beforeunload',beforeUnload);for(const name of ['copy','cut','paste'] as const)window.removeEventListener(name,clipboardEvent);for(const name of ['beforecopy','beforecut','beforepaste'])window.removeEventListener(name,clipboardAvailability);});
</script>

<template>
 <main class="application" :class="{'web-product':webProduct}" :inert="!!preview" :style="{'--left-width':`${leftWidth}px`,'--right-width':`${rightWidth}px`}">
  <header class="titlebar" data-tauri-drag-region>
   <div class="wordmark" data-tauri-drag-region><img class="product-brand-icon" src="/ex-brand.png" alt="" data-tauri-drag-region /><strong data-tauri-drag-region data-testid="product-name">{{t('title')}}</strong></div><span class="title-divider"/>
   <div class="file-control"><button class="text-button" data-testid="file-menu" @click="showFile=!showFile;showSettings=false;menu=null">{{t('file')}}<ChevronDown :size="12"/></button>
    <div v-if="showFile" class="popover file-menu">
     <button data-testid="new-document" @click="newDocument()"><FilePlus2/><span>{{t('new')}}</span><kbd>{{modifierKey}} N</kbd></button>
     <button data-testid="open-document" @click="open"><FolderOpen/><span>{{t('open')}}</span><kbd>{{modifierKey}} O</kbd></button>
     <hr/><button data-testid="save-document" @click="save(false)"><Save/><span>{{t('save')}}</span><kbd>{{modifierKey}} S</kbd></button>
     <button data-testid="save-as" @click="save(true)"><Save/><span>{{t(webProduct?'webSaveAs':'saveAs')}}</span></button>
     <template v-if="webProduct"><button data-testid="web-file-import" @click="importWebFile"><FolderOpen/><span>{{t('webImportFile')}}</span></button><button data-testid="web-file-download" @click="downloadWebCopy"><Download/><span>{{t('webDownload')}}</span></button></template><hr/>
     <button @click="importImage"><ImagePlus/><span>{{t('import')}}</span></button>
     <button data-testid="import-svg" @click="importSvgFile"><ImagePlus/><span>{{t('importSvg')}}</span></button>
     <button data-testid="import-interchange" @click="chooseInterchange"><FolderOpen/><span>{{t('exchangeImport')}}</span></button>
     <button data-testid="open-collaboration" @click="openCollaboration"><Group/><span>{{t('collaboration')}}</span></button>
     <button data-testid="open-automation" @click="openAutomation"><Cpu/><span>{{t('automation')}}</span></button>
     <button data-testid="open-game-assets" @click="openGame"><Grid2X2/><span>{{t('gameAssets')}}</span></button>
     <button data-testid="color-settings" @click="showColorSettings=true;showFile=false"><Palette/><span>{{t('colorSettings')}}</span></button>
     <button v-if="conversionReport" data-testid="show-conversion-report" @click="showConversionReport=true;showFile=false"><SlidersHorizontal/><span>{{t('conversionReport')}}</span></button>
     <button @click="showExport=true;showFile=false"><Download/><span>{{t('export')}}</span></button>
     <hr/><button data-testid="open-example" @click="newDocument(true)"><Grid2X2/><span>{{t('example')}}</span></button>
    </div>
   </div>
   <button class="text-button" data-testid="edit-menu" :aria-expanded="menu?.kind==='edit'" @click="openMenu('edit',$event)">{{t('edit')}}<ChevronDown :size="12"/></button>
   <button class="text-button" data-testid="view-menu" :aria-expanded="menu?.kind==='view'" @click="openMenu('view',$event)">{{t('view')}}<ChevronDown :size="12"/></button>
   <div class="document-title" data-tauri-drag-region><CommitInput :key="doc.id" :value="doc.name" :aria-label="t('fileName')" data-testid="document-name" @change="safe(()=>editor.renameDocument(($event.target as HTMLInputElement).value||t('untitled')))"/><span v-if="dirty" class="dirty-dot" :title="t('unsaved')"/></div>
   <div class="title-actions"><button v-if="webProduct" class="subtle-button" data-testid="open-web-projects" @click="openWebProjects"><FolderOpen :size="14"/><span>{{t('webProjects')}}</span></button><span class="preview-badge" data-testid="product-version" :title="productVersion">{{productVersion}}</span><button class="icon-button" :aria-label="t('help')" @click="showHelp=true;menu=null"><Keyboard :size="17"/></button><button class="icon-button" data-testid="settings" :aria-label="t('theme')" @click="showSettings=!showSettings;showFile=false;menu=null"><SlidersHorizontal :size="17"/></button>
    <template v-if="native"><span class="title-divider"/><button class="window-button" :aria-label="t('minimize')" @click="windowAction('minimize')"><Minus :size="14"/></button><button class="window-button" :aria-label="t('maximize')" @click="windowAction('maximize')"><Maximize2 :size="12"/></button><button class="window-button window-close" :aria-label="t('close')" @click="windowAction('close')"><X :size="16"/></button></template>
   </div>
  </header>
  <section class="toolbar">
   <div class="workspace-label"><span class="workspace-dot"/>{{t(panelMode==='pixel'?'pixelMode':'design')}}</div><span class="toolbar-divider"/>
   <div v-if="panelMode==='pixel'" class="tool-buttons"><button v-for="item in pixelTools" :key="item.id" class="tool-button" :class="{active:pixelTool===item.id}" :disabled="pixelTarget==='mask'&&(item.id==='move'||item.id==='clone'||item.id==='heal')" :data-testid="'pixel-tool-'+item.id" :title="t('pixelTool_'+item.id)+' ('+item.key+')'" :aria-label="t('pixelTool_'+item.id)" @click="setPixelTool(item.id)"><component :is="item.icon" :size="18"/></button></div>
   <div v-else class="tool-buttons"><button v-for="item in tools" :key="item.id" class="tool-button" :class="{active:tool===item.id}" :data-testid="`tool-${item.id}`" :aria-label="t(item.id==='path'?'curve':item.id)" :title="t(item.id==='path'?'curve':item.id)+(item.key?` (${item.key})`:'')" @click="chooseTool(item.id)"><component :is="item.icon" :size="18"/></button></div>
   <span class="toolbar-divider"/><button class="tool-button" data-testid="import-image" :title="t('import')" :aria-label="t('import')" @click="importImage"><ImagePlus :size="18"/></button>
   <div class="toolbar-spacer"/><button class="subtle-button" data-testid="present-prototype" :title="t('prototypePlay')" :disabled="busy" @click="openPreview()" :aria-label="t('prototypePlay')"><Play :size="15"/><span class="present-label">{{t('prototypePlay')}}</span></button><button class="tool-button" data-testid="undo" :title="t('undo')" :aria-label="t('undo')" :disabled="!canUndo" @click="editor.undo()"><Undo2 :size="17"/></button><button class="tool-button" data-testid="redo" :title="t('redo')" :aria-label="t('redo')" :disabled="!canRedo" @click="editor.redo()"><Redo2 :size="17"/></button>
   <span class="toolbar-divider"/><button class="subtle-button save-button" :disabled="saving" data-testid="save" @click="save(false)"><Save :size="15"/>{{t(saving?'saving':'save')}}</button>
   <button class="primary-button export-button" data-testid="export" @click="showExport=true"><Download :size="15"/>{{t('export')}}</button>
  </section>
  <section class="workbench">
   <aside class="left-panel">
    <div class="panel-tabs"><button data-testid="layers-tab" :class="{active:leftTab==='layers'}" @click="leftTab='layers'"><Layers :size="14"/>{{t('layers')}}</button><button :class="{active:leftTab==='assets'}" @click="leftTab='assets'"><Grid2X2 :size="14"/>{{t('assets')}}</button><button data-testid="design-library-tab" :class="{active:leftTab==='library'}" @click="leftTab='library'"><Library :size="14"/>{{t('designLibrary')}}</button></div>
    <template v-if="leftTab==='layers'">
     <div class="section-heading"><span>{{t('pages')}}</span><button class="icon-button small" data-testid="add-page" :aria-label="t('addPage')" @click="safe(()=>editor.addPage(t('pageName',{number:doc.pageIds.length+1})));stage?.fit()"><Plus :size="14"/></button></div>
     <div class="pages-list"><div v-for="id in doc.pageIds" :key="id" class="page-row" :class="{active:editor.pageId===id}" @contextmenu="pageMenu(id,$event)">
      <CommitInput v-if="renameTarget?.kind==='page'&&renameTarget.id===id" :value="doc.nodes[id].name" class="rename-input" data-testid="rename-input" :aria-label="t('pageRename')" @change="finishRename" @blur="renameTarget=null" @keydown="renameKey" @contextmenu.stop/>
      <button v-else class="page-select" :class="{active:editor.pageId===id}" :data-testid="`page-${doc.pageIds.indexOf(id)}`" @click="selectPage(id)" @dblclick="startRename('page',id)"><span class="page-indicator"/><span class="page-name">{{doc.nodes[id].name}}</span><Check v-if="editor.pageId===id" :size="13"/></button>
      <button class="page-actions" :data-testid="`page-actions-${doc.pageIds.indexOf(id)}`" :aria-label="t('pageActions')" @click="pageMenu(id,$event)"><MoreHorizontal :size="14"/></button>
     </div></div>
     <div class="section-heading layer-heading"><span>{{t('layers')}}</span><span class="muted">{{layerRows.length}}</span></div>
     <label class="layer-search"><Search :size="13"/><input v-model="layerSearch" data-testid="layer-search" :placeholder="t('layerSearch')" :aria-label="t('layerSearch')" :title="t('searchHint')"/><button v-if="layerSearch" class="icon-button small" :aria-label="t('clearSearch')" @click="layerSearch=''"><X :size="12"/></button></label>
     <div ref="layerList" class="layer-list" data-testid="layer-list" @scroll.passive="measureLayers">
      <div v-if="!layerRows.length" class="empty-small">{{t(layerSearch?'noMatches':'emptyPage')}}</div>
      <div :class="{'virtual-layer-space':virtualLayers}" :style="virtualLayers?{height:(layerRows.length*LAYER_ROW_HEIGHT)+'px'}:undefined">
      <div v-for="row in visibleLayerRows" :key="row.node.id" class="layer-row" :class="{selected:selection.includes(row.node.id),dim:!row.visible||row.locked,'drop-before':layerDrop?.id===row.node.id&&layerDrop.placement==='before','drop-after':layerDrop?.id===row.node.id&&layerDrop.placement==='after','drop-inside':layerDrop?.id===row.node.id&&layerDrop.placement==='inside'}" :style="{paddingInlineStart:`${8+row.depth*15}px`,...(virtualLayers?{top:(row.index*LAYER_ROW_HEIGHT)+'px'}:{})}" :data-testid="`layer-${row.node.type}`" :data-node-id="row.node.id" :draggable="!row.locked&&!renameTarget" @click="selectLayer(row.node.id,$event)" @contextmenu="layerMenu(row.node.id,$event)" @dragstart="dragLayer(row.node.id,$event)" @dragover="dragOverLayer(row.node.id,$event)" @drop.stop="dropLayer" @dragend="draggedLayers=[];layerDrop=null;dragSource=null">
       <button v-if="row.node.children.length" class="expand-button" @click.stop="toggleCollapse(row.node.id)"><ChevronRight v-if="collapsed.has(row.node.id)" :size="12"/><ChevronDown v-else :size="12"/></button><span v-else class="expand-spacer"/>
       <component :is="row.node.component?Component:row.node.instanceOf||row.node.componentLink?Diamond:iconFor(row.node.type)" :size="14" class="layer-icon"/><CommitInput v-if="renameTarget?.kind==='layer'&&renameTarget.id===row.node.id" :value="row.node.name" class="rename-input" data-testid="rename-input" :aria-label="t('rename')" @click.stop @change="finishRename" @blur="renameTarget=null" @keydown="renameKey" @contextmenu.stop/><span v-else class="layer-name" :title="row.node.name" @dblclick.stop="startRename('layer',row.node.id)">{{row.node.name}}</span>
       <div class="layer-actions"><button :aria-label="t('visible')" @click.stop="safe(()=>{editor.update(row.node.id,{visible:!row.node.visible});if(row.node.visible)editor.select(selection.filter(id=>id!==row.node.id));})"><Eye v-if="row.node.visible" :size="12"/><EyeOff v-else :size="12"/></button><button :aria-label="t('lock')" @click.stop="safe(()=>{editor.update(row.node.id,{locked:!row.node.locked});if(!row.node.locked)editor.select(selection.filter(id=>id!==row.node.id));})"><LockKeyhole v-if="row.node.locked" :size="12"/><LockKeyholeOpen v-else :size="12"/></button></div>
      </div>
      </div>
      <div v-if="layerDrop" class="layer-root-drop" :class="{active:layerDrop.id===editor.pageId}" @dragover.prevent="layerDrop={id:editor.pageId,placement:'inside'}" @drop.stop="dropLayer">{{t('moveToPage')}}</div>
     </div>
     <div class="layer-footer"><button class="icon-button" :title="t('group')" :disabled="selection.length<2" @click="safe(()=>editor.groupSelection())"><Group :size="16"/></button><button class="icon-button" :title="t('ungroup')" :disabled="single?.type!=='group'" @click="safe(()=>editor.ungroupSelection())"><Ungroup :size="16"/></button><span class="toolbar-spacer"/><button class="icon-button" :title="t('delete')" :disabled="!selection.length" @click="safe(()=>editor.deleteSelection())"><Trash2 :size="15"/></button></div>
    </template>
    <div v-else-if="leftTab==='assets'" class="assets-panel"><button class="subtle-button full-width" @click="importImage"><Plus :size="15"/>{{t('import')}}</button><p class="hint">{{t('assetHint')}}</p><div v-if="!assetList.length" class="empty-small">{{t('noAssets')}}</div><button v-for="asset in assetList" :key="asset.id" class="asset-card" @click="insertImage(editor.assets.get(asset.id)!,asset.name)"><img :src="asset.url" :alt="asset.name"/><span>{{asset.name}}</span><small>{{asset.width}} × {{asset.height}}</small></button></div>
    <LibraryPanel v-else :doc="doc" :selected="single" @insert="insertComponent" @go="goComponentNode" @create-component="createMainComponent" @create-variable="createVariable" @update-variable="updateVariable" @create-text-style="createTextStyle" @update-text-style="updateTextStyle" @remove="(id,kind)=>safe(()=>editor.removeLibraryEntry(id,kind))"/>

   </aside>
   <div class="panel-resizer left-resizer" @pointerdown="panelResize($event,'left')"/>
   <section class="canvas-section"><EditorCanvas :key="backend" ref="stage" :editor="editor" :revision="revision" :tool="tool" :theme="theme" :backend="resolvedBackend" :busy="busy||recoveryPrompt||confirmPrompt||!!preview||!!interchangePending||showConversionReport||showColorSettings||showGame||showAutomation||showCollaboration||showWebProjects" :prototype-mode="panelMode==='prototype'" :pixel-mode="panelMode==='pixel'" :pixel-tool="pixelTool" :brush="brush" :pixel-target="pixelTarget" :retouch-id="retouchId" :effect-preview="effectPreview" :show-rulers="showRulers" :show-guides="showGuides" :show-grid="showGrid" :snap-enabled="snapEnabled" :snap-objects="snapObjects" :snap-guides="snapGuides&&showGuides" :snap-grid="snapGrid" :guides-locked="guidesLocked" :polygon-sides="polygonSides" :star-points="starPoints" @tool="tool=$event" @zoom="zoom=$event" @status="diagnostics=$event" @drop="dropped" @edit-text="editText" @contextmenu="canvasMenu" @prototype-link="connectPrototype" @pixel-selection="pixelSelection=$event" @pixel-busy="busy=$event" @error="fail"/>
    <div v-if="effectPreview" class="effects-preview-indicator" data-testid="effects-preview-indicator">{{t('effectsPreview')}}</div>
    <div class="canvas-bottom-tools"><button class="icon-button" :title="t('fit')" data-testid="fit-canvas" @click="stage?.fit()"><Scan :size="15"/></button><span class="zoom-divider"/><button class="icon-button" :aria-label="t('zoom')+' −'" @click="stage?.zoomTo(zoom/1.2)"><Minus :size="14"/></button><CommitInput :value="Math.round(zoom*100)+'%'" :aria-label="t('zoom')" @change="stage?.zoomTo(parseFloat(($event.target as HTMLInputElement).value)/100||1)"/><button class="icon-button" :aria-label="t('zoom')+' +'" @click="stage?.zoomTo(zoom*1.2)"><Plus :size="14"/></button></div>
   </section>
   <div class="panel-resizer right-resizer" @pointerdown="panelResize($event,'right')"/>
   <aside class="right-panel" data-testid="properties-panel">
    <div class="properties-heading inspector-modes"><button v-for="mode in (['design','prototype','inspect','pixel'] as const)" :key="mode" class="subtle-button" :class="{active:panelMode===mode}" :data-testid="'mode-'+mode" :aria-pressed="panelMode===mode" @click="setPanelMode(mode)">{{t(mode==='design'?'design':mode==='prototype'?'prototypeMode':mode==='pixel'?'pixelMode':'prototypeInspect')}}</button></div>
    <PrototypePanel v-if="panelMode==='prototype'" :doc="doc" :node="single" @start="id=>safe(()=>editor.setPrototypeStart(id))" @set="(id,trigger,settings)=>safe(()=>editor.setPrototypeInteraction(id,trigger,settings))" @remove="id=>safe(()=>editor.removePrototypeInteraction(id))" @go="goComponentNode" @preview="openPreview"/>
    <InspectPanel v-else-if="panelMode==='inspect'" :doc="doc" :node="single"/>
    <template v-else-if="panelMode==='pixel'">
     <div class="pixel-subtabs" role="group" :aria-label="t('pixelMode')">
      <button class="subtle-button" data-testid="pixel-panel-paint" :class="{active:pixelPanel==='paint'}" :aria-pressed="pixelPanel==='paint'" @click="setPixelPanel('paint')">{{t('pixelPaint')}}</button>
      <button class="subtle-button" data-testid="pixel-panel-photo" :class="{active:pixelPanel==='photo'}" :aria-pressed="pixelPanel==='photo'" @click="setPixelPanel('photo')">{{t('photoStack')}}</button>
      <button class="subtle-button" data-testid="pixel-panel-adjust" :class="{active:pixelPanel==='adjust'}" :aria-pressed="pixelPanel==='adjust'" @click="setPixelPanel('adjust')">{{t('imageAdjustments')}}</button>
     </div>
     <div v-if="(single?.mask||pixelTarget==='retouch')&&pixelPanel==='paint'" class="mask-target-select">
      <button class="subtle-button" data-testid="edit-pixel-content" :class="{active:pixelTarget==='pixels'}" @click="pixelTarget='pixels'">{{t('pixelPaint')}}</button>
      <button class="subtle-button" data-testid="edit-mask-content" :class="{active:pixelTarget==='mask'}" v-if="single?.mask" :disabled="!single.mask.enabled" @click="editMask">{{t('maskTitle')}}</button>
     </div>
     <PhotoPanel v-if="pixelPanel==='photo'" :node="single" :busy="busy" :adjustment-id="adjustmentId" :retouch-id="retouchId" @add="addPhotoLayer" @edit-adjustment="editAdjustment" @edit-retouch="editRetouch" @update="updatePhotoLayer" @reorder="reorderPhotoLayer" @remove="removePhotoLayer" @source="photoSource"/>
     <RasterPanel v-else-if="pixelPanel==='paint'" :node="single" :brush="brush" :tool="pixelTool" :selection="pixelSelection" :busy="busy" :target="pixelTarget" :retouch-name="activeRetouch?.name" @create="createPixelLayer" @convert="convertPixelLayer" @brush="brush=$event" @tool="setPixelTool" @source="stage?.pickCloneSource()" @operation="pixelOperation"/>
     <ImageProcessingPanel v-else :key="adjustmentId??'base'" :node="imagePanelNode" :adjustment-name="activeAdjustment?.name" @back="setPixelPanel('photo')" :busy="busy" :selection="pixelSelection" :target="pixelTarget" @preview="previewEffects" @apply="applyEffects" @convert="convertPixelLayer" @create-mask="createMask" @update-mask="updateMask" @remove-mask="removeMask" @mask-selection="maskFromSelection" @edit-mask="editMask" @blend="update({blendMode:$event})"/>
    </template>
    <template v-else>
    <div v-if="tool==='frame'" class="property-section"><h3>{{t('framePresets')}}</h3><select class="full-width" data-testid="frame-preset" :value="framePreset" @change="createFramePreset"><option value="" disabled>{{t('chooseFramePreset')}}</option><option v-for="preset in FRAME_PRESETS" :key="preset.id" :value="preset.id">{{t('preset_'+preset.id)}} · {{preset.width}} × {{preset.height}}</option></select><p class="hint compact">{{t('framePresetHint')}}</p></div>
    <div v-if="selection.length>1" class="property-section"><h3>{{t('autoLayout')}}</h3><div class="format-buttons"><button class="subtle-button" data-testid="wrap-layout-horizontal" @click="wrapLayout('horizontal')">↔ {{t('layoutHorizontal')}}</button><button class="subtle-button" data-testid="wrap-layout-vertical" @click="wrapLayout('vertical')">↕ {{t('layoutVertical')}}</button></div></div>
    <div v-if="tool==='polygon'||tool==='star'" class="property-section"><h3>{{t(tool)}}</h3><label class="shape-count"><span>{{t(tool==='polygon'?'polygonSides':'starPoints')}}</span><CommitInput type="number" min="3" max="12" step="1" :data-testid="tool==='polygon'?'polygon-sides':'star-points'" :value="tool==='polygon'?polygonSides:starPoints" @change="tool==='polygon'?polygonSides=Math.max(3,Math.min(12,Math.round(numeric($event)))):starPoints=Math.max(3,Math.min(12,Math.round(numeric($event))))"/></label><p class="hint compact">{{t('shapeHint')}}</p></div>
    <div v-if="single&&pathKinds.has(single.type)" class="property-section"><h3>{{t('nodes')}}</h3><button class="subtle-button" data-testid="edit-vector-nodes" @click="safe(()=>{editor.convertToPath(single!.id);chooseTool('nodes')})">{{t(single.type==='path'?'nodes':'convertPath')}}</button></div>
    <div v-if="selectedRoots.length>=2&&selectedRoots.every(id=>pathKinds.has(doc.nodes[id].type))" class="property-section"><h3>{{t('booleanOps')}}</h3><div class="boolean-actions"><button v-for="op in (['union','subtract','intersect','exclude'] as BooleanOperation[])" :key="op" class="subtle-button" :disabled="!canBoolean" :data-testid="`boolean-${op}`" @click="safe(()=>stage?.booleanPaths(op))">{{t(op)}}</button></div><p class="boolean-hint">{{t('booleanHint')}}</p></div>
    <div v-if="selection.length" class="property-section alignment-section"><h3>{{t(selectedRoots.length>1?'selectionAlignment':canAlign?'frameAlignment':'align')}}</h3><div class="alignment-buttons"><button v-for="item in alignButtons" :key="item.id" class="icon-button" :disabled="!canAlign" :title="t(item.label)" :aria-label="t(item.label)" :data-testid="`align-${item.id}`" @click="safe(()=>editor.alignSelection(item.id))"><component :is="item.icon" :size="16"/></button></div><div class="alignment-buttons"><button class="icon-button" :disabled="selectedRoots.length<3||!canAlign" :aria-label="t('distributeHorizontal')" :title="t('distributeHorizontal')" data-testid="distribute-horizontal" @click="safe(()=>editor.distributeSelection('horizontal'))"><AlignHorizontalDistributeCenter :size="16"/></button><button class="icon-button" :disabled="selectedRoots.length<3||!canAlign" :aria-label="t('distributeVertical')" :title="t('distributeVertical')" data-testid="distribute-vertical" @click="safe(()=>editor.distributeSelection('vertical'))"><AlignVerticalDistributeCenter :size="16"/></button><span class="toolbar-spacer"/><button class="icon-button" :aria-label="t('flipHorizontal')" :title="t('flipHorizontal')" data-testid="flip-horizontal" @click="safe(()=>editor.flipSelection('horizontal'))"><FlipHorizontal2 :size="16"/></button><button class="icon-button" :aria-label="t('flipVertical')" :title="t('flipVertical')" data-testid="flip-vertical" @click="safe(()=>editor.flipSelection('vertical'))"><FlipVertical2 :size="16"/></button></div></div>
    <div v-if="!selection.length" class="properties-empty"><MousePointer2 :size="28" stroke-width="1.2"/><p>{{t('noSelection')}}</p><div class="document-summary"><span>{{t('localOnly')}}</span><strong>{{doc.name}}</strong><span>{{t('objects',{count:nodeCount})}} · sRGB</span></div></div>
    <template v-else-if="single" :key="single.id">
     <div class="property-section"><div class="object-name"><component :is="iconFor(single.type)" :size="15"/><CommitInput :value="single.name" :aria-label="t('name')" data-testid="node-name" @change="update({name:($event.target as HTMLInputElement).value})"/></div>
      <div class="property-actions"><button class="icon-button" :title="t('duplicate')" data-testid="duplicate" @click="safe(()=>editor.duplicateSelection())"><Copy :size="14"/></button><button class="icon-button" :title="t('up')" @click="safe(()=>editor.reorder(single!.id,'up'))"><ArrowUp :size="14"/></button><button class="icon-button" :title="t('down')" @click="safe(()=>editor.reorder(single!.id,'down'))"><ArrowDown :size="14"/></button><span class="toolbar-spacer"/><button class="icon-button" :title="t('delete')" @click="safe(()=>editor.deleteSelection())"><Trash2 :size="14"/></button></div>
     </div>
     <div class="property-section"><h3>{{t('position')}}</h3><div class="field-grid">
      <label class="number-field"><span>X</span><CommitInput type="number" step="1" :value="+(single.type==='group'?selectionBounds.x:single.transform[4]).toFixed(2)" aria-label="X" :disabled="selectedFlow" data-testid="property-x" @change="single.type==='group'?setSelectionBounds('x',numeric($event)):setPosition(4,numeric($event))"/></label>
      <label class="number-field"><span>Y</span><CommitInput type="number" step="1" :value="+(single.type==='group'?selectionBounds.y:single.transform[5]).toFixed(2)" aria-label="Y" :disabled="selectedFlow" data-testid="property-y" @change="single.type==='group'?setSelectionBounds('y',numeric($event)):setPosition(5,numeric($event))"/></label>
      <label class="number-field"><span>W</span><CommitInput type="number" min="1" step="1" :value="+(displayedSize?.width??single.width).toFixed(2)" :aria-label="t('width')" data-testid="property-width" @change="single.type==='group'?setSelectionBounds('width',numeric($event)):update({width:Math.max(1,numeric($event))})"/></label>
      <label class="number-field"><span>H</span><CommitInput type="number" min="1" step="1" :value="+(displayedSize?.height??single.height).toFixed(2)" :aria-label="t('height')" data-testid="property-height" @change="single.type==='group'?setSelectionBounds('height',numeric($event)):update({height:Math.max(1,numeric($event))})"/></label>
      <label class="number-field"><RotateCw :size="12"/><CommitInput type="number" step="1" :value="+rotation.toFixed(1)" :aria-label="t('rotation')" @change="setRotation(numeric($event))"/><span>°</span></label>
      <label v-if="single.type==='rectangle'||single.type==='frame'" class="number-field"><span>⌜</span><CommitInput type="number" min="0" :value="single.cornerRadius??0" :aria-label="t('radius')" @change="update({cornerRadius:Math.max(0,numeric($event))})"/></label>
     </div><label v-if="single.type==='frame'" class="check-field"><input type="checkbox" :checked="single.clip" @change="update({clip:($event.target as HTMLInputElement).checked})"/>{{t('clip')}}</label></div>
     <ComponentPanel :doc="doc" :node="single" @create="createMainComponent" @insert="insertComponent" @variant="setVariant" @switch="switchVariant" @go="goComponentNode" @reset="resetOverrides" @detach="id=>safe(()=>editor.detachInstance(id))" @remove="id=>safe(()=>editor.removeMainComponent(id))"/>
     <LayoutPanel :node="single" :parent="selectedParent" :flow-index="flowSiblings.indexOf(single.id)" :flow-count="flowSiblings.length" @change="update($event)" @reorder="safe(()=>editor.reorderLayoutChild(single!.id,$event))"/>
     <div class="property-section"><h3>{{t('appearance')}}</h3><div class="appearance-row"><select :value="single.blendMode" :aria-label="t('blend')" @change="update({blendMode:($event.target as HTMLSelectElement).value as SceneNode['blendMode']})"><option v-for="mode in blendModes" :key="mode" :value="mode">{{t('blend_'+mode)}}</option></select><label class="number-field opacity-field"><CommitInput type="number" min="0" max="100" :value="Math.round(single.opacity*100)" :aria-label="t('opacity')" @change="update({opacity:Math.max(0,Math.min(100,numeric($event)))/100})"/><span>%</span></label></div></div>
     <div v-if="!['image','raster','group'].includes(single.type)" class="property-section"><h3>{{t('fill')}}<button class="icon-button small" :title="t('clearFill')" @click="single.type==='text'?characterEdit({color:'transparent'}):update({fill:'transparent',fillGradient:undefined})"><Minus :size="13"/></button></h3><div class="color-field"><input type="color" :value="single.fill==='transparent'?'#ffffff':single.fill.slice(0,7)" :aria-label="t('fill')" data-testid="fill-picker" @change="fillInput($event,'fill')"/><CommitInput :value="single.type==='text'?(activeCharacter.color??single.fill):single.fill" :aria-label="t('fill')+' HEX'" data-testid="fill-hex" @change="fillInput($event,'fill')"/><span class="color-opacity">{{single.fill==='transparent'?'0%':'100%'}}</span></div></div>
     <div v-if="['frame','rectangle','ellipse','path'].includes(single.type)" class="property-section"><h3>{{t('fillType')}}</h3><GradientPanel :gradient="single.fillGradient" :fill="single.fill" :editing="tool==='gradient'" @change="update({fillGradient:$event});if(!$event&&tool==='gradient')chooseTool('select')" @edit="chooseTool(tool==='gradient'?'select':'gradient')"/></div>
     <div v-if="!['image','raster','group'].includes(single.type)" class="property-section"><h3>{{t('stroke')}}<button class="icon-button small" :title="t('clearStroke')" @click="update({stroke:'transparent',strokeWidth:0})"><Minus :size="13"/></button></h3><div class="color-field"><input type="color" :value="single.stroke==='transparent'?'#1b1b1b':single.stroke.slice(0,7)" :aria-label="t('stroke')" @change="update({stroke:($event.target as HTMLInputElement).value,strokeWidth:single!.strokeWidth||1})"/><CommitInput :value="single.stroke" :aria-label="t('stroke')+' HEX'" @change="fillInput($event,'stroke')"/><CommitInput type="number" class="stroke-width" min="0" :value="single.strokeWidth" :aria-label="t('strokeWidth')" @change="update({strokeWidth:Math.max(0,numeric($event))})"/></div></div>
     <div v-if="single.type==='text'" class="property-section typography-section"><h3>{{t('typography')}}</h3>
      <select class="full-width" data-testid="font-family" :aria-label="t('fontFamilyLabel')" :value="activeCharacter.fontFamily??single.fontFamily" @change="characterEdit({fontFamily:($event.target as HTMLSelectElement).value})"><option v-if="!FONT_FAMILIES.some(f=>f===(activeCharacter.fontFamily??single?.fontFamily))" :value="activeCharacter.fontFamily??single.fontFamily">{{activeCharacter.fontFamily??single.fontFamily}} (fallback)</option><option v-for="font in FONT_FAMILIES" :key="font">{{font}}</option></select>
      <label class="number-field font-size"><Type :size="13"/><CommitInput type="number" min="1" :value="activeCharacter.fontSize??single.fontSize" :aria-label="t('fontSize')" data-testid="font-size" @change="characterEdit({fontSize:Math.max(1,numeric($event))})"/></label>
      <div class="format-buttons"><button class="subtle-button" data-testid="text-underline" :aria-label="t('underlineText')" :aria-pressed="!!activeCharacter.underline" @click="characterEdit({underline:!activeCharacter.underline})"><u>U</u></button><button class="subtle-button" data-testid="text-strike" :aria-label="t('strikeText')" :aria-pressed="!!activeCharacter.strike" @click="characterEdit({strike:!activeCharacter.strike})"><s>S</s></button><button class="subtle-button" data-testid="clear-runs" :disabled="!single.textRuns?.length" @click="update({textRuns:[]})">{{t('clearTextRuns')}}</button></div>
      <textarea :value="single.text" :aria-label="t('content')" data-testid="text-content" @focus="beginProperty('Edit text')" @select="captureTextRange" @keyup="captureTextRange" @mouseup="captureTextRange" @input="update({text:($event.target as HTMLTextAreaElement).value});captureTextRange($event)" @blur="captureTextRange($event);endProperty()"/>
      <p class="hint compact" data-testid="rich-text-hint">{{hasTextRange?t('textRangeActive',{start:textRange!.start,end:textRange!.end}):t('textRangeHint')}}</p>
      <h3>{{t('paragraph')}}</h3>
      <div class="format-buttons"><button v-for="alignment in (['left','center','right','justify'] as const)" :key="alignment" class="subtle-button" :data-testid="`text-align-${alignment}`" :title="t('textAlign_'+alignment)" :aria-pressed="(single.paragraphFormat?.align??'left')===alignment" @click="paragraphEdit({align:alignment})"><component :is="textAlignIcons[alignment]" :size="16"/></button></div>
      <label class="paragraph-field">{{t('textDirection')}}<select data-testid="text-direction" :value="single.paragraphFormat?.direction??'auto'" @change="paragraphEdit({direction:($event.target as HTMLSelectElement).value as ParagraphFormat['direction']})"><option value="auto">{{t('auto')}}</option><option value="ltr">LTR</option><option value="rtl">RTL</option></select></label>
      <label class="paragraph-field">{{t('lineHeight')}}<CommitInput type="number" min=".5" max="5" step=".1" :value="single.paragraphFormat?.lineHeight??1.2" data-testid="text-line-height" @change="paragraphEdit({lineHeight:Math.min(5,Math.max(.5,numeric($event)))})"/></label>
      <label class="paragraph-field">{{t('letterSpacing')}}<CommitInput type="number" min="-100" max="1000" step=".1" :value="single.paragraphFormat?.letterSpacing??0" data-testid="text-letter-spacing" @change="paragraphEdit({letterSpacing:Math.max(-100,Math.min(1000,numeric($event)))})"/></label>
      <label class="paragraph-field">{{t('wordSpacing')}}<CommitInput type="number" min="-100" max="1000" step=".1" :value="single.paragraphFormat?.wordSpacing??0" data-testid="text-word-spacing" @change="paragraphEdit({wordSpacing:Math.max(-100,Math.min(1000,numeric($event)))})"/></label>
     </div>
     <BindingPanel :doc="doc" :node="single" @bind="applyBinding" @library="leftTab='library'"/>
     <div class="property-section secondary-actions"><button class="subtle-button full-width" data-testid="rasterize" @click="rasterize"><Grid2X2 :size="14"/>{{t('rasterize')}}</button><button class="subtle-button full-width" @click="exportTarget='selection';showExport=true"><Download :size="14"/>{{t('exportSelection')}}</button></div>
    </template>
    <template v-else :key="selection.join(':')">
     <div class="property-section"><h3>{{t('selection',{count:selection.length})}}</h3><h3>{{t('selectionBounds')}}</h3><div class="field-grid"><label v-for="[field,label] in [['x','X'],['y','Y'],['width','W'],['height','H']] as const" :key="field" class="number-field"><span>{{label}}</span><CommitInput type="number" :value="+selectionBounds[field].toFixed(2)" :min="field==='width'||field==='height'?1:undefined" :aria-label="`${t('selectionBounds')} ${label}`" :data-testid="`selection-${field}`" @change="setSelectionBounds(field,numeric($event))"/></label></div></div>
     <div class="property-section"><h3>{{t('appearance')}}</h3><label class="bulk-field"><span>{{t('opacity')}}</span><CommitInput type="number" min="0" max="100" :value="commonOpacity" :placeholder="t('mixed')" :aria-label="t('opacity')" data-testid="selection-opacity" @change="updateSelection({opacity:Math.max(0,Math.min(100,numeric($event)))/100})"/></label><label class="bulk-field"><span>{{t('fill')}}</span><CommitInput :value="commonFill" :placeholder="t('mixed')" :aria-label="t('fill')" data-testid="selection-fill" @change="updateSelection({fill:($event.target as HTMLInputElement).value})"/></label><label class="bulk-field"><span>{{t('stroke')}}</span><input :placeholder="t('applySelection')" :aria-label="t('stroke')" data-testid="selection-stroke" @change="updateSelection({stroke:($event.target as HTMLInputElement).value,strokeWidth:1})"/></label></div>
     <div class="multi-selection"><button class="subtle-button full-width" data-testid="create-component-multi" @click="createMainComponent"><Component :size="15"/>{{t('createComponent')}}</button><button class="subtle-button full-width" @click="safe(()=>editor.groupSelection())"><Group :size="15"/>{{t('group')}}</button><button class="subtle-button full-width" data-testid="duplicate" @click="safe(()=>editor.duplicateSelection())"><Copy :size="15"/>{{t('duplicate')}}</button><button class="subtle-button full-width" data-testid="rasterize" @click="rasterize"><Grid2X2 :size="15"/>{{t('rasterize')}}</button></div>
    </template>
    <div v-if="showGuides" class="property-section guides-section"><h3><span><Ruler :size="12"/>{{t('guides')}}</span><button class="icon-button small" :disabled="!currentGuides.length||guidesLocked" :title="t('clearGuides')" :aria-label="t('clearGuides')" data-testid="clear-guides" @click="safe(()=>editor.clearGuides())"><Trash2 :size="12"/></button></h3><div class="guide-create"><button class="subtle-button" :disabled="guidesLocked" data-testid="add-guide-y" :title="t('addHorizontalGuide')" :aria-label="t('addHorizontalGuide')" @click="addGuide('y')"><Plus :size="12"/><Minus :size="14"/></button><button class="subtle-button" :disabled="guidesLocked" data-testid="add-guide-x" :title="t('addVerticalGuide')" :aria-label="t('addVerticalGuide')" @click="addGuide('x')"><Plus :size="12"/><Minus :size="14" class="vertical-guide-icon"/></button><button class="icon-button" :class="{active:guidesLocked}" :title="t('lockGuides')" :aria-label="t('lockGuides')" :aria-pressed="guidesLocked" data-testid="lock-guides" @click="guidesLocked=!guidesLocked"><LockKeyhole v-if="guidesLocked" :size="14"/><LockKeyholeOpen v-else :size="14"/></button></div><div v-for="guide in currentGuides" :key="guide.id" class="guide-row" :data-guide-id="guide.id"><label class="number-field"><span>{{guide.axis.toUpperCase()}}</span><CommitInput type="number" step="1" :value="+guide.position.toFixed(2)" :disabled="guidesLocked" :aria-label="`${t('guidePosition')} ${guide.axis.toUpperCase()}`" data-testid="guide-position" @change="safe(()=>editor.updateGuide(guide.id,numeric($event)))"/></label><button class="icon-button small" :disabled="guidesLocked" :title="t('deleteGuide')" :aria-label="t('deleteGuide')" @click="safe(()=>editor.removeGuide(guide.id))"><X :size="13"/></button></div><p class="hint compact">{{t(currentGuides.length?'guideHint':'noGuides')}}</p></div>
    </template>
   </aside>
  </section>
  <footer class="statusbar"><span class="status-indicator" :class="{dirty}"/><span data-testid="save-status">{{t(saving?'saving':dirty?'unsaved':webProduct?(webProject?'webSaved':'ready'):'saved')}}</span><span v-if="webProduct" class="web-status" :title="t('webCache_'+offlineCache)" data-testid="web-connection-status">{{t(networkOnline?'webOnline':'webOffline')}}</span><span v-if="recoveryStatus" class="recovery-status" :title="t('recoverySaved')"><Check :size="12"/></span><span class="status-separator">/</span><span>{{t('objects',{count:nodeCount})}}</span><span class="toolbar-spacer"/><span class="status-hint">{{t('panHint')}}</span><span class="status-separator">·</span><span>sRGB</span><button class="renderer-status" @click="showDiagnostics=!showDiagnostics"><span class="renderer-dot"/>Skia · {{t(diagnostics.backend==='gpu'?'gpu':'cpu')}}</button></footer>
  <div v-if="showFile||showSettings||showDiagnostics" class="popover-dismiss" @click="showFile=false;showSettings=false;showDiagnostics=false"/>
  <div v-if="showSettings" class="popover settings-popover"><h3><Palette :size="15"/>{{t('theme')}}</h3><div class="theme-options"><button v-for="value in ['black','gray','white','soft']" :key="value" :class="{active:theme===value}" :data-testid="`theme-${value}`" @click="theme=value"><span class="theme-swatch" :data-swatch="value"><i/><b/></span>{{t(value)}}</button></div><h3><Globe :size="15"/>{{t('language')}}</h3><select v-model="language" data-testid="language-select"><option v-for="[value,label] in languageOptions" :key="value" :value="value">{{value==='system'?t('system'):label}}</option></select><h3><Cpu :size="15"/>{{t('backend')}}</h3><select v-model="backend" data-testid="backend-select"><option value="auto">{{t('automatic')}}</option><option value="cpu">{{t('cpu')}}</option><option value="gpu">{{t('gpu')}}</option></select><div class="settings-product" data-testid="settings-product"><img src="/ex-brand.png" alt=""/><div><strong>{{t('title')}}</strong><small>{{productVersion}}</small></div><span class="settings-local-label">{{t('localOnly')}}</span></div></div>
  <div v-if="showDiagnostics" class="popover diagnostics-popover"><h3>{{t('renderInfo')}}</h3><div v-for="(value,key) in diagnostics" :key="key" class="diagnostic-row"><span>{{key}}</span><code>{{value}}</code></div></div>
  <ActionMenu v-if="menu" :key="`${menu.kind}-${menu.pageId??''}-${menu.guideId??''}`" :x="menu.x" :y="menu.y" :items="menuItems" :label="t(menu.kind==='page'?'pageActions':menu.kind==='view'?'view':'edit')" @action="menuAction" @close="menu=null"/>
  <div v-if="toast" class="toast" role="status"><Check :size="15"/>{{toast}}</div>
  <div v-if="error" class="error-toast" role="alert"><div><strong>{{t('error')}}</strong><p>{{error}}</p></div><button class="icon-button" :aria-label="t('close')" @click="error=''"><X :size="15"/></button></div>
  <div v-if="busy" class="busy-shield"/><div v-if="busy" class="busy-indicator"><span class="spinner"/>{{t('working')}}</div>
  <div v-if="showHelp" class="modal-backdrop" @click.self="showHelp=false"><section class="modal shortcut-modal"><header><h2>{{t('help')}}</h2><button class="icon-button" :aria-label="t('close')" @click="showHelp=false"><X :size="17"/></button></header><div class="shortcut-row" v-for="[label,key] in shortcuts" :key="label"><span>{{label}}</span><kbd>{{key}}</kbd></div><p class="hint">{{t('helpNote')}}</p></section></div>
  <div v-if="showExport" class="modal-backdrop" @click.self="showExport=false"><section class="modal export-modal"><header><h2>{{t('export')}}</h2><button class="icon-button" :aria-label="t('close')" @click="showExport=false"><X :size="17"/></button></header><p class="hint">{{t('exportHint')}}</p><label>{{t('exportPage')}}<select v-model="exportTarget"><option value="page">{{t('exportPage')}}</option><option value="selection" :disabled="!selection.length">{{t('exportSelection')}}</option><option v-if="exportFormat==='pdf'" value="all">{{t('exportAllPages')}}</option></select></label><label>{{t('exportFormat')}}<select v-model="exportFormat" data-testid="export-format"><option value="png">PNG</option><option value="svg">SVG</option><option value="psd">PSD</option><option value="ora">OpenRaster (ORA)</option><option value="pdf">PDF</option></select></label><p v-if="exportFormat==='svg'" class="hint">{{t('svgExportHint')}}</p><p v-if="exportFormat==='psd'||exportFormat==='ora'" class="hint">{{t('layeredExportHint')}}</p><p v-if="exportFormat==='pdf'" class="hint">{{t('pdfExportHint')}}</p><label v-if="exportFormat==='png'||exportFormat==='pdf'">{{t('exportScale')}}<select v-model="exportScale"><option :value="1">1×</option><option :value="2">2×</option><option :value="3">3×</option></select></label><button class="primary-button full-width" data-testid="confirm-export" :disabled="busy||(!nodeCount&&exportTarget!=='all')" @click="exportArtwork"><Download :size="16"/>{{t('export')}}</button></section></div>
  <div v-if="confirmPrompt" class="modal-backdrop"><section class="modal confirm-modal"><h2>{{t('confirmClose')}}</h2><p>{{t('confirmDetail')}}</p><div class="modal-actions"><button class="subtle-button" data-testid="cancel-changes" @click="finishConfirm('cancel')">{{t('cancel')}}</button><button class="subtle-button" data-testid="discard-changes" @click="finishConfirm('discard')">{{t('discard')}}</button><button class="primary-button" :disabled="saving" @click="finishConfirm('save')">{{t('save')}}</button></div></section></div>
  <div v-if="recoveryPrompt" class="modal-backdrop"><section class="modal confirm-modal"><h2>{{t('recovery')}}</h2><p>{{t('recoveryDetail')}}</p><div class="modal-actions"><button class="subtle-button" data-testid="discard-recovery" @click="resolveRecovery(false)">{{t('discard')}}</button><button class="primary-button" data-testid="resume-recovery" @click="resolveRecovery(true)">{{t('resume')}}</button></div></section></div>
  <input ref="fileInput" type="file" accept=".exdesign" class="hidden-input" data-testid="document-file-input" @change="onFile"/>
  <input ref="svgInput" type="file" accept=".svg,image/svg+xml" class="hidden-input" data-testid="svg-file-input" @change="onSvg"/>
  <input ref="interchangeInput" type="file" accept=".psd,.ora,.pdf" class="hidden-input" data-testid="interchange-file-input" @change="onInterchange"/>
  <InterchangeImportDialog v-if="interchangePending" :key="interchangePending.name" :name="interchangePending.name" :busy="busy" :default-profile="doc.colorSettings?.untaggedProfile??'srgb'" @close="interchangePending=null" @import="confirmInterchangeImport"/>
  <ConversionReportDialog v-if="showConversionReport&&conversionReport" :report="conversionReport" @close="showConversionReport=false"/>
  <WebProjectsDialog v-if="webProduct&&showWebProjects" :current="webProject" :dirty="dirty" :opening="webOpening" @close="showWebProjects=false" @open="openWebEntry" @create="newDocument()" @import="importWebFile" @save="saveWebCurrent" @download="downloadWebCopy"/>
  <CollaborationDialog v-if="collaborationMounted" v-show="showCollaboration" :visible="showCollaboration" :doc-id="doc.id" :document="doc" :revision="editor.documentRevision" :dirty="dirty" :capture="captureCollaboration" :install="installCollaboration" @close="showCollaboration=false" @working="collaborationWorking=$event"/>
  <AutomationDialog v-if="showAutomation" :doc="doc" :revision="editor.documentRevision" :page-id="editor.pageId" :selection="selection" :preview="automationPreview" :apply="automationApply" :render="automationRender" @close="showAutomation=false"/>
  <GameAssetDialog v-if="showGame" :doc="doc" :selection="selection" :busy="busy" :can-undo="canUndo" :can-redo="canRedo" :export-error="gameExportError" :bounds="gameBounds" :render="gameRender" :atlas="gameAtlas" @close="showGame=false" @change="safe(()=>editor.setGameSettings($event))" @export="saveGameBundle" @undo="editor.undo()" @redo="editor.redo()" @preset="gamePreset"/>
  <ColorSettingsDialog v-if="showColorSettings" :settings="doc.colorSettings" @close="showColorSettings=false" @change="safe(()=>editor.setColorSettings($event))"/>
  <input ref="photoInput" type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" class="hidden-input" data-testid="photo-file-input" @change="onPhotoFile"/>
  <input ref="imageInput" type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" multiple class="hidden-input" data-testid="image-file-input" @change="onImage"/>
 <Teleport to="body"><PrototypePreview v-if="preview" :doc="preview.doc" :start-id="preview.startId" :render="renderPreview" @close="closePreview"/></Teleport>
 </main>
</template>
