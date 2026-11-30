import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { readPsd } from '../packages/file-format/src/psd';

async function ready(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('design-ex.locale', 'en');
    localStorage.setItem('design-ex.backend', 'cpu');
  });
  await page.goto('/');
  await expect(page.locator('.canvas-loading')).toBeHidden({ timeout: 30000 });
  await page.waitForFunction(() => !!(window as any).__DESIGN_EX__?.getStage()?.getRenderer());
}
async function exportMerged(page: Page, selection: boolean) {
  await page.getByTestId('export').click();
  await page.getByTestId('export-format').selectOption('psd');
  await page.locator('.export-modal select').first().selectOption(selection ? 'selection' : 'page');
  const download = page.waitForEvent('download');
  await page.getByTestId('confirm-export').click();
  const file = await download;
  await expect(page.getByTestId('conversion-report')).toContainText('backdrop-flattened');
  const decoded = readPsd(new Uint8Array(await readFile((await file.path())!))).value;
  expect(decoded.layers).toHaveLength(1);
  return decoded;
}
function sample(data: Uint8Array, width: number, x: number, y: number) {
  return Array.from(data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4));
}

test('selection across clipped frames keeps the intervening canvas transparent', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => {
    const e = (window as any).__DESIGN_EX__.editor;
    const firstFrame = e.create('frame', { name: 'Left clip', width: 40, height: 40, fill: 'transparent', clip: true });
    const red = e.create('rectangle', { parentId: firstFrame, name: 'Red outside clip', width: 100, height: 40, cornerRadius: 0, fill: '#e02020' });
    const secondFrame = e.create('frame', { name: 'Right clip', width: 40, height: 40, fill: 'transparent', clip: true, transform: [1, 0, 0, 1, 80, 0] });
    const blue = e.create('rectangle', { parentId: secondFrame, name: 'Blue', width: 40, height: 40, cornerRadius: 0, fill: '#2050c8' });
    e.select([red, blue]);
  });
  const result = await exportMerged(page, true), pixels = result.layers[0].pixels!;
  expect([result.width, result.height]).toEqual([120, 40]);
  expect(sample(pixels.data, pixels.width, 20, 20)).toEqual([224, 32, 32, 255]);
  expect(sample(pixels.data, pixels.width, 60, 20)).toEqual([0, 0, 0, 0]);
  expect(sample(pixels.data, pixels.width, 100, 20)).toEqual([32, 80, 200, 255]);
});

test('rotated frame clipping remains a polygon inside the rectangular interchange canvas', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => {
    const e = (window as any).__DESIGN_EX__.editor, c = Math.SQRT1_2;
    const frame = e.create('frame', { name: 'Diamond clip', width: 64, height: 64, fill: 'transparent', clip: true, transform: [c, c, -c, c, 64, 0] });
    e.create('rectangle', { parentId: frame, name: 'Oversized red', width: 192, height: 192, transform: [1, 0, 0, 1, -64, -64], cornerRadius: 0, fill: '#e02020' });
    e.select([]);
  });
  const result = await exportMerged(page, false), pixels = result.layers[0].pixels!;
  expect([result.width, result.height]).toEqual([92, 91]);
  expect(sample(pixels.data, pixels.width, 2, 2)).toEqual([0, 0, 0, 0]);
  expect(sample(pixels.data, pixels.width, 46, 45)).toEqual([224, 32, 32, 255]);
  expect(sample(pixels.data, pixels.width, 89, 88)).toEqual([0, 0, 0, 0]);
});

test('selected children of hidden groups retain inherited visibility and editable pixels', async ({ page }) => {
  await ready(page);
  const bytes = await page.evaluate(async () => {
    const { editor: e, getStage } = (window as any).__DESIGN_EX__;
    const group = e.create('group', { name: 'Hidden parent', visible: false, width: 0, height: 0 });
    const child = e.create('rectangle', { parentId: group, name: 'Hidden by parent', width: 8, height: 8, cornerRadius: 0, fill: '#e02020' });
    // Hidden descendants are deliberately excluded from UI selection. Exercise
    // the public adapter's explicit-node API without changing editor selection.
    const modulePath = '/src/interchange.ts';
    const { exportInterchange } = await import(modulePath);
    const result = await exportInterchange(getStage().getRenderer(), e.document, new Map(e.assets), 'psd', { pageId: e.pageId, nodeIds: [child] });
    return Array.from(result.bytes) as number[];
  });
  const buffer = Buffer.from(bytes), decoded = readPsd(new Uint8Array(buffer)).value;
  expect(decoded.layers).toHaveLength(1);
  expect(decoded.layers[0].visible).toBe(false);
  expect([decoded.layers[0].width, decoded.layers[0].height]).toEqual([8, 8]);
  expect(sample(decoded.layers[0].pixels!.data, 8, 4, 4)).toEqual([224, 32, 32, 255]);
  await page.getByTestId('interchange-file-input').setInputFiles({ name: 'hidden-child.psd', mimeType: 'application/octet-stream', buffer });
  await page.getByTestId('confirm-interchange-import').click();
  await expect(page.getByTestId('discard-changes')).toBeVisible();
  await page.getByTestId('discard-changes').click();
  await expect(page.getByTestId('conversion-report')).toBeVisible();
  const visiblePixel = await page.evaluate(() => {
    const { editor: e, getStage } = (window as any).__DESIGN_EX__;
    return Array.from(getStage().getRenderer().exportRGBA(e.document, e.assets, { pageId: e.pageId, bounds: { x: 0, y: 0, width: 1, height: 1 } }));
  });
  expect(visiblePixel).toEqual([0, 0, 0, 0]);
});
