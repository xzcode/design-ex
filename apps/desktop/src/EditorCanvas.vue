<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { useI18n } from 'vue-i18n';
import { Editor, RasterDraft } from '@design-ex/editor-core';
import { selectionBounds, selectionContains, translateSelection, type BrushSettings, type PixelSelection, type RasterPreview, type EffectPreview } from '@design-ex/document-model';
import type { PixelTool } from './RasterPanel.vue';
import { initRenderer, type Renderer } from '@design-ex/render-engine';
import { applyMatrix, invert, multiply, worldMatrix, nodeBounds, documentBounds, localBounds, boundsCorners, unionBounds, topLevelSelection, descendants, boxSelect, hitTest, effectiveState, identity, drawBounds, shapeGeometry, collectSnapTargets, snapPoint, snapBounds, editableContours, mapContours, serializePath, pathPatch, moveAnchor, moveControl, setAnchorMode, splitSegment, nearestSegment, pathKinds, isFlowChild, layoutBox, screenFrame, containingScreen, playableScreen, containsPoint } from '@design-ex/document-model';
import type { Point, Matrix, SceneNode, Bounds, NodeKind, ShapeTool, SnapTargets, SnapLine, SnapAxis, Anchor, Contour, PathAddress, BooleanOperation, FillGradient } from '@design-ex/document-model';

