import { validateAutomationPlan, requiredPermissions, effectiveState, descendants, validateDocument, instanceRoot, componentRoot, type AutomationPlan, type AutomationProps, type Permission, type SceneNode, type DesignDocument } from '@design-ex/document-model';
import { Editor } from './index';
export interface AutomationReceipt {name:string;permissions:Permission[];created:number;updated:number;deleted:number;changedNames:string[];commands:number;renamedDocument:boolean;removedSprites:number;removedAnimations:number;removedAnimationFrames:number;removedPrototypeLinks:number;changes:{kind:'created'|'updated'|'deleted';name:string;id:string}[]}
export interface AutomationPreview {revision:number;documentId:string;pageId:string;selection:readonly string[];plan:AutomationPlan;receipt:AutomationReceipt;document:DesignDocument}
const reviews=new WeakMap<AutomationPreview,{editor:Editor;base:DesignDocument;selection:string[]}>();
function deepFreeze<T>(value:T):T{if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const child of Object.values(value))deepFreeze(child);Object.freeze(value);}return value;}
function check(ok:unknown,message:string):asserts ok{if(!ok)throw Error(message);}
function rootPage(doc:DesignDocument,id:string){let n=doc.nodes[id];while(n?.parentId)n=doc.nodes[n.parentId];return n?.id;}
function patch(props:AutomationProps,node?:SceneNode):Partial<SceneNode>{
 const {x,y,...rest}=props,transform=node?.transform??[1,0,0,1,0,0];
 const next:Partial<SceneNode>={...rest};
 if(x!==undefined||y!==undefined)next.transform=[transform[0],transform[1],transform[2],transform[3],x??transform[4],y??transform[5]];
 return next;
}
/** No observer sees partial results: execute the same commands on a detached
 * editor first. The reviewed snapshot is published atomically.
 * The command scope excludes components/instances, locked nodes and other pages. */
