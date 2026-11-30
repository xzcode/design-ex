import { test, expect, type Page } from '@playwright/test';

type Matrix = [number, number, number, number, number, number];
type Point = { x: number; y: number };
const errors = new WeakMap<Page, string[]>();
async function ready(page: Page, snapping = false) {
 const found: string[] = []; errors.set(page, found); page.on('pageerror', e => found.push(e.message));
 await page.addInitScript(enabled => { localStorage.setItem('design-ex.snap', String(enabled)); localStorage.setItem('design-ex.rulers', 'true'); localStorage.setItem('design-ex.guides', 'true'); }, snapping);
 await page.goto('/'); await expect(page.locator('.canvas-loading')).toBeHidden({ timeout: 30000 }); await expect(page.locator('.canvas-error')).toHaveCount(0);
 await page.waitForFunction(() => !!(window as any).__DESIGN_EX__?.getStage()?.getRenderer());
 await settled(page);
}
async function settled(page: Page) { await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))); }
async function state(page: Page) { return page.evaluate(() => { const ed = (window as any).__DESIGN_EX__.editor; return { document: ed.document, selection: ed.selection, inTransaction: ed.inTransaction }; }); }
async function view(page: Page) { const box = (await page.getByTestId('canvas-viewport').boundingBox())!; const viewport = await page.evaluate(() => ({ ...(window as any).__DESIGN_EX__.getStage().viewport })); return { box, viewport }; }
async function drag(page: Page, start: Point, end: Point, modifiers: string[] = [], cancel = false) {
 for (const key of modifiers) await page.keyboard.down(key);
 await page.mouse.move(start.x, start.y); await page.mouse.down(); await page.mouse.move(end.x, end.y, { steps: 8 });
 if (cancel) await page.keyboard.press('Escape');
 await page.mouse.up(); for (const key of [...modifiers].reverse()) await page.keyboard.up(key); await settled(page);
}
const multiply = (a: Matrix, b: Matrix): Matrix => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
function worldMatrix(nodes: Record<string, any>, id: string): Matrix { const n = nodes[id]; return n.parentId ? multiply(worldMatrix(nodes, n.parentId), n.transform) : n.transform; }
function point(m: Matrix, x: number, y: number): Point { return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] }; }
function bounds(nodes: Record<string, any>, ids: string[]) { const pts = ids.flatMap(id => { const n = nodes[id], m = worldMatrix(nodes, id); return [[0, 0], [n.width, 0], [n.width, n.height], [0, n.height]].map(([x, y]) => point(m, x, y)); }); const x = Math.min(...pts.map(p => p.x)), y = Math.min(...pts.map(p => p.y)); return { x, y, width: Math.max(...pts.map(p => p.x)) - x, height: Math.max(...pts.map(p => p.y)) - y }; }
function expectMatrix(actual: Matrix, expected: Matrix) { actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i], 4)); }
test.afterEach(async ({ page }) => { expect(errors.get(page) ?? []).toEqual([]); });

