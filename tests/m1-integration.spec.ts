import { test, expect, type Page } from '@playwright/test';

async function ready(page: Page) {
 await page.goto('/'); await expect(page.locator('.canvas-loading')).toBeHidden({ timeout: 30000 });
 await expect(page.locator('.canvas-error')).toHaveCount(0);
 await page.waitForFunction(() => !!(window as any).__DESIGN_EX__?.getStage()?.getRenderer());
 await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

test('numeric rotation preserves a sheared affine basis and undo restores it exactly', async ({ page }) => {
 const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); await ready(page);
 const before = [1, 0, .6, 1, 120, 80];
 const id = await page.evaluate(transform => (window as any).__DESIGN_EX__.editor.create('rectangle', { transform, width: 100, height: 60 }), before);
 const rotation = page.getByRole('spinbutton', { name: 'Rotation', exact: true });
 await rotation.fill('45'); await rotation.press('Tab');
 const after = await page.evaluate(id => (window as any).__DESIGN_EX__.editor.document.nodes[id].transform as number[], id);
 const c = Math.SQRT1_2, expected = [c, c, -.4 * c, 1.6 * c, 120, 80];
 after.forEach((n, i) => expect(n).toBeCloseTo(expected[i], 7));
 expect(after[0] * after[3] - after[1] * after[2]).toBeCloseTo(1, 7);
 expect(after[0] * after[2] + after[1] * after[3]).toBeCloseTo(.6, 7);
 await page.getByTestId('undo').click();
 expect(await page.evaluate(id => (window as any).__DESIGN_EX__.editor.document.nodes[id].transform, id)).toEqual(before);
 expect(errors).toEqual([]);
});

test('Space activates focused toolbar/menu buttons and still pans from the canvas', async ({ page }) => {
 const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); await ready(page);
 await page.getByTestId('view-menu').focus(); await page.keyboard.press('Space');
 await expect(page.getByTestId('action-rulers')).toBeFocused();
 await page.keyboard.press('Space'); await expect(page.getByTestId('horizontal-ruler')).toHaveCount(0); await expect(page.getByRole('menu')).toHaveCount(0);
 const canvas = page.getByTestId('canvas-viewport'), box = (await canvas.boundingBox())!;
 const before = await page.evaluate(() => ({ ...(window as any).__DESIGN_EX__.getStage().viewport }));
 await canvas.focus(); await page.keyboard.down('Space'); await page.mouse.move(box.x + 200, box.y + 200); await page.mouse.down(); await page.mouse.move(box.x + 260, box.y + 235, { steps: 5 }); await page.mouse.up(); await page.keyboard.up('Space');
 const after = await page.evaluate(() => ({ ...(window as any).__DESIGN_EX__.getStage().viewport }));
 expect(after.x - before.x).toBeCloseTo(60); expect(after.y - before.y).toBeCloseTo(35); expect(after.zoom).toBe(before.zoom);
 expect(errors).toEqual([]);
});
