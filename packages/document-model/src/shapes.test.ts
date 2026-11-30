import { describe, expect, it } from 'vitest';
import { flattenPath } from './index';
import { drawBounds, shapeGeometry } from './shapes';
import type { Point } from './types';

const actualPoints = (shape: ReturnType<typeof shapeGeometry>): Point[] => flattenPath(shape.pathData).flatMap(c => c.points).map(p => ({ x: shape.transform[4] + p.x / 100 * shape.width, y: shape.transform[5] + p.y / 100 * shape.height }));

describe('M1 creation geometry', () => {
  it('normalizes every drag direction and preserves Shift/center constraints', () => {
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const b = drawBounds({ x: 100, y: 100 }, { x: 100 + sx * 80, y: 100 + sy * 30 });
      expect(b).toEqual({ x: sx < 0 ? 20 : 100, y: sy < 0 ? 70 : 100, width: 80, height: 30 });
      const centered = drawBounds({ x: 100, y: 100 }, { x: 100 + sx * 80, y: 100 + sy * 30 }, { constrain: true, fromCenter: true });
      expect(centered).toEqual({ x: 20, y: 20, width: 160, height: 160 });
    }
  });

  it('retains exact directed endpoints for horizontal, vertical and reversed lines', () => {
    const start = { x: 200, y: 100 };
    for (const end of [{ x: 40, y: 100 }, { x: 200, y: -80 }, { x: 80, y: 220 }, { x: 200.2, y: 100 }]) {
      const shape = shapeGeometry('line', start, end), points = actualPoints(shape);
      expect(shape.width).toBeGreaterThan(0); expect(shape.height).toBeGreaterThan(0);
      expect(points[0].x).toBeCloseTo(start.x); expect(points[0].y).toBeCloseTo(start.y);
      expect(points[1].x).toBeCloseTo(end.x); expect(points[1].y).toBeCloseTo(end.y);
      expect(shape.fill).toBe('transparent'); expect(shape.strokeWidth).toBe(2);
    }
    const p = actualPoints(shapeGeometry('line', start, { x: 240, y: 150 }, { constrain: true, fromCenter: true }));
    expect(p[1].x - start.x).toBeCloseTo(p[1].y - start.y);
    expect((p[0].x + p[1].x) / 2).toBeCloseTo(start.x);
    expect((p[0].y + p[1].y) / 2).toBeCloseTo(start.y);
  });

  it('keeps the arrowhead at the directed end within its true local bounds', () => {
    for (const end of [{ x: 200, y: 0 }, { x: -200, y: 0 }, { x: 0, y: -200 }, { x: -80, y: 200 }]) {
      const shape = shapeGeometry('arrow', { x: 0, y: 0 }, end), contours = flattenPath(shape.pathData);
      expect(contours).toHaveLength(2);
      const p = actualPoints(shape);
      expect(p[1].x).toBeCloseTo(end.x); expect(p[1].y).toBeCloseTo(end.y);
      expect(p[3]).toEqual(p[1]);
      for (const point of contours.flatMap(c => c.points)) { expect(point.x).toBeGreaterThanOrEqual(0); expect(point.x).toBeLessThanOrEqual(100); expect(point.y).toBeGreaterThanOrEqual(0); expect(point.y).toBeLessThanOrEqual(100); }
      const direction = { x: end.x, y: end.y };
      for (const base of [p[2], p[4]]) expect((base.x - end.x) * direction.x + (base.y - end.y) * direction.y).toBeLessThan(0);
    }
  });

  it('creates bounded polygon/star presets and a real open Bézier curve', () => {
    const a = { x: 90, y: 70 }, b = { x: -30, y: -10 };
    for (const [tool, options, expected] of [['triangle', {}, 3], ['polygon', { sides: 12 }, 12], ['polygon', { sides: 100 }, 12], ['star', { points: 7 }, 14]] as const) {
      const shape = shapeGeometry(tool, a, b, options), contours = flattenPath(shape.pathData);
      expect(contours[0].closed).toBe(true); expect(contours[0].points).toHaveLength(expected);
      expect(shape.transform).toEqual([1, 0, 0, 1, -30, -10]); expect(shape.width).toBe(120); expect(shape.height).toBe(80);
      expect(Object.keys(shape).sort()).toEqual(['height', 'pathData', 'transform', 'width']);
    }
    const curve = shapeGeometry('path', a, b);
    expect(curve.pathData).toContain('C'); expect(flattenPath(curve.pathData)[0].closed).toBe(false); expect(curve.fill).toBe('transparent');
  });
});