test('shape tools preserve reversed endpoints, Shift aspect/45 degrees and Alt centered drawing', async ({ page }) => {
 await ready(page);
 const { box, viewport } = await view(page), at = (x: number, y: number) => ({ x: box.x + x, y: box.y + y });
 await page.getByTestId('tool-rectangle').click(); await drag(page, at(330, 250), at(240, 200), ['Shift', 'Alt']);
 let snapshot = await state(page), rect = Object.values(snapshot.document.nodes).find((n: any) => n.type === 'rectangle') as any;
 expect(rect.width).toBeCloseTo(180 / viewport.zoom); expect(rect.height).toBeCloseTo(180 / viewport.zoom);
 expect(rect.transform[4] + rect.width / 2).toBeCloseTo((330 - viewport.x) / viewport.zoom);
 expect(rect.transform[5] + rect.height / 2).toBeCloseTo((250 - viewport.y) / viewport.zoom);
 await page.getByTestId('tool-line').click(); await drag(page, at(520, 130), at(380, 130));
 snapshot = await state(page); let path = snapshot.document.nodes[snapshot.selection[0]];
 expect(path.type).toBe('path'); expect(path.height).toBe(1); expect(path.pathData).toBe('M 100 50 L 0 50'); expect(path.fill).toBe('transparent');
 await page.getByTestId('tool-arrow').click(); await drag(page, at(520, 400), at(420, 325), ['Shift']);
 snapshot = await state(page); path = snapshot.document.nodes[snapshot.selection[0]];
 const [mx, my, lx, ly] = path.pathData.match(/[-+]?\d*\.?\d+/g).slice(0, 4).map(Number);
 expect((lx - mx) * path.width).toBeCloseTo((ly - my) * path.height, 3); expect(path.pathData.split('M')).toHaveLength(3);
 for (const tool of ['triangle', 'polygon', 'star', 'path']) {
  await page.getByTestId(`tool-${tool}`).click(); await drag(page, at(650, 550), at(560, 480));
  snapshot = await state(page); path = snapshot.document.nodes[snapshot.selection[0]];
  expect(path.type).toBe('path'); expect(path.width).toBeCloseTo(90 / viewport.zoom); expect(path.height).toBeCloseTo(70 / viewport.zoom);
  if (tool === 'path') expect(path.pathData).toContain('C'); else expect(path.pathData.endsWith('Z')).toBe(true);
 }
 expect((await state(page)).inTransaction).toBe(false);
 await test.info().attach('m1-created-shapes', { body: await page.getByTestId('canvas-viewport').screenshot(), contentType: 'image/png' });
});

test('combined resize/rotate use original world transforms across parents and support one-step undo/Escape', async ({ page }) => {
 await ready(page);
 const ids = await page.evaluate(() => {
  const { editor: ed, getStage } = (window as any).__DESIGN_EX__;
  const a = ed.create('frame', { transform: [1, 0, 0, 1, 20, 30], width: 200, height: 220, clip: false });
  const b = ed.create('frame', { transform: [Math.cos(.25), Math.sin(.25), -Math.sin(.25), Math.cos(.25), 310, 130], width: 180, height: 180, clip: false });
  const one = ed.create('rectangle', { parentId: a, transform: [1, 0, 0, 1, 30, 40], width: 80, height: 60 });
  const two = ed.create('ellipse', { parentId: b, transform: [1, 0, 0, 1, 20, 20], width: 70, height: 50 });
  ed.select([one, two]); getStage().viewport.x = 80; getStage().viewport.y = 80; getStage().viewport.zoom = 1; getStage().schedule(); return { parents: [a, b], leaves: [one, two] };
 });
 await settled(page); await expect(page.getByTestId('combined-selection')).toHaveCount(1);
 const before = (await state(page)).document, b = bounds(before.nodes, ids.leaves);
 let handle = (await page.getByTestId('resize-handle-2').boundingBox())!;
 await drag(page, { x: handle.x + 4, y: handle.y + 4 }, { x: handle.x + 64, y: handle.y + 44 }, ['Control']);
 let after = (await state(page)).document;
 const sx = (b.width + 60) / b.width, sy = (b.height + 40) / b.height, scale: Matrix = [sx, 0, 0, sy, b.x * (1 - sx), b.y * (1 - sy)];
 for (const id of ids.leaves) expectMatrix(worldMatrix(after.nodes, id), multiply(scale, worldMatrix(before.nodes, id)));
 for (const id of ids.parents) expect(after.nodes[id]).toEqual(before.nodes[id]);
 await page.getByTestId('undo').click(); expect((await state(page)).document).toEqual(before);
 handle = (await page.getByTestId('resize-handle-2').boundingBox())!;
 await drag(page, { x: handle.x + 4, y: handle.y + 4 }, { x: handle.x + 70, y: handle.y + 55 }, ['Control'], true);
 expect((await state(page)).document).toEqual(before); expect((await state(page)).inTransaction).toBe(false);
 const rotation = (await page.getByTestId('rotate-handle').boundingBox())!, { box, viewport } = await view(page);
 const center = { x: box.x + viewport.x + (b.x + b.width / 2) * viewport.zoom, y: box.y + viewport.y + (b.y + b.height / 2) * viewport.zoom };
 const start = { x: rotation.x + rotation.width / 2, y: rotation.y + rotation.height / 2 }, c = Math.SQRT1_2;
 const end = { x: center.x + (start.x - center.x) * c - (start.y - center.y) * c, y: center.y + (start.x - center.x) * c + (start.y - center.y) * c };
 await drag(page, start, end, ['Shift']); after = (await state(page)).document;
 const cx = b.x + b.width / 2, cy = b.y + b.height / 2, rotate: Matrix = [c, c, -c, c, cx - c * cx + c * cy, cy - c * cx - c * cy];
 for (const id of ids.leaves) expectMatrix(worldMatrix(after.nodes, id), multiply(rotate, worldMatrix(before.nodes, id)));
 await page.getByTestId('undo').click(); expect((await state(page)).document).toEqual(before);
});

