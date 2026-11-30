import { test, expect } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
async function ready(page:Page){await page.goto('/');await expect(page.locator('.canvas-loading')).toBeHidden({timeout:30000});await expect(page.locator('.canvas-error')).toHaveCount(0);await page.waitForFunction(()=>!!(window as any).__DESIGN_EX__);}
async function nodes(page:Page){return page.evaluate(()=>Object.values((window as any).__DESIGN_EX__.editor.document.nodes) as any[]);}
async function draw(page:Page,tool:string,x=120,y=120,w=180,h=120){await page.getByTestId(`tool-${tool}`).click();const box=(await page.getByTestId('canvas-viewport').boundingBox())!;await page.mouse.move(box.x+x,box.y+y);await page.mouse.down();await page.mouse.move(box.x+x+w,box.y+y+h,{steps:10});await page.mouse.up();}
async function sample(page:Page){await page.getByTestId('file-menu').click();await page.getByTestId('open-example').click();await expect(page.getByTestId('layer-frame')).toHaveCount(1);await page.getByTestId('fit-canvas').click();}

test('draw, edit, drag, undo, duplicate and selection gestures use actual editor commands',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await ready(page);
 await draw(page,'rectangle');await expect(page.getByTestId('layer-rectangle')).toHaveCount(1);
 await expect(page.getByTestId('property-width')).toHaveValue('180');
 await page.getByTestId('fill-hex').fill('#e07854');await page.getByTestId('fill-hex').press('Tab');
 const before=(await nodes(page)).find(n=>n.type==='rectangle');expect(before.fill).toBe('#e07854');
 const box=(await page.getByTestId('canvas-viewport').boundingBox())!;
 await page.mouse.move(box.x+200,box.y+170);await page.mouse.down();await page.mouse.move(box.x+245,box.y+195,{steps:25});await page.mouse.up();
 let rect=(await nodes(page)).find(n=>n.type==='rectangle');expect(rect.transform[4]-before.transform[4]).toBeCloseTo(45);expect(rect.transform[5]-before.transform[5]).toBeCloseTo(25);
 await page.getByTestId('undo').click();rect=(await nodes(page)).find(n=>n.type==='rectangle');expect(rect.transform).toEqual(before.transform);
 await page.getByTestId('redo').click();await page.getByTestId('duplicate').click();await expect(page.getByTestId('layer-rectangle')).toHaveCount(2);
 await page.getByTestId('canvas-viewport').focus();await page.keyboard.press('Control+a');await page.keyboard.press('Control+g');await expect(page.getByTestId('layer-group')).toHaveCount(1);
 await page.keyboard.press('Control+Shift+g');await expect(page.getByTestId('layer-group')).toHaveCount(0);
 // Escape rolls a multi-event drag back without adding a history step.
 await page.getByTestId('layer-rectangle').first().click();const position=await page.getByTestId('property-x').inputValue();
 const current=(await nodes(page)).filter(n=>n.type==='rectangle')[1];
 const view=await page.evaluate(()=>(window as any).__DESIGN_EX__.getStage().viewport);
 const sx=box.x+view.x+(current.transform[4]+30)*view.zoom,sy=box.y+view.y+(current.transform[5]+30)*view.zoom;
 await page.mouse.move(sx,sy);await page.mouse.down();await page.mouse.move(sx+60,sy+20,{steps:10});await page.keyboard.press('Escape');await page.mouse.up();
 expect((await nodes(page)).filter(n=>n.type==='rectangle')[1].transform).toEqual(current.transform);
 expect(errors).toEqual([]);
});

test('mixed artwork saves, reopens with original image bytes and exports a PNG',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await ready(page);await sample(page);
 const image=await page.evaluate(async()=>{const c=document.createElement('canvas');c.width=160;c.height=100;const x=c.getContext('2d')!;x.fillStyle='#d69466';x.fillRect(0,0,160,100);x.fillStyle='#fcf6de';x.beginPath();x.arc(80,50,27,0,Math.PI*2);x.fill();return Array.from(new Uint8Array(await(await new Promise<Blob>(r=>c.toBlob(b=>r(b!),'image/png'))).arrayBuffer()));});
 await page.getByTestId('image-file-input').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(image)});await expect(page.getByTestId('layer-image')).toHaveCount(1);
 const before=await page.evaluate(()=>JSON.stringify((window as any).__DESIGN_EX__.editor.document));
 const downloadEvent=page.waitForEvent('download');await page.getByTestId('save').click();const download=await downloadEvent;const path=await download.path();const data=await readFile(path!);expect(data.subarray(0,2).toString()).toBe('PK');
 await page.getByTestId('file-menu').click();await page.getByTestId('new-document').click();await expect(page.getByTestId('layer-image')).toHaveCount(0);
 await page.getByTestId('document-file-input').setInputFiles({name:'roundtrip.exdesign',mimeType:'application/octet-stream',buffer:data});await expect(page.getByTestId('layer-image')).toHaveCount(1);
 expect(await page.evaluate(()=>JSON.stringify((window as any).__DESIGN_EX__.editor.document))).toBe(before);
 const raw=await page.evaluate(()=>Array.from([...(window as any).__DESIGN_EX__.editor.assets.values()][0] as Uint8Array));expect(raw).toEqual(image);
 await page.getByTestId('export').click();const exportEvent=page.waitForEvent('download');await page.getByTestId('confirm-export').click();const png=await exportEvent;const pngData=await readFile((await png.path())!);expect(pngData.subarray(0,8)).toEqual(Buffer.from([137,80,78,71,13,10,26,10]));
 expect(errors).toEqual([]);
});

