import type { Bounds, DesignDocument, Point } from './types';
import { descendants, nodeBounds } from './index';

export type SnapAxis = 'x' | 'y';
export interface SnapTarget { axis: SnapAxis; position: number; kind: 'object' | 'guide' | 'grid'; nodeId?: string; guideId?: string; start?: number; end?: number }
export interface SnapTargets { x: SnapTarget[]; y: SnapTarget[]; gridSize: number | null }
export interface SnapLine { axis: SnapAxis; position: number; kind: SnapTarget['kind']; start?: number; end?: number }
export interface SnapOptions { objects?: boolean; guides?: boolean; grid?: boolean; gridSize?: number; excludeGuideIds?: string[] }
export interface SnapQuery { disabled?: boolean; axes?: SnapAxis[] }
const anchors = (b: Bounds, axis: SnapAxis): number[] => axis === 'x' ? [b.x, b.x + b.width / 2, b.x + b.width] : [b.y, b.y + b.height / 2, b.y + b.height];
const other = (b: Bounds, axis: SnapAxis): [number, number] => axis === 'x' ? [b.y, b.y + b.height] : [b.x, b.x + b.width];
const overlap = (a: Bounds, b: Bounds): boolean => a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y;

/** Gather/sort once at gesture start. Locked visible objects remain valid targets. */
export function collectSnapTargets(doc: DesignDocument, pageId: string, excludedIds: string[] = [], options: SnapOptions = {}): SnapTargets {
  const result: SnapTargets = { x: [], y: [], gridSize: options.grid ? options.gridSize ?? 20 : null };
  if (result.gridSize !== null && (!Number.isFinite(result.gridSize) || result.gridSize <= 0)) throw new Error('Invalid snap grid');
  const excluded = new Set(excludedIds.flatMap(id => descendants(doc, id))), ancestorGroups = new Set<string>();
  for (const id of excludedIds) {
    let n = doc.nodes[id];
    while (n?.parentId) { n = doc.nodes[n.parentId]; if (n?.type === 'group') ancestorGroups.add(n.id); }
  }
  if (options.objects !== false) {
    const visit = (id: string, clip?: Bounds): void => {
      const n = doc.nodes[id]; if (!n || !n.visible || excluded.has(id)) return;
      const b = n.type === 'page' ? { x: 0, y: 0, width: 0, height: 0 } : nodeBounds(doc, id);
      if (n.type !== 'page' && clip && !overlap(b, clip)) return;
      if (n.type !== 'page' && !ancestorGroups.has(id)) {
        for (const axis of ['x', 'y'] as const) {
          const [start, end] = other(b, axis);
          for (const position of anchors(b, axis)) result[axis].push({ axis, position, kind: 'object', nodeId: id, start, end });
        }
      }
      let nextClip = clip;
      if (n.type === 'frame' && n.clip) {
        nextClip = clip ? { x: Math.max(clip.x, b.x), y: Math.max(clip.y, b.y), width: Math.max(0, Math.min(clip.x + clip.width, b.x + b.width) - Math.max(clip.x, b.x)), height: Math.max(0, Math.min(clip.y + clip.height, b.y + b.height) - Math.max(clip.y, b.y)) } : b;
      }
      for (const child of n.children) visit(child, nextClip);
    };
    visit(pageId);
  }
  if (options.guides !== false) {
    const excludedGuides = new Set(options.excludeGuideIds ?? []);
    for (const guide of doc.nodes[pageId]?.guides ?? []) if (!excludedGuides.has(guide.id)) result[guide.axis].push({ axis: guide.axis, position: guide.position, kind: 'guide', guideId: guide.id });
  }
  for (const axis of ['x', 'y'] as const) result[axis].sort((a, b) => a.position - b.position || rank(a) - rank(b));
  return result;
}

const rank = (t: SnapTarget): number => t.kind === 'guide' ? 0 : t.kind === 'object' ? 1 : 2;
function nearest(targets: SnapTarget[], position: number, tolerance: number): SnapTarget | undefined {
  const lowerBound = (value: number): number => {
    let lo = 0, hi = targets.length;
    while (lo < hi) { const mid = (lo + hi) >>> 1; if (targets[mid].position < value) lo = mid + 1; else hi = mid; }
    return lo;
  };
  const next = lowerBound(position), candidates = [targets[next]];
  // Same-position targets are priority sorted. Inspect only the first target at
  // each neighboring coordinate, even when thousands of objects share an edge.
  if (next > 0) candidates.push(targets[lowerBound(targets[next - 1].position)]);
  let best: SnapTarget | undefined;
  for (const t of candidates) {
    if (!t) continue;
    const distance = Math.abs(t.position - position), current = best ? Math.abs(best.position - position) : Infinity;
    if (distance > tolerance) continue;
    if (distance < current - 1e-9 || Math.abs(distance - current) < 1e-9 && rank(t) < rank(best!)) best = t;
  }
  return best;
}

function query(values: Record<SnapAxis, number[]>, source: Bounds, targets: SnapTargets, zoom: number, options: SnapQuery): { delta: Point; lines: SnapLine[] } {
  const delta = { x: 0, y: 0 }, lines: SnapLine[] = [];
  if (options.disabled) return { delta, lines };
  if (!Number.isFinite(zoom) || zoom <= 0) throw new Error('Invalid snap zoom');
  const tolerance = 6 / zoom;
  for (const axis of options.axes ?? ['x', 'y']) {
    let best: { target: SnapTarget; delta: number } | undefined;
    const consider = (target: SnapTarget | undefined, value: number): void => {
      if (!target) return;
      const d = target.position - value;
      if (Math.abs(d) > tolerance + 1e-9) return;
      if (!best || Math.abs(d) < Math.abs(best.delta) - 1e-9 || Math.abs(Math.abs(d) - Math.abs(best.delta)) < 1e-9 && rank(target) < rank(best.target)) best = { target, delta: d };
    };
    for (const value of values[axis]) consider(nearest(targets[axis], value, tolerance), value);
    // Grid aligns the leading edge/origin, not whichever center happens to be nearest.
    if (targets.gridSize) {
      const value = values[axis][0];
      consider({ axis, position: Math.round(value / targets.gridSize) * targets.gridSize, kind: 'grid' }, value);
    }
    if (best) {
      delta[axis] = best.delta;
      const t = best.target, [start, end] = other(source, axis);
      lines.push({ axis, position: t.position, kind: t.kind, ...(t.start === undefined ? {} : { start: Math.min(start, t.start), end: Math.max(end, t.end!) }) });
    }
  }
  return { delta, lines };
}

export function snapPoint(point: Point, targets: SnapTargets, zoom: number, options: SnapQuery = {}): { point: Point; delta: Point; lines: SnapLine[] } {
  const result = query({ x: [point.x], y: [point.y] }, { ...point, width: 0, height: 0 }, targets, zoom, options);
  return { ...result, point: { x: point.x + result.delta.x, y: point.y + result.delta.y } };
}
export function snapBounds(bounds: Bounds, targets: SnapTargets, zoom: number, options: SnapQuery = {}): { delta: Point; lines: SnapLine[] } {
  return query({ x: anchors(bounds, 'x'), y: anchors(bounds, 'y') }, bounds, targets, zoom, options);
}