test('Alt drag duplicates selected subtrees once and rolls the whole gesture back', async ({ page }) => {
 await ready(page);
 const ids = await page.evaluate(() => {
  const ed = (window as any).__DESIGN_EX__.editor;
  const group = ed.create('group', { transform: [1, 0, 0, 1, 80, 80] }), child = ed.create('rectangle', { parentId: group, width: 100, height: 80 });
  const other = ed.create('ellipse', { transform: [1, 0, 0, 1, 270, 100], width: 90, height: 60 });
  ed.select([group, child, other]); return { group, child, other };
 });
 await settled(page); const before = (await state(page)).document, { box, viewport: v } = await view(page);
 const start = { x: box.x + v.x + 120 * v.zoom, y: box.y + v.y + 120 * v.zoom }, end = { x: start.x + 80, y: start.y + 35 };
 await drag(page, start, end, ['Alt', 'Control']);
 let after = (await state(page)).document;
 expect(Object.keys(after.nodes).length).toBe(Object.keys(before.nodes).length + 3);
 for (const id of Object.values(ids)) expect(after.nodes[id]).toEqual(before.nodes[id]);
 const clones = Object.values(after.nodes).filter((n: any) => !before.nodes[n.id]) as any[], clonedGroup = clones.find(n => n.type === 'group');
 expect(clonedGroup.children).toHaveLength(1); expect(after.nodes[clonedGroup.children[0]].transform).toEqual(before.nodes[ids.child].transform);
 expect(clonedGroup.transform[4]).toBeCloseTo(before.nodes[ids.group].transform[4] + 80 / v.zoom);
 expect(clonedGroup.transform[5]).toBeCloseTo(before.nodes[ids.group].transform[5] + 35 / v.zoom);
 await page.getByTestId('undo').click(); expect((await state(page)).document).toEqual(before);
 await page.evaluate(ids => (window as any).__DESIGN_EX__.editor.select([ids.group, ids.child, ids.other]), ids); await settled(page);
 await drag(page, start, end, ['Alt'], true); after = (await state(page)).document;
 expect(after).toEqual(before); expect((await state(page)).inTransaction).toBe(false);
});

test('smart snapping uses locked visible targets at zoom and Ctrl bypasses it for the current drag', async ({ page }) => {
 await ready(page, true);
 const id = await page.evaluate(() => {
  const { editor: ed, getStage } = (window as any).__DESIGN_EX__;
  const moving = ed.create('rectangle', { transform: [1, 0, 0, 1, 20, 40], width: 40, height: 40 });
  ed.create('rectangle', { transform: [1, 0, 0, 1, 100, 150], width: 100, height: 100, locked: true });
  ed.select([moving]); Object.assign(getStage().viewport, { x: 60, y: 60, zoom: 2 }); getStage().schedule(); return moving;
 });
 await settled(page); const { box } = await view(page), start = { x: box.x + 140, y: box.y + 180 }, end = { x: start.x + 76, y: start.y };
 await page.mouse.move(start.x, start.y); await page.mouse.down(); await page.mouse.move(end.x, end.y, { steps: 8 });
 await expect(page.getByTestId('snap-line')).toHaveCount(1); await expect(page.getByTestId('snap-line')).toHaveAttribute('x1', '260');
 await page.mouse.up(); await settled(page);
 expect((await state(page)).document.nodes[id].transform[4]).toBeCloseTo(60);
 await page.getByTestId('undo').click(); await drag(page, start, end, ['Control']);
 expect((await state(page)).document.nodes[id].transform[4]).toBeCloseTo(58);
 await expect(page.getByTestId('snap-line')).toHaveCount(0);
});

