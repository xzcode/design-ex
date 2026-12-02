import { validateGameSettings, freezeGameSettings, pruneGameSettings, type GameSettings } from '@design-ex/document-model';
import { validateColorSettings, freezeColorSettings, type ColorSettings } from '@design-ex/document-model';
import { RasterDraft, alphaEmpty } from './raster-edit';
export * from './raster-edit';
import { createRasterData, nodeAssetIds, nodeTileAssetIds, tileDimensions, selectionBounds, validateImageEffects, validateLayerMask, validatePhotoObject, freezePhoto, emptyPhoto, mapPhotoGrids, compositePhotoTile, defaultImageEffects } from '@design-ex/document-model';
import type { RasterData, PixelTile, PixelSelection, ImageEffects, LayerMask, PhotoObject, AdjustmentLayer, RetouchLayer } from '@design-ex/document-model';
import { encodeTilePNG, decodeTilePNG, sha256 as hashBytes } from '@design-ex/file-format';
import { validatePrototype, prunePrototype, screenFrame, containingScreen, duplicatePrototypeLinks } from '@design-ex/document-model';
import type { PrototypeGraph, PrototypeInteraction } from '@design-ex/document-model';
import { applyMatrix, boundsCorners, boundsFromPoints, createDocument, createNode, descendants, effectiveState, identity, invert, localBounds, MAX_GUIDES, multiply, newId, nodeBounds, topLevelSelection, unionBounds, validateDocument, worldMatrix, editableContours, pathPatch, pathKinds, applyCharacterStyle, rebaseTextRuns, reflowLayout, defaultLayoutItem, defaultFrameLayout, layoutBox, isFlowChild, hasDesignSystem, validateComponentMetadata, validateLibrary, emptyDesignSystem, resolveDesignBindings, captureInstanceOverrides, synchronizeComponents, detachMetadata, instanceRoot, componentRoot, overrideGroups, bindingPatch } from '@design-ex/document-model';
import { FILE_LIMITS, validateImageBytes, verifyAsset } from '@design-ex/file-format';
import type { AssetDescriptor, AssetStore, Bounds, DesignDocument, Guide, Matrix, NodeKind, Point, SceneNode, Contour, CharacterStyle, LayoutDirection, LayoutItem, FrameLayout, DesignSystem, DesignVariable, SharedTextStyle, BindingField, ComponentDefinition, OverrideGroup } from '@design-ex/document-model';

export interface TransformSelectionOptions { nodeIds?:string[]; initialTransforms?:Record<string,Matrix> }
export interface PasteDocumentOptions { parentId?:string; offset?:Point; at?:Point }
export interface SelectionFragment { document:DesignDocument; assets:AssetStore }
interface ViewState {pageId:string;selection:string[]}

interface Change<T>{id:string;before?:T;after?:T}
interface HistoryEntry {
  label:string;nodes:Change<SceneNode>[];assets:Change<AssetDescriptor>[];
  before:{name:string;pageIds:string[];designSystem?:DesignSystem;prototype?:PrototypeGraph;colorSettings?:ColorSettings;game?:GameSettings};after:{name:string;pageIds:string[];designSystem?:DesignSystem;prototype?:PrototypeGraph;colorSettings?:ColorSettings;game?:GameSettings};
  beforeView:ViewState;afterView:ViewState;
  fromState:number;toState:number;bytes:number;
}
interface Transaction { label:string;before:DesignDocument;selection:string[];pageId:string;state:number }
function diff<T>(a:Record<string,T>,b:Record<string,T>):Change<T>[] {
  const result:Change<T>[]=[];for(const id of new Set([...Object.keys(a),...Object.keys(b)]))if(a[id]!==b[id])result.push({id,before:a[id],after:b[id]});return result;
}
function freezeNode(n:SceneNode):SceneNode{Object.freeze(n.children);Object.freeze(n.transform);if(n.guides){for(const guide of n.guides)Object.freeze(guide);Object.freeze(n.guides);}if(n.fillGradient){Object.freeze(n.fillGradient.start);Object.freeze(n.fillGradient.end);for(const stop of n.fillGradient.stops)Object.freeze(stop);Object.freeze(n.fillGradient.stops);Object.freeze(n.fillGradient);}if(n.characterStyle)Object.freeze(n.characterStyle);if(n.paragraphFormat)Object.freeze(n.paragraphFormat);if(n.textRuns){for(const run of n.textRuns){Object.freeze(run.style);Object.freeze(run);}Object.freeze(n.textRuns);}if(n.layout){Object.freeze(n.layout.padding);Object.freeze(n.layout);}if(n.layoutItem)Object.freeze(n.layoutItem);if(n.constraints)Object.freeze(n.constraints);if(n.component)Object.freeze(n.component);if(n.componentLink){Object.freeze(n.componentLink.overrides);Object.freeze(n.componentLink);}if(n.bindings)Object.freeze(n.bindings);if(n.raster){Object.freeze(n.raster.tiles);Object.freeze(n.raster);}if(n.mask){Object.freeze(n.mask.data.tiles);Object.freeze(n.mask.data);Object.freeze(n.mask);}if(n.imageEffects){Object.freeze(n.imageEffects.levels);for(const p of n.imageEffects.curve)Object.freeze(p);Object.freeze(n.imageEffects.curve);Object.freeze(n.imageEffects);}if(n.photo)freezePhoto(n.photo);return Object.freeze(n);}
function freezeDocument(d:DesignDocument):DesignDocument{
  for(const n of Object.values(d.nodes))if(!Object.isFrozen(n))freezeNode(n);
  for(const a of Object.values(d.assets))Object.freeze(a);
  if(d.designSystem){for(const v of Object.values(d.designSystem.variables))Object.freeze(v);for(const style of Object.values(d.designSystem.textStyles)){if(style.characterStyle)Object.freeze(style.characterStyle);if(style.paragraphFormat)Object.freeze(style.paragraphFormat);Object.freeze(style);}Object.freeze(d.designSystem.variables);Object.freeze(d.designSystem.textStyles);Object.freeze(d.designSystem);}
  if(d.prototype){for(const edge of d.prototype.interactions)Object.freeze(edge);Object.freeze(d.prototype.interactions);Object.freeze(d.prototype);}
  if(d.colorSettings)freezeColorSettings(d.colorSettings);if(d.game)freezeGameSettings(d.game);
  Object.freeze(d.nodes);Object.freeze(d.assets);Object.freeze(d.pageIds);return Object.freeze(d);
}
function clones<T>(x:T):T{return structuredClone(x);}
function validPatch(n:SceneNode,doc:DesignDocument):void {
  // Validate the changed node in a tiny isolated graph: hot pointer updates stay O(1).
  const p=createNode('page',{id:'validation-page',name:'Validation',children:n.type==='page'?[]:[n.id]});
  validateComponentMetadata(n);const isolated={...detachMetadata(n),parentId:n.type==='page'?null:p.id,children:[]};
  validateDocument({schemaVersion:11,id:'validation-document',name:'Validation',colorSpace:'srgb',pageIds:n.type==='page'?[n.id]:[p.id],nodes:n.type==='page'?{[n.id]:isolated}:{[p.id]:p,[n.id]:isolated},assets:Object.fromEntries(nodeAssetIds(n).map(id=>[id,doc.assets[id]]))});
}
function validPoint(point:Point):void {if(!point||![point.x,point.y].every(Number.isFinite))throw new Error('Invalid point');}
function validMatrix(matrix:Matrix):void {if(!Array.isArray(matrix)||matrix.length!==6||!matrix.every(Number.isFinite))throw new Error('Invalid transform');invert(matrix);}
function equalArray<T>(a:T[],b:T[]):boolean{return a.length===b.length&&a.every((value,index)=>value===b[index]);}
function sameBytes(a:Uint8Array|undefined,b:Uint8Array):boolean{return !!a&&a.length===b.length&&a.every((value,index)=>value===b[index]);}

