<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { useI18n } from 'vue-i18n';
import { Editor } from '@design-ex/editor-core';
import { initRenderer, type Renderer } from '@design-ex/render-engine';
import { applyMatrix, invert, multiply, worldMatrix, nodeBounds, documentBounds, localBounds, boundsCorners, unionBounds, topLevelSelection, descendants, boxSelect, hitTest, effectiveState, identity, drawBounds, shapeGeometry, collectSnapTargets, snapPoint, snapBounds } from '@design-ex/document-model';
import type { Point, Matrix, SceneNode, Bounds, NodeKind, ShapeTool, SnapTargets, SnapLine, SnapAxis } from '@design-ex/document-model';

export type Tool = 'select' | 'frame' | 'rectangle' | 'ellipse' | 'path' | 'text' | 'hand' | 'line' | 'arrow' | 'triangle' | 'polygon' | 'star';
export interface CanvasContextMenu { clientX: number; clientY: number; world: Point; selection: string[]; guideId?: string }
const props = withDefaults(defineProps<{
 editor: Editor; revision: number; tool: Tool; theme: string; backend: 'auto' | 'gpu' | 'cpu'; busy: boolean;
 showRulers?: boolean; showGuides?: boolean; showGrid?: boolean; snapEnabled?: boolean;
 snapObjects?: boolean; snapGuides?: boolean; snapGrid?: boolean; guidesLocked?: boolean;
 polygonSides?: number; starPoints?: number;
}>(), { showRulers: true, showGuides: true, showGrid: true, snapEnabled: true, snapObjects: true, snapGuides: true, snapGrid: false, guidesLocked: false, polygonSides: 6, starPoints: 5 });
const emit = defineEmits<{ tool: [Tool]; zoom: [number]; status: [Record<string, unknown>]; drop: [File[]]; select: [string[]]; editText: [string]; contextmenu: [CanvasContextMenu]; error: [string] }>();
const { t } = useI18n();
const wrapper = ref<HTMLElement>(), canvas = ref<HTMLCanvasElement>();
const viewport = reactive({ x: 80, y: 80, zoom: 1 }), size = reactive({ width: 1, height: 1 });
const loading = ref(true), failure = ref(''), space = ref(false), marquee = ref<Bounds | null>(null);
const snapLines = ref<SnapLine[]>([]), activeGuide = ref<string | null>(null), hoveredGuide = ref<string | null>(null), guideOutside = ref(false), editingGroup = ref<string | null>(null);
let renderer: Renderer | undefined, resizeObserver: ResizeObserver, animation = 0, initGeneration = 0, disposed = false;
let renderGeneration = 0, lastDrawnGeneration = -1;
interface Drag {
 kind: 'pan' | 'move' | 'draw' | 'marquee' | 'resize' | 'rotate' | 'guide';
 start: Point; last: Point; initial: Point; nodes: SceneNode[]; pointerId: number;
 id?: string; corner?: number; inverse?: Matrix; basis?: Matrix; center?: Point; angle?: number; handleOffset?: Point;
 selection?: string[]; frameHit?: string; bounds?: Bounds; targets?: SnapTargets;
 initialTransforms?: Record<string, Matrix>; drawTool?: Tool; guideAxis?: SnapAxis;
 duplicateRequested?: boolean; duplicated?: boolean; moved?: boolean;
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
  activeRenderer.render(doc.value, props.editor.assets, viewport, { pageId: props.editor.pageId, background: colors[props.theme], grid: props.showGrid, gridColor: gridColors[props.theme] });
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
 if (props.busy || loading.value || props.tool !== 'select') return;
 const p = world(eventPoint(e)); let hit = pick(p, e.ctrlKey || e.metaKey);
 if (!hit) { exitGroup(); return; }
 if (doc.value.nodes[hit].type === 'group') { enterGroup(hit); hit = pick(p); if (hit) select([hit]); }
 if (hit && doc.value.nodes[hit].type === 'text') { select([hit]); emit('editText', hit); }
}
function chooseParent(p: Point, type: Tool): string {
 if (type === 'frame') return props.editor.pageId;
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
 drag = { kind: 'move', start: world(p), last: p, initial: p, nodes, pointerId: e.pointerId, bounds: unionBounds(nodes.map(n => nodeBounds(doc.value, n.id))), initialTransforms: snapshotTransforms(nodes), duplicateRequested: e.altKey };
}
function operationFailed(error: unknown) { cancel(); emit('error', error instanceof Error ? error.message : String(error)); }
function pointerDown(e: PointerEvent) {
 if (props.busy || loading.value || failure.value || e.button === 2 || drag) return;
 wrapper.value?.focus(); e.preventDefault(); const p = eventPoint(e), w = world(p), ed = props.editor;
 wrapper.value!.setPointerCapture(e.pointerId); activeGuide.value = null; snapLines.value = [];
 try {
  if (e.button === 1 || space.value || props.tool === 'hand') { drag = { kind: 'pan', start: p, last: p, initial: { x: viewport.x, y: viewport.y }, nodes: [], pointerId: e.pointerId }; return; }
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
  const parentId = chooseParent(w, props.tool), basis = worldMatrix(doc.value, parentId), inverse = invert(basis), local = applyMatrix(inverse, start.point);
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
  drag = null; marquee.value = null; snapLines.value = []; guideOutside.value = false;
  if (wrapper.value?.hasPointerCapture(e.pointerId)) wrapper.value.releasePointerCapture(e.pointerId);
  if (returnToSelect) emit('tool', 'select');
 } catch (error) { operationFailed(error); }
}
function cancel() {
 const pointerId = drag?.pointerId;
 if (gestureTransaction && props.editor.inTransaction) props.editor.cancelTransaction();
 gestureTransaction = false;
 drag = null; marquee.value = null; snapLines.value = []; guideOutside.value = false;
 if (activeGuide.value && !pageGuides.value.some(g => g.id === activeGuide.value)) activeGuide.value = null;
 if (pointerId !== undefined && wrapper.value?.hasPointerCapture(pointerId)) wrapper.value.releasePointerCapture(pointerId);
}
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
 if (props.busy || loading.value || failure.value || props.guidesLocked || drag || e.button !== 0) return;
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
 e.preventDefault(); e.stopPropagation(); if (props.busy) return;
 const point = world(eventPoint(e));
 if (guideId) activeGuide.value = guideId;
 else { activeGuide.value = null; const hit = pick(point, e.ctrlKey || e.metaKey); if (hit && !props.editor.selection.includes(hit)) select([hit]); }
 emit('contextmenu', { clientX: e.clientX, clientY: e.clientY, world: point, selection: [...props.editor.selection], ...(guideId ? { guideId } : {}) });
}
function wheel(e: WheelEvent) {
 e.preventDefault(); if (drag) return;
 if (e.shiftKey) { viewport.x -= e.deltaY; viewport.y -= e.deltaX; schedule(); }
 else zoomTo(viewport.zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.008 : 0.0015)), eventPoint(e));
}
function keyDown(e: KeyboardEvent) {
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
function blur() { space.value = false; cancel(); }
watch(() => [props.revision, props.theme, props.showGrid], schedule);
watch(() => props.backend, () => { if (canvas.value) void initialize(); });
watch(() => props.tool, () => { if (drag) cancel(); });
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
defineExpose({ fit, fitSelection, zoomTo, cancel, viewport, getRenderer: () => renderer, center: () => world({ x: size.width / 2, y: size.height / 2 }), schedule, deleteGuide, clearGuides, getActiveGuide: () => activeGuide.value, enterGroup, exitGroup });
</script>
<template>
 <div ref="wrapper" class="canvas-viewport" data-testid="canvas-viewport" tabindex="0" :class="{ 'pan-cursor': space || tool === 'hand', 'draw-cursor': !['hand', 'select'].includes(tool) }"
  @pointerdown="pointerDown" @pointermove="pointerMove" @pointerup="pointerUp" @pointercancel="cancel" @lostpointercapture="cancel"
  @dblclick="doubleClick" @wheel="wheel" @dragover.prevent @drop.prevent="emit('drop', Array.from($event.dataTransfer?.files ?? []))" @contextmenu="contextMenu($event)">
  <canvas ref="canvas" class="artwork-canvas" data-testid="artwork-canvas" :aria-label="t('design')" />
  <svg class="canvas-overlay" :width="size.width" :height="size.height" :viewBox="`0 0 ${size.width} ${size.height}`">
   <polygon v-if="groupOutline" :points="groupOutline.map(p => `${p.x},${p.y}`).join(' ')" class="editing-group-outline" />
   <text v-for="label in labels" :key="label.id" :x="label.p.x" :y="label.p.y - 10" class="frame-label" @pointerdown.stop="startFrameDrag($event, label.id)">{{ label.name }}</text>
   <g v-if="showGuides" class="page-guides">
    <g v-for="guide in guideViews" :key="guide.id" :data-guide-id="guide.id">
     <line :x1="guide.axis === 'x' ? guide.pixel : rulerInset" :x2="guide.axis === 'x' ? guide.pixel : size.width" :y1="guide.axis === 'y' ? guide.pixel : rulerInset" :y2="guide.axis === 'y' ? guide.pixel : size.height" class="page-guide" :class="{ active: guide.id === activeGuide, removing: guide.id === activeGuide && guideOutside, locked: guidesLocked }" />
     <line :x1="guide.axis === 'x' ? guide.pixel : rulerInset" :x2="guide.axis === 'x' ? guide.pixel : size.width" :y1="guide.axis === 'y' ? guide.pixel : rulerInset" :y2="guide.axis === 'y' ? guide.pixel : size.height" class="guide-hit" :style="{ pointerEvents: tool === 'select' && !guidesLocked ? 'stroke' : 'none', cursor: guide.axis === 'x' ? 'ew-resize' : 'ns-resize' }" :data-testid="`guide-${guide.id}`" @pointerdown.stop="startGuide($event, guide.axis, guide.id)" @contextmenu="contextMenu($event, guide.id)" @mouseenter="hoveredGuide = guide.id" @mouseleave="hoveredGuide = null" />
    </g>
   </g>
   <line v-for="line in renderedSnapLines" :key="line.id" :x1="line.x1" :y1="line.y1" :x2="line.x2" :y2="line.y2" class="snap-line" data-testid="snap-line" />
   <polygon v-for="outline in outlines" :key="outline.id" :points="outline.points.map(p => `${p.x},${p.y}`).join(' ')" class="selection-outline" :class="{ 'member-outline': outlines.length > 1 }" />
   <template v-if="selectionFrame && tool === 'select'">
    <polygon v-if="selectionFrame.multi" :points="selectionFrame.points.map(p => `${p.x},${p.y}`).join(' ')" class="selection-outline combined-outline" data-testid="combined-selection" />
    <line v-if="rotatePoint" :x1="rotatePoint.base.x" :y1="rotatePoint.base.y" :x2="rotatePoint.x" :y2="rotatePoint.y" class="selection-outline" />
    <circle v-if="rotatePoint" :cx="rotatePoint.x" :cy="rotatePoint.y" r="4.5" class="transform-handle rotation-handle" data-testid="rotate-handle" @pointerdown.stop="startHandle($event, 'rotate')" />
    <rect v-for="(p, i) in selectionFrame.points" :key="i" :x="p.x - 4" :y="p.y - 4" width="8" height="8" class="transform-handle" :style="{ cursor: i % 2 ? 'nesw-resize' : 'nwse-resize' }" :data-testid="`resize-handle-${i}`" @pointerdown.stop="startHandle($event, 'resize', i)" />
   </template>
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
  <div v-if="!doc.nodes[editor.pageId]?.children.length && !loading" class="canvas-empty"><span class="empty-symbol">＋</span><h2>{{ t('empty') }}</h2><p>{{ t('emptyHint') }}</p><div class="empty-keys"><kbd>F</kbd><kbd>R</kbd><kbd>O</kbd><kbd>T</kbd></div></div>
  <div v-if="loading" class="canvas-loading"><span class="spinner" />{{ t('loading') }}</div>
  <div v-if="failure" class="canvas-error"><strong>{{ t('renderingError') }}</strong><p>{{ failure }}</p><button @pointerdown.stop @click="initialize">{{ t('retry') }}</button></div>
 </div>
</template>
<style scoped>
.canvas-ruler{position:absolute;z-index:9;background:var(--panel);color:var(--muted);touch-action:none;user-select:none}.canvas-ruler line{stroke:var(--border-strong);stroke-width:1}.canvas-ruler text{fill:currentColor;font-size:9px;font-family:var(--font-mono);pointer-events:none}.horizontal-ruler{top:0;left:0;border-bottom:1px solid var(--border);cursor:ns-resize}.vertical-ruler{top:0;left:0;border-right:1px solid var(--border);cursor:ew-resize}.ruler-corner{position:absolute;top:0;left:0;width:22px;height:22px;background:var(--panel);z-index:10;border-right:1px solid var(--border);border-bottom:1px solid var(--border)}.page-guide{stroke:#25a9c1;stroke-width:1;fill:none;pointer-events:none;vector-effect:non-scaling-stroke}.page-guide.active{stroke:#56d8ed}.page-guide.locked{stroke-dasharray:5 3;opacity:.7}.page-guide.removing{stroke:var(--danger);stroke-dasharray:4 3}.guide-hit{stroke:transparent;stroke-width:10;fill:none}.snap-line{stroke:#e16d99;stroke-width:1;stroke-dasharray:3 2;pointer-events:none;vector-effect:non-scaling-stroke}.member-outline{opacity:.5}.editing-group-outline{stroke:var(--accent);stroke-dasharray:5 4;stroke-width:1;fill:none;opacity:.5;pointer-events:none}.guide-coordinate{position:absolute;z-index:8;background:#164c57;color:#dcfaff;border-radius:3px;padding:3px 5px;font:10px var(--font-mono);pointer-events:none;white-space:nowrap}.guide-coordinate.removing{background:var(--danger);color:#fff}.group-exit{position:absolute;z-index:8;padding:5px 8px;max-width:50%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:var(--panel);border:1px solid var(--border);box-shadow:0 2px 5px #0002;font-size:10px}
</style>