export type Tool = 'select' | 'frame' | 'rectangle' | 'ellipse' | 'path' | 'text' | 'hand' | 'line' | 'arrow' | 'triangle' | 'polygon' | 'star' | 'pen' | 'nodes' | 'gradient';
export interface CanvasContextMenu { clientX: number; clientY: number; world: Point; selection: string[]; guideId?: string }
const props = withDefaults(defineProps<{
 editor: Editor; revision: number; tool: Tool; theme: string; backend: 'auto' | 'gpu' | 'cpu'; busy: boolean;
 showRulers?: boolean; showGuides?: boolean; showGrid?: boolean; snapEnabled?: boolean;
 snapObjects?: boolean; snapGuides?: boolean; snapGrid?: boolean; guidesLocked?: boolean;
 polygonSides?: number; starPoints?: number; prototypeMode?:boolean; pixelMode?:boolean; pixelTool?:PixelTool; brush?:BrushSettings; pixelTarget?:'pixels'|'mask'|'retouch'; retouchId?:string; effectPreview?:EffectPreview;
}>(), { showRulers: true, showGuides: true, showGrid: true, snapEnabled: true, snapObjects: true, snapGuides: true, snapGrid: false, guidesLocked: false, polygonSides: 6, starPoints: 5 });
const emit = defineEmits<{ tool: [Tool]; zoom: [number]; status: [Record<string, unknown>]; drop: [File[]]; select: [string[]]; editText: [string]; contextmenu: [CanvasContextMenu]; prototypeLink:[source:string,target:string]; pixelSelection:[selection:PixelSelection|null]; pixelBusy:[busy:boolean]; error: [string] }>();
const { t } = useI18n();
const wrapper = ref<HTMLElement>(), canvas = ref<HTMLCanvasElement>();
const viewport = reactive({ x: 80, y: 80, zoom: 1 }), size = reactive({ width: 1, height: 1 });
const loading = ref(true), failure = ref(''), space = ref(false), marquee = ref<Bounds | null>(null);
const layoutInsertion=ref<{a:Point;b:Point}|null>(null);
function layoutInsertionPoints(a:Point,b:Point):string{
 const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy)||1,x=-dy/length*1.5,y=dx/length*1.5;
 return [{x:a.x+x,y:a.y+y},{x:b.x+x,y:b.y+y},{x:b.x-x,y:b.y-y},{x:a.x-x,y:a.y-y}].map(p=>p.x+','+p.y).join(' ');
}
const snapLines = ref<SnapLine[]>([]), activeGuide = ref<string | null>(null), hoveredGuide = ref<string | null>(null), guideOutside = ref(false), editingGroup = ref<string | null>(null);
let renderer: Renderer | undefined, resizeObserver: ResizeObserver, animation = 0, initGeneration = 0, disposed = false;
let renderGeneration = 0, lastDrawnGeneration = -1;
interface Drag {
 kind: 'pan' | 'move' | 'draw' | 'marquee' | 'resize' | 'rotate' | 'guide';
 start: Point; last: Point; initial: Point; nodes: SceneNode[]; pointerId: number;
 id?: string; corner?: number; inverse?: Matrix; basis?: Matrix; center?: Point; angle?: number; handleOffset?: Point;
 selection?: string[]; frameHit?: string; bounds?: Bounds; targets?: SnapTargets;
 initialTransforms?: Record<string, Matrix>; drawTool?: Tool; guideAxis?: SnapAxis;
 duplicateRequested?: boolean; duplicated?: boolean; moved?: boolean; layoutParent?:string;
}
let drag: Drag | null = null, gestureTransaction = false;
const shapeTools = new Set<Tool>(['line', 'arrow', 'triangle', 'polygon', 'star', 'path']);
const gridColors: Record<string, string> = { black: '#2f333b', gray: '#414652', white: '#bbc2cf', soft: '#b2aea3' };
const colors: Record<string, string> = { black: '#111214', gray: '#202226', white: '#e7e9ed', soft: '#dedbd4' };
const doc = computed(() => { props.revision; return props.editor.document; });
const selected = computed(() => { props.revision; return topLevelSelection(doc.value, props.editor.selection).filter(id => { const state = effectiveState(doc.value, id); return state.visible && !state.locked; }); });
const pageGuides = computed(() => doc.value.nodes[props.editor.pageId]?.guides ?? []);
const rulerInset = computed(() => props.showRulers ? 22 : 0);
function screen(p: Point): Point { return { x: p.x * viewport.zoom + viewport.x, y: p.y * viewport.zoom + viewport.y }; }
function world(p: Point): Point { return { x: (p.x - viewport.x) / viewport.zoom, y: (p.y - viewport.y) / viewport.zoom }; }
function eventPoint(e: Pick<MouseEvent, 'clientX' | 'clientY'>): Point { const b = wrapper.value!.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; }
function select(ids: string[]): void { props.editor.select(ids); emit('select', [...props.editor.selection]); }
// Pen drafts are intentionally outside the saved document until completion.
const penDraft = ref<{parentId:string;anchors:Anchor[];hover:Point|null}|null>(null);
const pathAnchor = ref<PathAddress|null>(null);
type PathDrag = {kind:'pen';pointerId:number;start:Point;index:number} | {kind:'node';pointerId:number;id:string;address:PathAddress;side:'point'|'incoming'|'outgoing';source:Contour[];basis:Matrix;inverse:Matrix;offset:Point;start:Point;changed:boolean};
let pathDrag:PathDrag|null=null;
const pathNode = computed(()=>{const id=selected.value.length===1?selected.value[0]:null;const n=id?doc.value.nodes[id]:null;return props.tool==='nodes'&&n?.type==='path'?n:null;});
const pathOverlay = computed(()=>{
 const n=pathNode.value;if(!n)return [];
 try{return mapContours(editableContours(n),p=>screen(applyMatrix(worldMatrix(doc.value,n.id),p)));}catch{return [];}
});
const penOverlay = computed(()=>{
 const draft=penDraft.value;if(!draft)return '';
 const anchors=draft.anchors.map(a=>({point:{...a.point},...(a.incoming?{incoming:{...a.incoming}}:{}),...(a.outgoing?{outgoing:{...a.outgoing}}:{})}));
 if(draft.hover&&anchors.length)anchors.push({point:{...draft.hover}});
 return serializePath(mapContours([{anchors,closed:false}],screen));
});
const penAnchors = computed(()=>penDraft.value?mapContours([{anchors:penDraft.value.anchors,closed:false}],screen)[0].anchors:[]);
const selectedPathAnchor = computed(()=>{const a=pathAnchor.value;return a?pathOverlay.value[a.contour]?.anchors[a.anchor]:undefined;});
function releasePathPointer(id:number){pathDrag=null;if(wrapper.value?.hasPointerCapture(id))wrapper.value.releasePointerCapture(id);}
function cancelPathDrag(){const d=pathDrag;if(!d)return;pathDrag=null;if(d.kind==='node'&&props.editor.inTransaction)props.editor.cancelTransaction();if(d.kind==='pen'&&penDraft.value)penDraft.value.anchors.splice(d.index,1);if(wrapper.value?.hasPointerCapture(d.pointerId))wrapper.value.releasePointerCapture(d.pointerId);}
function finishPen(closed=false):boolean {
 const draft=penDraft.value;if(!draft)return true;
 if(draft.anchors.length<(closed?3:2)){emit('error',t('penMinimum'));return false;}
 if(pathDrag){releasePathPointer(pathDrag.pointerId);}
 try{
  const parent=doc.value.nodes[draft.parentId];if(!parent||effectiveState(doc.value,parent.id).locked||!effectiveState(doc.value,parent.id).visible)throw Error('Path parent unavailable');
  const local=mapContours([{anchors:draft.anchors,closed}],p=>applyMatrix(invert(worldMatrix(doc.value,parent.id)),p));
  props.editor.create('path',{...pathPatch(local),name:t('pen'),parentId:parent.id,fill:closed?'#6485e8':'transparent',stroke:closed?'transparent':'#6485e8',strokeWidth:closed?0:2});
  penDraft.value=null;snapLines.value=[];pathAnchor.value=null;emit('tool','select');return true;
 }catch(error){emit('error',String(error));return false;}
}
function penDown(e:PointerEvent,p:Point,w:Point){
 const draft=penDraft.value;
 if(draft&&draft.anchors.length>=3&&Math.hypot(p.x-screen(draft.anchors[0].point).x,p.y-screen(draft.anchors[0].point).y)<=8){finishPen(true);if(wrapper.value?.hasPointerCapture(e.pointerId))wrapper.value.releasePointerCapture(e.pointerId);return;}
 let q=snappedEndpoint(w,snapTargets(),e);
 if(e.shiftKey&&draft?.anchors.length){const last=draft.anchors.at(-1)!.point,dx=q.x-last.x,dy=q.y-last.y,angle=Math.round(Math.atan2(dy,dx)/(Math.PI/4))*Math.PI/4,len=Math.hypot(dx,dy);q={x:last.x+Math.cos(angle)*len,y:last.y+Math.sin(angle)*len};}
 if(!draft){penDraft.value={parentId:chooseParent(w,'pen'),anchors:[],hover:null};}
 const current=penDraft.value!;current.anchors.push({point:q});current.hover=null;
 pathDrag={kind:'pen',pointerId:e.pointerId,start:p,index:current.anchors.length-1};
}
function startPathHandle(e:PointerEvent,ci:number,ai:number,side:'point'|'incoming'|'outgoing'='point'){
 const n=pathNode.value;if(!n||props.busy||e.button!==0||pathDrag||drag)return;
 e.preventDefault();e.stopPropagation();wrapper.value?.focus();
 try{const source=editableContours(n),basis=[...n.transform] as Matrix,inverse=invert(worldMatrix(doc.value,n.id)),address={contour:ci,anchor:ai},a=source[ci].anchors[ai],p=applyMatrix(inverse,world(eventPoint(e))),q=a[side]!;
  props.editor.beginTransaction('Edit path node');pathAnchor.value=address;
  pathDrag={kind:'node',pointerId:e.pointerId,id:n.id,address,side,source,basis,inverse,offset:{x:q.x-p.x,y:q.y-p.y},start:eventPoint(e),changed:false};wrapper.value!.setPointerCapture(e.pointerId);
 }catch(error){cancelPathDrag();emit('error',String(error));}
}
function pathPointerMove(e:PointerEvent):boolean{
 const d=pathDrag,p=eventPoint(e),w=world(p);
 if(!d){if(props.tool==='pen'&&penDraft.value&&!drag){penDraft.value.hover=w;return true;}return false;}
 if(d.pointerId!==e.pointerId)return true;
 try{
  if(d.kind==='pen'){
   const a=penDraft.value?.anchors[d.index];if(a&&Math.hypot(p.x-d.start.x,p.y-d.start.y)>=3){let dx=(p.x-d.start.x)/viewport.zoom,dy=(p.y-d.start.y)/viewport.zoom;if(e.shiftKey){const angle=Math.round(Math.atan2(dy,dx)/(Math.PI/4))*Math.PI/4,len=Math.hypot(dx,dy);dx=Math.cos(angle)*len;dy=Math.sin(angle)*len;}a.outgoing={x:a.point.x+dx,y:a.point.y+dy};a.incoming={x:a.point.x-dx,y:a.point.y-dy};}
  }else{
   if(!d.changed&&Math.hypot(p.x-d.start.x,p.y-d.start.y)<1)return true;
   d.changed=true;const contours=mapContours(d.source,p=>({...p})),a=contours[d.address.contour].anchors[d.address.anchor];
   const target=applyMatrix(d.inverse,d.side==='point'?snappedEndpoint(w,snapTargets([d.id]),e):w),q={x:target.x+d.offset.x,y:target.y+d.offset.y};
   if(d.side==='point')moveAnchor(a,q);else moveControl(a,d.side,q,e.altKey);
   props.editor.editPath(d.id,contours,d.basis);
  }
 }catch(error){cancelPathDrag();emit('error',String(error));}
 return true;
}
function pathPointerUp(e:PointerEvent):boolean{
 const d=pathDrag;if(!d||d.pointerId!==e.pointerId)return false;
 pathPointerMove(e);if(!pathDrag)return true;
 if(d.kind==='node')props.editor.commitTransaction();releasePathPointer(e.pointerId);snapLines.value=[];return true;
}
function mutatePath(action:(c:Contour[],a:PathAddress)=>void){
 const n=pathNode.value;if(!n)return;
 try{const contours=editableContours(n),address=pathAnchor.value??{contour:0,anchor:0};if(!contours[address.contour]?.anchors[address.anchor])throw Error('Select a path node');action(contours,address);props.editor.editPath(n.id,contours);}
 catch(error){emit('error',String(error));}
}
function pathMode(mode:'corner'|'smooth'){mutatePath((c,a)=>setAnchorMode(c[a.contour],a.anchor,mode));}
function togglePathClosed(){mutatePath((c,a)=>{const contour=c[a.contour];if(!contour.closed&&contour.anchors.length<3&&!contour.anchors.some(n=>n.incoming||n.outgoing))throw Error(t('penMinimum'));contour.closed=!contour.closed;if(!contour.closed){delete contour.anchors[0].incoming;delete contour.anchors.at(-1)!.outgoing;}});}
function deletePathAnchor(){if(!pathAnchor.value)return;mutatePath((c,a)=>{const contour=c[a.contour];if(contour.anchors.length<=(contour.closed?3:2)){if(c.length===1)throw Error(t('penMinimum'));c.splice(a.contour,1);}else contour.anchors.splice(a.anchor,1);pathAnchor.value=null;});}
function insertPathAnchor(e:MouseEvent){
 const n=pathNode.value;if(!n)return;
 try{const hit=nearestSegment(pathOverlay.value,eventPoint(e));if(!hit||hit.distance>9)return;const c=editableContours(n),index=splitSegment(c[hit.contour],hit.index,hit.t);props.editor.editPath(n.id,c);pathAnchor.value={contour:hit.contour,anchor:index};}
 catch(error){emit('error',String(error));}
}
function booleanPaths(operation:BooleanOperation){
 if(!renderer)throw Error('Renderer not ready');
 const ed=props.editor,ids=topLevelSelection(ed.document,ed.selection),nodes=ids.map(id=>ed.document.nodes[id]),parent=ed.document.nodes[nodes[0]?.parentId??''];
 if(!parent||nodes.some(n=>n.parentId!==parent.id||!pathKinds.has(n.type)))throw Error(t('booleanHint'));
 const ordered=parent.children.filter(id=>ids.includes(id)).map(id=>ed.document.nodes[id]);const contours=renderer.combinePaths(ordered,operation);ed.replaceVectorSelection(contours,t(operation));emit('tool','select');
}
function handlePathKey(e:KeyboardEvent):boolean{
 const key=e.key;
 if(props.tool==='gradient'&&key==='Escape'){if(gradientDrag)cancelGradient();else emit('tool','select');return true;}
 if(props.tool==='pen'&&penDraft.value){
  if(key==='Escape'){cancelPathDrag();penDraft.value=null;snapLines.value=[];return true;}
  if(key==='Enter'){finishPen();return true;}
  if(key==='Backspace'||key==='Delete'){if(pathDrag)cancelPathDrag();else penDraft.value?.anchors.pop();if(!penDraft.value?.anchors.length)penDraft.value=null;return true;}
  if((e.ctrlKey||e.metaKey)&&key.toLowerCase()==='z'){if(pathDrag)cancelPathDrag();else penDraft.value.anchors.pop();if(!penDraft.value.anchors.length)penDraft.value=null;return true;}
 }
 if(props.tool==='nodes'){
  if(key==='Escape'){if(pathDrag)cancelPathDrag();else if(pathAnchor.value)pathAnchor.value=null;else emit('tool','select');return true;}
  if(key==='Delete'||key==='Backspace'){if(!pathDrag)deletePathAnchor();return true;}
  if(key.startsWith('Arrow')&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
   if(pathAnchor.value&&!pathDrag){const n=pathNode.value!;const m=invert(worldMatrix(doc.value,n.id)),step=e.shiftKey?10:1,dx=key==='ArrowLeft'?-step:key==='ArrowRight'?step:0,dy=key==='ArrowUp'?-step:key==='ArrowDown'?step:0;
    mutatePath((c,a)=>{const node=c[a.contour].anchors[a.anchor];moveAnchor(node,{x:node.point.x+m[0]*dx+m[2]*dy,y:node.point.y+m[1]*dx+m[3]*dy});});
   }return true;
  }
 }
 return false;
}
watch(()=>pathNode.value?.id,()=>{pathAnchor.value=null;});
const layoutOverlay=computed(()=>{
 const n=selected.value.length===1?doc.value.nodes[selected.value[0]]:null;if(!n?.layout)return null;
 const p=n.layout.padding,m=worldMatrix(doc.value,n.id);return boundsCorners({x:p.left,y:p.top,width:Math.max(0,n.width-p.left-p.right),height:Math.max(0,n.height-p.top-p.bottom)}).map(q=>screen(applyMatrix(m,q)));
});
const gradientNode=computed(()=>{const n=selected.value.length===1?doc.value.nodes[selected.value[0]]:null;return props.tool==='gradient'&&n?.fillGradient?n:null;});
const gradientHandles=computed(()=>{const n=gradientNode.value;if(!n)return null;const m=worldMatrix(doc.value,n.id),g=n.fillGradient!,map=(p:Point)=>screen(applyMatrix(m,{x:p.x*n.width,y:p.y*n.height}));return {start:map(g.start),end:map(g.end),stops:g.stops.map(s=>({...s,p:map({x:g.start.x+(g.end.x-g.start.x)*s.offset,y:g.start.y+(g.end.y-g.start.y)*s.offset})}))};});
let gradientDrag:{id:string;side:'start'|'end';original:FillGradient;inverse:Matrix;offset:Point;width:number;height:number;pointerId:number}|null=null;
function startGradientHandle(e:PointerEvent,side:'start'|'end'){
 const n=gradientNode.value;if(!n||!n.width||!n.height||props.busy||drag||pathDrag||gradientDrag||e.button!==0)return;
 e.preventDefault();e.stopPropagation();wrapper.value?.focus();
 try{const inverse=invert(worldMatrix(doc.value,n.id)),g=n.fillGradient!,p=applyMatrix(inverse,world(eventPoint(e))),a=g[side];
  props.editor.beginTransaction('Edit gradient');gradientDrag={id:n.id,side,original:structuredClone(g),inverse,offset:{x:a.x-p.x/n.width,y:a.y-p.y/n.height},width:n.width,height:n.height,pointerId:e.pointerId};wrapper.value!.setPointerCapture(e.pointerId);
 }catch(error){cancelGradient();emit('error',String(error));}
}
function moveGradientHandle(e:PointerEvent):boolean{
 const d=gradientDrag;if(!d||d.pointerId!==e.pointerId)return false;
 try{const p=applyMatrix(d.inverse,world(eventPoint(e))),q={x:Math.max(-10,Math.min(10,p.x/d.width+d.offset.x)),y:Math.max(-10,Math.min(10,p.y/d.height+d.offset.y))},other=d.original[d.side==='start'?'end':'start'];
  if(Math.hypot(q.x-other.x,q.y-other.y)>=1e-5)props.editor.update(d.id,{fillGradient:{...d.original,[d.side]:q}});
 }catch(error){cancelGradient();emit('error',String(error));}return true;
}
function finishGradientHandle(e:PointerEvent):boolean{
 const d=gradientDrag;if(!d||d.pointerId!==e.pointerId)return false;moveGradientHandle(e);if(gradientDrag){gradientDrag=null;props.editor.commitTransaction();if(wrapper.value?.hasPointerCapture(e.pointerId))wrapper.value.releasePointerCapture(e.pointerId);}return true;
}
function cancelGradient(){const d=gradientDrag;if(!d)return;gradientDrag=null;if(props.editor.inTransaction)props.editor.cancelTransaction();if(wrapper.value?.hasPointerCapture(d.pointerId))wrapper.value.releasePointerCapture(d.pointerId);}
const outlines = computed(() => selected.value.map(id => {
 const bounds = localBounds(doc.value, id), matrix = worldMatrix(doc.value, id);
 return { id, node: doc.value.nodes[id], bounds, points: boundsCorners(bounds).map(p => screen(applyMatrix(matrix, p))) };
}));
const selectionFrame = computed(() => {
 if (!outlines.value.length) return null;
 if (outlines.value.length === 1) return { ...outlines.value[0], multi: false };
 const bounds = unionBounds(selected.value.map(id => nodeBounds(doc.value, id)));
 return { id: '', node: undefined, bounds, points: boundsCorners(bounds).map(screen), multi: true };
});
const groupOutline = computed(() => editingGroup.value && doc.value.nodes[editingGroup.value] ? boundsCorners(localBounds(doc.value, editingGroup.value)).map(p => screen(applyMatrix(worldMatrix(doc.value, editingGroup.value!), p))) : null);
const rotatePoint = computed(() => {
 const p = selectionFrame.value?.points; if (!p) return null;
 const x = (p[0].x + p[1].x) / 2, y = (p[0].y + p[1].y) / 2, dx = p[1].x - p[0].x, dy = p[1].y - p[0].y, length = Math.hypot(dx, dy) || 1;
 return { x: x + dy / length * 28, y: y - dx / length * 28, base: { x, y } };
});
const prototypeDrag=ref<{sourceId:string;pointerId:number;start:Point;end:Point}|null>(null);
const connectorSource=computed(()=>{
 if(!props.prototypeMode||props.tool!=='select'||selected.value.length!==1)return null;
 const id=selected.value[0];return containingScreen(doc.value,id)?id:null;
});
function connectorPoint(id:string,side:'left'|'right'):Point{
 const b=nodeBounds(doc.value,id);return screen({x:side==='right'?b.x+b.width:b.x,y:b.y+b.height/2});
}
function connectionPath(a:Point,b:Point){const bend=Math.max(38,Math.abs(b.x-a.x)*.48);return 'M '+a.x+' '+a.y+' C '+(a.x+bend)+' '+a.y+' '+(b.x-bend)+' '+b.y+' '+b.x+' '+b.y;}
const prototypeLines=computed(()=>{
 if(!props.prototypeMode)return [];
 const page=props.editor.pageId;
 return (doc.value.prototype?.interactions??[]).filter(e=>e.targetId&&screenFrame(doc.value,e.targetId)?.parentId===page&&containingScreen(doc.value,e.sourceId)?.parentId===page&&effectiveState(doc.value,e.sourceId).visible&&effectiveState(doc.value,e.targetId).visible).map(e=>({id:e.id,sourceId:e.sourceId,d:connectionPath(connectorPoint(e.sourceId,'right'),connectorPoint(e.targetId!,'left'))}));
});
const connectorHandle=computed(()=>connectorSource.value?{...connectorPoint(connectorSource.value,'right'),x:connectorPoint(connectorSource.value,'right').x+14}:null);
function beginPrototypeLink(e:PointerEvent){
 const sourceId=connectorSource.value,start=connectorHandle.value;
 if(!sourceId||!start||props.busy||e.button!==0)return;
 e.preventDefault();e.stopPropagation();(e.currentTarget as Element).setPointerCapture(e.pointerId);
 prototypeDrag.value={sourceId,pointerId:e.pointerId,start,end:eventPoint(e)};
}
function movePrototypeLink(e:PointerEvent){if(prototypeDrag.value?.pointerId===e.pointerId)prototypeDrag.value={...prototypeDrag.value,end:eventPoint(e)};}
function endPrototypeLink(e:PointerEvent){
 const d=prototypeDrag.value;prototypeDrag.value=null;if(!d||d.pointerId!==e.pointerId)return;
 const point=world(eventPoint(e)),source=containingScreen(doc.value,d.sourceId);
 const target=[...(doc.value.nodes[props.editor.pageId]?.children??[])].reverse().find(id=>{
  const n=screenFrame(doc.value,id);return !!n&&n.id!==source?.id&&playableScreen(doc.value,n.id)&&containsPoint({x:0,y:0,width:n.width,height:n.height},applyMatrix(invert(worldMatrix(doc.value,id)),point));
 });
 if(target)emit('prototypeLink',d.sourceId,target);
}
watch(()=>[props.prototypeMode,props.busy,props.editor.pageId],()=>{prototypeDrag.value=null;});
// Pixel gestures operate on intrinsic pixel coordinates, independent of scene scale/rotation.
const pixelNode=computed(()=>{props.revision;const n=props.editor.selection.length===1?doc.value.nodes[props.editor.selection[0]]:undefined;return props.pixelMode&&n?.raster&&n.width>0&&n.height>0&&!effectiveState(doc.value,n.id).locked&&effectiveState(doc.value,n.id).visible?n:undefined;});
const pixelSelection=ref<PixelSelection|null>(null),pixelCursor=ref<Point|null>(null);
const selectionPreview=ref<PixelSelection|null>(null);
const cloneSource=ref<Point|null>(null),clonePicking=ref(false);
function pickCloneSource(){cancelPixel();clonePicking.value=true;wrapper.value?.focus();}
const cloneMarker=computed(()=>(props.pixelTool==='clone'||props.pixelTool==='heal')&&props.pixelTarget!=='mask'&&pixelNode.value&&cloneSource.value?pixelScreen(pixelNode.value,cloneSource.value):null);
let rasterPreview:RasterPreview|undefined,rasterPending=false;
type PixelGesture={id:string;pointerId:number;revision:number;start:Point;last:Point;kind:'paint'|'rectangle'|'ellipse'|'lasso'|'move';target?:'pixels'|'mask'|'retouch';retouchId?:string;heal?:boolean;draft?:RasterDraft;brush?:BrushSettings;cloneOffset?:Point;initialSelection?:PixelSelection|null;points?:Point[]};
let pixelGesture:PixelGesture|null=null;
function setPixelSelection(s:PixelSelection|null){pixelSelection.value=s;emit('pixelSelection',s);}
function pixelPoint(n:SceneNode,p:Point):Point{
 const local=applyMatrix(invert(worldMatrix(doc.value,n.id)),world(p));
 return {x:local.x*n.raster!.pixelWidth/n.width,y:local.y*n.raster!.pixelHeight/n.height};
}
function pixelScreen(n:SceneNode,p:Point):Point{return screen(applyMatrix(worldMatrix(doc.value,n.id),{x:p.x*n.width/n.raster!.pixelWidth,y:p.y*n.height/n.raster!.pixelHeight}));}
function clampPixel(n:SceneNode,p:Point){return {x:Math.max(0,Math.min(n.raster!.pixelWidth,p.x)),y:Math.max(0,Math.min(n.raster!.pixelHeight,p.y))};}
function pixelSelectionShape(kind:'rectangle'|'ellipse',a:Point,b:Point):PixelSelection{return {kind,x:Math.floor(Math.min(a.x,b.x)),y:Math.floor(Math.min(a.y,b.y)),width:Math.ceil(Math.max(a.x,b.x))-Math.floor(Math.min(a.x,b.x)),height:Math.ceil(Math.max(a.y,b.y))-Math.floor(Math.min(a.y,b.y))};}
function pixelShapePoints(n:SceneNode,s:PixelSelection):Point[]{
 if(s.kind==='lasso')return s.points.map(p=>pixelScreen(n,p));
 if(s.kind==='rectangle')return boundsCorners(s).map(p=>pixelScreen(n,p));
 return Array.from({length:64},(_,i)=>{const angle=2*Math.PI*i/64;return pixelScreen(n,{x:s.x+s.width/2+Math.cos(angle)*s.width/2,y:s.y+s.height/2+Math.sin(angle)*s.height/2});});
}
const pixelOutline=computed(()=>pixelNode.value&&(selectionPreview.value??pixelSelection.value)?pixelShapePoints(pixelNode.value,(selectionPreview.value??pixelSelection.value)!):[]);
const pixelLayerOutline=computed(()=>pixelNode.value?boundsCorners({x:0,y:0,width:pixelNode.value.raster!.pixelWidth,height:pixelNode.value.raster!.pixelHeight}).map(p=>pixelScreen(pixelNode.value!,p)):[]);
const brushOutline=computed(()=>{
 const n=pixelNode.value,p=pixelCursor.value,b=props.brush;if(!n||!p||!b||!['brush','pencil','eraser','clone','heal'].includes(props.pixelTool??'')||props.busy)return [];
 return pixelShapePoints(n,{kind:'ellipse',x:p.x-b.size/2,y:p.y-b.size/2,width:b.size,height:b.size});
});
watch(()=>[doc.value.id,props.editor.pageId,pixelNode.value?.id,pixelNode.value?.raster?.pixelWidth,pixelNode.value?.raster?.pixelHeight,props.pixelMode].join(':'),()=>{cancelPixel();setPixelSelection(null);pixelCursor.value=null;cloneSource.value=null;clonePicking.value=false;});
watch(()=>[props.pixelTool,props.pixelTarget,props.retouchId],()=>{cancelPixel();pixelCursor.value=null;clonePicking.value=false;cloneSource.value=null;});
watch(()=>props.effectPreview,schedule);
watch(()=>props.revision,()=>{if(pixelGesture&&pixelGesture.revision!==props.editor.documentRevision)cancelPixel();});
function cancelPixel(){
 const g=pixelGesture;pixelGesture=null;selectionPreview.value=null;
 if(!rasterPending)rasterPreview=undefined;
 if(g&&wrapper.value?.hasPointerCapture(g.pointerId))wrapper.value.releasePointerCapture(g.pointerId);
 schedule();
}
function pixelDown(e:PointerEvent,p:Point):boolean{
 if(!props.pixelMode||props.pixelTool==='hand')return false;
 const n=pixelNode.value,tool=props.pixelTool;
 if(tool==='select'||!n){const hit=pick(world(p),true);if(hit&&doc.value.nodes[hit]?.raster)select([hit]);return true;}
 if(!n||!tool)return true;
 const local=pixelPoint(n,p),r=n.raster!;
 if(local.x<0||local.y<0||local.x>=r.pixelWidth||local.y>=r.pixelHeight)return true;
 const start=clampPixel(n,local);
 if(tool==='brush'||tool==='pencil'||tool==='eraser'||tool==='clone'||tool==='heal'){
  if(tool==='clone'||tool==='heal'){
   if(props.pixelTarget==='mask')return true;
   if(e.altKey||clonePicking.value||!cloneSource.value){cloneSource.value={...start};clonePicking.value=false;return true;}
  }
  if(!props.brush)return true;
  const target=props.pixelTarget??'pixels';
  if(target==='mask'&&(!n.mask||!n.mask.enabled))return true;
  const retouchId=target==='retouch'?props.retouchId:undefined;
  const draft=props.editor.rasterDraft(n.id,target,retouchId),brush:BrushSettings={...props.brush,mode:tool==='clone'||tool==='heal'?'brush':tool};
  if(target==='mask'){
   brush.color='#000000';
   const reveal=tool==='eraser',erase=n.mask!.inverted?!reveal:reveal;
   brush.mode=erase?'eraser':tool==='pencil'?'pencil':'brush';
  }
  const cloneOffset=(tool==='clone'||tool==='heal')&&cloneSource.value?{x:Math.floor(cloneSource.value.x)-Math.floor(start.x),y:Math.floor(cloneSource.value.y)-Math.floor(start.y)}:undefined;
  draft.stroke(start,start,brush,pixelSelection.value,true,cloneOffset,tool==='heal');
  pixelGesture={id:n.id,pointerId:e.pointerId,revision:props.editor.documentRevision,start,last:start,kind:'paint',target,retouchId,draft,brush,cloneOffset,heal:tool==='heal'};
  rasterPreview={nodeId:n.id,data:r,changed:draft.changed,target,retouchId};schedule();
 }else if(tool==='move'){
  if(props.pixelTarget==='mask')return true;
  if(!pixelSelection.value||!selectionContains(pixelSelection.value,start.x,start.y))return true;
  pixelGesture={id:n.id,pointerId:e.pointerId,revision:props.editor.documentRevision,start,last:start,kind:'move',initialSelection:pixelSelection.value};
 }else{
  pixelGesture={id:n.id,pointerId:e.pointerId,revision:props.editor.documentRevision,start,last:start,kind:tool,points:tool==='lasso'?[start]:undefined};
  selectionPreview.value=tool==='lasso'?{kind:'lasso',points:[start]}:pixelSelectionShape(tool,start,start);
 }
 return true;
}
function pixelMove(e:PointerEvent,p:Point):boolean{
 if(!props.pixelMode)return false;
 const n=pixelNode.value;if(n)pixelCursor.value=pixelPoint(n,p);
 const g=pixelGesture;if(!g)return false;if(g.pointerId!==e.pointerId)return true;
 if(!n||n.id!==g.id||props.editor.documentRevision!==g.revision){cancelPixel();return true;}
 const raw=pixelPoint(n,p),current=g.kind==='paint'?raw:clampPixel(n,raw);
 try{
  if(g.kind==='paint'){g.draft!.stroke(g.last,current,g.brush!,pixelSelection.value,false,g.cloneOffset,g.heal);schedule();}
  else if(g.kind==='lasso'){
   const points=g.points!;if(Math.hypot(current.x-g.last.x,current.y-g.last.y)>=.75&&points.length<2048)points.push(current);
   selectionPreview.value={kind:'lasso',points:[...points,current]};
  }else if(g.kind==='move'){const dx=Math.round(current.x-g.start.x),dy=Math.round(current.y-g.start.y);selectionPreview.value=translateSelection(g.initialSelection!,dx,dy);}
  else selectionPreview.value=pixelSelectionShape(g.kind,g.start,current);
  g.last=current;
 }catch(error){cancelPixel();emit('error',String(error));}
 return true;
}
async function commitPixels(id:string,draft:RasterDraft,revision:number,options:{kind?:'paint'|'copy'|'crop';offset?:Point;name?:string;target?:'pixels'|'mask'|'retouch';retouchId?:string}={}){
 rasterPending=true;emit('pixelBusy',true);
 try{if(options.target==='mask')await props.editor.commitMaskDraft(id,draft,revision);else if(options.target==='retouch'&&options.retouchId)await props.editor.commitRetouchDraft(id,options.retouchId,draft,revision);else await props.editor.commitRasterDraft(id,draft,revision,options);return true;}
 catch(e){emit('error',String(e));return false;}
 finally{rasterPending=false;rasterPreview=undefined;emit('pixelBusy',false);schedule();}
}
function pixelUp(e:PointerEvent,p:Point):boolean{
 const g=pixelGesture;if(!g||e.pointerId!==g.pointerId)return false;
 pixelMove(e,p);if(pixelGesture!==g)return true;
 pixelGesture=null;if(wrapper.value?.hasPointerCapture(e.pointerId))wrapper.value.releasePointerCapture(e.pointerId);
 if(g.kind==='paint'){void commitPixels(g.id,g.draft!,g.revision,{target:g.target,retouchId:g.retouchId});}
 else if(g.kind==='move'){const dx=Math.round(g.last.x-g.start.x),dy=Math.round(g.last.y-g.start.y);selectionPreview.value=null;void pixelOperation('move',dx,dy);}
 else{const s=selectionPreview.value;selectionPreview.value=null;const n=pixelNode.value;if(n&&s){const b=selectionBounds(s,n.raster!);setPixelSelection(b.width&&b.height&&(s.kind!=='lasso'||s.points.length>=3)?s:null);}}
 return true;
}
async function pixelOperation(kind:'clear'|'copy'|'crop'|'select-all'|'deselect'|'move',dx=0,dy=0){
 const n=pixelNode.value;if(!n||props.busy||rasterPending)return;
 if(kind==='select-all'){setPixelSelection({kind:'rectangle',x:0,y:0,width:n.raster!.pixelWidth,height:n.raster!.pixelHeight});return;}
 if(kind==='deselect'){setPixelSelection(null);return;}
 const s=pixelSelection.value;if(!s)return;
 cancelPixel();
 try{
  const target=props.pixelTarget??'pixels',retouchId=target==='retouch'?props.retouchId:undefined,draft=props.editor.rasterDraft(n.id,target,retouchId),rev=props.editor.documentRevision;
  if(target==='mask'){
   if(kind==='clear'&&n.mask?.enabled){if(n.mask.inverted)draft.fillSelection(s);else draft.clearSelection(s);await commitPixels(n.id,draft,rev,{target});}
   return;
  }
  if(kind==='clear'){draft.clearSelection(s);await commitPixels(n.id,draft,rev,{target,retouchId});}
  if(kind==='move'){if(!dx&&!dy)return;draft.moveSelection(s,dx,dy);if(await commitPixels(n.id,draft,rev,{target,retouchId}))setPixelSelection(translateSelection(s,dx,dy));}
  if(target==='retouch')return;
  if(kind==='copy'){const copy=draft.copySelection(s);if(await commitPixels(n.id,copy,rev,{kind:'copy',name:n.name+' '+t('duplicate')}))setPixelSelection(null);}
  if(kind==='crop'){if(n.photo&&s.kind!=='rectangle')throw Error('Photo objects require a rectangular crop');const b=selectionBounds(s,n.raster!);const cropped=draft.copySelection(s,true);if(await commitPixels(n.id,cropped,rev,{kind:'crop',offset:{x:b.x,y:b.y}}))setPixelSelection(null);}
 }catch(error){emit('error',String(error));}
}
function hasPixelGesture(){return !!pixelGesture;}
const labels = computed(() => doc.value.nodes[props.editor.pageId]?.children.map(id => doc.value.nodes[id]).filter(n => n.type === 'frame' && n.visible).map(n => ({ id: n.id, name: n.name, p: screen(applyMatrix(worldMatrix(doc.value, n.id), { x: 0, y: 0 })) })) ?? []);
const guideViews = computed(() => pageGuides.value.map(g => ({ ...g, pixel: (g.axis === 'x' ? viewport.x : viewport.y) + g.position * viewport.zoom })));
const guideLabel = computed(() => guideViews.value.find(g => g.id === (activeGuide.value ?? hoveredGuide.value)));
const renderedSnapLines = computed(() => snapLines.value.map((line, i) => {
 const position = (line.axis === 'x' ? viewport.x : viewport.y) + line.position * viewport.zoom;
 const offset = line.axis === 'x' ? viewport.y : viewport.x, extent = line.axis === 'x' ? size.height : size.width;
 const start = line.start === undefined ? rulerInset.value : offset + line.start * viewport.zoom - 8;
 const end = line.end === undefined ? extent : offset + line.end * viewport.zoom + 8;
 return { id: i, x1: line.axis === 'x' ? position : start, x2: line.axis === 'x' ? position : end, y1: line.axis === 'y' ? position : start, y2: line.axis === 'y' ? position : end, kind: line.kind };
}));
function rulerTicks(axis: SnapAxis): { pixel: number; value: number; major: boolean }[] {
 const length = axis === 'x' ? size.width : size.height, offset = axis === 'x' ? viewport.x : viewport.y;
 const desired = 80 / viewport.zoom, magnitude = 10 ** Math.floor(Math.log10(desired));
 const majorStep = [1, 2, 5, 10].find(v => v * magnitude >= desired)! * magnitude, step = majorStep / 5;
 const first = Math.floor((rulerInset.value - offset) / viewport.zoom / step), last = Math.ceil((length - offset) / viewport.zoom / step), ticks = [];
 for (let i = first; i <= last && ticks.length < 2000; i++) ticks.push({ pixel: offset + i * step * viewport.zoom, value: Math.round(i * step * 1000) / 1000, major: i % 5 === 0 });
 return ticks;
}
const xTicks = computed(() => rulerTicks('x')), yTicks = computed(() => rulerTicks('y'));
function renderFrame() {
 animation = 0; if (!renderer || disposed) return;
 const activeRenderer = renderer, generation = renderGeneration, settling = generation === lastDrawnGeneration;
 try {
  activeRenderer.render(doc.value, props.editor.assets, viewport, { pageId: props.editor.pageId, background: colors[props.theme], grid: props.showGrid, gridColor: gridColors[props.theme],rasterPreview,effectPreview:props.effectPreview });
  lastDrawnGeneration = generation; emit('status', { ...activeRenderer.diagnostics, backend: activeRenderer.backend });
  // The bounded follow-up frame presents the latest on-demand WebKit GPU state.
  // New invalidations coalesce; one unchanged final submission ends the loop.
  if (!disposed && renderer === activeRenderer && activeRenderer.backend === 'gpu' && !settling && !animation) animation = requestAnimationFrame(renderFrame);
 } catch (e) { failure.value = String(e); }
}
function schedule() { if (disposed) return; renderGeneration++; if (!animation) animation = requestAnimationFrame(renderFrame); }
function measure() { if (!wrapper.value) return; const b = wrapper.value.getBoundingClientRect(); size.width = b.width; size.height = b.height; renderer?.resize(b.width, b.height, window.devicePixelRatio || 1); schedule(); }
async function initialize() {
 const gen = ++initGeneration; loading.value = true; failure.value = ''; renderer?.dispose(); renderer = undefined;
 try {
  const next = await initRenderer(canvas.value!, { wasmUrl: '/wasm/canvaskit.wasm', fontUrls: ['/fonts/NotoSans-Regular.ttf', '/fonts/NotoSansCJKsc-Regular.otf', '/fonts/NotoSansArabic-Regular.ttf'], backend: props.backend, onStatus: s => { if (gen === initGeneration) { emit('status', { ...s }); if (s.state === 'ready' && renderer) schedule(); if (s.state === 'error') failure.value = s.message || t('renderingError'); } } });
  if (disposed || gen !== initGeneration) { next.dispose(); return; }
  renderer = next; loading.value = false; measure(); schedule();
 } catch (e) { if (gen === initGeneration) { failure.value = String(e); loading.value = false; } }
}
function zoomTo(value: number, anchor: Point = { x: size.width / 2, y: size.height / 2 }) {
 if (drag) cancel(); const point = world(anchor); viewport.zoom = Math.max(0.02, Math.min(16, value)); viewport.x = anchor.x - point.x * viewport.zoom; viewport.y = anchor.y - point.y * viewport.zoom; emit('zoom', viewport.zoom); schedule();
}
function fitBounds(b: Bounds) {
 if (drag) cancel(); const inset = rulerInset.value;
 if (b.width === 0 || b.height === 0) { viewport.x = 80; viewport.y = 80; viewport.zoom = 1; }
 else { viewport.zoom = Math.min(1.5, Math.max(0.02, Math.min((size.width - inset - 120) / b.width, (size.height - inset - 120) / b.height))); viewport.x = inset + (size.width - inset - b.width * viewport.zoom) / 2 - b.x * viewport.zoom; viewport.y = inset + (size.height - inset - b.height * viewport.zoom) / 2 - b.y * viewport.zoom; }
 emit('zoom', viewport.zoom); schedule();
}
function fit() { fitBounds(documentBounds(doc.value, props.editor.pageId)); }
function fitSelection() { if (selected.value.length) fitBounds(unionBounds(selected.value.map(id => nodeBounds(doc.value, id)))); }
function snapTargets(excluded: string[] = [], excludeGuideIds: string[] = []): SnapTargets {
 return collectSnapTargets(doc.value, props.editor.pageId, excluded, { objects: props.snapObjects, guides: props.snapGuides, grid: props.snapGrid, gridSize: 20, excludeGuideIds });
}
function bypass(e: Pick<MouseEvent, 'ctrlKey' | 'metaKey'>): boolean { return !props.snapEnabled || e.ctrlKey || e.metaKey; }
/** Shift-constrained endpoints stay on their original ray even when they snap. */
function snappedEndpoint(point: Point, targets: SnapTargets, e: PointerEvent, rayOrigin?: Point): Point {
 const result = snapPoint(point, targets, viewport.zoom, { disabled: bypass(e) });
 if (!rayOrigin) { snapLines.value = result.lines; return result.point; }
 const direction = { x: point.x - rayOrigin.x, y: point.y - rayOrigin.y }, length = Math.hypot(direction.x, direction.y);
 let best: { distance: number; point: Point } | undefined;
 for (const line of result.lines) {
  const component = direction[line.axis]; if (Math.abs(component) < 1e-9) continue;
  const amount = (line.position - rayOrigin[line.axis]) / component, distance = Math.abs(amount - 1) * length;
  if (amount < 0 || distance > 6 / viewport.zoom + 1e-8 || best && distance >= best.distance) continue;
  best = { distance, point: { x: rayOrigin.x + direction.x * amount, y: rayOrigin.y + direction.y * amount } };
 }
 const snapped = best?.point ?? point;
 snapLines.value = result.lines.filter(line => Math.abs(snapped[line.axis] - line.position) < 1e-6);
 return snapped;
}
function promoteHit(id: string, direct = false): string {
 if (direct) return id;
 let n = doc.value.nodes[id], result = id;
 while (n?.parentId && n.parentId !== editingGroup.value) { n = doc.value.nodes[n.parentId]; if (n?.type === 'group') result = n.id; }
 return result;
}
function pick(p: Point, direct = false): string | null {
 const hit = hitTest(doc.value, props.editor.pageId, p, 3 / viewport.zoom);
 if (!hit) return null;
 if (editingGroup.value && !descendants(doc.value, editingGroup.value).includes(hit)) editingGroup.value = null;
 return promoteHit(hit, direct);
}
function enterGroup(id: string) {
 if (doc.value.nodes[id]?.type !== 'group' || effectiveState(doc.value, id).locked) return;
 cancel(); editingGroup.value = id; activeGuide.value = null; select([]);
}
function exitGroup() { const id = editingGroup.value; editingGroup.value = null; if (id && doc.value.nodes[id]) select([id]); }
function doubleClick(e: MouseEvent) {
 if(props.pixelMode)return;
 if(props.tool==='nodes'&&!props.busy){insertPathAnchor(e);return;}
 if (props.busy || loading.value || props.tool !== 'select') return;
 const p = world(eventPoint(e)); let hit = pick(p, e.ctrlKey || e.metaKey);
 if (!hit) { exitGroup(); return; }
 if (doc.value.nodes[hit].type === 'group') { enterGroup(hit); hit = pick(p); if (hit) select([hit]); }
 if (hit && doc.value.nodes[hit].type === 'text') { select([hit]); emit('editText', hit); }
 if(hit&&doc.value.nodes[hit].type==='path'){select([hit]);emit('tool','nodes');}
}
function chooseParent(p: Point, type: Tool, nested=false): string {
 if (type === 'frame'&&!nested) return props.editor.pageId;
 if (editingGroup.value && doc.value.nodes[editingGroup.value] && !effectiveState(doc.value, editingGroup.value).locked) return editingGroup.value;
 const hit = hitTest(doc.value, props.editor.pageId, p, 0); let n = hit ? doc.value.nodes[hit] : undefined;
 while (n) { if (n.type === 'frame' && !effectiveState(doc.value, n.id).locked) return n.id; n = n.parentId ? doc.value.nodes[n.parentId] : undefined; }
 return props.editor.pageId;
}
function snapshotNodes(): SceneNode[] { return topLevelSelection(props.editor.document, props.editor.selection).filter(id => !effectiveState(props.editor.document, id).locked).map(id => structuredClone(props.editor.document.nodes[id])); }
function snapshotTransforms(nodes: SceneNode[]): Record<string, Matrix> { return Object.fromEntries(nodes.map(n => [n.id, [...n.transform] as Matrix])); }
function beginGesture(label: string) { props.editor.beginTransaction(label); gestureTransaction = true; }
function finishGesture() { props.editor.commitTransaction(); gestureTransaction = false; }
function beginMove(e: PointerEvent, p: Point, label = 'Move') {
 const nodes = snapshotNodes(); if (!nodes.length) return;
 beginGesture(e.altKey ? 'Duplicate and move' : label);
 drag = { kind: 'move', start: world(p), last: p, initial: p, nodes, pointerId: e.pointerId, bounds: unionBounds(nodes.map(n => nodeBounds(doc.value, n.id))), initialTransforms: snapshotTransforms(nodes), duplicateRequested: e.altKey, layoutParent:nodes.length===1&&isFlowChild(doc.value.nodes,nodes[0].id)?nodes[0].parentId!:undefined };
}
function operationFailed(error: unknown) { cancel(); emit('error', error instanceof Error ? error.message : String(error)); }
function pointerDown(e: PointerEvent) {
 if (props.busy || rasterPending || loading.value || failure.value || e.button === 2 || drag || pathDrag || gradientDrag || pixelGesture) return;
 wrapper.value?.focus(); e.preventDefault(); const p = eventPoint(e), w = world(p), ed = props.editor;
 wrapper.value!.setPointerCapture(e.pointerId); activeGuide.value = null; snapLines.value = [];
 try {
  if (e.button === 1 || space.value || props.tool === 'hand'||props.pixelMode&&props.pixelTool==='hand') { drag = { kind: 'pan', start: p, last: p, initial: { x: viewport.x, y: viewport.y }, nodes: [], pointerId: e.pointerId }; return; }
  if(pixelDown(e,p)){if(!pixelGesture&&wrapper.value?.hasPointerCapture(e.pointerId))wrapper.value.releasePointerCapture(e.pointerId);return;}
  if(props.tool==='gradient'){wrapper.value!.releasePointerCapture(e.pointerId);return;}
  if(props.tool==='pen'){penDown(e,p,w);return;}
  if(props.tool==='nodes'){
   const n=pathNode.value;
   const nearest=n?nearestSegment(pathOverlay.value,p):null;
   if(!n||!nearest||nearest.distance>9){const hit=pick(w,true);if(hit&&pathKinds.has(doc.value.nodes[hit].type))select([hit]);else if(!n)select([]);}
   pathAnchor.value=null;wrapper.value!.releasePointerCapture(e.pointerId);return;
  }
  if (props.tool === 'select') {
   let hit = pick(w, e.ctrlKey || e.metaKey);
   const frameHit = hit && doc.value.nodes[hit].type === 'frame' && !ed.selection.includes(hit) ? hit : undefined;
   if (frameHit) hit = null;
   if (hit) {
    const current = ed.selection;
    if (e.shiftKey) { select(current.includes(hit) ? current.filter(id => id !== hit) : [...current, hit]); if (!ed.selection.includes(hit)) return; }
    else if (!current.includes(hit)) select([hit]);
    beginMove(e, p);
   } else { const before = e.shiftKey ? [...ed.selection] : []; select(before); drag = { kind: 'marquee', start: p, last: p, initial: w, nodes: [], selection: before, frameHit, pointerId: e.pointerId }; marquee.value = { x: p.x, y: p.y, width: 0, height: 0 }; }
   return;
  }
  const targets = snapTargets(), start = snapPoint(w, targets, viewport.zoom, { disabled: bypass(e) });
  const parentId = chooseParent(w, props.tool, e.ctrlKey||e.metaKey), basis = worldMatrix(doc.value, parentId), inverse = invert(basis), local = applyMatrix(inverse, start.point);
  beginGesture('Create object');
  const opts: Partial<SceneNode> = { parentId, name: t(props.tool), transform: [1, 0, 0, 1, local.x, local.y], width: 1, height: 1 };
  if (shapeTools.has(props.tool)) Object.assign(opts, shapeGeometry(props.tool as ShapeTool, local, local, { sides: props.polygonSides, points: props.starPoints }));
  if (props.tool === 'text') Object.assign(opts, { text: t('newText'), width: 260, height: 64, fontSize: 32 });
  if (props.tool === 'frame') Object.assign(opts, { fill: '#ffffff', clip: true });
  const id = ed.create(shapeTools.has(props.tool) ? 'path' : props.tool as NodeKind, opts);
  snapLines.value = start.lines;
  drag = { kind: 'draw', start: local, last: p, initial: p, nodes: [], id, inverse, basis, targets, drawTool: props.tool, pointerId: e.pointerId };
 } catch (error) { operationFailed(error); }
}
function drawPatch(d: Drag, point: Point, e: PointerEvent): Partial<SceneNode> {
 let local = applyMatrix(d.inverse!, point), dx = local.x - d.start.x, dy = local.y - d.start.y;
 if (e.shiftKey) {
  if (d.drawTool === 'line' || d.drawTool === 'arrow') { const length = Math.hypot(dx, dy), angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI / 4; dx = Math.cos(angle) * length; dy = Math.sin(angle) * length; }
  else { const side = Math.max(Math.abs(dx), Math.abs(dy)); dx = Math.sign(dx || 1) * side; dy = Math.sign(dy || 1) * side; }
  local = { x: d.start.x + dx, y: d.start.y + dy };
 }
 local = applyMatrix(d.inverse!, snappedEndpoint(applyMatrix(d.basis!, local), d.targets!, e, e.shiftKey ? applyMatrix(d.basis!, d.start) : undefined));
 if (shapeTools.has(d.drawTool!)) return shapeGeometry(d.drawTool as ShapeTool, d.start, local, { fromCenter: e.altKey, sides: props.polygonSides, points: props.starPoints });
 const b = drawBounds(d.start, local, { fromCenter: e.altKey });
 return { transform: [1, 0, 0, 1, b.x, b.y], width: b.width, height: b.height };
}
function applyResize(d: Drag, p: Point, e: PointerEvent) {
 p = { x: p.x + (d.handleOffset?.x ?? 0), y: p.y + (d.handleOffset?.y ?? 0) };
 const b = d.bounds!, corner = d.corner!, leftCorner = corner === 0 || corner === 3, topCorner = corner === 0 || corner === 1;
 const anchor = e.altKey ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : { x: leftCorner ? b.x + b.width : b.x, y: topCorner ? b.y + b.height : b.y };
 const aspect = Math.max(1e-6, b.width) / Math.max(1e-6, b.height), minimum = e.altKey ? 0.5 : 1;
 function constrain(point: Point): Point {
  let x = leftCorner ? Math.min(point.x, anchor.x - minimum) : Math.max(point.x, anchor.x + minimum);
  let y = topCorner ? Math.min(point.y, anchor.y - minimum) : Math.max(point.y, anchor.y + minimum);
  if (e.shiftKey) { const width = Math.max(Math.abs(x - anchor.x), Math.abs(y - anchor.y) * aspect); x = anchor.x + (leftCorner ? -1 : 1) * width; y = anchor.y + (topCorner ? -1 : 1) * width / aspect; }
  return { x, y };
 }
 let local = constrain(applyMatrix(d.inverse!, p));
 local = constrain(applyMatrix(d.inverse!, snappedEndpoint(applyMatrix(d.basis!, local), d.targets!, e, e.shiftKey ? applyMatrix(d.basis!, anchor) : undefined)));
 const width = Math.abs(local.x - anchor.x) * (e.altKey ? 2 : 1), height = Math.abs(local.y - anchor.y) * (e.altKey ? 2 : 1);
 const left = e.altKey ? anchor.x - width / 2 : Math.min(local.x, anchor.x), top = e.altKey ? anchor.y - height / 2 : Math.min(local.y, anchor.y);
 if (d.nodes.length === 1 && d.nodes[0].type !== 'group') {
  const node = d.nodes[0]; props.editor.update(node.id, { transform: multiply(node.transform, [1, 0, 0, 1, left, top]), width, height });
 } else {
  const sx = width / Math.max(1e-6, b.width), sy = height / Math.max(1e-6, b.height), scale: Matrix = [sx, 0, 0, sy, left - b.x * sx, top - b.y * sy];
  const delta = multiply(d.basis!, multiply(scale, d.inverse!));
  props.editor.transformSelection(delta, { nodeIds: d.nodes.map(n => n.id), initialTransforms: d.initialTransforms });
 }
}
function outsideCanvas(p: Point): boolean { return p.x < rulerInset.value || p.y < rulerInset.value || p.x > size.width || p.y > size.height; }
function pointerMove(e: PointerEvent) {
 if(pixelMove(e,eventPoint(e)))return;
 if(moveGradientHandle(e))return;
 if (pathPointerMove(e)) return;
 if (!drag) return;
 const d = drag, p = eventPoint(e), w = world(p), ed = props.editor; d.last = p;
 try {
  if (d.kind === 'pan') { viewport.x = d.initial.x + p.x - d.start.x; viewport.y = d.initial.y + p.y - d.start.y; schedule(); return; }
  if (d.kind === 'marquee') { marquee.value = { x: Math.min(p.x, d.start.x), y: Math.min(p.y, d.start.y), width: Math.abs(p.x - d.start.x), height: Math.abs(p.y - d.start.y) }; return; }
  if (d.kind === 'guide') {
   const snapped = snapPoint(w, d.targets!, viewport.zoom, { disabled: bypass(e), axes: [d.guideAxis!] }); snapLines.value = snapped.lines;
   ed.updateGuide(d.id!, snapped.point[d.guideAxis!]); guideOutside.value = outsideCanvas(p); return;
  }
  if (d.kind === 'move') {
   if (!d.moved && Math.hypot(p.x - d.initial.x, p.y - d.initial.y) < 2) return;
   d.moved = true;
   if (d.duplicateRequested && !d.duplicated) { ed.duplicateSelection({ x: 0, y: 0 }); d.nodes = snapshotNodes(); d.initialTransforms = snapshotTransforms(d.nodes); d.duplicated = true; emit('select', [...ed.selection]); }
   if(d.layoutParent&&d.nodes.length===1){
    const current=ed.document,n=current.nodes[d.nodes[0].id],parent=current.nodes[d.layoutParent];
    if(n&&parent?.layout&&isFlowChild(current.nodes,n.id)){
     const local=applyMatrix(invert(worldMatrix(current,parent.id)),w),horizontal=parent.layout.direction==='horizontal',axis=horizontal?'x':'y',extent=horizontal?'width':'height';
     const siblings=parent.children.filter(id=>id!==n.id&&current.nodes[id].visible&&isFlowChild(current.nodes,id));
     const index=siblings.filter(id=>{const b=layoutBox(current.nodes,id);return local[axis]>b[axis]+b[extent]/2;}).length;
     ed.reorderLayoutChild(n.id,index);
     const after=ed.document,b=layoutBox(after.nodes,n.id),matrix=worldMatrix(after,parent.id),screenPoint=(p:Point)=>screen(applyMatrix(matrix,p));
     layoutInsertion.value=horizontal?{a:screenPoint({x:b.x,y:0}),b:screenPoint({x:b.x,y:parent.height})}:{a:screenPoint({x:0,y:b.y}),b:screenPoint({x:parent.width,y:b.y})};
     snapLines.value=[];return;
    }
   }
   if(d.nodes.some(n=>isFlowChild(ed.document.nodes,n.id)))return;
   d.targets ??= snapTargets(d.nodes.map(n => n.id));
   let dx = w.x - d.start.x, dy = w.y - d.start.y, axes: SnapAxis[] = ['x', 'y'];
   if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) { dy = 0; axes = ['x']; } else { dx = 0; axes = ['y']; } }
   const snapped = snapBounds({ ...d.bounds!, x: d.bounds!.x + dx, y: d.bounds!.y + dy }, d.targets, viewport.zoom, { disabled: bypass(e), axes });
   snapLines.value = snapped.lines; dx += snapped.delta.x; dy += snapped.delta.y;
   ed.transformSelection([1, 0, 0, 1, dx, dy], { nodeIds: d.nodes.map(n => n.id), initialTransforms: d.initialTransforms }); return;
  }
  if (d.kind === 'draw') { if (d.drawTool !== 'text') ed.update(d.id!, drawPatch(d, w, e)); return; }
  if (d.kind === 'resize') { applyResize(d, w, e); return; }
  if (d.kind === 'rotate') {
   const center = d.center!; let angle = Math.atan2(w.y - center.y, w.x - center.x) - d.angle!;
   if (e.shiftKey) angle = Math.round(angle / (Math.PI / 4)) * Math.PI / 4;
   const cos = Math.cos(angle), sin = Math.sin(angle), delta: Matrix = [cos, sin, -sin, cos, center.x - cos * center.x + sin * center.y, center.y - sin * center.x - cos * center.y];
   ed.transformSelection(delta, { nodeIds: d.nodes.map(n => n.id), initialTransforms: d.initialTransforms });
  }
 } catch (error) { operationFailed(error); }
}
function pointerUp(e: PointerEvent) {
 if(pixelUp(e,eventPoint(e)))return;
 if(finishGradientHandle(e))return;
 if (pathPointerUp(e)) return;
 if (!drag) return;
 const p = eventPoint(e); if (p.x !== drag.last.x || p.y !== drag.last.y) pointerMove(e);
 if (!drag) return;
 const d = drag, ed = props.editor; let returnToSelect = false;
 try {
  if (d.kind === 'marquee' && marquee.value) {
   const b = marquee.value, origin = world({ x: b.x, y: b.y });
   if (d.frameHit && b.width < 3 && b.height < 3) select([...(d.selection ?? []), d.frameHit]);
   else {
    const scope = editingGroup.value ? new Set(descendants(doc.value, editingGroup.value)) : null;
    const ids = boxSelect(doc.value, ed.pageId, { ...origin, width: b.width / viewport.zoom, height: b.height / viewport.zoom }).filter(id => !scope || scope.has(id)).map(id => promoteHit(id, e.ctrlKey || e.metaKey));
    select([...(d.selection ?? []), ...ids]);
   }
  } else if (d.kind === 'draw') {
   const node = doc.value.nodes[d.id!];
   if (node && Math.hypot(d.last.x - d.initial.x, d.last.y - d.initial.y) < 3 && node.type !== 'text') {
    if (shapeTools.has(d.drawTool!)) ed.update(node.id, shapeGeometry(d.drawTool as ShapeTool, d.start, { x: d.start.x + 160, y: d.start.y + (d.drawTool === 'line' || d.drawTool === 'arrow' ? 0 : 120) }, { constrain: e.shiftKey, fromCenter: e.altKey, sides: props.polygonSides, points: props.starPoints }));
    else { const b = drawBounds(d.start, { x: d.start.x + (node.type === 'frame' ? 800 : 160), y: d.start.y + (node.type === 'frame' ? 600 : 120) }, { constrain: e.shiftKey, fromCenter: e.altKey }); ed.update(node.id, { transform: [1, 0, 0, 1, b.x, b.y], width: b.width, height: b.height }); }
   }
   finishGesture(); returnToSelect = true;
  } else if (d.kind === 'guide') { if (outsideCanvas(p)) { ed.removeGuide(d.id!); activeGuide.value = null; } finishGesture(); }
  else if (['move', 'resize', 'rotate'].includes(d.kind)) finishGesture();
  drag = null; layoutInsertion.value=null; marquee.value = null; snapLines.value = []; guideOutside.value = false;
  if (wrapper.value?.hasPointerCapture(e.pointerId)) wrapper.value.releasePointerCapture(e.pointerId);
  if (returnToSelect) emit('tool', 'select');
 } catch (error) { operationFailed(error); }
}
function cancel() {
 cancelPixel();
 prototypeDrag.value=null;
 cancelGradient();
 cancelPathDrag();penDraft.value=null;
 const pointerId = drag?.pointerId;
 if (gestureTransaction && props.editor.inTransaction) props.editor.cancelTransaction();
 gestureTransaction = false;
 drag = null; layoutInsertion.value=null; marquee.value = null; snapLines.value = []; guideOutside.value = false;
 if (activeGuide.value && !pageGuides.value.some(g => g.id === activeGuide.value)) activeGuide.value = null;
 if (pointerId !== undefined && wrapper.value?.hasPointerCapture(pointerId)) wrapper.value.releasePointerCapture(pointerId);
}
function captureLost(e:PointerEvent){if(gradientDrag?.pointerId===e.pointerId||pathDrag?.pointerId===e.pointerId||drag?.pointerId===e.pointerId||pixelGesture?.pointerId===e.pointerId)cancel();}
function startFrameDrag(e: PointerEvent, id: string) {
 if (props.busy || loading.value || effectiveState(doc.value, id).locked || drag) return;
 e.preventDefault(); e.stopPropagation(); wrapper.value?.focus(); wrapper.value!.setPointerCapture(e.pointerId); activeGuide.value = null;
 try { select([id]); beginMove(e, eventPoint(e), 'Move frame'); } catch (error) { operationFailed(error); }
}
function startHandle(e: PointerEvent, kind: 'resize' | 'rotate', corner = 2) {
 const frame = selectionFrame.value; if (props.busy || !frame || drag) return;
 e.preventDefault(); e.stopPropagation(); wrapper.value?.focus(); wrapper.value!.setPointerCapture(e.pointerId); activeGuide.value = null;
 const nodes = snapshotNodes(), basis = nodes.length === 1 ? worldMatrix(doc.value, nodes[0].id) : identity(), bounds = frame.bounds, p = eventPoint(e), w = world(p);
 const center = applyMatrix(basis, { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }), handle = applyMatrix(basis, boundsCorners(bounds)[corner]);
 try {
  beginGesture(kind === 'resize' ? 'Resize' : 'Rotate');
  drag = { kind, start: w, last: p, initial: p, nodes, inverse: invert(basis), basis, corner, bounds, center, handleOffset: { x: handle.x - w.x, y: handle.y - w.y }, angle: Math.atan2(w.y - center.y, w.x - center.x), pointerId: e.pointerId, initialTransforms: snapshotTransforms(nodes), targets: snapTargets(nodes.map(n => n.id)) };
 } catch (error) { operationFailed(error); }
}
function startGuide(e: PointerEvent, axis: SnapAxis, id?: string) {
 if (props.busy || props.pixelMode || loading.value || failure.value || props.guidesLocked || drag || e.button !== 0) return;
 e.preventDefault(); e.stopPropagation(); wrapper.value?.focus(); wrapper.value!.setPointerCapture(e.pointerId);
 try {
  select([]); beginGesture(id ? 'Move guide' : 'Create guide');
  const p = eventPoint(e), w = world(p), guideId = id ?? props.editor.addGuide(axis, w[axis]); activeGuide.value = guideId;
  drag = { kind: 'guide', start: w, last: p, initial: p, nodes: [], id: guideId, guideAxis: axis, targets: snapTargets([], [guideId]), pointerId: e.pointerId };
  guideOutside.value = outsideCanvas(p);
 } catch (error) { operationFailed(error); }
}
function deleteGuide(id = activeGuide.value) {
 if (!id || props.busy || props.guidesLocked) return; cancel(); props.editor.removeGuide(id); if (activeGuide.value === id) activeGuide.value = null;
}
function clearGuides() { if (props.busy || props.guidesLocked) return; cancel(); props.editor.clearGuides(); activeGuide.value = null; }
function contextMenu(e: MouseEvent, guideId?: string) {
 e.preventDefault(); e.stopPropagation(); if (props.busy||props.pixelMode) return;
 const point = world(eventPoint(e));
 if (guideId) activeGuide.value = guideId;
 else { activeGuide.value = null; const hit = pick(point, e.ctrlKey || e.metaKey); if (hit && !props.editor.selection.includes(hit)) select([hit]); }
 emit('contextmenu', { clientX: e.clientX, clientY: e.clientY, world: point, selection: [...props.editor.selection], ...(guideId ? { guideId } : {}) });
}
function wheel(e: WheelEvent) {
 e.preventDefault(); if (drag||pathDrag||gradientDrag||pixelGesture) return;
 if (e.shiftKey) { viewport.x -= e.deltaY; viewport.y -= e.deltaX; schedule(); }
 else zoomTo(viewport.zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.008 : 0.0015)), eventPoint(e));
}
function keyDown(e: KeyboardEvent) {
 if(props.busy)return;
 if(e.key==='Escape'&&props.pixelMode&&pixelGesture){e.preventDefault();cancelPixel();return;}
 if(e.key==='Escape'&&prototypeDrag.value){e.preventDefault();prototypeDrag.value=null;return;}
 const target = e.target instanceof Element ? e.target : null;
 if (target?.closest('input,textarea,select,[contenteditable=true]')) return;
 if (e.code === 'Space' && !target?.closest('button,a[href],summary,[role=button],[role=menuitem],[role=menuitemcheckbox],[role=tab]')) { e.preventDefault(); space.value = true; }
 if (e.key === 'Escape') {
  if (drag || gestureTransaction) { e.preventDefault(); cancel(); }
  else if (activeGuide.value) { e.preventDefault(); activeGuide.value = null; }
  else if (editingGroup.value) { e.preventDefault(); exitGroup(); }
 }
 if ((e.key === 'Delete' || e.key === 'Backspace') && activeGuide.value && !props.busy && !props.guidesLocked) { e.preventDefault(); e.stopImmediatePropagation(); deleteGuide(); }
}
function keyUp(e: KeyboardEvent) { if (e.code === 'Space') space.value = false; }
function blur() { space.value = false; if(drag||pathDrag||gradientDrag||prototypeDrag.value||pixelGesture)cancel(); }
watch(() => [props.revision, props.theme, props.showGrid], schedule);
watch(() => props.backend, () => { if (canvas.value) void initialize(); });
watch(() => props.tool, () => { if (drag||pathDrag||gradientDrag||penDraft.value) cancel();pathAnchor.value=null; });
watch(() => props.busy, busy => { if (busy) cancel(); });
watch(() => `${doc.value.id}:${props.editor.pageId}`, () => { cancel(); editingGroup.value = null; activeGuide.value = null; fit(); });
watch(() => props.revision, () => {
 if (editingGroup.value) {
  const scope = new Set(descendants(doc.value, editingGroup.value));
  if (!doc.value.nodes[editingGroup.value] || props.editor.selection.some(id => !scope.has(id))) editingGroup.value = null;
 }
 if (activeGuide.value && (props.editor.selection.length || !pageGuides.value.some(g => g.id === activeGuide.value))) activeGuide.value = null;
});
onMounted(async () => { resizeObserver = new ResizeObserver(measure); resizeObserver.observe(wrapper.value!); window.addEventListener('keydown', keyDown); window.addEventListener('keyup', keyUp); window.addEventListener('blur', blur); window.addEventListener('resize', measure); await initialize(); await nextTick(); fit(); });
onBeforeUnmount(() => { disposed = true; initGeneration++; cancel(); cancelAnimationFrame(animation); resizeObserver?.disconnect(); renderer?.dispose(); window.removeEventListener('keydown', keyDown); window.removeEventListener('keyup', keyUp); window.removeEventListener('blur', blur); window.removeEventListener('resize', measure); });
defineExpose({ fit, fitSelection, zoomTo, cancel, viewport, getRenderer: () => renderer, center: () => world({ x: size.width / 2, y: size.height / 2 }), schedule, deleteGuide, clearGuides, getActiveGuide: () => activeGuide.value, enterGroup, exitGroup, handlePathKey, finishPen, pathMode, togglePathClosed, deletePathAnchor, booleanPaths, pixelOperation, hasPixelGesture, pickCloneSource });
</script>
<template>
 <div ref="wrapper" class="canvas-viewport" data-testid="canvas-viewport" tabindex="0" :class="{ 'pan-cursor': space || tool === 'hand'||pixelMode&&pixelTool==='hand', 'draw-cursor': !['hand', 'select'].includes(tool)||pixelMode&&pixelTool!=='hand'&&pixelTool!=='select', 'pixel-canvas':pixelMode }"
  @pointerdown="pointerDown" @pointermove="pointerMove" @pointerleave="pixelCursor=null" @pointerup="pointerUp" @pointercancel="cancel" @lostpointercapture="captureLost"
  @dblclick="doubleClick" @wheel="wheel" @dragover.prevent @drop.prevent="emit('drop', Array.from($event.dataTransfer?.files ?? []))" @contextmenu="contextMenu($event)">
  <canvas ref="canvas" class="artwork-canvas" data-testid="artwork-canvas" :aria-label="t('design')" />
  <svg class="canvas-overlay" :width="size.width" :height="size.height" :viewBox="`0 0 ${size.width} ${size.height}`">
   <defs v-if="prototypeMode"><marker id="prototype-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto" markerUnits="userSpaceOnUse"><path d="M 0 0 L 6 3 L 0 6 Z" fill="#448ff0"/></marker></defs>
   <g v-if="prototypeMode" class="prototype-canvas-connections" data-testid="prototype-canvas-connections">
    <path v-for="edge in prototypeLines" :key="edge.id" :d="edge.d" :class="{'prototype-connection-active':selected.includes(edge.sourceId)}" class="prototype-wire" marker-end="url(#prototype-arrow)" :data-testid="'prototype-wire-'+edge.id"/>
    <path v-if="prototypeDrag" :d="connectionPath(prototypeDrag.start,prototypeDrag.end)" class="prototype-wire prototype-connection-active" marker-end="url(#prototype-arrow)"/>
   </g>
   <polygon v-if="groupOutline" :points="groupOutline.map(p => `${p.x},${p.y}`).join(' ')" class="editing-group-outline" />
   <text v-for="label in (pixelMode?[]:labels)" :key="label.id" :x="label.p.x" :y="label.p.y - 10" class="frame-label" @pointerdown.stop="startFrameDrag($event, label.id)">{{ label.name }}</text>
   <g v-if="showGuides" class="page-guides">
    <g v-for="guide in guideViews" :key="guide.id" :data-guide-id="guide.id">
     <line :x1="guide.axis === 'x' ? guide.pixel : rulerInset" :x2="guide.axis === 'x' ? guide.pixel : size.width" :y1="guide.axis === 'y' ? guide.pixel : rulerInset" :y2="guide.axis === 'y' ? guide.pixel : size.height" class="page-guide" :class="{ active: guide.id === activeGuide, removing: guide.id === activeGuide && guideOutside, locked: guidesLocked }" />
     <line :x1="guide.axis === 'x' ? guide.pixel : rulerInset" :x2="guide.axis === 'x' ? guide.pixel : size.width" :y1="guide.axis === 'y' ? guide.pixel : rulerInset" :y2="guide.axis === 'y' ? guide.pixel : size.height" class="guide-hit" :style="{ pointerEvents: tool === 'select' && !pixelMode && !guidesLocked ? 'stroke' : 'none', cursor: guide.axis === 'x' ? 'ew-resize' : 'ns-resize' }" :data-testid="`guide-${guide.id}`" @pointerdown.stop="startGuide($event, guide.axis, guide.id)" @contextmenu="contextMenu($event, guide.id)" @mouseenter="hoveredGuide = guide.id" @mouseleave="hoveredGuide = null" />
    </g>
   </g>
   <line v-for="line in renderedSnapLines" :key="line.id" :x1="line.x1" :y1="line.y1" :x2="line.x2" :y2="line.y2" class="snap-line" data-testid="snap-line" />
   <polygon v-for="outline in (pixelMode||tool==='nodes'?[]:outlines)" :key="outline.id" :points="outline.points.map(p => `${p.x},${p.y}`).join(' ')" class="selection-outline" :class="{ 'member-outline': outlines.length > 1 }" />
   <template v-if="selectionFrame && tool === 'select'&&!pixelMode">
    <polygon v-if="selectionFrame.multi" :points="selectionFrame.points.map(p => `${p.x},${p.y}`).join(' ')" class="selection-outline combined-outline" data-testid="combined-selection" />
    <line v-if="rotatePoint" :x1="rotatePoint.base.x" :y1="rotatePoint.base.y" :x2="rotatePoint.x" :y2="rotatePoint.y" class="selection-outline" />
    <circle v-if="rotatePoint" :cx="rotatePoint.x" :cy="rotatePoint.y" r="4.5" class="transform-handle rotation-handle" data-testid="rotate-handle" @pointerdown.stop="startHandle($event, 'rotate')" />
    <rect v-for="(p, i) in selectionFrame.points" :key="i" :x="p.x - 4" :y="p.y - 4" width="8" height="8" class="transform-handle" :style="{ cursor: i % 2 ? 'nesw-resize' : 'nwse-resize' }" :data-testid="`resize-handle-${i}`" @pointerdown.stop="startHandle($event, 'resize', i)" />
   </template>
   <circle v-if="connectorHandle" :cx="connectorHandle.x" :cy="connectorHandle.y" r="6" class="prototype-connector" data-testid="prototype-connector" :aria-label="t('prototypeDestination')" @pointerdown.stop="beginPrototypeLink" @pointermove.stop="movePrototypeLink" @pointerup.stop="endPrototypeLink" @pointercancel.stop="prototypeDrag=null" @lostpointercapture.stop="prototypeDrag=null"/>
   <template v-if="tool==='pen'&&penDraft">
    <path :d="penOverlay" class="path-edit-outline" data-testid="pen-preview"/>
    <g v-for="(a,i) in penAnchors" :key="i">
     <line v-if="a.incoming" :x1="a.point.x" :y1="a.point.y" :x2="a.incoming.x" :y2="a.incoming.y" class="path-control-line"/>
     <line v-if="a.outgoing" :x1="a.point.x" :y1="a.point.y" :x2="a.outgoing.x" :y2="a.outgoing.y" class="path-control-line"/>
     <circle :cx="a.point.x" :cy="a.point.y" :r="i===0?5:3.5" class="path-anchor" :class="{ chosen:i===0 }" data-testid="pen-anchor"/>
    </g>
   </template>
   <template v-if="tool==='nodes'&&pathNode">
    <path :d="serializePath(pathOverlay)" class="path-edit-outline" data-testid="node-outline"/>
    <g v-for="(c,ci) in pathOverlay" :key="ci">
     <g v-for="(a,ai) in c.anchors" :key="ai">
      <rect :x="a.point.x-4" :y="a.point.y-4" width="8" height="8" class="path-anchor interactive" :class="{chosen:pathAnchor?.contour===ci&&pathAnchor?.anchor===ai}" :data-testid="`anchor-${ci}-${ai}`" @pointerdown.stop="startPathHandle($event,ci,ai)"/>
     </g>
    </g>
    <g v-if="selectedPathAnchor&&pathAnchor">
     <g v-for="side in (['incoming','outgoing'] as const)" :key="side">
      <template v-if="selectedPathAnchor[side]&&Math.hypot(selectedPathAnchor[side]!.x-selectedPathAnchor.point.x,selectedPathAnchor[side]!.y-selectedPathAnchor.point.y)>1">
       <line :x1="selectedPathAnchor.point.x" :y1="selectedPathAnchor.point.y" :x2="selectedPathAnchor[side]!.x" :y2="selectedPathAnchor[side]!.y" class="path-control-line"/>
       <circle :cx="selectedPathAnchor[side]!.x" :cy="selectedPathAnchor[side]!.y" r="5" class="path-control interactive" :data-testid="`control-${side}`" @pointerdown.stop="startPathHandle($event,pathAnchor!.contour,pathAnchor!.anchor,side)"/>
      </template>
     </g>
    </g>
   </template>
   <g v-if="gradientHandles" data-testid="gradient-handles">
    <line :x1="gradientHandles.start.x" :y1="gradientHandles.start.y" :x2="gradientHandles.end.x" :y2="gradientHandles.end.y" class="gradient-axis"/>
    <circle v-for="(stop,i) in gradientHandles.stops" :key="i" :cx="stop.p.x" :cy="stop.p.y" r="3" :fill="stop.color" class="gradient-stop-dot"/>
    <circle v-for="side in (['start','end'] as const)" :key="side" :cx="gradientHandles[side].x" :cy="gradientHandles[side].y" r="6" class="path-control interactive gradient-handle" :data-testid="`gradient-handle-${side}`" @pointerdown.stop="startGradientHandle($event,side)"/>
   </g>
   <polygon v-if="layoutOverlay&&tool==='select'" :points="layoutOverlay.map(p=>p.x+','+p.y).join(' ')" class="layout-padding-outline" data-testid="layout-padding-overlay"/>
   <polygon v-if="layoutInsertion" :points="layoutInsertionPoints(layoutInsertion.a,layoutInsertion.b)" class="layout-insertion-line" data-testid="layout-insertion"/>
   <g v-if="pixelMode" class="pixel-overlay">
    <polygon v-if="pixelLayerOutline.length" :points="pixelLayerOutline.map(p=>p.x+','+p.y).join(' ')" class="pixel-layer-outline"/>
    <polygon v-if="pixelOutline.length" :points="pixelOutline.map(p=>p.x+','+p.y).join(' ')" class="pixel-selection-outline" data-testid="pixel-selection-outline"/>
    <polygon v-if="pixelOutline.length" :points="pixelOutline.map(p=>p.x+','+p.y).join(' ')" class="pixel-selection-dashes"/>
    <g v-if="cloneMarker" data-testid="clone-source-marker" class="clone-source-marker" :transform="'translate('+cloneMarker.x+','+cloneMarker.y+')'"><circle r="7"/><path d="M -11 0 H 11 M 0 -11 V 11"/></g>
    <polygon v-if="brushOutline.length" :points="brushOutline.map(p=>p.x+','+p.y).join(' ')" class="pixel-brush-outline"/>
   </g>
   <rect v-if="marquee" v-bind="marquee" class="marquee" />
  </svg>
  <div v-if="showGuides && guideLabel" class="guide-coordinate" :class="{ removing: guideOutside }" :style="guideLabel.axis === 'x' ? { left: `${guideLabel.pixel + 7}px`, top: `${rulerInset + 6}px` } : { left: `${rulerInset + 6}px`, top: `${guideLabel.pixel + 7}px` }" data-testid="guide-coordinate">{{ guideLabel.axis.toUpperCase() }} {{ Math.round(guideLabel.position * 100) / 100 }}</div>
  <template v-if="showRulers">
   <svg class="canvas-ruler horizontal-ruler" :width="size.width" height="22" data-testid="horizontal-ruler" :aria-label="t('horizontalRuler')" @pointerdown.stop="startGuide($event, 'y')">
    <g v-for="tick in xTicks" :key="tick.value"><line :x1="tick.pixel" :x2="tick.pixel" :y1="tick.major ? 13 : 18" y2="22" /><text v-if="tick.major" :x="tick.pixel + 3" y="10">{{ tick.value }}</text></g>
   </svg>
   <svg class="canvas-ruler vertical-ruler" width="22" :height="size.height" data-testid="vertical-ruler" :aria-label="t('verticalRuler')" @pointerdown.stop="startGuide($event, 'x')">
    <g v-for="tick in yTicks" :key="tick.value"><line :y1="tick.pixel" :y2="tick.pixel" :x1="tick.major ? 13 : 18" x2="22" /><text v-if="tick.major" :transform="`translate(10 ${tick.pixel + 3}) rotate(-90)`">{{ tick.value }}</text></g>
   </svg>
   <div class="ruler-corner" @pointerdown.stop />
  </template>
  <button v-if="editingGroup && doc.nodes[editingGroup]" class="group-exit" :style="{ top: `${rulerInset + 8}px`, left: `${rulerInset + 8}px` }" @pointerdown.stop @click="exitGroup" data-testid="exit-group">← {{ t('exitGroup') }} · {{ doc.nodes[editingGroup].name }}</button>
  <div v-if="tool!=='pen'&&!doc.nodes[editor.pageId]?.children.length && !loading" class="canvas-empty"><span class="empty-symbol">＋</span><h2>{{ t('empty') }}</h2><p>{{ t('emptyHint') }}</p><div class="empty-keys"><kbd>F</kbd><kbd>R</kbd><kbd>O</kbd><kbd>T</kbd></div></div>
  <div v-if="tool==='pen'||tool==='nodes'" class="path-hint" data-testid="path-hint">
   {{t(tool==='pen'?'penHint':'nodesHint')}}
   <template v-if="tool==='pen'&&penDraft"><button @pointerdown.stop @click="finishPen(false)" data-testid="finish-pen">{{t('finishPath')}}</button><button @pointerdown.stop @click="finishPen(true)" :disabled="penDraft.anchors.length<3" data-testid="close-pen">{{t('closePath')}}</button></template>
   <template v-if="tool==='nodes'&&pathNode"><button @pointerdown.stop :disabled="!pathAnchor" @click="pathMode('corner')" data-testid="corner-node">{{t('cornerNode')}}</button><button @pointerdown.stop :disabled="!pathAnchor" @click="pathMode('smooth')" data-testid="smooth-node">{{t('smoothNode')}}</button><button @pointerdown.stop @click="togglePathClosed()" data-testid="toggle-path-closed">{{t('togglePath')}}</button></template>
  </div>
  <div v-if="loading" class="canvas-loading"><span class="spinner" />{{ t('loading') }}</div>
  <div v-if="failure" class="canvas-error"><strong>{{ t('renderingError') }}</strong><p>{{ failure }}</p><button @pointerdown.stop @click="initialize">{{ t('retry') }}</button></div>
 </div>