test('rulers create world-axis guides; moving, outside deletion and Escape share gesture history', async ({ page }) => {
 await ready(page); const { box, viewport } = await view(page);
 const at = (x: number, y: number) => ({ x: box.x + x, y: box.y + y });
 await drag(page, at(250, 10), at(250, 220));
 let current = await state(page), guides = current.document.nodes[current.document.pageIds[0]].guides;
 expect(guides).toHaveLength(1); expect(guides[0].axis).toBe('y'); expect(guides[0].position).toBeCloseTo((220 - viewport.y) / viewport.zoom);
 const id = guides[0].id;
 await drag(page, at(180, 220), at(180, 280)); current = await state(page); guides = current.document.nodes[current.document.pageIds[0]].guides;
 expect(guides[0].position).toBeCloseTo((280 - viewport.y) / viewport.zoom);
 const beforeCancel = current.document;
 await drag(page, at(180, 280), at(180, 340), [], true); expect((await state(page)).document).toEqual(beforeCancel);
 await drag(page, at(180, 280), at(180, 5)); current = await state(page); expect(current.document.nodes[current.document.pageIds[0]].guides).toHaveLength(0);
 await page.getByTestId('undo').click(); current = await state(page); expect(current.document.nodes[current.document.pageIds[0]].guides).toEqual(guides);
 await drag(page, at(10, 150), at(400, 150), [], true); expect((await state(page)).document).toEqual(current.document);
 await expect(page.locator(`.page-guides [data-guide-id="${id}"]`)).toHaveCount(1);
 await page.mouse.click(box.x + 180, box.y + 280); await page.keyboard.press('Delete');
 current = await state(page); expect(current.document.nodes[current.document.pageIds[0]].guides).toHaveLength(0); expect(current.inTransaction).toBe(false);
});

test('double-click enters a group and focuses text editing while Ctrl keeps direct-child picking', async ({ page }) => {
 await ready(page);
 const ids = await page.evaluate(() => {
  const ed = (window as any).__DESIGN_EX__.editor, group = ed.create('group', { name: 'Nested artwork', transform: [1, 0, 0, 1, 80, 80] });
  const rectangle = ed.create('rectangle', { parentId: group, width: 100, height: 80 });
  const text = ed.create('text', { parentId: group, transform: [1, 0, 0, 1, 150, 0], text: 'Group text', width: 160, height: 80 });
  ed.select([]); return { group, rectangle, text };
 });
 await settled(page); const { box, viewport: v } = await view(page), at = (x: number, y: number) => ({ x: box.x + v.x + x * v.zoom, y: box.y + v.y + y * v.zoom });
 const r = at(120, 120); await page.mouse.click(r.x, r.y); expect((await state(page)).selection).toEqual([ids.group]);
 await page.mouse.dblclick(r.x, r.y); await expect(page.getByTestId('exit-group')).toBeVisible(); expect((await state(page)).selection).toEqual([ids.rectangle]);
 const text = at(270, 110); await page.mouse.dblclick(text.x, text.y); await expect(page.getByTestId('text-content')).toBeFocused();
 await page.getByTestId('text-content').press('Tab'); await page.getByTestId('exit-group').click();
 await page.keyboard.down('Control'); await page.mouse.click(r.x, r.y); await page.keyboard.up('Control'); expect((await state(page)).selection).toEqual([ids.rectangle]);
});