function execute(editor:Editor,plan:AutomationPlan,context:{pageId:string;selection:string[]}):AutomationReceipt{
 validateAutomationPlan(plan);check(!editor.inTransaction,'Finish the active edit first');
 const page=context.pageId,original=editor.document,aliases=new Map<string,string>();
 const selected=context.selection.length===1?context.selection[0]:undefined;
 function resolve(value:string):string{
  const id=value==='@page'?page:value==='@selection'?selected:value.startsWith('$')?aliases.get(value.slice(1)):value;
  check(id&&Object.hasOwn(editor.document.nodes,id)&&rootPage(editor.document,id)===page,'Object reference is outside the active page or no longer exists: '+value);return id;
 }
 function editable(id:string,allowPage=false){
  const d=editor.document,n=d.nodes[id];
  check((allowPage||n.type!=='page')&&effectiveState(d,id).visible&&!effectiveState(d,id).locked,'Object is hidden, locked, or not editable');
  check(!instanceRoot(d.nodes,id)&&!componentRoot(d.nodes,id),'Automation does not modify components or instances');
  return n;
 }
 let count=0;
 editor.beginTransaction('Automation: '+plan.name);
 try{
  for(const c of plan.commands){
   count++;
   if(c.op==='create'){
    const parent=resolve(c.parent??'@page');editable(parent,true);
    check(!['text','path','rectangle','ellipse','image','raster'].includes(editor.document.nodes[parent].type),'Invalid automation parent');
    if(Object.hasOwn(c.props,'text')||Object.hasOwn(c.props,'fontSize'))check(c.kind==='text','Text properties require a text layer');
    if(Object.hasOwn(c.props,'clip'))check(c.kind==='frame','Clip requires a frame');
    if(Object.hasOwn(c.props,'pathData'))check(c.kind==='path','Path data requires a path');
    const id=editor.create(c.kind,{...patch(c.props),parentId:parent});aliases.set(c.as,id);
   }else if(c.op==='update'){
    const id=resolve(c.target),n=editable(id);
    if(Object.keys(c.props).some(k=>k!=='name'))for(const child of descendants(editor.document,id))editable(child);
    if(Object.hasOwn(c.props,'text')||Object.hasOwn(c.props,'fontSize'))check(n.type==='text','Text properties require a text layer');
    if(Object.hasOwn(c.props,'clip'))check(n.type==='frame','Clip requires a frame');
    if(Object.hasOwn(c.props,'pathData'))check(n.type==='path','Path data requires a path');
    editor.update(id,patch(c.props,n));
   }else if(c.op==='delete'){
    const id=resolve(c.target);editable(id);
    check(descendants(editor.document,id).length<=512,'Delete exceeds subtree budget');
    for(const child of descendants(editor.document,id))editable(child);
    editor.select([id]);check(editor.selection[0]===id,'Cannot select delete target');editor.deleteSelection();
   }else editor.renameDocument(c.name);
  }
  validateDocument(editor.document);
  const current=editor.document,before=original.nodes,after=current.nodes;
  const added=Object.keys(after).filter(id=>!Object.hasOwn(before,id)),removed=Object.keys(before).filter(id=>!Object.hasOwn(after,id));
  const changed=Object.keys(after).filter(id=>Object.hasOwn(before,id)&&JSON.stringify(before[id])!==JSON.stringify(after[id]));
  check(added.length+removed.length+changed.length<=1024,'Automation change budget exceeded');
  check([...added,...changed].every(id=>rootPage(current,id)===page)&&removed.every(id=>rootPage(original,id)===page),'Automation would change another page');
  // Layout may reflow siblings. Even an indirect change to protected nodes
  // must fail instead of bypassing the explicit command checks.
  for(const id of changed){
   check(effectiveState(original,id).visible&&!effectiveState(original,id).locked&&!componentRoot(before,id)&&!instanceRoot(before,id),'Automation would modify a protected object');
  }
  const changes:AutomationReceipt['changes']=[...added.map(id=>({kind:'created' as const,name:after[id].name,id})),...changed.map(id=>({kind:'updated' as const,name:after[id].name,id})),...removed.map(id=>({kind:'deleted' as const,name:before[id].name,id}))];
  const countFrames=(d:DesignDocument)=>d.game?.animations.reduce((sum,clip)=>sum+clip.frames.length,0)??0;
  const receipt:AutomationReceipt={name:plan.name,permissions:requiredPermissions(plan),created:added.length,updated:changed.length,deleted:removed.length,changedNames:changes.map(c=>c.name).slice(0,100),commands:count,renamedDocument:current.name!==original.name,changes,
   removedSprites:Math.max(0,(original.game?.sprites.length??0)-(current.game?.sprites.length??0)),
   removedAnimations:Math.max(0,(original.game?.animations.length??0)-(current.game?.animations.length??0)),
   removedAnimationFrames:Math.max(0,countFrames(original)-countFrames(current)),
   removedPrototypeLinks:Math.max(0,(original.prototype?.interactions.length??0)-(current.prototype?.interactions.length??0))};
  editor.commitTransaction();return receipt;
 }catch(e){editor.cancelTransaction();throw Error('Command '+count+': '+(e instanceof Error?e.message:String(e)));}
}
export function previewAutomation(editor:Editor,plan:AutomationPlan):AutomationPreview{
 validateAutomationPlan(plan);check(!editor.inTransaction,'Finish the active edit first');
 check(Object.keys(editor.document.nodes).length<=10000,'Automation preview document exceeds 10,000 nodes');
 const copy=new Editor(editor.document);for(const [id,bytes] of editor.assets)copy.assets.set(id,bytes);copy.setPage(editor.pageId);copy.select(editor.selection);
 const snapshot=structuredClone(plan),selection=[...editor.selection],pageId=editor.pageId;
 const receipt=execute(copy,snapshot,{pageId,selection});
 editor.assertPreparedAutomationBudget(editor.document,copy.document);
 const review=deepFreeze({revision:editor.documentRevision,documentId:editor.document.id,pageId,selection,plan:snapshot,receipt,document:copy.document});
 reviews.set(review,{editor,base:editor.document,selection:[...copy.selection]});return review;
}
export function applyAutomation(editor:Editor,preview:AutomationPreview,granted:readonly Permission[]):AutomationReceipt{
 const review=reviews.get(preview);
 check(review?.editor===editor&&review.base===editor.document&&!editor.inTransaction&&editor.document.id===preview.documentId&&editor.documentRevision===preview.revision&&editor.pageId===preview.pageId&&JSON.stringify(editor.selection)===JSON.stringify(preview.selection),'Document or selection changed; preview again');
 validateAutomationPlan(preview.plan);check(requiredPermissions(preview.plan).every(p=>granted.includes(p)),'Automation permission not granted');
 editor.commitPreparedAutomation(review.base,preview.revision,preview.document,preview.pageId,review.selection,'Automation: '+preview.plan.name);
 reviews.delete(preview);return preview.receipt;
}