</template>
<style scoped>
.canvas-ruler{position:absolute;z-index:9;background:var(--panel);color:var(--muted);touch-action:none;user-select:none}.canvas-ruler line{stroke:var(--border-strong);stroke-width:1}.canvas-ruler text{fill:currentColor;font-size:9px;font-family:var(--font-mono);pointer-events:none}.horizontal-ruler{top:0;left:0;border-bottom:1px solid var(--border);cursor:ns-resize}.vertical-ruler{top:0;left:0;border-right:1px solid var(--border);cursor:ew-resize}.ruler-corner{position:absolute;top:0;left:0;width:22px;height:22px;background:var(--panel);z-index:10;border-right:1px solid var(--border);border-bottom:1px solid var(--border)}.page-guide{stroke:#25a9c1;stroke-width:1;fill:none;pointer-events:none;vector-effect:non-scaling-stroke}.page-guide.active{stroke:#56d8ed}.page-guide.locked{stroke-dasharray:5 3;opacity:.7}.page-guide.removing{stroke:var(--danger);stroke-dasharray:4 3}.guide-hit{stroke:transparent;stroke-width:10;fill:none}.snap-line{stroke:#e16d99;stroke-width:1;stroke-dasharray:3 2;pointer-events:none;vector-effect:non-scaling-stroke}.member-outline{opacity:.5}.editing-group-outline{stroke:var(--accent);stroke-dasharray:5 4;stroke-width:1;fill:none;opacity:.5;pointer-events:none}.guide-coordinate{position:absolute;z-index:8;background:#164c57;color:#dcfaff;border-radius:3px;padding:3px 5px;font:10px var(--font-mono);pointer-events:none;white-space:nowrap}.guide-coordinate.removing{background:var(--danger);color:#fff}.group-exit{position:absolute;z-index:8;padding:5px 8px;max-width:50%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:var(--panel);border:1px solid var(--border);box-shadow:0 2px 5px #0002;font-size:10px}
.path-edit-outline{fill:none;stroke:var(--selection,#6485e8);stroke-width:1.5;pointer-events:none;vector-effect:non-scaling-stroke}.path-anchor,.path-control{fill:var(--panel);stroke:var(--selection,#6485e8);stroke-width:1.5;pointer-events:none}.path-anchor.chosen{fill:var(--selection,#6485e8);stroke:var(--panel)}.path-anchor.interactive,.path-control.interactive{pointer-events:all;cursor:crosshair}.path-control-line{stroke:var(--selection,#6485e8);stroke-width:1;pointer-events:none}.path-hint{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);z-index:8;max-width:95%;display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:7px 10px;border:1px solid var(--border);border-radius:6px;background:var(--panel);color:var(--text);box-shadow:0 2px 8px #0003;font-size:11px}.path-hint button{padding:4px 7px;border:1px solid var(--border-strong);white-space:nowrap}
.gradient-axis{stroke:#fff;stroke-width:2;filter:drop-shadow(0 0 1px #000);pointer-events:none}.gradient-stop-dot{stroke:#fff;stroke-width:1;pointer-events:none}.gradient-handle{stroke:#1f75db;stroke-width:2;fill:white;cursor:grab}.layout-padding-outline{fill:none;stroke:#26b9a1;stroke-width:1;stroke-dasharray:5 3;pointer-events:none;vector-effect:non-scaling-stroke}.layout-insertion-line{fill:#26b9a1;pointer-events:none}.prototype-wire{fill:none;stroke:#448ff0;stroke-width:1.75;opacity:.62;pointer-events:none}.prototype-connection-active{stroke-width:2.5;opacity:1}.prototype-connector{fill:#448ff0;stroke:var(--panel);stroke-width:1.5;pointer-events:all;cursor:crosshair}
.pixel-overlay{pointer-events:none}.pixel-layer-outline{fill:none;stroke:#448ff0;stroke-width:1;pointer-events:none}.pixel-selection-outline{fill:none;stroke:white;stroke-width:1.5;pointer-events:none}.pixel-selection-dashes{fill:none;stroke:#141414;stroke-width:1.5;stroke-dasharray:5 5;pointer-events:none}.clone-source-marker{fill:none;stroke:#ffce73;stroke-width:1.5;filter:drop-shadow(0 0 1px black);pointer-events:none}.pixel-brush-outline{fill:none;stroke:white;stroke-width:1;filter:drop-shadow(0 0 1px black);pointer-events:none}
</style>
