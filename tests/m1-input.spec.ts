import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { strFromU8, unzipSync } from 'fflate';

test('pending numeric input survives unrelated renderer status updates and commits only on request',async({page})=>{
 await page.goto('/');
 await expect(page.locator('.canvas-loading')).toBeHidden({timeout:30000});
 await expect(page.locator('.canvas-error')).toHaveCount(0);
 await page.waitForFunction(()=>!!(window as any).__DESIGN_EX__?.getStage()?.getRenderer());
 const ids=await page.evaluate(()=>{
  const ed=(window as any).__DESIGN_EX__.editor;
  const ids=[[20,40,80,60],[190,80,100,50],[390,130,60,80]].map(([x,y,width,height])=>ed.create('rectangle',{transform:[1,0,0,1,x,y],width,height}));
  ed.select(ids);return ids;
 });
 const render=()=>page.evaluate(async()=>{
  (window as any).__DESIGN_EX__.getStage().schedule();
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 });
 await render();
 const original=await page.evaluate(()=>(window as any).__DESIGN_EX__.editor.document);
 const width=page.getByTestId('selection-width');
 await expect(width).toHaveValue('430');
 await width.fill('860');
 await render();
 await expect(width).toBeFocused();
 await expect(width).toHaveValue('860');
 expect(await page.evaluate(()=>(window as any).__DESIGN_EX__.editor.document)).toEqual(original);
 await width.press('Tab');
 await expect(width).toHaveValue('860');
 const scaled=await page.evaluate(()=>(window as any).__DESIGN_EX__.editor.document);
 for(const id of ids)expect(scaled.nodes[id].transform[0]).toBeCloseTo(2);
 await page.getByTestId('undo').click();
 expect(await page.evaluate(()=>(window as any).__DESIGN_EX__.editor.document)).toEqual(original);
 await width.fill('999');
 await render();
 await width.press('Escape');
 await expect(width).toHaveValue('430');
 await width.press('Tab');
 expect(await page.evaluate(()=>(window as any).__DESIGN_EX__.editor.document)).toEqual(original);

 await page.getByTestId('add-guide-x').click();
 const guide=page.getByTestId('guide-position');
 await guide.fill('-48.5');
 await render();
 await expect(guide).toHaveValue('-48.5');
 await guide.press('Tab');
 const position=await page.evaluate(()=>{
  const ed=(window as any).__DESIGN_EX__.editor;
  return ed.document.nodes[ed.pageId].guides[0].position;
 });
 expect(position).toBe(-48.5);

 // Save from a focused numeric field must serialize the new geometry, even
 // though the user has not separately pressed Tab or clicked another control.
 await width.fill('645');
 await render();
 await expect(width).toBeFocused();
 const download=page.waitForEvent('download');
 await width.press('Control+s');
 const file=await download,bytes=await readFile((await file.path())!);
 const saved=JSON.parse(strFromU8(unzipSync(bytes)['document.json']));
 expect(saved).toEqual(await page.evaluate(()=>(window as any).__DESIGN_EX__.editor.document));
 for(const id of ids)expect(saved.nodes[id].transform[0]).toBeCloseTo(1.5);
 await expect(width).toHaveValue('645');
});
