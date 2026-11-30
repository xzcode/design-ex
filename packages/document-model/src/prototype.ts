import type { DesignDocument, SceneNode, Point, Matrix } from './types';
import { applyMatrix, invert, multiply, identity, containsPoint, createNode, descendants, localBounds, newId } from './index';

export type PrototypeTrigger = 'click' | 'hover' | 'delay';
export type PrototypeAction = 'navigate' | 'back';
export type PrototypeTransition = 'instant' | 'dissolve' | 'slide';
export interface PrototypeInteraction {
  id: string; sourceId: string; trigger: PrototypeTrigger; action: PrototypeAction;
  targetId?: string; delayMs?: number; transition: PrototypeTransition; durationMs: number;
}
export interface PrototypeGraph { startFrameId?: string; interactions: PrototypeInteraction[] }
const own=(o:object,key:string)=>Object.hasOwn(o,key);
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const safeId=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v)&&!['__proto__','prototype','constructor'].includes(v);
const check=(v:unknown,message:string)=>{if(!v)throw new Error(message);};
const integer=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max;
export function screenFrame(doc:DesignDocument,id:string):SceneNode|undefined {
  const n=own(doc.nodes,id)?doc.nodes[id]:undefined;
  return n?.type==='frame'&&n.parentId&&doc.nodes[n.parentId]?.type==='page'?n:undefined;
}
export function containingScreen(doc:DesignDocument,id:string):SceneNode|undefined {
  let node=own(doc.nodes,id)?doc.nodes[id]:undefined;
  while(node&&node.type!=='page'){const frame=screenFrame(doc,node.id);if(frame)return frame;node=node.parentId?doc.nodes[node.parentId]:undefined;}
  return undefined;
}
export function playableScreen(doc:DesignDocument,id:string):boolean {
  const n=screenFrame(doc,id);return !!n&&n.width>0&&n.height>0&&painted(doc,id);
}
export function prototypeScreens(doc:DesignDocument):SceneNode[] {
  return doc.pageIds.flatMap(id=>doc.nodes[id].children.map(child=>screenFrame(doc,child)).filter((n):n is SceneNode=>!!n));
}
export function validatePrototype(doc:DesignDocument):void {
  const graph:unknown=doc.prototype;
  if(graph===undefined)return;
  if(!record(graph))throw new Error('Invalid prototype graph');
  check(Object.keys(graph).every(k=>['startFrameId','interactions'].includes(k)),'Unsupported prototype field');
  if(graph.startFrameId!==undefined)check(safeId(graph.startFrameId)&&!!screenFrame(doc,graph.startFrameId),'Invalid prototype start frame');
  if(!Array.isArray(graph.interactions)||graph.interactions.length>100000)throw new Error('Invalid prototype interactions');
  const ids=new Set<string>(),keys=new Set<string>();
  for(const edge of graph.interactions){
    if(!record(edge))throw new Error('Invalid prototype interaction');
    check(Object.keys(edge).every(k=>['id','sourceId','trigger','action','targetId','delayMs','transition','durationMs'].includes(k)),'Unsupported interaction field');
    if(!safeId(edge.id)||!safeId(edge.sourceId))throw new Error('Invalid prototype identity');
    const source=containingScreen(doc,edge.sourceId);
    check(!!source,'Prototype source must belong to a top-level frame');
    check(['click','hover','delay'].includes(String(edge.trigger))&&typeof edge.trigger==='string','Invalid prototype trigger');
    check(['navigate','back'].includes(String(edge.action))&&typeof edge.action==='string','Invalid prototype action');
    check(['instant','dissolve','slide'].includes(String(edge.transition))&&typeof edge.transition==='string'&&integer(edge.durationMs,0,2000),'Invalid prototype transition');
    if(edge.trigger==='delay')check(source?.id===edge.sourceId&&integer(edge.delayMs,100,60000),'Delay requires a screen and 100–60000 ms');
    else check(edge.delayMs===undefined,'Unexpected interaction delay');
    if(edge.action==='navigate')check(safeId(edge.targetId)&&!!screenFrame(doc,edge.targetId)&&source?.id!==edge.targetId,'Invalid prototype destination');
    else check(edge.targetId===undefined,'Back cannot have a destination');
    const key=edge.sourceId+':'+edge.trigger;check(!ids.has(edge.id)&&!keys.has(key),'Duplicate prototype interaction');
    ids.add(edge.id);keys.add(key);
  }
}
/** Structural edits remove dangling links in the same history operation. Hidden screens
 * remain authored destinations, but are not playable until visible again. */