/** One document authority. Immutable nodes, bounded difference history, and gesture transactions. */
export class Editor {
  private _document:DesignDocument;
  readonly assets:AssetStore=new Map();
  selection:string[]=[];
  pageId:string;
  documentRevision=0;
  private listeners=new Set<()=>void>();
  private undoStack:HistoryEntry[]=[];
  private redoStack:HistoryEntry[]=[];
  private transaction:Transaction|null=null;
  private nextState=1;
  private documentGeneration=0;
  private state=0;
  private savedState=0;
  private usedBytes=0;
  readonly historyBudget:number;
  constructor(document=createDocument(),options:{historyBudgetBytes?:number}={}) {
    validateDocument(document);this._document=freezeDocument(clones(document));this.pageId=document.pageIds[0];this.historyBudget=options.historyBudgetBytes??64*1024*1024;
  }
  get document():DesignDocument{return this._document;}
  get canUndo():boolean{return this.undoStack.length>0&&!this.transaction;}
  get canRedo():boolean{return this.redoStack.length>0&&!this.transaction;}
  get isDirty():boolean{return this.state!==this.savedState||(this.transaction!==null&&this.transaction.before!==this._document);}
  get historyBytes():number{return this.usedBytes;}
  get inTransaction():boolean{return this.transaction!==null;}
  subscribe(callback:()=>void):()=>void{this.listeners.add(callback);return()=>this.listeners.delete(callback);}
  private emit():void{for(const callback of this.listeners)callback();}
  private collectAssets():void{
    const keep=new Set(Object.keys(this._document.assets));if(this.transaction)for(const id of Object.keys(this.transaction.before.assets))keep.add(id);
    for(const entry of [...this.undoStack,...this.redoStack])for(const change of entry.assets)keep.add(change.id);
    for(const id of this.assets.keys())if(!keep.has(id))this.assets.delete(id);
  }
  private pruneDocumentAssets():void {
    if(Object.keys(this._document.assets).length===0)return;
    const referenced=new Set(Object.values(this._document.nodes).flatMap(nodeAssetIds));
    if(Object.keys(this._document.assets).some(id=>!referenced.has(id))){const assets=Object.fromEntries(Object.entries(this._document.assets).filter(([id])=>referenced.has(id)));this.setDocument({...this._document,assets});}
  }
  private setView(pageId:string,ids:string[]):void {
    this.pageId=this._document.pageIds.includes(pageId)?pageId:this._document.pageIds[0];
    this.selection=[...new Set(ids)].filter(id=>{const n=this._document.nodes[id];return n&&n.type!=='page'&&this.rootPage(id)===this.pageId&&effectiveState(this._document,id).visible&&!effectiveState(this._document,id).locked;});
  }
  private setDocument(d:DesignDocument):void{this._document=freezeDocument(d);this.documentRevision++;this.setView(this.pageId,this.selection);}
  private change(label:string,fn:(doc:DesignDocument)=>DesignDocument,after?:()=>void):void {
    const own=!this.transaction;if(own)this.beginTransaction(label);
    try{const before=this._document,raw=fn(before);let result=raw;
      if(raw!==before){
        if(hasDesignSystem(before)||hasDesignSystem(raw)){
          const explicit=captureInstanceOverrides(before,raw),bound=resolveDesignBindings(explicit),laidOut=reflowLayout(before,bound);
          const synced=synchronizeComponents(before,laidOut,newId);
          result=reflowLayout(laidOut,resolveDesignBindings(synced));
        }else result=reflowLayout(before,raw);
        result=pruneGameSettings(prunePrototype(result));
        if(hasDesignSystem(before)||hasDesignSystem(raw))validateDocument(result);
        else if(result.prototype)validatePrototype(result);
        if(result.game)validateGameSettings(result.game,result);
      }
      const changed=result!==before;if(changed)this.setDocument(result);after?.();if(changed||after)this.emit();if(own)this.commitTransaction();}
    catch(e){if(own)this.cancelTransaction();throw e;}
  }
  beginTransaction(label='Edit'):void {
    if(this.transaction)throw new Error('An editor transaction is already active');
    this.transaction={label,before:this._document,selection:[...this.selection],pageId:this.pageId,state:this.state};
  }
  commitTransaction():void {
    const tx=this.transaction;if(!tx)return;this.pruneDocumentAssets();this.transaction=null;
    if(tx.before!==this._document){
      const entry:HistoryEntry={label:tx.label,nodes:diff(tx.before.nodes,this._document.nodes),assets:diff(tx.before.assets,this._document.assets),before:{name:tx.before.name,pageIds:tx.before.pageIds,...(tx.before.designSystem?{designSystem:tx.before.designSystem}:{}),...(tx.before.prototype?{prototype:tx.before.prototype}:{}),...(tx.before.colorSettings?{colorSettings:tx.before.colorSettings}:{}),...(tx.before.game?{game:tx.before.game}:{})},after:{name:this._document.name,pageIds:this._document.pageIds,...(this._document.designSystem?{designSystem:this._document.designSystem}:{}),...(this._document.prototype?{prototype:this._document.prototype}:{}),...(this._document.colorSettings?{colorSettings:this._document.colorSettings}:{}),...(this._document.game?{game:this._document.game}:{})},beforeView:{pageId:tx.pageId,selection:[...tx.selection]},afterView:{pageId:this.pageId,selection:[...this.selection]},fromState:tx.state,toState:this.nextState++,bytes:0};
      // Comparing actual values removes a drag that returns to its starting point.
      entry.nodes=entry.nodes.filter(c=>JSON.stringify(c.before)!==JSON.stringify(c.after));
      entry.assets=entry.assets.filter(c=>JSON.stringify(c.before)!==JSON.stringify(c.after));
      const metaChanged=entry.before.name!==entry.after.name||JSON.stringify(entry.before.pageIds)!==JSON.stringify(entry.after.pageIds)||JSON.stringify(entry.before.designSystem)!==JSON.stringify(entry.after.designSystem)||JSON.stringify(entry.before.prototype)!==JSON.stringify(entry.after.prototype)||JSON.stringify(entry.before.colorSettings)!==JSON.stringify(entry.after.colorSettings)||JSON.stringify(entry.before.game)!==JSON.stringify(entry.after.game);
      if(entry.nodes.length||entry.assets.length||metaChanged){entry.bytes=new TextEncoder().encode(JSON.stringify(entry)).byteLength+entry.assets.filter(c=>c.id.startsWith('tile-')).reduce((sum,c)=>sum+(c.before?.byteLength??0)+(c.after?.byteLength??0),0);this.usedBytes-=this.redoStack.reduce((sum,e)=>sum+e.bytes,0);this.redoStack=[];this.undoStack.push(entry);this.state=entry.toState;this.usedBytes+=entry.bytes;while(this.usedBytes>this.historyBudget&&this.undoStack.length>0){if(this.undoStack.length===1&&entry.assets.some(c=>c.id.startsWith("tile-")))break;this.usedBytes-=this.undoStack.shift()!.bytes;}}
    }
    this.collectAssets();this.emit();
  }
  cancelTransaction():void {
    const tx=this.transaction;if(!tx)return;this.transaction=null;
    if(tx.before!==this._document)this.setDocument(tx.before);this.selection=tx.selection;this.pageId=tx.pageId;this.state=tx.state;this.collectAssets();this.emit();
  }
  private applyHistory(entry:HistoryEntry,direction:'before'|'after'):void {
    const nodes={...this._document.nodes},assets={...this._document.assets};
    for(const c of entry.nodes){const n=c[direction];if(n)nodes[c.id]=n;else delete nodes[c.id];}
    for(const c of entry.assets){const a=c[direction];if(a)assets[c.id]=a;else delete assets[c.id];}
    const restored={...this._document,...entry[direction],nodes,assets};if(!entry[direction].designSystem)delete restored.designSystem;if(!entry[direction].prototype)delete restored.prototype;if(!entry[direction].colorSettings)delete restored.colorSettings;if(!entry[direction].game)delete restored.game;this.setDocument(restored);const view=direction==='before'?entry.beforeView:entry.afterView;this.setView(view.pageId,view.selection);this.state=direction==='before'?entry.fromState:entry.toState;this.emit();
  }
  undo():void{if(this.transaction)this.cancelTransaction();const e=this.undoStack.pop();if(!e)return;this.redoStack.push(e);this.applyHistory(e,'before');}
  redo():void{if(this.transaction)this.cancelTransaction();const e=this.redoStack.pop();if(!e)return;this.undoStack.push(e);this.applyHistory(e,'after');}
  markSaved():void {if(this.transaction)throw new Error('Finish the active operation before marking saved');this.savedState=this.state;this.emit();}
  markUnsaved():void {this.savedState=-1;this.emit();}
  /** Call only after native/browser save completed; avoids clearing dirty state if editing continued. */
  markSavedRevision(revision:number):boolean {if(revision!==this.documentRevision||this.transaction)return false;this.markSaved();return true;}
  select(ids:string[]):void {this.setView(this.pageId,ids);this.emit();}
  setPage(id:string):void {if(!this._document.pageIds.includes(id))throw new Error('Unknown page');if(this.transaction)this.cancelTransaction();this.pageId=id;this.selection=[];this.emit();}
  private assertNodeCapacity(extra:number):void {if(Object.keys(this._document.nodes).length+extra>100000)throw new Error('Document exceeds the current 100,000-node budget');}
  private assertPlacement(parentId:string,id?:string,extraLevels=0):void {
    let depth=0,n=this._document.nodes[parentId];while(n.parentId){depth++;n=this._document.nodes[n.parentId];}
    let childDepth=0;if(id){const stack:[string,number][]=[[id,0]];while(stack.length){const [cur,d]=stack.pop()!;childDepth=Math.max(childDepth,d);for(const child of this._document.nodes[cur].children)stack.push([child,d+1]);}}
    if(depth+1+childDepth+extraLevels>128)throw new Error('Scene graph exceeds supported nesting depth');
  }
  private rootPage(id:string):string|undefined {let n=this._document.nodes[id];while(n?.parentId)n=this._document.nodes[n.parentId];return n?.id;}
  private editableRoots(ids=this.selection):string[] {
    for(const id of ids){const n=this._document.nodes[id];if(!n||n.type==='page'||this.rootPage(id)!==this.pageId)throw new Error('Invalid selection');if(effectiveState(this._document,id).locked)throw new Error('Object is locked');if(!effectiveState(this._document,id).visible)throw new Error('Object is hidden');}
    return topLevelSelection(this._document,ids);
  }
  private inSceneOrder(ids:string[]):string[]{
    const wanted=new Set(ids),ordered:string[]=[];
    const visit=(id:string)=>{if(wanted.has(id))ordered.push(id);for(const child of this._document.nodes[id].children)visit(child);};
    for(const id of this._document.pageIds)visit(id);return ordered;
  }
  private page(id=this.pageId,editable=true):SceneNode {
    const page=this._document.nodes[id];if(page?.type!=='page'||!this._document.pageIds.includes(id))throw new Error('Unknown page');if(editable&&page.locked)throw new Error('Page is locked');return page;
  }
  addPage(name=`Page ${this._document.pageIds.length+1}`):string {
    this.assertNodeCapacity(1);if(this._document.pageIds.length>=10000)throw new Error('Document exceeds the current page budget');const node=createNode('page',{name,width:0,height:0});validPatch(node,this._document);
    this.change('Add page',d=>({...d,pageIds:[...d.pageIds,node.id],nodes:{...d.nodes,[node.id]:node}}),()=>this.setView(node.id,[]));return node.id;
  }
  renamePage(id:string,name:string):void {
    const page=this.page(id),next={...page,name};validPatch(next,this._document);if(name===page.name)return;
    this.change('Rename page',d=>({...d,nodes:{...d.nodes,[id]:next}}));
  }
  duplicatePage(id=this.pageId):string {
    const page=this.page(id),all=descendants(this._document,id);this.assertNodeCapacity(all.length);
    if(this._document.pageIds.length>=10000)throw new Error('Document exceeds the current page budget');
    const mapping=new Map(all.map(old=>[old,newId()])),copyId=mapping.get(id)!,nodes={...this._document.nodes};
    for(const old of all){const source=this._document.nodes[old],copy=clones(source);delete copy.component;copy.id=mapping.get(old)!;copy.parentId=source.parentId?mapping.get(source.parentId)!:null;copy.children=source.children.map(child=>mapping.get(child)!);
      if(old===id){copy.name=`${page.name.slice(0,1019)} copy`;copy.guides=(page.guides??[]).map(guide=>({...guide,id:newId()}));}nodes[copy.id]=copy;}
    const pageIds=[...this._document.pageIds];pageIds.splice(pageIds.indexOf(id)+1,0,copyId);
    const next=duplicatePrototypeLinks({...this._document,pageIds,nodes},mapping);validateDocument(next);
    const selection=this.pageId===id?this.selection.map(selected=>mapping.get(selected)!).filter(Boolean):[];
    this.change('Duplicate page',()=>next,()=>this.setView(copyId,selection));return copyId;
  }
  deletePage(id=this.pageId):void {
    this.page(id);if(this._document.pageIds.length<=1)throw new Error('Cannot delete the final page');
    const pageIds=this._document.pageIds.filter(pageId=>pageId!==id),index=this._document.pageIds.indexOf(id);
    const target=this.pageId===id?pageIds[Math.min(index,pageIds.length-1)]:this.pageId;
    const selection=this.pageId===id?[]:[...this.selection];
    this.change('Delete page',d=>{const nodes={...d.nodes};for(const child of descendants(d,id))delete nodes[child];return {...d,pageIds,nodes};},()=>this.setView(target,selection));
  }
  /** Final page index; an index equal to page count appends. */
  reorderPage(id:string,index:number):void {
    this.page(id);if(!Number.isInteger(index)||index<0||index>this._document.pageIds.length)throw new Error('Invalid page index');
    const pageIds=this._document.pageIds.filter(pageId=>pageId!==id);pageIds.splice(Math.min(index,pageIds.length),0,id);
    if(equalArray(pageIds,this._document.pageIds))return;this.change('Reorder page',d=>({...d,pageIds}));
  }
  private assertGuideCollection(pageId:string,guides:Guide[]=[]):void {
    const ids=new Set<string>();for(const id of this._document.pageIds)for(const guide of id===pageId?guides:this._document.nodes[id].guides??[]){if(ids.has(guide.id))throw new Error('Duplicate guide');ids.add(guide.id);if(ids.size>MAX_GUIDES)throw new Error('Document exceeds guide budget');}
  }
  private changeGuides(label:string,pageId:string,guides:Guide[]):void {
    const page=this.page(pageId),next={...page,guides};validPatch(next,this._document);this.assertGuideCollection(pageId,guides);
    this.change(label,d=>({...d,nodes:{...d.nodes,[pageId]:next}}));
  }
  addGuide(axis:'x'|'y',position:number,pageId=this.pageId):string {
    const page=this.page(pageId),guide:Guide={id:newId(),axis,position};this.changeGuides('Add guide',pageId,[...(page.guides??[]),guide]);return guide.id;
  }
  updateGuide(id:string,position:number,pageId=this.pageId):void {
    const page=this.page(pageId),guides=page.guides??[],guide=guides.find(item=>item.id===id);if(!guide)throw new Error('Unknown guide');if(guide.position===position)return;
    this.changeGuides('Move guide',pageId,guides.map(item=>item.id===id?{...item,position}:item));
  }
  removeGuide(id:string,pageId=this.pageId):void {
    const page=this.page(pageId),guides=page.guides??[];if(!guides.some(guide=>guide.id===id))throw new Error('Unknown guide');this.changeGuides('Remove guide',pageId,guides.filter(guide=>guide.id!==id));
  }
  clearGuides(pageId=this.pageId):void {const page=this.page(pageId);if(page.guides?.length)this.changeGuides('Clear guides',pageId,[]);}
  private changePrototype(graph:PrototypeGraph):void {
    const next:DesignDocument={...this._document,prototype:clones(graph)};
    validatePrototype(next);
    if(!graph.startFrameId&&!graph.interactions.length)delete next.prototype;
    if(JSON.stringify(this._document.prototype)===JSON.stringify(next.prototype))return;
    this.change('Edit prototype',()=>next);
  }
  setPrototypeStart(frameId:string|null):void {
    if(frameId&&(!screenFrame(this._document,frameId)||effectiveState(this._document,frameId).locked))throw new Error('Choose an unlocked top-level frame');
    this.changePrototype({...(frameId?{startFrameId:frameId}:{}),interactions:this._document.prototype?.interactions??[]});
  }
  setPrototypeInteraction(sourceId:string,trigger:PrototypeInteraction['trigger'],settings:Omit<PrototypeInteraction,'id'|'sourceId'|'trigger'>):string {
    if(!containingScreen(this._document,sourceId)||effectiveState(this._document,sourceId).locked)throw new Error('Choose an unlocked layer inside a screen');
    const graph=this._document.prototype??{interactions:[]},existing=graph.interactions.find(e=>e.sourceId===sourceId&&e.trigger===trigger);
    const edge:PrototypeInteraction={...clones(settings),id:existing?.id??newId(),sourceId,trigger};
    this.changePrototype({...graph,interactions:[...graph.interactions.filter(e=>e.id!==edge.id),edge]});return edge.id;
  }
  removePrototypeInteraction(id:string):void {
    const graph=this._document.prototype,edge=graph?.interactions.find(e=>e.id===id);if(!graph||!edge)return;
    if(effectiveState(this._document,edge.sourceId).locked)throw new Error('Object is locked');
    this.changePrototype({...graph,interactions:graph.interactions.filter(e=>e.id!==id)});
  }
  /** Changes future untagged-import policy/provenance; existing sRGB artwork is unchanged. */
  setColorSettings(settings:ColorSettings|undefined):void {
    if(settings!==undefined)validateColorSettings(settings);
    if(JSON.stringify(settings)===JSON.stringify(this._document.colorSettings))return;
    this.change('Color settings',doc=>{const next={...doc};if(settings)next.colorSettings=clones(settings);else delete next.colorSettings;return next;});
  }
  setGameSettings(settings:GameSettings|undefined):void{
    if(settings!==undefined)validateGameSettings(settings,this._document);
    if(JSON.stringify(settings)===JSON.stringify(this._document.game))return;
    this.change('Game assets',doc=>{const next={...doc};if(settings)next.game=clones(settings);else delete next.game;return next;});
  }
  /** Conservative preflight: a reviewed transaction must fit the undo budget.
   * Whole snapshots overestimate the actual node/asset delta; removed raster
   * tile bytes are also charged by the existing history implementation. */
  assertPreparedAutomationBudget(base:DesignDocument,next:DesignDocument):void{
    if(base===next||JSON.stringify(base)===JSON.stringify(next))return;
    const bytes=new TextEncoder().encode(JSON.stringify({before:base,after:next})).byteLength+8192+
      Object.entries(base.assets).filter(([id])=>id.startsWith('tile-')&&!next.assets[id]).reduce((sum,[,asset])=>sum+asset.byteLength,0);
    if(bytes>this.historyBudget)throw Error('Automation would exceed the undo history budget');
  }
  /** Internal automation bridge: publish a previously validated detached
   * command result in one history entry, without intermediate notifications.
   * Untrusted callers are never given this method or arbitrary snapshots. */
  commitPreparedAutomation(base:DesignDocument,revision:number,next:DesignDocument,pageId:string,selection:string[],label:string):void{
    if(this.transaction||this._document!==base||this.documentRevision!==revision||next.id!==base.id)throw Error('Automation review is stale');
    validateDocument(next);
    for(const [id,asset] of Object.entries(next.assets))if(JSON.stringify(asset)!==JSON.stringify(base.assets[id])||!this.assets.has(id))throw Error('Automation cannot introduce image assets');
    if(JSON.stringify(next)===JSON.stringify(base))return;
    this.assertPreparedAutomationBudget(base,next);
    this.beginTransaction(label);
    try{this.setDocument(next);this.setView(pageId,selection);this.commitTransaction();}catch(e){this.cancelTransaction();throw e;}
  }
  renameDocument(name:string):void {if(typeof name!=='string'||name.length>1024)throw new Error('Invalid document name');if(name===this._document.name)return;this.change('Rename document',d=>({...d,name}));}
  create(type:NodeKind,options:Partial<SceneNode>={}):string {
    if(type==='page')return this.addPage(options.name);
    const parentId=options.parentId??this.pageId,parent=this._document.nodes[parentId];
    if(!parent||!['page','frame','group'].includes(parent.type))throw new Error('Invalid parent');if(effectiveState(this._document,parentId).locked)throw new Error('Parent is locked');
    this.assertNodeCapacity(1);this.assertPlacement(parentId);const node=createNode(type,{...clones(options),parentId,children:[],id:newId()});validPatch(node,this._document);
    this.change('Create object',d=>({...d,nodes:{...d.nodes,[parentId]:{...d.nodes[parentId],children:[...d.nodes[parentId].children,node.id]},[node.id]:node}}),()=>this.setView(this.rootPage(node.id)!,[node.id]));return node.id;
  }
  update(id:string,patch:Partial<SceneNode>):void {
    const node=this._document.nodes[id];if(!node)throw new Error('Unknown node');
    for(const key of ['id','type','parentId','children','component','instanceOf','componentLink','bindings','raster','mask','imageEffects','photo'])if(Object.hasOwn(patch,key))throw new Error(`Use structural commands to change ${key}`);
    const selfUnlock=Object.keys(patch).length===1&&patch.locked===false;
    if(effectiveState(this._document,id).locked&&!selfUnlock)throw new Error('Object is locked');
    if(node.parentId&&effectiveState(this._document,node.parentId).locked)throw new Error('Parent is locked');
    const next={...node,...clones(patch)};
    if(node.bindings){
      const bindings={...node.bindings};for(const field of ['fill','stroke','opacity','strokeWidth','cornerRadius'] as const)if(Object.hasOwn(patch,field)||(field==='fill'&&Object.hasOwn(patch,'fillGradient')))delete bindings[field];
      if(['fontFamily','fontSize','characterStyle','paragraphFormat'].some(k=>Object.hasOwn(patch,k)))delete bindings.textStyle;
      if(Object.keys(bindings).length)next.bindings=bindings;else delete next.bindings;
    }
    if(node.layoutItem&&!Object.hasOwn(patch,'layoutItem')){
      const item={...node.layoutItem};
      if(patch.width!==undefined&&patch.width!==node.width)item.width='fixed';
      if(patch.height!==undefined&&patch.height!==node.height)item.height='fixed';
      if(Object.hasOwn(patch,'layout')&&!patch.layout){if(item.width==='hug')item.width='fixed';if(item.height==='hug')item.height='fixed';}
      next.layoutItem=item;
    }
    if(node.type==='text'&&typeof patch.text==='string'&&node.textRuns&&!Object.hasOwn(patch,'textRuns'))next.textRuns=rebaseTextRuns(node.text??'',patch.text,node.textRuns);
    validPatch(next,this._document);
    if(JSON.stringify(node)===JSON.stringify(next))return;
    if(Object.hasOwn(patch,'guides'))this.assertGuideCollection(id,next.guides);
    this.change('Update object',d=>({...d,nodes:{...d.nodes,[id]:next}}));
  }
  /** Wrap adjacent sibling selection in a transparent, hug-sized layout frame. */
  wrapAutoLayout(direction:LayoutDirection='vertical'):string{
    const d=this._document,ids=this.inSceneOrder(this.editableRoots());
    if(!ids.length)throw Error('Select objects to create automatic layout');
    const parentId=d.nodes[ids[0]].parentId!,parent=d.nodes[parentId],first=parent.children.indexOf(ids[0]);
    if(ids.some((id,i)=>d.nodes[id].parentId!==parentId||parent.children[first+i]!==id))throw Error('Select adjacent siblings in one container');
    this.assertNodeCapacity(1);for(const id of ids)this.assertPlacement(parentId,id,1);
    const b=unionBounds(ids.map(id=>layoutBox(d.nodes,id))),layout=defaultFrameLayout(direction);
    const frame=createNode('frame',{name:'Auto layout',parentId,children:ids,width:Math.max(1,b.width+24),height:Math.max(1,b.height+24),transform:[1,0,0,1,b.x-12,b.y-12],fill:'transparent',clip:false,layout,layoutItem:{...defaultLayoutItem(),width:'hug',height:'hug'}});
    validPatch(frame,d);const nodes={...d.nodes,[frame.id]:frame};
    for(const id of ids){const n=nodes[id],item={...defaultLayoutItem(),...n.layoutItem,position:'flow' as const};nodes[id]={...n,parentId:frame.id,transform:multiply([1,0,0,1,12-b.x,12-b.y],n.transform),layoutItem:item};}
    const children=[...parent.children];children.splice(first,ids.length,frame.id);nodes[parentId]={...parent,children};
    this.change('Wrap automatic layout',()=>({...d,nodes}),()=>this.setView(this.pageId,[frame.id]));return frame.id;
  }
  /** Reorder visible flow siblings by insertion position without moving absolute/hidden items. */
  reorderLayoutChild(id:string,index:number):void{
    const d=this._document,n=d.nodes[id];if(!n||!isFlowChild(d.nodes,id)||!n.visible||!this.editableRoots([id]).includes(id))throw Error('Select a managed layout child');
    const parent=d.nodes[n.parentId!],flow=parent.children.filter(x=>d.nodes[x].visible&&isFlowChild(d.nodes,x)),others=flow.filter(x=>x!==id);
    if(!Number.isInteger(index)||index<0||index>others.length)throw Error('Invalid layout insertion index');
    others.splice(index,0,id);let i=0;const flowSet=new Set(flow),children=parent.children.map(x=>flowSet.has(x)?others[i++]:x);
    if(equalArray(children,parent.children))return;
    this.change('Reorder automatic layout',doc=>({...doc,nodes:{...doc.nodes,[parent.id]:{...parent,children}}}));
  }
  /** Main components are ordinary editable frames. Adjacent siblings can be
   * wrapped without changing their local/world geometry or paint order. */
  createComponent():string{
    const d=this._document,ids=this.inSceneOrder(this.editableRoots());
    if(!ids.length)throw Error('Select a frame or adjacent layers');
    for(const id of ids)if(instanceRoot(d.nodes,id)||componentRoot(d.nodes,id)||descendants(d,id).some(k=>d.nodes[k].component||d.nodes[k].instanceOf))throw Error('Nested components or instances are unsupported');
    const parentId=d.nodes[ids[0]].parentId!,parent=d.nodes[parentId],first=parent.children.indexOf(ids[0]);
    if(ids.some((id,i)=>d.nodes[id].parentId!==parentId||parent.children[first+i]!==id))throw Error('Select adjacent siblings in one container');
    if(ids.length===1&&d.nodes[ids[0]].type==='frame'){
      const id=ids[0],node={...d.nodes[id],component:{}};this.change('Create main component',doc=>({...doc,nodes:{...doc.nodes,[id]:node}}));return id;
    }
    this.assertNodeCapacity(1);for(const id of ids)this.assertPlacement(parentId,id,1);
    const b=unionBounds(ids.map(id=>layoutBox(d.nodes,id))),frame=createNode('frame',{name:'Component',parentId,children:ids,width:Math.max(1,b.width),height:Math.max(1,b.height),transform:[1,0,0,1,b.x,b.y],fill:'transparent',clip:false,component:{}});
    validPatch(frame,d);const nodes={...d.nodes,[frame.id]:frame};for(const id of ids)nodes[id]={...nodes[id],parentId:frame.id,transform:multiply([1,0,0,1,-b.x,-b.y],nodes[id].transform)};
    const children=[...parent.children];children.splice(first,ids.length,frame.id);nodes[parentId]={...parent,children};
    this.change('Create main component',()=>({...d,nodes}),()=>this.setView(this.pageId,[frame.id]));return frame.id;
  }
  setComponentVariant(id:string,variantSet:string,variantName:string):void{
    const d=this._document,n=d.nodes[id];if(!n?.component||!this.editableRoots([id]).includes(id))throw Error('Select a main component');
    const component:ComponentDefinition=variantSet.trim()||variantName.trim()?{variantSet:variantSet.trim(),variantName:variantName.trim()}:{};
    const next={...n,component};validateComponentMetadata(next);
    this.change('Set component variant',doc=>({...doc,nodes:{...doc.nodes,[id]:next}}));
  }
  createInstance(masterId:string,options:{parentId?:string;at?:Point}={}):string{
    const d=this._document,source=d.nodes[masterId],parentId=options.parentId??this.pageId,parent=d.nodes[parentId];
    if(!source?.component)throw Error('Select a main component');
    if(!parent||!['page','frame','group'].includes(parent.type)||effectiveState(d,parentId).locked||!effectiveState(d,parentId).visible||componentRoot(d.nodes,parentId)||instanceRoot(d.nodes,parentId))throw Error('Instances require an ordinary editable container');
    const ids=descendants(d,masterId);this.assertNodeCapacity(ids.length);this.assertPlacement(parentId,masterId);
    if(options.at)validPoint(options.at);
    const b=nodeBounds(d,masterId),x=options.at?options.at.x-b.x-b.width/2:20,y=options.at?options.at.y-b.y-b.height/2:20;
    const id=newId(),transform=multiply(invert(worldMatrix(d,parentId)),multiply([1,0,0,1,x,y],worldMatrix(d,masterId)));
    const node={...detachMetadata(clones(source),true),id,parentId,children:[],transform,visible:true,locked:false,instanceOf:masterId,componentLink:{sourceId:masterId,overrides:[]}};
    this.change('Insert component instance',doc=>({...doc,nodes:{...doc.nodes,[parentId]:{...parent,children:[...parent.children,id]},[id]:node}}),()=>this.setView(this.rootPage(id)!,[id]));return id;
  }
  switchInstanceVariant(id:string,masterId:string):void{
    const d=this._document,n=d.nodes[id],old=d.nodes[n?.instanceOf??''],target=d.nodes[masterId];
    if(!n?.instanceOf||!this.editableRoots([id]).includes(id)||!old?.component?.variantSet||target?.component?.variantSet!==old.component.variantSet)throw Error('Select a variant from the same component set');
    if(n.instanceOf===masterId)return;
    const next={...n,instanceOf:masterId,componentLink:{sourceId:masterId,overrides:[...n.componentLink!.overrides]}};
    this.change('Switch component variant',doc=>({...doc,nodes:{...doc.nodes,[id]:next}}));
  }
  resetInstanceOverrides(id:string,group?:OverrideGroup):void{
    const d=this._document,n=d.nodes[id];if(!n?.componentLink||!this.editableRoots([id]).includes(id))throw Error('Select an instance layer');
    if(group&&!overrideGroups.includes(group))throw Error('Unknown override group');
    const ids=group?[id]:n.instanceOf?descendants(d,id):[id],nodes={...d.nodes};let changed=false;
    for(const key of ids){const c=nodes[key],link=c.componentLink;if(!link?.overrides.length)continue;
      const overrides=group?link.overrides.filter(g=>g!==group):[];if(overrides.length!==link.overrides.length){nodes[key]={...c,componentLink:{...link,overrides}};changed=true;}}
    if(changed)this.change('Reset instance overrides',()=>({...d,nodes}));
  }
  detachInstance(id:string):void{
    const d=this._document,root=instanceRoot(d.nodes,id);if(!root||!this.editableRoots([root.id]).includes(root.id))throw Error('Select an editable instance');
    const nodes={...d.nodes};for(const key of descendants(d,root.id))nodes[key]=detachMetadata(nodes[key],true);
    this.change('Detach instance',()=>({...d,nodes}),()=>this.setView(this.pageId,[root.id]));
  }
  removeMainComponent(id:string):void{
    const d=this._document,n=d.nodes[id];if(!n?.component||!this.editableRoots([id]).includes(id))throw Error('Select a main component');
    const next={...n};delete next.component;this.change('Remove main component',doc=>({...doc,nodes:{...doc.nodes,[id]:next}}));
  }
  private changeLibrary(label:string,fn:(library:DesignSystem)=>DesignSystem):void{
    const d=this._document,library=fn(clones(d.designSystem??emptyDesignSystem()));validateLibrary(library);
    this.change(label,doc=>({...doc,designSystem:library}));
  }
  createVariable(name:string,kind:'color'|'number',value:string|number):string{
    const id=newId(),variable={id,name:name.trim(),kind,value} as DesignVariable;
    this.changeLibrary('Create design variable',lib=>({...lib,variables:{...lib.variables,[id]:variable}}));return id;
  }
  updateVariable(id:string,patch:{name?:string;value?:string|number}):void{
    this.changeLibrary('Update design variable',lib=>{const old=lib.variables[id];if(!old)throw Error('Unknown variable');return {...lib,variables:{...lib.variables,[id]:{...old,...patch} as DesignVariable}};});
  }
  createTextStyle(name:string,nodeId:string):string{
    const n=this._document.nodes[nodeId];if(n?.type!=='text')throw Error('Select a text layer');
    const id=newId(),characterStyle={...n.characterStyle};delete characterStyle.color;
    const style:SharedTextStyle={id,name:name.trim(),fontFamily:n.fontFamily??'Noto Sans',fontSize:n.fontSize??24,characterStyle,paragraphFormat:n.paragraphFormat??{}};
    this.changeLibrary('Create text style',lib=>({...lib,textStyles:{...lib.textStyles,[id]:style}}));return id;
  }
  updateTextStyle(id:string,patch:Partial<Omit<SharedTextStyle,'id'>>):void{
    this.changeLibrary('Update text style',lib=>{const old=lib.textStyles[id];if(!old)throw Error('Unknown text style');return {...lib,textStyles:{...lib.textStyles,[id]:{...old,...clones(patch),id}}};});
  }
  removeLibraryEntry(id:string,kind:'variable'|'textStyle'):void{
    this.changeLibrary('Remove library entry',lib=>{if(kind==='variable'){if(!lib.variables[id])throw Error('Unknown variable');delete lib.variables[id];}else{if(!lib.textStyles[id])throw Error('Unknown text style');delete lib.textStyles[id];}return lib;});
  }
  bindStyle(id:string,field:BindingField,entryId:string|null):void{
    const d=this._document,n=d.nodes[id];if(!n||!this.editableRoots([id]).includes(id))throw Error('Select an editable layer');
    const bindings={...n.bindings};if(entryId){bindingPatch(n,field,entryId,d.designSystem??emptyDesignSystem());bindings[field]=entryId;}else delete bindings[field];
    const next={...n};if(Object.keys(bindings).length)next.bindings=bindings;else delete next.bindings;
    if(JSON.stringify(next)===JSON.stringify(n))return;
    this.change('Change style binding',doc=>({...doc,nodes:{...doc.nodes,[id]:next}}));
  }
  styleText(id:string,start:number,end:number,style:CharacterStyle):void {
    const n=this._document.nodes[id];if(!n||n.type!=='text')throw Error('Select a text layer');
    if(start===end){this.update(id,{characterStyle:{...n.characterStyle,...style}});return;}
    this.update(id,{textRuns:applyCharacterStyle(n.text??'',n.textRuns??[],start,end,style)});
  }
  /** Convert one editable primitive without changing its layer identity or paint. */
  convertToPath(id:string):void {
    const n=this._document.nodes[id];if(!n||!this.editableRoots([id]).includes(id)||!pathKinds.has(n.type))throw Error('Select an editable vector shape');
    if(n.type==='path')return;
    const next={...n,...pathPatch(editableContours(n),n.transform),type:'path' as const};delete next.cornerRadius;if(next.bindings?.cornerRadius){next.bindings={...next.bindings};delete next.bindings.cornerRadius;if(!Object.keys(next.bindings).length)delete next.bindings;}validPatch(next,this._document);
    this.change('Convert to path',d=>({...d,nodes:{...d.nodes,[id]:next}}));
  }
  editPath(id:string,contours:Contour[],basis?:Matrix):void {
    const n=this._document.nodes[id];if(!n||n.type!=='path'||!this.editableRoots([id]).includes(id))throw Error('Select an editable path');
    this.update(id,pathPatch(contours,basis??n.transform));
  }
  /** Replaces adjacent siblings atomically; bottom is the minuend, top supplies paint. */
  replaceVectorSelection(contours:Contour[],name:string):string {
    const d=this._document,ids=this.inSceneOrder(this.editableRoots());
    if(ids.length<2||ids.some(id=>!pathKinds.has(d.nodes[id].type)))throw Error('Select at least two vector shapes');
    if(ids.some(id=>{const contours=editableContours(d.nodes[id]);return !contours.length||contours.some(c=>!c.closed||c.anchors.length<2);}))throw Error('Boolean operations require closed paths');
    const parentId=d.nodes[ids[0]].parentId!,parent=d.nodes[parentId];
    if(ids.some(id=>d.nodes[id].parentId!==parentId))throw Error('Boolean shapes must share a parent');
    const first=parent.children.indexOf(ids[0]);if(ids.some((id,i)=>parent.children[first+i]!==id))throw Error('Select adjacent layers for boolean operations');
    if(!contours.length||contours.some(c=>!c.closed||c.anchors.length<2))throw Error('Boolean result is empty or invalid');
    const top=d.nodes[ids.at(-1)!],node=createNode('path',{...pathPatch(contours),parentId,name,fill:top.fill,fillGradient:top.fillGradient?clones(top.fillGradient):undefined,stroke:top.stroke,strokeWidth:top.strokeWidth,opacity:top.opacity,blendMode:top.blendMode});
    validPatch(node,d);const nodes={...d.nodes};for(const id of ids)delete nodes[id];const children=[...parent.children];children.splice(first,ids.length,node.id);nodes[parentId]={...parent,children};nodes[node.id]=node;
    this.change('Boolean operation',()=>({...d,nodes}),()=>this.setView(this.pageId,[node.id]));return node.id;
  }
  private updateTransforms(label:string,transforms:Map<string,Matrix>):void {
    const changed:Record<string,SceneNode>={};
    for(const [id,transform] of transforms){const node=this._document.nodes[id];if(equalArray(node.transform,transform))continue;const next={...node,transform};validPatch(next,this._document);changed[id]=next;}
    if(!Object.keys(changed).length)return;
    this.change(label,d=>({...d,nodes:{...d.nodes,...changed}}));
  }
  /** Apply a world-space affine delta. Gesture snapshots are original local matrices. */
  transformSelection(matrix:Matrix,options:TransformSelectionOptions={}):void {
    validMatrix(matrix);const ids=this.editableRoots(options.nodeIds??this.selection),transforms=new Map<string,Matrix>();
    const unchanged=equalArray(matrix,identity());
    for(const id of ids){const node=this._document.nodes[id];let initial=node.transform;
      if(options.initialTransforms){if(!Object.hasOwn(options.initialTransforms,id))throw new Error('Missing initial transform');initial=options.initialTransforms[id];validMatrix(initial);}
      const parent=worldMatrix(this._document,node.parentId!);
      transforms.set(id,unchanged?[...initial]:multiply(invert(parent),multiply(matrix,multiply(parent,initial))));
    }
    this.updateTransforms('Transform selection',transforms);
  }
  private translatedTransform(id:string,x:number,y:number):Matrix {
    const n=this._document.nodes[id];if(x===0&&y===0)return n.transform;
    return multiply(invert(worldMatrix(this._document,n.parentId!)),multiply([1,0,0,1,x,y],worldMatrix(this._document,id)));
  }
  alignSelection(direction:'left'|'center'|'right'|'top'|'middle'|'bottom'):void {
    if(!['left','center','right','top','middle','bottom'].includes(direction))throw new Error('Invalid alignment');
    const ids=this.editableRoots();if(!ids.length)return;
    const bounds=ids.map(id=>nodeBounds(this._document,id));let target:Bounds;
    if(ids.length===1){const parent=this._document.nodes[this._document.nodes[ids[0]].parentId!];if(parent.type!=='frame')return;target=nodeBounds(this._document,parent.id);}else target=unionBounds(bounds);
    const transforms=new Map<string,Matrix>();
    ids.forEach((id,index)=>{const b=bounds[index];let x=0,y=0;
      if(direction==='left')x=target.x-b.x;else if(direction==='center')x=target.x+target.width/2-b.x-b.width/2;else if(direction==='right')x=target.x+target.width-b.x-b.width;
      else if(direction==='top')y=target.y-b.y;else if(direction==='middle')y=target.y+target.height/2-b.y-b.height/2;else y=target.y+target.height-b.y-b.height;
      transforms.set(id,this.translatedTransform(id,x,y));
    });this.updateTransforms('Align selection',transforms);
  }
  /** Equal edge gaps in world coordinates, with the first and last objects anchored. */
  distributeSelection(direction:'horizontal'|'vertical'):void {
    if(!['horizontal','vertical'].includes(direction))throw new Error('Invalid distribution');const ids=this.editableRoots();if(ids.length<3)return;
    const position=direction==='horizontal'?'x':'y',size=direction==='horizontal'?'width':'height';
    const items=ids.map(id=>({id,bounds:nodeBounds(this._document,id)})).sort((a,b)=>a.bounds[position]-b.bounds[position]);
    const first=items[0].bounds,last=items[items.length-1].bounds;
    const gap=(last[position]+last[size]-first[position]-items.reduce((sum,item)=>sum+item.bounds[size],0))/(items.length-1);
    let cursor=first[position]+first[size]+gap;const transforms=new Map<string,Matrix>();
    for(const item of items.slice(1,-1)){const offset=cursor-item.bounds[position];transforms.set(item.id,this.translatedTransform(item.id,direction==='horizontal'?offset:0,direction==='vertical'?offset:0));cursor+=item.bounds[size]+gap;}
    this.updateTransforms('Distribute selection',transforms);
  }
  flipSelection(direction:'horizontal'|'vertical'):void {
    if(!['horizontal','vertical'].includes(direction))throw new Error('Invalid flip');const ids=this.editableRoots();if(!ids.length)return;
    const bounds=unionBounds(ids.map(id=>nodeBounds(this._document,id)));
    this.transformSelection(direction==='horizontal'?[-1,0,0,1,2*bounds.x+bounds.width,0]:[1,0,0,-1,0,2*bounds.y+bounds.height],{nodeIds:ids});
  }
  reorderSelection(direction:'front'|'back'|'forward'|'backward'):void {
    if(!['front','back','forward','backward'].includes(direction))throw new Error('Invalid layer order');const ids=this.editableRoots(),chosen=new Set(ids),changed:Record<string,SceneNode>={};
    for(const parentId of new Set(ids.map(id=>this._document.nodes[id].parentId!))){const parent=this._document.nodes[parentId];let children=[...parent.children];
      if(direction==='front')children=[...children.filter(id=>!chosen.has(id)),...children.filter(id=>chosen.has(id))];
      else if(direction==='back')children=[...children.filter(id=>chosen.has(id)),...children.filter(id=>!chosen.has(id))];
      else if(direction==='forward'){for(let i=children.length-2;i>=0;i--)if(chosen.has(children[i])&&!chosen.has(children[i+1]))[children[i],children[i+1]]=[children[i+1],children[i]];}
      else for(let i=1;i<children.length;i++)if(chosen.has(children[i])&&!chosen.has(children[i-1]))[children[i],children[i-1]]=[children[i-1],children[i]];
      if(!equalArray(children,parent.children))changed[parentId]={...parent,children};
    }
    if(Object.keys(changed).length)this.change('Reorder selection',d=>({...d,nodes:{...d.nodes,...changed}}));
  }
  /** Index is a slot in the original destination children; selected siblings are removed first. */
  moveSelectionToParent(parentId:string,index?:number):void {
    const ids=this.editableRoots();if(!ids.length)return;const parent=this._document.nodes[parentId],chosen=new Set(ids);
    if(!parent||!['page','frame','group'].includes(parent.type))throw new Error('Invalid parent');const state=effectiveState(this._document,parentId);if(state.locked)throw new Error('Parent is locked');if(!state.visible)throw new Error('Parent is hidden');
    if(index!==undefined&&(!Number.isInteger(index)||index<0||index>parent.children.length))throw new Error('Invalid layer index');
    let ancestor:SceneNode|undefined=parent;while(ancestor){if(chosen.has(ancestor.id))throw new Error('Cannot create a cycle');ancestor=ancestor.parentId?this._document.nodes[ancestor.parentId]:undefined;}
    const ordered=this.inSceneOrder(ids),nodes={...this._document.nodes},parentInverse=invert(worldMatrix(this._document,parentId));
    for(const id of ids){this.assertPlacement(parentId,id);const n=this._document.nodes[id],transform=n.parentId===parentId?n.transform:multiply(parentInverse,worldMatrix(this._document,id));const next={...n,parentId,transform};validPatch(next,this._document);nodes[id]=next;
      const previous=nodes[n.parentId!];nodes[previous.id]={...previous,children:previous.children.filter(child=>child!==id)};
    }
    const children=parent.children.filter(id=>!chosen.has(id));const slot=index===undefined?children.length:index-parent.children.slice(0,index).filter(id=>chosen.has(id)).length;children.splice(slot,0,...ordered);nodes[parentId]={...nodes[parentId],children};
    if(ids.every(id=>this._document.nodes[id].parentId===parentId)&&equalArray(children,parent.children))return;
    this.change('Move selection to parent',d=>({...d,nodes}),()=>this.setView(this.rootPage(parentId)!,ids));
  }
  deleteSelection():void {
    const ids=topLevelSelection(this._document,this.selection).filter(id=>!effectiveState(this._document,id).locked&&this._document.nodes[id].type!=='page');if(!ids.length)return;
    this.change('Delete objects',d=>{const nodes={...d.nodes};for(const id of ids){const n=nodes[id];if(n.parentId)nodes[n.parentId]={...nodes[n.parentId],children:nodes[n.parentId].children.filter(c=>c!==id)};for(const child of descendants(d,id))delete nodes[child];}return {...d,nodes};},()=>this.setView(this.pageId,[]));
  }
  duplicateSelection(offset:Point={x:20,y:20}):string[]{
    validPoint(offset);const selected=this.editableRoots(),created:string[]=[];if(!selected.length)return created;this.assertNodeCapacity(selected.reduce((sum,id)=>sum+descendants(this._document,id).length,0));
    this.change('Duplicate objects',d=>{const nodes={...d.nodes},allMappings=new Map<string,string>();for(const id of selected){const original=d.nodes[id],ids=descendants(d,id),mapping=new Map(ids.map(old=>[old,newId()]));for(const [old,copy] of mapping)allMappings.set(old,copy);
      for(const oldId of ids){const source=d.nodes[oldId],copy=clones(source);delete copy.component;copy.id=mapping.get(oldId)!;copy.parentId=mapping.get(source.parentId!)??source.parentId;copy.children=source.children.map(child=>mapping.get(child)!);if(oldId===id){copy.name=`${copy.name.slice(0,1019)} copy`;const parentWorld=worldMatrix(d,original.parentId!);copy.transform=multiply(invert(parentWorld),multiply([1,0,0,1,offset.x,offset.y],worldMatrix(d,id)));validPatch(copy,d);}nodes[copy.id]=copy;}
      const copyId=mapping.get(id)!;created.push(copyId);const parent=nodes[original.parentId!],children=[...parent.children];children.splice(children.indexOf(id)+1,0,copyId);nodes[parent.id]={...parent,children};
    }return duplicatePrototypeLinks({...d,nodes},allMappings);},()=>this.setView(this.pageId,created));return created;
  }
  groupSelection():string|null {
    const ids=topLevelSelection(this._document,this.selection).filter(id=>!effectiveState(this._document,id).locked);if(ids.length<2)return null;
    const parentId=this._document.nodes[ids[0]].parentId;if(!parentId||ids.some(id=>this._document.nodes[id].parentId!==parentId))return null;
    const parent=this._document.nodes[parentId],ordered=parent.children.filter(id=>ids.includes(id));
    const positions=ordered.map(id=>parent.children.indexOf(id));if(positions[positions.length-1]-positions[0]+1!==positions.length)throw new Error('Group adjacent layers to preserve stacking order');
    const b=boundsFromPoints(ordered.flatMap(id=>{const n=this._document.nodes[id];return boundsCorners(localBounds(this._document,id)).map(p=>applyMatrix(n.transform,p));}));
    this.assertNodeCapacity(1);for(const id of ordered)this.assertPlacement(parentId,id,1);const group=createNode('group',{name:'Group',parentId,children:ordered,width:b.width,height:b.height,transform:[1,0,0,1,b.x,b.y]});validPatch(group,this._document);
    this.change('Group objects',d=>{const nodes={...d.nodes,[group.id]:group};for(const id of ordered)nodes[id]={...nodes[id],parentId:group.id,transform:multiply([1,0,0,1,-b.x,-b.y],nodes[id].transform)};
      const first=parent.children.indexOf(ordered[0]),children=parent.children.filter(id=>!ordered.includes(id));children.splice(first,0,group.id);nodes[parentId]={...parent,children};return {...d,nodes};},()=>this.setView(this.pageId,[group.id]));return group.id;
  }
  ungroupSelection():string[]{
    const ids=topLevelSelection(this._document,this.selection).filter(id=>this._document.nodes[id].type==='group'&&!effectiveState(this._document,id).locked),selected:string[]=[];if(!ids.length)return selected;
    // Removing isolation is safe only when all backdrop-dependent blending is
    // still enclosed by a descendant's own compositing surface.
    const usesOuterBackdrop=(id:string):boolean=>{const n=this._document.nodes[id];if(n.blendMode!=='normal')return true;if(n.isolation==='isolate'||n.opacity!==1)return false;return n.children.some(usesOuterBackdrop);};
    for(const id of ids){const g=this._document.nodes[id];if(g.opacity!==1||g.blendMode!=='normal'||g.clip)throw new Error('Ungrouping a group with opacity, blending or clipping would change appearance');if(g.isolation==='isolate'&&g.children.some(usesOuterBackdrop))throw new Error('Ungrouping this isolated group would change descendant blending');}
    this.change('Ungroup objects',d=>{const nodes={...d.nodes};for(const id of ids){const g=nodes[id],parent=nodes[g.parentId!],children=[...parent.children],i=children.indexOf(id);children.splice(i,1,...g.children);nodes[parent.id]={...parent,children};for(const child of g.children){nodes[child]={...nodes[child],parentId:parent.id,transform:multiply(g.transform,nodes[child].transform)};selected.push(child);}delete nodes[id];}return {...d,nodes};},()=>this.setView(this.pageId,selected));return selected;
  }
  reorder(id:string,direction:'up'|'down'):void {
    const n=this._document.nodes[id];if(!n?.parentId||effectiveState(this._document,id).locked)return;const p=this._document.nodes[n.parentId],children=[...p.children],i=children.indexOf(id),j=i+(direction==='up'?1:-1);if(j<0||j>=children.length)return;[children[i],children[j]]=[children[j],children[i]];
    this.change('Reorder object',d=>({...d,nodes:{...d.nodes,[p.id]:{...p,children}}}));
  }
  /** Reparent without changing world appearance. Prevents cycles, cross-page selection, and locked moves. */
  reparent(id:string,parentId:string):void {
    const n=this._document.nodes[id],parent=this._document.nodes[parentId];if(!n||!n.parentId||!parent||!['page','group','frame'].includes(parent.type))throw new Error('Invalid reparent');if(descendants(this._document,id).includes(parentId))throw new Error('Cannot create a cycle');if(effectiveState(this._document,id).locked||effectiveState(this._document,parentId).locked)throw new Error('Object is locked');
    this.assertPlacement(parentId,id);const transform=multiply(invert(worldMatrix(this._document,parentId)),worldMatrix(this._document,id));validPatch({...n,parentId,transform},this._document);
    this.change('Move object',d=>{const nodes={...d.nodes},old=nodes[n.parentId!];nodes[old.id]={...old,children:old.children.filter(c=>c!==id)};nodes[parentId]={...nodes[parentId],children:[...nodes[parentId].children,id]};nodes[id]={...n,parentId,transform};return {...d,nodes};});
  }
  /** A self-contained fragment. Transport-page guides/styles are deliberately excluded. */
  exportSelection():SelectionFragment|null {
    const ids=this.inSceneOrder(this.editableRoots());if(!ids.length)return null;
    const document=createDocument(this._document.name),page=document.nodes[document.pageIds[0]],assets:AssetStore=new Map();
    page.children=[...ids];const roots=new Set(ids),used=new Set<string>();
    for(const root of ids)for(const id of descendants(this._document,root)){
      const node=detachMetadata(clones(this._document.nodes[id]));if(roots.has(id)){node.parentId=page.id;node.transform=worldMatrix(this._document,id);}document.nodes[id]=node;for(const assetId of nodeAssetIds(node))used.add(assetId);
    }
    for(const id of used){const descriptor=this._document.assets[id],bytes=this.assets.get(id);if(!descriptor||!bytes)throw new Error('Missing image bytes');document.assets[id]=clones(descriptor);assets.set(id,bytes.slice());}
    validateDocument(document);return {document,assets};
  }
  /** Paste validated original resources atomically; `at` centers the fragment, then adds an explicit offset. */
  async pasteDocument(fragment:DesignDocument,assets:AssetStore,options:PasteDocumentOptions={}):Promise<string[]> {
    validateDocument(fragment);if(fragment.pageIds.length!==1)throw new Error('Clipboard fragment must contain one page');
    if(!(assets instanceof Map))throw new Error('Invalid clipboard assets');
    const parentId=options.parentId??this.pageId,parent=this._document.nodes[parentId];
    if(!parent||!['page','frame','group'].includes(parent.type))throw new Error('Invalid paste parent');const parentState=effectiveState(this._document,parentId);if(parentState.locked)throw new Error('Parent is locked');if(!parentState.visible)throw new Error('Parent is hidden');
    if(options.at)validPoint(options.at);if(options.offset)validPoint(options.offset);
    const source=clones(fragment),sourcePage=source.nodes[source.pageIds[0]],rootIds=sourcePage.children;
    if(!rootIds.length)return [];
    const pageAtStart=this.pageId,generation=this.documentGeneration,revision=this.documentRevision,initialTransaction=this.transaction;
    const targetDocument=this._document.id,targetPage=this.rootPage(parentId)!,at=options.at?{...options.at}:undefined,offset=options.offset?{...options.offset}:at?{x:0,y:0}:{x:20,y:20};
    const sourceIds=Object.keys(source.nodes).filter(id=>id!==sourcePage.id);this.assertNodeCapacity(sourceIds.length);
    const used=new Set(sourceIds.flatMap(id=>nodeAssetIds(source.nodes[id]))),copies:AssetStore=new Map();let sourceBytes=0;
    if(Object.keys(source.assets).some(id=>!used.has(id)))throw new Error('Clipboard contains unused image assets');
    for(const id of used){const bytes=assets.get(id);if(!(bytes instanceof Uint8Array))throw new Error('Missing image bytes');sourceBytes+=bytes.byteLength;if(sourceBytes>FILE_LIMITS.totalBytes)throw new Error('Clipboard assets exceed memory budget');copies.set(id,bytes.slice());}
    for(const [id,bytes] of copies)await verifyAsset(source.assets[id],bytes);
    for(const id of new Set(sourceIds.flatMap(id=>nodeTileAssetIds(source.nodes[id])))){const a=source.assets[id];decodeTilePNG(copies.get(id)!,a.width,a.height);}
    if(this.documentGeneration!==generation||this._document.id!==targetDocument||this.pageId!==pageAtStart)throw new Error('Document changed during paste');
    if(this.transaction!==initialTransaction||this.documentRevision!==revision)throw new Error('Edit changed during paste');

    const assetIds=new Map<string,string>(),writes:AssetStore=new Map(),descriptors={...this._document.assets};
    const tileAssets=new Set(sourceIds.flatMap(id=>nodeTileAssetIds(source.nodes[id])));
    const signature=(asset:AssetDescriptor)=>`${asset.mime}:${asset.sha256}:${asset.width}:${asset.height}:${asset.byteLength}`;
    const bySignature=new Map(Object.values(descriptors).map(asset=>[signature(asset),asset.id]));
    for(const [sourceId,bytes] of copies){const original=source.assets[sourceId],key=signature(original),existing=bySignature.get(key);
      if(existing&&sameBytes(writes.get(existing)??this.assets.get(existing),bytes)){assetIds.set(sourceId,existing);continue;}
      let id=(tileAssets.has(sourceId)?'tile-':'img-')+original.sha256;
      if(descriptors[id]||((writes.has(id)||this.assets.has(id))&&!sameBytes(writes.get(id)??this.assets.get(id),bytes)))id=`asset-${newId()}`;
      descriptors[id]={...original,id};if(!sameBytes(this.assets.get(id),bytes))writes.set(id,bytes);assetIds.set(sourceId,id);bySignature.set(key,id);
    }
    const memory=[...this.assets.values()].reduce((sum,bytes)=>sum+bytes.byteLength,0)+[...writes.values()].reduce((sum,bytes)=>sum+bytes.byteLength,0);
    if(memory>FILE_LIMITS.totalBytes)throw new Error('Pasted images exceed 512 MiB memory budget');
    const mapping=new Map(sourceIds.map(id=>[id,newId()])),roots=new Set(rootIds),nodes={...this._document.nodes},bounds=unionBounds(rootIds.map(id=>nodeBounds(source,id)));
    const x=(at?at.x-bounds.x-bounds.width/2:0)+offset.x,y=(at?at.y-bounds.y-bounds.height/2:0)+offset.y;
    const translation:Matrix=[1,0,0,1,x,y],parentInverse=invert(worldMatrix(this._document,parentId));
    for(const id of sourceIds){const node=detachMetadata(clones(source.nodes[id]));node.id=mapping.get(id)!;node.children=node.children.map(child=>mapping.get(child)!);node.parentId=roots.has(id)?parentId:mapping.get(node.parentId!)!;
      if(roots.has(id))node.transform=multiply(parentInverse,multiply(translation,worldMatrix(source,id)));if(node.assetId)node.assetId=assetIds.get(node.assetId)!;if(node.raster)node.raster={...node.raster,tiles:Object.fromEntries(Object.entries(node.raster.tiles).map(([key,id])=>[key,assetIds.get(id)!]))};if(node.mask)node.mask={...node.mask,data:{...node.mask.data,tiles:Object.fromEntries(Object.entries(node.mask.data.tiles).map(([key,id])=>[key,assetIds.get(id)!]))}};if(node.photo)node.photo=mapPhotoGrids(node.photo,r=>({...r,tiles:Object.fromEntries(Object.entries(r.tiles).map(([key,id])=>[key,assetIds.get(id)!]))}));nodes[node.id]=node;
    }
    const created=rootIds.map(id=>mapping.get(id)!);nodes[parentId]={...parent,children:[...parent.children,...created]};
    const next={...this._document,nodes,assets:descriptors};validateDocument(next);
    const own=!this.transaction;if(own)this.beginTransaction('Paste objects');
    try{for(const [id,bytes] of writes)this.assets.set(id,bytes);this.change('Paste objects',()=>next,()=>this.setView(targetPage,created));if(own)this.commitTransaction();return created;}
    catch(error){if(own)this.cancelTransaction();else this.collectAssets();throw error;}
  }
  replaceDocument(document:DesignDocument,assets:AssetStore=new Map()):void {
    validateDocument(document);for(const id of Object.keys(document.assets))if(!assets.has(id))throw new Error('Missing image bytes');for(const id of new Set(Object.values(document.nodes).flatMap(n=>nodeTileAssetIds(n)))){const a=document.assets[id];decodeTilePNG(assets.get(id)!,a.width,a.height);}
    this.documentGeneration++;this.transaction=null;this.undoStack=[];this.redoStack=[];this.usedBytes=0;this.assets.clear();for(const [id,data]of assets)this.assets.set(id,data.slice());this.selection=[];this.setDocument(clones(document));this.pageId=document.pageIds[0];this.state=this.nextState++;this.savedState=this.state;this.emit();
  }
  async importImage(bytes:Uint8Array,name:string,mime:'image/png'|'image/jpeg',width:number,height:number):Promise<string>{
    const targetDocument=this._document.id,targetPage=this.pageId,generation=this.documentGeneration,initialTransaction=this.transaction,revision=this.documentRevision;
    const source=bytes.slice();const intrinsic=validateImageBytes(source,mime);if(intrinsic.width!==width||intrinsic.height!==height)throw new Error('Image dimension metadata mismatch');
    const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',source.buffer))).map(b=>b.toString(16).padStart(2,'0')).join('');
    if(this.documentGeneration!==generation||this._document.id!==targetDocument||!this._document.pageIds.includes(targetPage))throw new Error('Document changed during image import');
    if(this.transaction!==initialTransaction||this.documentRevision!==revision)throw new Error('Edit changed during image import');
    const assetId=`img-${sha256}`,descriptor:AssetDescriptor={id:assetId,name,mime,width,height,byteLength:source.length,sha256};
    const had=!!this._document.assets[assetId];if(!had&&[...this.assets.values()].reduce((sum,v)=>sum+v.byteLength,source.length)>512*1024*1024)throw new Error('Imported images exceed 512 MiB memory budget');
    const own=!initialTransaction;if(own)this.beginTransaction('Import image');
    try{
      if(!had){this.assets.set(assetId,source);this.change('Register image',d=>({...d,assets:{...d.assets,[assetId]:descriptor}}));}
      const max=720,scale=Math.min(1,max/Math.max(width,height));const id=this.create('image',{name,assetId,parentId:targetPage,width:width*scale,height:height*scale,transform:[1,0,0,1,80,80],fill:'transparent'});if(own)this.commitTransaction();return id;
    }catch(e){if(own)this.cancelTransaction();throw e;}
  }
  /** Independent sparse pixel layer, stored in the existing scene and history. */
  createRasterLayer(width:number,height:number,options:{name?:string;parentId?:string;at?:Point}={}):string {
    const raster=createRasterData(width,height),at=options.at??{x:80,y:80};validPoint(at);
    return this.create('raster',{name:options.name??'Pixel layer',parentId:options.parentId??this.pageId,width,height,fill:'transparent',raster,transform:[1,0,0,1,at.x,at.y]});
  }
  private editableRaster(id:string):SceneNode{
    const node=this._document.nodes[id];if(!node||node.type!=='raster'||!node.raster||this.rootPage(id)!==this.pageId||effectiveState(this._document,id).locked||!effectiveState(this._document,id).visible)throw Error('Select an unlocked editable pixel layer');
    return node;
  }
  private photoReader(snapshot=this._document.assets){
    // A small bounded LRU for repeated sampling across brush dabs.
    const cache=new Map<string,PixelTile>();
    return (grid:RasterData,key:string):PixelTile|undefined=>{
      const assetId=grid.tiles[key];if(!assetId)return;
      const old=cache.get(assetId);if(old){cache.delete(assetId);cache.set(assetId,old);return old;}
      const a=snapshot[assetId],bytes=this.assets.get(assetId);if(!a||!bytes)throw Error('Missing raster tile');
      const tile=decodeTilePNG(bytes,a.width,a.height);if(cache.size>=32)cache.delete(cache.keys().next().value!);cache.set(assetId,tile);return tile;
    };
  }
  rasterDraft(id:string,target:'pixels'|'mask'|'retouch'='pixels',retouchId?:string):RasterDraft{
    const n=this.editableRaster(id),layer=n.photo?.retouches.find(r=>r.id===retouchId);
    const base=target==='mask'?n.mask?.data:target==='retouch'?layer?.data:n.raster!;
    if(!base||target==='retouch'&&!layer?.visible)throw Error('Select a visible repair layer or create a mask first');
    const read=this.photoReader(),own=(key:string)=>read(base,key);
    return new RasterDraft(base,own,target==='retouch'?key=>compositePhotoTile(n,key,read):own);
  }
  private changePhoto(id:string,label:string,mutate:(p:PhotoObject)=>PhotoObject):void{
    const n=this.editableRaster(id),photo=mutate(clones(n.photo??emptyPhoto()));
    validatePhotoObject(photo,n.raster!,this._document.assets);
    if(JSON.stringify(photo)===JSON.stringify(n.photo))return;
    const next={...n,photo:photo as PhotoObject|undefined};if(!photo.adjustments.length&&!photo.retouches.length&&!photo.embeddedSource)delete next.photo;
    this.change(label,d=>({...d,nodes:{...d.nodes,[id]:next}}));
  }
  addAdjustmentLayer(id:string,name='Adjustment'):string{
    const layerId=newId();
    this.changePhoto(id,'Add adjustment layer',p=>({...p,adjustments:[...p.adjustments,{id:layerId,name,visible:true,opacity:1,effects:defaultImageEffects()}]}));return layerId;
  }
  addRetouchLayer(id:string,name='Retouch'):string{
    const n=this.editableRaster(id),layerId=newId();
    this.changePhoto(id,'Add repair layer',p=>({...p,retouches:[...p.retouches,{id:layerId,name,visible:true,opacity:1,data:createRasterData(n.raster!.pixelWidth,n.raster!.pixelHeight)}]}));return layerId;
  }
  updatePhotoLayer(id:string,layerId:string,patch:Partial<Pick<AdjustmentLayer,'name'|'visible'|'opacity'|'effects'>>):void{
    if(Object.keys(patch).some(k=>!['name','visible','opacity','effects'].includes(k)))throw Error('Invalid photo layer update');
    this.changePhoto(id,'Update photo layer',p=>{
      const a=p.adjustments.findIndex(l=>l.id===layerId),r=p.retouches.findIndex(l=>l.id===layerId);
      if(a>=0)p.adjustments[a]={...p.adjustments[a],...clones(patch)};
      else if(r>=0&&!Object.hasOwn(patch,'effects'))p.retouches[r]={...p.retouches[r],...clones(patch)};
      else throw Error('Unknown or incompatible photo layer');return p;
    });
  }
  reorderPhotoLayer(id:string,layerId:string,direction:-1|1):void{
    if(direction!==-1&&direction!==1)throw Error('Invalid layer movement');
    this.changePhoto(id,'Reorder photo layer',p=>{
      const layers:(AdjustmentLayer|RetouchLayer)[]=p.adjustments.some(l=>l.id===layerId)?p.adjustments:p.retouches;
      const i=layers.findIndex(l=>l.id===layerId),j=i+direction;if(i<0)throw Error('Unknown photo layer');
      if(j>=0&&j<layers.length)[layers[i],layers[j]]=[layers[j],layers[i]];return p;
    });
  }
  removePhotoLayer(id:string,layerId:string):void{
    this.changePhoto(id,'Remove photo layer',p=>{
      if(![...p.adjustments,...p.retouches].some(l=>l.id===layerId))throw Error('Unknown photo layer');
      return {...p,adjustments:p.adjustments.filter(l=>l.id!==layerId),retouches:p.retouches.filter(l=>l.id!==layerId)};
    });
  }
  embedPhotoSource(id:string):void{
    const n=this.editableRaster(id);
    if(n.photo?.embeddedSource)return;
    this.changePhoto(id,'Embed editable source',p=>({...p,embeddedSource:clones(n.raster!)}));
  }
  restorePhotoSource(id:string):void{
    const n=this.editableRaster(id),source=n.photo?.embeddedSource;
    if(!source)throw Error('No embedded source');
    if(JSON.stringify(source)===JSON.stringify(n.raster))return;
    this.change('Restore embedded source',d=>({...d,nodes:{...d.nodes,[id]:{...n,raster:clones(source)}}}));
  }
  releasePhotoSource(id:string):void{
    const n=this.editableRaster(id);if(!n.photo?.embeddedSource)return;
    this.changePhoto(id,'Release embedded source',p=>{delete p.embeddedSource;return p;});
  }
  async replacePhotoSource(id:string,base:RasterData,tiles:Iterable<[string,PixelTile]>|AsyncIterable<[string,PixelTile]>,revision:number):Promise<void>{
    const n=this.editableRaster(id),before=this._document;
    if(!n.photo?.embeddedSource||revision!==this.documentRevision||this.transaction||base.pixelWidth!==n.raster!.pixelWidth||base.pixelHeight!==n.raster!.pixelHeight||Object.keys(base.tiles).length)throw Error('Invalid embedded source replacement');
    const result=await this.encodeRasterTiles(base,tiles);
    if(before!==this._document||revision!==this.documentRevision||this.transaction||this.rootPage(id)!==this.pageId)throw Error('Document changed during source replacement');
    const node={...n,raster:result.raster,photo:{...n.photo,embeddedSource:clones(result.raster)}};
    const next={...before,nodes:{...before.nodes,[id]:node},assets:{...before.assets,...result.descriptors}};
    validateDocument(next);this.checkRasterBudget(next,result.writes);this.beginTransaction('Replace embedded source');
    try{for(const [key,bytes] of result.writes)this.assets.set(key,bytes);this.change('Replace source',()=>next);this.commitTransaction();}catch(error){this.cancelTransaction();throw error;}
  }
  async commitRetouchDraft(id:string,layerId:string,draft:RasterDraft,revision:number):Promise<void>{
    const n=this.editableRaster(id),before=this._document,layer=n.photo?.retouches.find(r=>r.id===layerId);
    if(!layer?.visible||draft.base!==layer.data||revision!==this.documentRevision||this.transaction)throw Error('Repair layer changed during edit');
    const result=await this.encodeRasterDraft(draft);
    if(before!==this._document||revision!==this.documentRevision||this.transaction||this.rootPage(id)!==this.pageId)throw Error('Document changed during repair');
    if(JSON.stringify(result.raster)===JSON.stringify(layer.data))return;
    const photo={...n.photo!,retouches:n.photo!.retouches.map(r=>r.id===layerId?{...r,data:result.raster}:r)};
    const next={...before,nodes:{...before.nodes,[id]:{...n,photo}},assets:{...before.assets,...result.descriptors}};
    validateDocument(next);this.checkRasterBudget(next,result.writes);this.beginTransaction('Paint repair layer');
    try{for(const [key,bytes] of result.writes)this.assets.set(key,bytes);this.change('Paint repair layer',()=>next);this.commitTransaction();}catch(error){this.cancelTransaction();throw error;}
  }
  /** Non-destructive layer effects are one undoable property change. */
  setImageEffects(id:string,effects:ImageEffects|null):void{
    const n=this.editableRaster(id),next={...n};if(effects){validateImageEffects(effects);next.imageEffects=clones(effects);}else delete next.imageEffects;
    if(JSON.stringify(n)===JSON.stringify(next))return;
    validPatch(next,this._document);this.change('Image adjustments',d=>({...d,nodes:{...d.nodes,[id]:next}}));
  }
  createLayerMask(id:string,inverted=false):void{
    const n=this.editableRaster(id);if(n.mask)throw Error('Layer already has a mask');
    const mask:LayerMask={enabled:true,inverted,density:1,data:createRasterData(n.raster!.pixelWidth,n.raster!.pixelHeight)};
    this.change('Create layer mask',d=>({...d,nodes:{...d.nodes,[id]:{...n,mask}}}));
  }
  updateLayerMask(id:string,patch:Partial<Pick<LayerMask,'enabled'|'inverted'|'density'>>):void{
    const n=this.editableRaster(id);if(!n.mask)throw Error('Layer has no mask');
    if(Object.keys(patch).some(k=>!['enabled','inverted','density'].includes(k)))throw Error('Invalid mask change');
    const mask={...n.mask,...clones(patch)};validateLayerMask(mask,n.raster!,this._document.assets);
    if(JSON.stringify(n.mask)===JSON.stringify(mask))return;
    this.change('Update layer mask',d=>({...d,nodes:{...d.nodes,[id]:{...n,mask}}}));
  }
  removeLayerMask(id:string):void{
    const n=this.editableRaster(id);if(!n.mask)return;const next={...n};delete next.mask;
    this.change('Remove layer mask',d=>({...d,nodes:{...d.nodes,[id]:next}}));
  }
  async commitMaskDraft(id:string,draft:RasterDraft,revision:number):Promise<void>{
    const n=this.editableRaster(id),before=this._document;
    if(!n.mask||draft.base!==n.mask.data||revision!==this.documentRevision||this.transaction)throw Error('Mask changed during edit');
    const result=await this.encodeRasterDraft(draft);
    if(before!==this._document||revision!==this.documentRevision||this.transaction||this.rootPage(id)!==this.pageId)throw Error('Document changed during mask edit');
    if(JSON.stringify(result.raster)===JSON.stringify(n.mask.data))return;
    const mask={...n.mask,data:result.raster},next={...before,nodes:{...before.nodes,[id]:{...n,mask}},assets:{...before.assets,...result.descriptors}};
    validateDocument(next);this.checkRasterBudget(next,result.writes);this.beginTransaction('Paint layer mask');
    try{for(const [key,bytes] of result.writes)this.assets.set(key,bytes);this.change('Paint layer mask',()=>next);this.commitTransaction();}
    catch(e){this.cancelTransaction();throw e;}
  }
  /** A new mask may reveal the selection, or hide it. Creation is atomic. */
  async maskFromSelection(id:string,selection:PixelSelection,reveal:boolean,revision:number):Promise<void>{
    const n=this.editableRaster(id),before=this._document;if(revision!==this.documentRevision||this.transaction)throw Error('Document changed during mask edit');
    const draft=new RasterDraft(createRasterData(n.raster!.pixelWidth,n.raster!.pixelHeight));draft.fillSelection(selection);const result=await this.encodeRasterDraft(draft);
    if(before!==this._document||revision!==this.documentRevision||this.transaction||this.rootPage(id)!==this.pageId)throw Error('Document changed during mask edit');
    const mask:LayerMask={enabled:true,inverted:reveal,density:1,data:result.raster},next={...before,nodes:{...before.nodes,[id]:{...n,mask}},assets:{...before.assets,...result.descriptors}};
    validateDocument(next);this.checkRasterBudget(next,result.writes);this.beginTransaction('Mask from selection');
    try{for(const [key,bytes] of result.writes)this.assets.set(key,bytes);this.change('Mask from selection',()=>next);this.commitTransaction();}
    catch(e){this.cancelTransaction();throw e;}
  }
  private async encodeRasterDraft(draft:RasterDraft){return this.encodeRasterTiles(draft.base,draft.changed);}
  private async encodeRasterTiles(base:RasterData,tiles:Iterable<[string,PixelTile]>|AsyncIterable<[string,PixelTile]>):Promise<{raster:RasterData;descriptors:Record<string,AssetDescriptor>;writes:AssetStore}>{
    const raster:RasterData={...base,tiles:{...base.tiles}},descriptors:Record<string,AssetDescriptor>={},writes:AssetStore=new Map();let writeBytes=0;
    const seen=new Set<string>();
    for await(const [key,tile] of tiles){
      const d=tileDimensions(base,key);if(seen.has(key)||!/^\d+,\d+$/.test(key)||d.width<=0||d.height<=0||tile.width!==d.width||tile.height!==d.height||tile.data.length!==d.width*d.height*4)throw Error('Invalid pixel tile');seen.add(key);
      if(alphaEmpty(tile)){delete raster.tiles[key];continue;}
      const bytes=encodeTilePNG(tile),sha256=await hashBytes(bytes),id='tile-'+sha256;
      const a={id,name:'Pixel tile',mime:'image/png' as const,width:tile.width,height:tile.height,byteLength:bytes.length,sha256};
      raster.tiles[key]=id;descriptors[id]=a;
      const prior=this.assets.get(id);if(prior&&!sameBytes(prior,bytes))throw Error('Raster tile checksum collision');if(!prior&&!writes.has(id)){writeBytes+=bytes.length;if(writeBytes>FILE_LIMITS.archiveBytes-32*1024*1024)throw Error('Pixel conversion exceeds archive budget');writes.set(id,bytes);}
    }
    return {raster,descriptors,writes};
  }
  private checkRasterBudget(next:DesignDocument,writes:AssetStore):void{
    const used=new Set(Object.values(next.nodes).flatMap(nodeAssetIds));
    const currentBytes=[...used].reduce((sum,id)=>sum+(next.assets[id]?.byteLength??0),0);
    if(used.size>10000||currentBytes>FILE_LIMITS.archiveBytes-32*1024*1024)throw Error('Pixel document exceeds the editable archive budget');
    const retained=[...this.assets.values()].reduce((sum,bytes)=>sum+bytes.length,0)+[...writes.values()].reduce((sum,bytes)=>sum+bytes.length,0);
    if(retained>FILE_LIMITS.totalBytes)throw Error('Pixel assets and undo history exceed the document memory budget');
  }
  /** Encode only touched tiles, then atomically publish a new immutable revision.
   * The caller must supply the revision captured before its pointer gesture. */
  async commitRasterDraft(id:string,draft:RasterDraft,revision:number,options:{kind?:'paint'|'copy'|'crop';offset?:Point;name?:string}={}):Promise<string>{
    const n=this.editableRaster(id),before=this._document,kind=options.kind??'paint';
    if(revision!==this.documentRevision||this.transaction)throw Error('Document changed during pixel edit');
    if(kind==='paint'&&draft.base!==n.raster)throw Error('Pixel draft belongs to another layer revision');
    if(kind==='copy'&&(n.componentLink||instanceRoot(before.nodes,id)))throw Error('Detach the instance before copying pixels to a layer');
    if(kind==='crop'&&(isFlowChild(before.nodes,id)||n.componentLink||componentRoot(before.nodes,id)))throw Error('Crop an independent, non-flow pixel layer');
    const result=await this.encodeRasterDraft(draft);
    let croppedMask:LayerMask|undefined,croppedPhoto:PhotoObject|undefined;
    if(kind==='crop'&&n.photo){
      const p=options.offset??{x:0,y:0};
      if(!Number.isInteger(p.x)||!Number.isInteger(p.y)||p.x<0||p.y<0||p.x+result.raster.pixelWidth>n.raster!.pixelWidth||p.y+result.raster.pixelHeight>n.raster!.pixelHeight)throw Error('Invalid source crop');
      const read=this.photoReader(before.assets),region={kind:'rectangle' as const,x:p.x,y:p.y,width:result.raster.pixelWidth,height:result.raster.pixelHeight};
      const crop=async(grid:RasterData)=>{
        const data=await this.encodeRasterDraft(new RasterDraft(grid,key=>read(grid,key)).copySelection(region,true));
        Object.assign(result.descriptors,data.descriptors);for(const [key,bytes] of data.writes)result.writes.set(key,bytes);return data.raster;
      };
      const retouches:RetouchLayer[]=[];for(const r of n.photo.retouches)retouches.push({...r,data:await crop(r.data)});
      croppedPhoto={...n.photo,retouches,...(n.photo.embeddedSource?{embeddedSource:await crop(n.photo.embeddedSource)}:{})};
    }
    if(kind==='crop'&&n.mask){
      const p=options.offset??{x:0,y:0};
      if(!Number.isInteger(p.x)||!Number.isInteger(p.y)||p.x<0||p.y<0||p.x+result.raster.pixelWidth>n.raster!.pixelWidth||p.y+result.raster.pixelHeight>n.raster!.pixelHeight)throw Error('Invalid mask crop');
      const m=await this.encodeRasterDraft(this.rasterDraft(id,'mask').copySelection({kind:'rectangle',x:p.x,y:p.y,width:result.raster.pixelWidth,height:result.raster.pixelHeight},true));
      croppedMask={...n.mask,data:m.raster};Object.assign(result.descriptors,m.descriptors);for(const [key,bytes] of m.writes)result.writes.set(key,bytes);
    }
    if(before!==this._document||revision!==this.documentRevision||this.transaction||this.rootPage(id)!==this.pageId)throw Error('Document changed during pixel edit');
    const descriptors={...before.assets,...result.descriptors},nodes={...before.nodes};let selected=id;
    if(kind==='copy'){
      this.assertNodeCapacity(1);const parent=nodes[n.parentId!],copy=createNode('raster',{...detachMetadata(clones(n)),id:newId(),name:options.name??(n.name.slice(0,1018)+' copy'),raster:result.raster});delete copy.photo;selected=copy.id;
      const children=[...parent.children];children.splice(children.indexOf(id)+1,0,selected);nodes[parent.id]={...parent,children};nodes[selected]=copy;
    }else{
      const updated={...n,raster:result.raster};
      if(kind==='crop'){
        if(croppedMask)updated.mask=croppedMask;if(croppedPhoto)updated.photo=croppedPhoto;
        const offset=options.offset??{x:0,y:0};validPoint(offset);
        const sx=n.width/n.raster!.pixelWidth,sy=n.height/n.raster!.pixelHeight;
        updated.transform=multiply(n.transform,[1,0,0,1,offset.x*sx,offset.y*sy]);updated.width=result.raster.pixelWidth*sx;updated.height=result.raster.pixelHeight*sy;
      }
      if(JSON.stringify(updated)===JSON.stringify(n))return id;
      nodes[id]=updated;
    }
    const next={...before,nodes,assets:descriptors};validateDocument(next);this.checkRasterBudget(next,result.writes);
    this.beginTransaction(kind==='copy'?'Copy pixels':kind==='crop'?'Crop pixels':'Edit pixels');
    try{for(const [key,bytes] of result.writes)this.assets.set(key,bytes);this.change('Edit pixel tiles',()=>next,()=>this.setView(this.pageId,[selected]));this.commitTransaction();return selected;}
    catch(error){this.cancelTransaction();throw error;}
  }
  /** Self-contained clipboard fragment of the selected pixel region. Never
   * mutates the live document, and retains the source region's world position. */
  async exportRasterSelection(id:string,selection:PixelSelection,revision:number):Promise<SelectionFragment>{
    const n=this.editableRaster(id),before=this._document;if(revision!==this.documentRevision||this.transaction)throw Error('Document changed during pixel copy');
    const bounds=selectionBounds(selection,n.raster!),draft=this.rasterDraft(id).copySelection(selection,true),encoded=await this.encodeRasterDraft(draft);
    let mask:LayerMask|undefined;
    if(n.mask){
      const m=await this.encodeRasterDraft(this.rasterDraft(id,'mask').copySelection({kind:'rectangle',...bounds},true));
      mask={...n.mask,data:m.raster};Object.assign(encoded.descriptors,m.descriptors);for(const [key,bytes] of m.writes)encoded.writes.set(key,bytes);
    }
    if(before!==this._document||revision!==this.documentRevision||this.transaction)throw Error('Document changed during pixel copy');
    const document=createDocument(before.name),page=document.nodes[document.pageIds[0]],sx=n.width/n.raster!.pixelWidth,sy=n.height/n.raster!.pixelHeight;
    const node=createNode('raster',{name:n.name,parentId:page.id,fill:'transparent',width:bounds.width*sx,height:bounds.height*sy,transform:multiply(worldMatrix(before,id),[1,0,0,1,bounds.x*sx,bounds.y*sy]),raster:encoded.raster,...(n.imageEffects?{imageEffects:clones(n.imageEffects)}:{}),...(mask?{mask}:{})});
    page.children=[node.id];document.nodes[node.id]=node;document.assets=encoded.descriptors;
    const assets:AssetStore=new Map();for(const id of nodeTileAssetIds(node)){const bytes=encoded.writes.get(id)??this.assets.get(id);if(!bytes)throw Error('Missing clipboard tile');assets.set(id,bytes.slice());}
    validateDocument(document);return {document,assets};
  }
  /** Convert vector artwork directly to editable tiles in one undo step.
   * The renderer supplies screen-independent PNG regions without a full image allocation. */
  async replaceSelectionWithEditableRaster(base:RasterData,tiles:AsyncIterable<[string,PixelTile]>|Iterable<[string,PixelTile]>,bounds:Bounds,name='Pixel layer'):Promise<string>{
    const selection=this.rasterSelection(),before=this._document,rev=this.documentRevision,selected=[...this.selection],pageId=this.pageId;
    if(this.transaction||Object.keys(base.tiles).length||!Number.isFinite(bounds.x)||!Number.isFinite(bounds.y)||bounds.width<=0||bounds.height<=0)throw Error('Invalid rasterization');
    this.assertNodeCapacity(1);
    const encoded=await this.encodeRasterTiles(base,tiles);
    if(this.documentRevision!==rev||this._document!==before||this.transaction||this.pageId!==pageId||!equalArray(this.selection,selected))throw Error('Document changed during rasterization');
    const parent=before.nodes[selection.parentId],node=createNode('raster',{name,parentId:parent.id,width:bounds.width,height:bounds.height,fill:'transparent',raster:encoded.raster,transform:multiply(invert(worldMatrix(before,parent.id)),[1,0,0,1,bounds.x,bounds.y])});
    const nodes={...before.nodes,[node.id]:node},children=parent.children.filter(id=>!selection.ids.includes(id));children.splice(selection.index,0,node.id);nodes[parent.id]={...parent,children};
    for(const root of selection.ids)for(const id of descendants(before,root))delete nodes[id];
    const next=prunePrototype({...before,nodes,assets:{...before.assets,...encoded.descriptors}});validateDocument(next);this.checkRasterBudget(next,encoded.writes);
    this.beginTransaction('Rasterize selection');
    try{for(const [id,bytes] of encoded.writes)this.assets.set(id,bytes);this.change('Rasterize selection',()=>next,()=>this.setView(this.pageId,[node.id]));this.commitTransaction();return node.id;}
    catch(e){this.cancelTransaction();throw e;}
  }
  /** Convert a legacy image-backed layer without flattening its scene transform. */
  async convertRasterLayer(id:string,base:RasterData,tiles:Iterable<[string,PixelTile]>|AsyncIterable<[string,PixelTile]>,revision:number):Promise<void>{
    const n=this._document.nodes[id],before=this._document;
    if(!n||!['image','raster'].includes(n.type)||!n.assetId||n.raster||this.rootPage(id)!==this.pageId||effectiveState(before,id).locked||!effectiveState(before,id).visible||n.componentLink||componentRoot(before.nodes,id))throw Error('Select an independent image or legacy raster layer');
    const source=before.assets[n.assetId];
    if(revision!==this.documentRevision||this.transaction||source.width!==base.pixelWidth||source.height!==base.pixelHeight||Object.keys(base.tiles).length)throw Error('Invalid raster conversion');
    const result=await this.encodeRasterTiles(base,tiles);
    if(before!==this._document||revision!==this.documentRevision||this.transaction||this.rootPage(id)!==this.pageId)throw Error('Document changed during pixel conversion');
    const node:SceneNode={...n,type:'raster',raster:result.raster};delete node.assetId;
    const next={...before,nodes:{...before.nodes,[id]:node},assets:{...before.assets,...result.descriptors}};validateDocument(next);this.checkRasterBudget(next,result.writes);
    this.beginTransaction('Convert to pixels');
    try{for(const [key,bytes] of result.writes)this.assets.set(key,bytes);this.change('Convert to pixels',()=>next);this.commitTransaction();}catch(error){this.cancelTransaction();throw error;}
  }
  private rasterSelection():{ids:string[];parentId:string;index:number}{
    const ids=topLevelSelection(this._document,this.selection);if(!ids.length)throw new Error('Select an object to rasterize');
    const parentId=this._document.nodes[ids[0]].parentId;
    if(!parentId||this._document.nodes[parentId].type!=='page'||ids.some(id=>this._document.nodes[id].parentId!==parentId))throw new Error('M0 rasterization supports adjacent objects directly on a page. Select their complete frame or group.');
    const parent=this._document.nodes[parentId];if(parent.opacity!==1||parent.blendMode!=='normal'||parent.locked||!parent.visible)throw new Error('Page compositing must be normal for rasterization');
    const ordered=parent.children.filter(id=>ids.includes(id)),positions=ordered.map(id=>parent.children.indexOf(id));
    if(positions[positions.length-1]-positions[0]+1!==positions.length)throw new Error('Rasterize adjacent layers to preserve stacking order');
    for(const id of ordered)for(const child of descendants(this._document,id)){const node=this._document.nodes[child];if(node.blendMode!=='normal')throw new Error('Rasterization of non-normal blending is deferred to preserve appearance');}
    return {ids:ordered,parentId,index:positions[0]};
  }
  get canRasterizeSelection():boolean{try{this.rasterSelection();return true;}catch{return false;}}
  /** Replace a rendered page-level selection in one undo step, preserving its exact stacking slot. */
  async replaceSelectionWithRaster(png:Uint8Array,width:number,height:number,bounds:Bounds,name='Raster layer'):Promise<string>{
    const selection=this.rasterSelection();
    if(this.transaction)throw new Error('Finish the active edit before rasterizing');
    if(![bounds.x,bounds.y,bounds.width,bounds.height].every(Number.isFinite)||bounds.width<=0||bounds.height<=0)throw new Error('Invalid raster bounds');
    this.beginTransaction('Rasterize selection');const ownedTransaction=this.transaction;
    try{
      const id=await this.importRaster(png,name,width,height);
      const transform=multiply(invert(worldMatrix(this._document,selection.parentId)),[1,0,0,1,bounds.x,bounds.y]);
      this.update(id,{transform,width:bounds.width,height:bounds.height});this.select(selection.ids);this.deleteSelection();
      this.change('Restore layer order',d=>{const p=d.nodes[selection.parentId],children=p.children.filter(child=>child!==id);children.splice(selection.index,0,id);return {...d,nodes:{...d.nodes,[p.id]:{...p,children}}};});
      this.select([id]);this.commitTransaction();return id;
    }catch(e){if(this.transaction===ownedTransaction)this.cancelTransaction();throw e;}
  }
  /** The raster layer is a lossless image-backed prototype; professional tile painting is a later milestone. */
  async importRaster(bytes:Uint8Array,name:string,width:number,height:number):Promise<string>{
    const targetDocument=this._document.id,targetPage=this.pageId,generation=this.documentGeneration,initialTransaction=this.transaction,revision=this.documentRevision,source=bytes.slice();const intrinsic=validateImageBytes(source,'image/png');if(intrinsic.width!==width||intrinsic.height!==height)throw new Error('Image dimension metadata mismatch');
    const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',source.buffer))).map(b=>b.toString(16).padStart(2,'0')).join('');const assetId=`img-${sha256}`;
    if(this.documentGeneration!==generation||this._document.id!==targetDocument||!this._document.pageIds.includes(targetPage))throw new Error('Document changed during raster import');if(this.transaction!==initialTransaction||this.documentRevision!==revision)throw new Error('Edit changed during raster import');
    if(!this.assets.has(assetId)&&[...this.assets.values()].reduce((sum,v)=>sum+v.byteLength,source.length)>512*1024*1024)throw new Error('Imported images exceed 512 MiB memory budget');
    const own=!initialTransaction;if(own)this.beginTransaction('Import raster');
    try{this.assets.set(assetId,source);this.change('Register raster',d=>({...d,assets:{...d.assets,[assetId]:{id:assetId,name,mime:'image/png',width,height,byteLength:source.length,sha256}}}));const id=this.create('raster',{name,assetId,parentId:targetPage,width,height,fill:'transparent'});if(own)this.commitTransaction();return id;}catch(e){if(own)this.cancelTransaction();throw e;}
  }
}
