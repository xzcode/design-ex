import {test,expect,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {unzipSync,strFromU8} from 'fflate';
async function ready(page:Page){await page.addInitScript(()=>{localStorage.setItem('design-ex.locale','en');localStorage.setItem('design-ex.backend','cpu');});await page.goto('/');await expect(page.locator('.canvas-loading')).toBeHidden({timeout:30000});await page.waitForFunction(()=>!!(window as any).__DESIGN_EX__?.getStage()?.getRenderer());}
async function state(page:Page){return page.evaluate(()=>{const e=(window as any).__DESIGN_EX__.editor;return {doc:e.document,selection:e.selection,revision:e.documentRevision,dirty:e.isDirty};});}
async function layer(page:Page,w=520,h=300){
 await page.getByTestId('mode-pixel').click();await page.getByTestId('pixel-new-width').fill(String(w));await page.getByTestId('pixel-new-height').fill(String(h));await page.getByTestId('pixel-new-layer').click();await expect(page.getByTestId('layer-raster')).toHaveCount(1);
 const s=await state(page),id=s.selection[0];await page.evaluate(id=>{const {editor:e,getStage}=(window as any).__DESIGN_EX__,n=e.document.nodes[id],stage=getStage();stage.viewport.x=60-n.transform[4];stage.viewport.y=60-n.transform[5];stage.viewport.zoom=1;stage.schedule();},id);return id;
}
async function pixelPoint(page:Page,x:number,y:number){const b=await page.getByTestId('canvas-viewport').boundingBox();if(!b)throw Error('Missing canvas');return {x:b.x+60+x,y:b.y+60+y};}
async function draw(page:Page,a:[number,number],b:[number,number]){const start=await pixelPoint(page,...a),end=await pixelPoint(page,...b);await page.mouse.move(start.x,start.y);await page.mouse.down();await page.mouse.move(end.x,end.y,{steps:10});await page.mouse.up();await expect(page.locator('.busy-shield')).toHaveCount(0);}
async function readPixels(page:Page,id:string,points:[number,number][]){
 return page.evaluate(async({id,points})=>{
  const {editor:e,getStage}=(window as any).__DESIGN_EX__,r=e.document.nodes[id],stage=getStage(),root=e.document.pageIds[0];
  const renderer=stage.getRenderer();
  return points.map(([x,y])=>Array.from(renderer.exportRGBA(e.document,e.assets,{pageId:root,nodeIds:[id],bounds:{x:r.transform[4]+x,y:r.transform[5]+y,width:1,height:1}})));
 },{id,points});
}
test('real brush crossing tile edge, eraser, cancellation, undo, save and reopen',async({page})=>{
 await ready(page);const id=await layer(page);await page.getByTestId('pixel-brush-size').fill('12');await page.getByTestId('pixel-brush-size').press('Tab');await draw(page,[240,70],[275,70]);
 await expect.poll(async()=>Object.keys((await state(page)).doc.nodes[id].raster.tiles).sort()).toEqual(['0,0','1,0']);
 expect(await readPixels(page,id,[[250,70],[260,70],[10,10]])).toEqual([[51,102,204,255],[51,102,204,255],[0,0,0,0]]);
 const before=await state(page);await page.getByTestId('pixel-tool-eraser').click();await draw(page,[253,70],[262,70]);await expect.poll(async()=>(await readPixels(page,id,[[256,70]]))[0][3]).toBe(0);
 await page.getByTestId('undo').click();expect((await state(page)).doc).toEqual(before.doc);await page.getByTestId('pixel-tool-brush').click();const p=await pixelPoint(page,110,150);await page.mouse.move(p.x,p.y);await page.mouse.down();await page.keyboard.press('Escape');await page.mouse.up();expect((await state(page)).doc).toEqual(before.doc);
 const download=page.waitForEvent('download');await page.getByTestId('save').click();const file=await download,bytes=await readFile((await file.path())!),saved=JSON.parse(strFromU8(unzipSync(bytes)['document.json']));expect(saved.schemaVersion).toBe(11);expect(saved.nodes[id].raster.tiles).toEqual(before.doc.nodes[id].raster.tiles);
 await page.getByTestId('document-file-input').setInputFiles({name:'paint.exdesign',mimeType:'application/octet-stream',buffer:bytes});await expect.poll(async()=>(await state(page)).doc).toEqual(saved);expect(await readPixels(page,id,[[250,70],[260,70]])).toEqual([[51,102,204,255],[51,102,204,255]]);
});
test('pixel selection tools restrict drawing, move and copy pixels, crop and undo',async({page})=>{
 await ready(page);const id=await layer(page);await page.getByTestId('pixel-tool-rectangle').click();await draw(page,[80,50],[120,90]);await expect(page.getByTestId('pixel-selection-outline')).toHaveCount(1);await page.getByTestId('pixel-tool-brush').click();await page.getByTestId('pixel-brush-size').fill('32');await page.getByTestId('pixel-brush-size').press('Tab');await draw(page,[65,70],[140,70]);
 expect(await readPixels(page,id,[[70,70],[90,70],[130,70]])).toEqual([[0,0,0,0],[51,102,204,255],[0,0,0,0]]);
 await page.getByTestId('pixel-tool-move').click();await draw(page,[100,70],[150,90]);await expect.poll(async()=>(await readPixels(page,id,[[140,90]]))[0][3]).toBe(255);expect((await readPixels(page,id,[[90,70]]))[0][3]).toBe(0);
 await page.getByTestId('pixel-copy').click();await expect(page.getByTestId('layer-raster')).toHaveCount(2);let s=await state(page),copy=s.selection[0];expect(copy).not.toBe(id);expect((await readPixels(page,copy,[[140,90]]))[0][3]).toBe(255);
 await page.locator('[data-node-id="'+id+'"]').click();await page.getByTestId('pixel-tool-ellipse').click();await draw(page,[125,65],[175,115]);await expect(page.getByTestId('pixel-selection-outline')).toHaveCount(1);
 await page.getByTestId('pixel-crop').click();await expect.poll(async()=>(await state(page)).doc.nodes[id].raster.pixelWidth).toBe(50);
 await page.getByTestId('undo').click();expect((await state(page)).doc.nodes[id].raster.pixelWidth).toBe(520);
 await page.getByTestId('pixel-tool-lasso').click();const a=await pixelPoint(page,130,75),b=await pixelPoint(page,175,75),c=await pixelPoint(page,130,110);await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:6});await page.mouse.move(c.x,c.y,{steps:6});await page.mouse.move(a.x,a.y,{steps:6});await page.mouse.up();await expect(page.getByTestId('pixel-selection-outline')).toHaveCount(1);
 await page.getByTestId('pixel-clear').click();await expect.poll(async()=>(await readPixels(page,id,[[140,90]]))[0][3]).toBe(0);
});
test('8192 sparse raster exports transparent and painted pixels with CPU and bounded tile cache',async({page})=>{
 await ready(page);const result=await page.evaluate(async()=>{
  const {editor:e,getStage}=(window as any).__DESIGN_EX__,id=e.createRasterLayer(8192,8192,{at:{x:0,y:0}}),d=e.rasterDraft(id);
  d.stroke({x:8190.5,y:8190.5},{x:8190.5,y:8190.5},{mode:'pencil',size:1,hardness:1,opacity:1,color:'#44aa22'});await e.commitRasterDraft(id,d,e.documentRevision);
  const renderer=getStage().getRenderer(),bounds={x:8190,y:8190,width:1,height:1},out=Array.from(renderer.exportRGBA(e.document,e.assets,{bounds})),transparent=Array.from(renderer.exportRGBA(e.document,e.assets,{bounds:{x:4096,y:4096,width:1,height:1}}));
  const png=renderer.exportPNG(e.document,e.assets,{scale:1/16});return {tiles:Object.keys(e.document.nodes[id].raster.tiles),out,transparent,png:png.length,cache:renderer.diagnostics.decodedImageBytes};
 });
 expect(result.tiles).toEqual(['31,31']);expect(result.out).toEqual([68,170,34,255]);expect(result.transparent).toEqual([0,0,0,0]);expect(result.png).toBeGreaterThan(100);expect(result.cache).toBeLessThanOrEqual(256*256*4);
});
test('original image conversion, pixel system clipboard and original undo',async({page,context})=>{
 await context.grantPermissions(['clipboard-read','clipboard-write']);await ready(page);
 const image=await page.evaluate(async()=>{const c=document.createElement('canvas');c.width=520;c.height=260;const x=c.getContext('2d')!;x.fillStyle='#aa5511';x.fillRect(245,20,30,40);const b=await new Promise<Blob>(r=>c.toBlob(v=>r(v!),'image/png'));return Array.from(new Uint8Array(await b.arrayBuffer()));});
 await page.getByTestId('image-file-input').setInputFiles({name:'source.png',mimeType:'image/png',buffer:Buffer.from(image)});await expect(page.getByTestId('layer-image')).toHaveCount(1);
 const before=await state(page),id=before.selection[0];await page.getByTestId('mode-pixel').click();await page.getByTestId('pixel-convert').click();await expect(page.getByTestId('layer-raster')).toHaveCount(1);
 await expect.poll(async()=>Object.keys((await state(page)).doc.nodes[id].raster.tiles).sort()).toEqual(['0,0','1,0']);
 expect(await readPixels(page,id,[[250,25],[260,25],[20,20]])).toEqual([[170,85,17,255],[170,85,17,255],[0,0,0,0]]);
 await page.getByTestId('undo').click();expect((await state(page)).doc).toEqual(before.doc);await page.getByTestId('redo').click();
 await page.getByTestId('pixel-select-all').click();await page.getByTestId('canvas-viewport').focus();await page.keyboard.press('Control+c');await expect(page.locator('.busy-shield')).toHaveCount(0);await page.keyboard.press('Control+Shift+v');await expect(page.getByTestId('layer-raster')).toHaveCount(2);
 const s=await state(page),copy=s.selection[0];expect(copy).not.toBe(id);expect(await readPixels(page,copy,[[250,25],[260,25],[20,20]])).toEqual([[170,85,17,255],[170,85,17,255],[0,0,0,0]]);
 await page.screenshot({path:'test-results/browser/m7-pixel-workbench.png'});
});