export function prunePrototype(doc:DesignDocument):DesignDocument {
  const graph=doc.prototype;if(!graph)return doc;
  const startFrameId=graph.startFrameId&&screenFrame(doc,graph.startFrameId)?graph.startFrameId:undefined;
  const interactions=graph.interactions.filter(e=>{
    const frame=containingScreen(doc,e.sourceId);
    return !!frame&&(e.trigger!=='delay'||frame.id===e.sourceId)&&(e.action==='back'||!!e.targetId&&!!screenFrame(doc,e.targetId)&&frame.id!==e.targetId);
  });
  if(startFrameId===graph.startFrameId&&interactions.length===graph.interactions.length)return doc;
  const result={...doc};if(!startFrameId&&!interactions.length)delete result.prototype;else result.prototype={...(startFrameId?{startFrameId}:{}),interactions};return result;
}
/** Duplicate outgoing links, remapping any destination duplicated together. */
export function duplicatePrototypeLinks(doc:DesignDocument,mapping:Map<string,string>):DesignDocument {
  if(!doc.prototype)return doc;
  const interactions=[...doc.prototype.interactions];
  for(const edge of doc.prototype.interactions){
    const sourceId=mapping.get(edge.sourceId);if(!sourceId)continue;
    const targetId=edge.targetId?mapping.get(edge.targetId)??edge.targetId:undefined;
    interactions.push({...edge,id:newId(),sourceId,...(targetId?{targetId}:{})});
  }
  if(interactions.length===doc.prototype.interactions.length)return doc;
  return prunePrototype({...doc,prototype:{...doc.prototype,interactions}});
}
function painted(doc:DesignDocument,id:string):boolean {
  let n:SceneNode|undefined=doc.nodes[id];
  while(n){if(!n.visible||n.opacity<=0)return false;n=n.parentId?doc.nodes[n.parentId]:undefined;}
  return true;
}
export function defaultPrototypeFrame(doc:DesignDocument,selectedId?:string):string|undefined {
  const selected=selectedId?containingScreen(doc,selectedId):undefined;
  if(selected&&playableScreen(doc,selected.id))return selected.id;
  if(doc.prototype?.startFrameId&&playableScreen(doc,doc.prototype.startFrameId))return doc.prototype.startFrameId;
  return prototypeScreens(doc).find(n=>playableScreen(doc,n.id))?.id;
}
/** State is ephemeral; no editor commands, code, external URLs or network. */
export class PrototypeSession {
  readonly startId:string;
  frameId:string;
  private trail:string[]=[];
  constructor(readonly document:DesignDocument,startId:string){
    if(!playableScreen(document,startId))throw new Error('Prototype screen is unavailable');
    this.startId=startId;this.frameId=startId;
  }
  get canBack(){return this.trail.length>0;}
  get interactions(){
    return (this.document.prototype?.interactions??[]).filter(e=>containingScreen(this.document,e.sourceId)?.id===this.frameId&&painted(this.document,e.sourceId));
  }
  dispatch(id:string):boolean {
    const e=this.interactions.find(item=>item.id===id);if(!e)return false;
    if(e.action==='back')return this.back();
    if(!e.targetId||e.targetId===this.frameId||!playableScreen(this.document,e.targetId))return false;
    this.trail.push(this.frameId);this.frameId=e.targetId;return true;
  }
  back():boolean {const prev=this.trail.pop();if(!prev)return false;this.frameId=prev;return true;}
  restart(){this.trail=[];this.frameId=this.startId;}
}
/** Preview coordinates are local to the presented screen. Traverse visible artwork
 * front to back; the nearest eligible ancestor owns the hotspot. Rotated boxes and
 * clipped ancestors respect the actual local coordinate system. */
export function prototypeHit(session:PrototypeSession,point:Point,trigger:'click'|'hover'):PrototypeInteraction|undefined {
  const doc=session.document,frame=doc.nodes[session.frameId];
  if(!containsPoint({x:0,y:0,width:frame.width,height:frame.height},point))return;
  const bySource=new Map(session.interactions.filter(e=>e.trigger===trigger).map(e=>[e.sourceId,e]));
  const visit=(id:string,m:Matrix):PrototypeInteraction|undefined=>{
    const n=doc.nodes[id];if(!n.visible||n.opacity<=0)return;
    const local=applyMatrix(invert(m),point),inside=containsPoint(n.type==='group'?localBounds(doc,id):{x:0,y:0,width:n.width,height:n.height},local);
    if(n.type==='frame'&&n.clip&&!inside)return;
    for(const child of [...n.children].reverse()){const match=visit(child,multiply(m,doc.nodes[child].transform));if(match)return match;}
    return inside?bySource.get(id):undefined;
  };
  return visit(frame.id,identity());
}
/** Render an isolated, clipped screen at its own origin; retain all resolved
 * layout, appearance and original image IDs. No links or library are executed. */
export function prototypeScene(doc:DesignDocument,frameId:string):DesignDocument {
  const frame=screenFrame(doc,frameId);if(!frame||!playableScreen(doc,frameId))throw new Error('Prototype screen is unavailable');
  const page=createNode('page',{id:frame.parentId!,children:[frameId],transform:identity(),width:0,height:0});
  const nodes:Record<string,SceneNode>={[page.id]:page};
  for(const id of descendants(doc,frameId))nodes[id]=doc.nodes[id];
  nodes[frameId]={...frame,parentId:page.id,transform:identity(),clip:true};
  return {schemaVersion:10,id:doc.id,name:doc.name,colorSpace:doc.colorSpace,...(doc.colorSettings?{colorSettings:doc.colorSettings}:{}),pageIds:[page.id],nodes,assets:doc.assets};
}