test('recovery, themes, locale and panel width persist across reload',async({page})=>{
 await ready(page);await draw(page,'ellipse');await expect(page.locator('.recovery-status')).toBeVisible();
 await page.getByTestId('settings').click();await page.getByTestId('theme-soft').click();await page.getByTestId('language-select').selectOption('zh-CN');await page.locator('.popover-dismiss').click({position:{x:40,y:250}});
 const resize=(await page.locator('.left-resizer').boundingBox())!;await page.mouse.move(resize.x,resize.y+90);await page.mouse.down();await page.mouse.move(resize.x+40,resize.y+90);await page.mouse.up();
 await page.reload();await expect(page.getByTestId('resume-recovery')).toBeVisible();await page.getByTestId('resume-recovery').click();await expect(page.getByTestId('layer-ellipse')).toHaveCount(1);
 await expect(page.locator('html')).toHaveAttribute('data-theme','soft');await expect(page.locator('html')).toHaveAttribute('lang','zh-CN');
 expect(await page.evaluate(()=>localStorage.getItem('design-ex.leftWidth'))).toBe('276');await expect(page.getByTestId('save-status')).toHaveText('有未保存的更改');
});

test('bad file and cancelled close preserve the current document',async({page})=>{
 await ready(page);await draw(page,'rectangle');const before=await page.evaluate(()=>JSON.stringify((window as any).__DESIGN_EX__.editor.document));
 await page.getByTestId('document-file-input').setInputFiles({name:'broken.exdesign',mimeType:'application/octet-stream',buffer:Buffer.from('not a zip')});await expect(page.getByRole('alert')).toBeVisible();
 expect(await page.evaluate(()=>JSON.stringify((window as any).__DESIGN_EX__.editor.document))).toBe(before);
 await page.getByTestId('file-menu').click();await page.getByTestId('new-document').click();await page.getByRole('button',{name:'Cancel',exact:true}).click();await expect(page.getByTestId('layer-rectangle')).toHaveCount(1);
});

test('workbench screenshots use the editable example and all four themes',async({page})=>{
 await ready(page);await sample(page);await page.getByTestId('layer-rectangle').click();
 await mkdir('test-results/browser',{recursive:true});
 for(const theme of ['gray','black','white','soft']){
  await page.getByTestId('settings').click();await page.getByTestId(`theme-${theme}`).click();await page.locator('.popover-dismiss').click({position:{x:400,y:300}});await page.waitForTimeout(150);
  await page.screenshot({path:`test-results/browser/m2-workbench-${theme}.png`});
 }
 await page.getByTestId('settings').click();await page.getByTestId('language-select').selectOption('zh-CN');await page.locator('.popover-dismiss').click({position:{x:400,y:300}});await page.screenshot({path:'test-results/browser/m2-workbench-zh-CN.png'});
});

test('second-page rasterization preserves pixels and can be undone back to a vector',async({page})=>{
 await ready(page);await page.getByTestId('add-page').click();await draw(page,'rectangle');
 await page.getByTestId('fill-hex').fill('#1eaa77');await page.getByTestId('fill-hex').press('Tab');
 const capture=()=>page.evaluate(()=>{const api=(window as any).__DESIGN_EX__,ed=api.editor;return Array.from(api.getStage().getRenderer().exportPNG(ed.document,ed.assets,{pageId:ed.pageId}));});
 const before=await capture();await page.getByTestId('rasterize').click();await expect(page.getByTestId('layer-raster')).toHaveCount(1);await expect(page.getByTestId('layer-rectangle')).toHaveCount(0);
 expect(await capture()).toEqual(before);await page.getByTestId('undo').click();await expect(page.getByTestId('layer-rectangle')).toHaveCount(1);await expect(page.getByTestId('layer-raster')).toHaveCount(0);
});

test('text edit cancellation and save shortcut retain proper document history',async({page})=>{
 await ready(page);await draw(page,'text',150,140,0,0);const field=page.getByTestId('text-content');const original=await field.inputValue();
 await field.fill('Should be cancelled');await field.press('Escape');await expect(field).toHaveValue(original);
 await field.blur();await field.focus();await field.fill('中文 · مرحبا · Design EX');
 const download=page.waitForEvent('download');await field.press('Control+s');const file=await download;expect(file.suggestedFilename()).toMatch(/\.exdesign$/);
 await expect(page.getByTestId('save-status')).toHaveText('Saved');await field.blur();await page.getByTestId('undo').click();await expect(field).toHaveValue(original);
});

test('frame interiors allow marquee selection and groups pick as a unit',async({page})=>{
 await ready(page);await sample(page);
 const frame=(await nodes(page)).find(n=>n.type==='frame');
 const view=await page.evaluate(()=>(window as any).__DESIGN_EX__.getStage().viewport);
 const box=(await page.getByTestId('canvas-viewport').boundingBox())!;
 const at=(x:number,y:number)=>({x:box.x+view.x+(frame.transform[4]+x)*view.zoom,y:box.y+view.y+(frame.transform[5]+y)*view.zoom});
 const a=at(40,310),b=at(610,580);await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:15});await page.mouse.up();
 expect(await page.evaluate(()=>(window as any).__DESIGN_EX__.editor.selection.length)).toBe(2);
 expect((await nodes(page)).find(n=>n.type==='frame').transform).toEqual(frame.transform);
 await page.keyboard.press('Control+g');await expect(page.getByTestId('layer-group')).toHaveCount(1);await page.keyboard.press('Escape');
 const inside=at(120,420);await page.mouse.click(inside.x,inside.y);await expect(page.getByTestId('node-name')).toHaveValue('Group');
});
