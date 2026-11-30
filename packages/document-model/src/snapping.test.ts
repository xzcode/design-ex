import { describe, expect, it } from 'vitest';
import { createDocument, createNode } from './index';
import { collectSnapTargets, snapBounds, snapPoint } from './snapping';
import type { DesignDocument, SceneNode } from './types';

function add(d: DesignDocument, patch: Partial<SceneNode>, parentId = d.pageIds[0]): SceneNode {
  const node = createNode(patch.type ?? 'rectangle', { ...patch, parentId });
  d.nodes[node.id] = node; d.nodes[parentId].children.push(node.id); return node;
}

describe('M1 smart snapping', () => {
  it('gathers visible locked targets, excludes selected subtrees and unrelated pages', () => {
    const doc = createDocument(), page = doc.pageIds[0];
    const selected = add(doc, { type: 'group' }), child = add(doc, { width: 20, height: 20 }, selected.id);
    const locked = add(doc, { locked: true, transform: [1, 0, 0, 1, 100, 50], width: 80, height: 40 });
    const hidden = add(doc, { type: 'group', visible: false }), hiddenChild = add(doc, {}, hidden.id);
    const otherPage = createNode('page'); doc.nodes[otherPage.id] = otherPage; doc.pageIds.push(otherPage.id);
    const foreign = add(doc, {}, otherPage.id);
    const targets = collectSnapTargets(doc, page, [selected.id]);
    expect(targets.x.map(t => t.position)).toEqual([100, 140, 180]);
    expect(targets.x.every(t => t.nodeId === locked.id)).toBe(true);
    for (const id of [selected.id, child.id, hidden.id, hiddenChild.id, foreign.id]) expect(targets.y.some(t => t.nodeId === id)).toBe(false);
    doc.nodes[locked.id].transform[4] = 500;
    expect(snapPoint({ x: 104, y: 72 }, targets, 1).point).toEqual({ x: 100, y: 70 });
  });

  it('keeps tolerance at six CSS pixels at every zoom and allows temporary bypass', () => {
    const doc = createDocument(), node = add(doc, { width: 100, height: 100 });
    const targets = collectSnapTargets(doc, doc.pageIds[0]);
    for (const zoom of [0.25, 1, 4]) {
      expect(snapPoint({ x: 100 + 5.9 / zoom, y: 500 }, targets, zoom).point.x).toBe(100);
      expect(snapPoint({ x: 100 + 6.1 / zoom, y: 500 }, targets, zoom).delta.x).toBe(0);
    }
    expect(snapPoint({ x: 103, y: 52 }, targets, 1, { disabled: true })).toEqual({ point: { x: 103, y: 52 }, delta: { x: 0, y: 0 }, lines: [] });
    expect(targets.x[0].nodeId).toBe(node.id);
  });

  it('snaps moving edges/centers, prefers guides on ties, and supports axis constraints', () => {
    const doc = createDocument(), page = doc.pageIds[0];
    add(doc, { transform: [1, 0, 0, 1, 100, 100], width: 80, height: 60 });
    doc.nodes[page].guides = [{ id: 'guide-x', axis: 'x', position: 100 }, { id: 'guide-y', axis: 'y', position: 200 }];
    const targets = collectSnapTargets(doc, page);
    const result = snapBounds({ x: 42, y: 76, width: 54, height: 20 }, targets, 1);
    expect(result.delta).toEqual({ x: 4, y: 4 }); expect(result.lines.find(l => l.axis === 'x')?.kind).toBe('guide');
    expect(snapPoint({ x: 98, y: 203 }, targets, 1, { axes: ['y'] }).point).toEqual({ x: 98, y: 200 });
    const withoutOwn = collectSnapTargets(doc, page, [], { objects: false, excludeGuideIds: ['guide-x'] });
    expect(withoutOwn.x).toHaveLength(0); expect(withoutOwn.y).toHaveLength(1);
  });

  it('aligns to a 20-unit grid only when enabled and excludes clipped-out objects', () => {
    const doc = createDocument(), page = doc.pageIds[0];
    const frame = add(doc, { type: 'frame', width: 100, height: 100, clip: true });
    const clipped = add(doc, { transform: [1, 0, 0, 1, 500, 500] }, frame.id);
    expect(collectSnapTargets(doc, page).x.some(t => t.nodeId === clipped.id)).toBe(false);
    const targets = collectSnapTargets(doc, page, [], { objects: false, guides: false, grid: true });
    expect(snapBounds({ x: 17, y: -18, width: 25, height: 25 }, targets, 1).delta).toEqual({ x: 3, y: -2 });
    expect(snapPoint({ x: 17, y: -18 }, collectSnapTargets(doc, page, [], { objects: false, guides: false }), 1).lines).toHaveLength(0);
  });
});
