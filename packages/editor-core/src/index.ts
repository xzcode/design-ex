import { applyMatrix, boundsCorners, boundsFromPoints, createDocument, createNode, descendants, effectiveState, identity, invert, multiply, newId, topLevelSelection, validateDocument, worldMatrix } from '@design-ex/document-model';
import { validateImageBytes } from '@design-ex/file-format';
import type { AssetDescriptor, AssetStore, Bounds, DesignDocument, Matrix, NodeKind, SceneNode } from '@design-ex/document-model';

interface Change<T>{id:string;before?:T;after?:T}
interface HistoryEntry {
  label:string;nodes:Change<SceneNode>[];assets:Change<AssetDescriptor>[];
  before:{name:string;pageIds:string[]};after:{name:string;pageIds:string[]};
  fromState:number;toState:number;bytes:number;
}
interface Transaction { label:string;before:DesignDocument;selection:string[];pageId:string;state:number }
function diff<T>(a:Record<string,T>,b:Record<string,T>):Change<T>[] {
  const result:Change<T>[]=[];for(const id of new Set([...Object.keys(a),...Object.keys(b)]))if(a[id]!==b[id])result.push({id,before:a[id],after:b[id]});return result;
}
function freezeNode(n:SceneNode):SceneNode{Object.freeze(n.children);Object.freeze(n.transform);return Object.freeze(n);}
function freezeDocument(d:DesignDocument):DesignDocument{
  for(const n of Object.values(d.nodes))if(!Object.isFrozen(n))freezeNode(n);
  for(const a of Object.values(d.assets))Object.freeze(a);
  Object.freeze(d.nodes);Object.freeze(d.assets);Object.freeze(d.pageIds);return Object.freeze(d);
}
function clones<T>(x:T):T{return structuredClone(x);}
function validPatch(n:SceneNode,doc:DesignDocument):void {
  // Validate the changed node in a tiny isolated graph: hot pointer updates stay O(1).
  const p=createNode('page',{id:'validation-page',name:'Validation',children:n.type==='page'?[]:[n.id]});
  const isolated={...n,parentId:n.type==='page'?null:p.id,children:[]};
  validateDocument({schemaVersion:1,id:'validation-document',name:'Validation',colorSpace:'srgb',pageIds:n.type==='page'?[n.id]:[p.id],nodes:n.type==='page'?{[n.id]:isolated}:{[p.id]:p,[n.id]:isolated},assets:n.assetId?{[n.assetId]:doc.assets[n.assetId]}:{}});
}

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
    const referenced=new Set(Object.values(this._document.nodes).flatMap(n=>n.assetId?[n.assetId]:[]));
    if(Object.keys(this._document.assets).some(id=>!referenced.has(id))){const assets=Object.fromEntries(Object.entries(this._document.assets).filter(([id])=>referenced.has(id)));this.setDocument({...this._document,assets});}
  }
  private setDocument(d:DesignDocument):void{this._document=freezeDocument(d);this.documentRevision++;if(!d.pageIds.includes(this.pageId))this.pageId=d.pageIds[0];this.selection=this.selection.filter(id=>!!d.nodes[id]&&id!==this.pageId&&this.rootPage(id)===this.pageId&&effectiveState(d,id).visible&&!effectiveState(d,id).locked);}
  private change(label:string,fn:(doc:DesignDocument)=>DesignDocument):void {
    const own=!this.transaction;if(own)this.beginTransaction(label);
    try{const result=fn(this._document);if(result!==this._document){this.setDocument(result);this.emit();}if(own)this.commitTransaction();}
    catch(e){if(own)this.cancelTransaction();throw e;}
  }
  beginTransaction(label='Edit'):void {
    if(this.transaction)throw new Error('An editor transaction is already active');
    this.transaction={label,before:this._document,selection:[...this.selection],pageId:this.pageId,state:this.state};
  }
  commitTransaction():void {
    const tx=this.transaction;if(!tx)return;this.pruneDocumentAssets();this.transaction=null;
    if(tx.before!==this._document){
      const entry:HistoryEntry={label:tx.label,nodes:diff(tx.before.nodes,this._document.nodes),assets:diff(tx.before.assets,this._document.assets),before:{name:tx.before.name,pageIds:tx.before.pageIds},after:{name:this._document.name,pageIds:this._document.pageIds},fromState:tx.state,toState:this.nextState++,bytes:0};
      // Comparing actual values removes a drag that returns to its starting point.
      entry.nodes=entry.nodes.filter(c=>JSON.stringify(c.before)!==JSON.stringify(c.after));
      entry.assets=entry.assets.filter(c=>JSON.stringify(c.before)!==JSON.stringify(c.after));
      const metaChanged=entry.before.name!==entry.after.name||JSON.stringify(entry.before.pageIds)!==JSON.stringify(entry.after.pageIds);
      if(entry.nodes.length||entry.assets.length||metaChanged){entry.bytes=new TextEncoder().encode(JSON.stringify(entry)).byteLength;this.usedBytes-=this.redoStack.reduce((sum,e)=>sum+e.bytes,0);this.redoStack=[];this.undoStack.push(entry);this.state=entry.toState;this.usedBytes+=entry.bytes;while(this.usedBytes>this.historyBudget&&this.undoStack.length>0){this.usedBytes-=this.undoStack.shift()!.bytes;}}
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
    this.setDocument({...this._document,...entry[direction],nodes,assets});this.state=direction==='before'?entry.fromState:entry.toState;this.emit();
  }
  undo():void{if(this.transaction)this.cancelTransaction();const e=this.undoStack.pop();if(!e)return;this.redoStack.push(e);this.applyHistory(e,'before');}
  redo():void{if(this.transaction)this.cancelTransaction();const e=this.redoStack.pop();if(!e)return;this.undoStack.push(e);this.applyHistory(e,'after');}
  markSaved():void {if(this.transaction)throw new Error('Finish the active operation before marking saved');this.savedState=this.state;this.emit();}
  markUnsaved():void {this.savedState=-1;this.emit();}
  /** Call only after native/browser save completed; avoids clearing dirty state if editing continued. */
  markSavedRevision(revision:number):boolean {if(revision!==this.documentRevision||this.transaction)return false;this.markSaved();return true;}
  select(ids:string[]):void {this.selection=[...new Set(ids)].filter(id=>{const n=this._document.nodes[id];return n&&n.type!=='page'&&effectiveState(this._document,id).visible&&!effectiveState(this._document,id).locked&&this.rootPage(id)===this.pageId;});this.emit();}
  setPage(id:string):void {if(!this._document.pageIds.includes(id))throw new Error('Unknown page');if(this.transaction)this.cancelTransaction();this.pageId=id;this.selection=[];this.emit();}
  private assertNodeCapacity(extra:number):void {if(Object.keys(this._document.nodes).length+extra>100000)throw new Error('Document exceeds the current 100,000-node budget');}
  private assertPlacement(parentId:string,id?:string,extraLevels=0):void {
    let depth=0,n=this._document.nodes[parentId];while(n.parentId){depth++;n=this._document.nodes[n.parentId];}
    let childDepth=0;if(id){const stack:[string,number][]=[[id,0]];while(stack.length){const [cur,d]=stack.pop()!;childDepth=Math.max(childDepth,d);for(const child of this._document.nodes[cur].children)stack.push([child,d+1]);}}
    if(depth+1+childDepth+extraLevels>128)throw new Error('Scene graph exceeds supported nesting depth');
  }
  private rootPage(id:string):string|undefined {let n=this._document.nodes[id];while(n?.parentId)n=this._document.nodes[n.parentId];return n?.id;}
  addPage(name=`Page ${this._document.pageIds.length+1}`):string {
    this.assertNodeCapacity(1);if(this._document.pageIds.length>=10000)throw new Error('Document exceeds the current page budget');const node=createNode('page',{name,width:0,height:0});validPatch(node,this._document);
    this.change('Add page',d=>({...d,pageIds:[...d.pageIds,node.id],nodes:{...d.nodes,[node.id]:node}}));this.setPage(node.id);return node.id;
  }
  renameDocument(name:string):void {if(typeof name!=='string'||name.length>1024)throw new Error('Invalid document name');if(name===this._document.name)return;this.change('Rename document',d=>({...d,name}));}
  create(type:NodeKind,options:Partial<SceneNode>={}):string {
    if(type==='page')return this.addPage(options.name);
    const parentId=options.parentId??this.pageId,parent=this._document.nodes[parentId];
    if(!parent||!['page','frame','group'].includes(parent.type))throw new Error('Invalid parent');if(effectiveState(this._document,parentId).locked)throw new Error('Parent is locked');
    this.assertNodeCapacity(1);this.assertPlacement(parentId);const node=createNode(type,{...clones(options),parentId,children:[],id:newId()});validPatch(node,this._document);
    this.change('Create object',d=>({...d,nodes:{...d.nodes,[parentId]:{...d.nodes[parentId],children:[...d.nodes[parentId].children,node.id]},[node.id]:node}}));
    this.select([node.id]);return node.id;
  }
  update(id:string,patch:Partial<SceneNode>):void {
    const node=this._document.nodes[id];if(!node)throw new Error('Unknown node');
    for(const key of ['id','type','parentId','children'])if(Object.hasOwn(patch,key))throw new Error(`Use structural commands to change ${key}`);
    const selfUnlock=Object.keys(patch).length===1&&patch.locked===false;
    if(effectiveState(this._document,id).locked&&!selfUnlock)throw new Error('Object is locked');
    if(node.parentId&&effectiveState(this._document,node.parentId).locked)throw new Error('Parent is locked');
    const next={...node,...clones(patch)};validPatch(next,this._document);
    if(JSON.stringify(node)===JSON.stringify(next))return;
    this.change('Update object',d=>({...d,nodes:{...d.nodes,[id]:next}}));
  }
  deleteSelection():void {
    const ids=topLevelSelection(this._document,this.selection).filter(id=>!effectiveState(this._document,id).locked&&this._document.nodes[id].type!=='page');if(!ids.length)return;
    this.change('Delete objects',d=>{const nodes={...d.nodes};for(const id of ids){const n=nodes[id];if(n.parentId)nodes[n.parentId]={...nodes[n.parentId],children:nodes[n.parentId].children.filter(c=>c!==id)};for(const child of descendants(d,id))delete nodes[child];}return {...d,nodes};});this.select([]);
  }
  duplicateSelection():string[]{
    const selected=topLevelSelection(this._document,this.selection).filter(id=>!effectiveState(this._document,id).locked),created:string[]=[];if(!selected.length)return created;this.assertNodeCapacity(selected.reduce((sum,id)=>sum+descendants(this._document,id).length,0));
    this.change('Duplicate objects',d=>{const nodes={...d.nodes};for(const id of selected){const original=d.nodes[id],ids=descendants(d,id),mapping=new Map(ids.map(old=>[old,newId()]));
      for(const oldId of ids){const source=d.nodes[oldId],copy=clones(source);copy.id=mapping.get(oldId)!;copy.parentId=mapping.get(source.parentId!)??source.parentId;copy.children=source.children.map(child=>mapping.get(child)!);if(oldId===id){copy.name=`${copy.name.slice(0,1019)} copy`;copy.transform[4]+=24;copy.transform[5]+=24;}nodes[copy.id]=copy;}
      const copyId=mapping.get(id)!;created.push(copyId);const parent=nodes[original.parentId!],children=[...parent.children];children.splice(children.indexOf(id)+1,0,copyId);nodes[parent.id]={...parent,children};
    }return {...d,nodes};});this.select(created);return created;
  }
  groupSelection():string|null {
    const ids=topLevelSelection(this._document,this.selection).filter(id=>!effectiveState(this._document,id).locked);if(ids.length<2)return null;
    const parentId=this._document.nodes[ids[0]].parentId;if(!parentId||ids.some(id=>this._document.nodes[id].parentId!==parentId))return null;
    const parent=this._document.nodes[parentId],ordered=parent.children.filter(id=>ids.includes(id));
    const positions=ordered.map(id=>parent.children.indexOf(id));if(positions[positions.length-1]-positions[0]+1!==positions.length)throw new Error('Group adjacent layers to preserve stacking order');
    const b=boundsFromPoints(ordered.flatMap(id=>{const n=this._document.nodes[id];return boundsCorners({x:0,y:0,width:n.width,height:n.height}).map(p=>applyMatrix(n.transform,p));}));
    this.assertNodeCapacity(1);for(const id of ordered)this.assertPlacement(parentId,id,1);const group=createNode('group',{name:'Group',parentId,children:ordered,width:b.width,height:b.height,transform:[1,0,0,1,b.x,b.y]});validPatch(group,this._document);
    this.change('Group objects',d=>{const nodes={...d.nodes,[group.id]:group};for(const id of ordered)nodes[id]={...nodes[id],parentId:group.id,transform:multiply([1,0,0,1,-b.x,-b.y],nodes[id].transform)};
      const first=parent.children.indexOf(ordered[0]),children=parent.children.filter(id=>!ordered.includes(id));children.splice(first,0,group.id);nodes[parentId]={...parent,children};return {...d,nodes};});this.select([group.id]);return group.id;
  }
  ungroupSelection():string[]{
    const ids=topLevelSelection(this._document,this.selection).filter(id=>this._document.nodes[id].type==='group'&&!effectiveState(this._document,id).locked),selected:string[]=[];if(!ids.length)return selected;
    for(const id of ids){const g=this._document.nodes[id];if(g.opacity!==1||g.blendMode!=='normal'||g.clip)throw new Error('Ungrouping a group with opacity, blending or clipping would change appearance');}
    this.change('Ungroup objects',d=>{const nodes={...d.nodes};for(const id of ids){const g=nodes[id],parent=nodes[g.parentId!],children=[...parent.children],i=children.indexOf(id);children.splice(i,1,...g.children);nodes[parent.id]={...parent,children};for(const child of g.children){nodes[child]={...nodes[child],parentId:parent.id,transform:multiply(g.transform,nodes[child].transform)};selected.push(child);}delete nodes[id];}return {...d,nodes};});this.select(selected);return selected;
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
  replaceDocument(document:DesignDocument,assets:AssetStore=new Map()):void {
    validateDocument(document);for(const id of Object.keys(document.assets))if(!assets.has(id))throw new Error('Missing image bytes');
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
