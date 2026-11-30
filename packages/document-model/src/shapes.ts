import type { Bounds, Matrix, Point } from './types';

/** Creation presets serialize only their resulting normalized path, never tool metadata. */
export type ShapeTool = 'line' | 'arrow' | 'triangle' | 'polygon' | 'star' | 'path';
export interface ShapeOptions {
  constrain?: boolean;
  fromCenter?: boolean;
  sides?: number;
  points?: number;
}
export interface ShapeGeometry {
  transform: Matrix;
  width: number;
  height: number;
  pathData: string;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
}

function checked(p: Point): void {
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new Error('Invalid shape point');
}

/** Positive dimensions and a top-left origin, for every drag direction. */
export function drawBounds(start: Point, end: Point, options: Pick<ShapeOptions, 'constrain' | 'fromCenter'> = {}): Bounds {
  checked(start); checked(end);
  let dx = end.x - start.x, dy = end.y - start.y;
  if (options.constrain) {
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    dx = Math.sign(dx || 1) * side; dy = Math.sign(dy || 1) * side;
  }
  if (options.fromCenter) {
    const width = Math.max(1, Math.abs(dx) * 2), height = Math.max(1, Math.abs(dy) * 2);
    return { x: start.x - width / 2, y: start.y - height / 2, width, height };
  }
  return { x: start.x + Math.min(0, dx), y: start.y + Math.min(0, dy), width: Math.max(1, Math.abs(dx)), height: Math.max(1, Math.abs(dy)) };
}

const format = (n: number): string => String(Math.round(n * 1e6) / 1e6);
const pair = (p: Point): string => `${format(p.x)} ${format(p.y)}`;
const count = (n: number | undefined, fallback: number): number => Math.max(3, Math.min(12, Number.isFinite(n) ? Math.round(n!) : fallback));

function normalize(points: Point[]): { points: Point[]; bounds: Bounds } {
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  let x = Math.min(...xs), y = Math.min(...ys);
  const dx = Math.max(...xs) - x, dy = Math.max(...ys) - y;
  const width = Math.max(1, dx), height = Math.max(1, dy);
  // A horizontal/vertical segment needs a nonzero schema dimension. Center that
  // dimension around the actual segment, preserving both exact drawn endpoints.
  x -= (width - dx) / 2; y -= (height - dy) / 2;
  return { bounds: { x, y, width, height }, points: points.map(p => ({ x: (p.x - x) / width * 100, y: (p.y - y) / height * 100 })) };
}

function polygonPath(vertices: Point[]): string {
  const { points } = normalize(vertices);
  return `M ${pair(points[0])} ${points.slice(1).map(p => `L ${pair(p)}`).join(' ')} Z`;
}

export function shapeGeometry(tool: ShapeTool, start: Point, end: Point, options: ShapeOptions = {}): ShapeGeometry {
  checked(start); checked(end);
  if (tool === 'line' || tool === 'arrow') {
    let dx = end.x - start.x, dy = end.y - start.y;
    if (options.constrain) {
      const length = Math.hypot(dx, dy), angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI / 4;
      dx = Math.cos(angle) * length; dy = Math.sin(angle) * length;
      if (Math.abs(dx) < 1e-9) dx = 0;
      if (Math.abs(dy) < 1e-9) dy = 0;
    }
    const a = options.fromCenter ? { x: start.x - dx, y: start.y - dy } : start;
    const b = { x: start.x + dx, y: start.y + dy };
    const vertices = [a, b];
    if (tool === 'arrow') {
      const length = Math.hypot(b.x - a.x, b.y - a.y), ux = length ? (b.x - a.x) / length : 1, uy = length ? (b.y - a.y) / length : 0;
      const head = Math.min(24, length * 0.3), half = head * 0.5;
      vertices.push({ x: b.x - ux * head - uy * half, y: b.y - uy * head + ux * half }, { x: b.x - ux * head + uy * half, y: b.y - uy * head - ux * half });
    }
    const { points: p, bounds: bnd } = normalize(vertices);
    const pathData = `M ${pair(p[0])} L ${pair(p[1])}` + (tool === 'arrow' ? ` M ${pair(p[2])} L ${pair(p[1])} L ${pair(p[3])}` : '');
    return { transform: [1, 0, 0, 1, bnd.x, bnd.y], width: bnd.width, height: bnd.height, pathData, fill: 'transparent', stroke: '#6485e8', strokeWidth: 2 };
  }

  const b = drawBounds(start, end, options);
  let pathData: string;
  if (tool === 'path') {
    // Deliberately an editable-size curve preset, not a free-form pen tool.
    pathData = 'M 0 100 C 0 0 100 100 100 0';
  } else {
    const points = tool === 'triangle' ? 3 : count(tool === 'star' ? options.points : options.sides, tool === 'star' ? 5 : 6);
    const vertices: Point[] = [];
    const total = tool === 'star' ? points * 2 : points;
    for (let i = 0; i < total; i++) {
      const angle = -Math.PI / 2 + i * Math.PI * 2 / total, radius = tool === 'star' && i % 2 ? 45 : 100;
      vertices.push({ x: Math.cos(angle) * radius, y: Math.sin(angle) * radius });
    }
    pathData = polygonPath(vertices);
  }
  return { transform: [1, 0, 0, 1, b.x, b.y], width: b.width, height: b.height, pathData,
    ...(tool === 'path' ? { fill: 'transparent', stroke: '#6485e8', strokeWidth: 2 } : {}) };
}
