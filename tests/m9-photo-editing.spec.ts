import {test,expect,type Page} from '@playwright/test';
async function ready(page:Page){
 await page.addInitScript(()=>{localStorage.setItem('design-ex.locale','en');localStorage.setItem('design-ex.backend','cpu');});
 await page.goto('/');await expect(page.locator('.canvas-loading')).toBeHidden({timeout:30000});
 await page.waitForFunction(()=>!!(window as any).__DESIGN_EX__?.getStage()?.getRenderer());
}
async function state(page:Page){return page.evaluate(()=>{const e=(window as any).__DESIGN_EX__.editor;return {doc:e.document,selection:e.selection,revision:e.documentRevision,dirty:e.isDirty};});}
async function layer(page:Page,w=520,h=300){
 await page.getByTestId('mode-pixel').click();await page.getByTestId('pixel-new-width').fill(String(w));await page.getByTestId('pixel-new-height').fill(String(h));await page.getByTestId('pixel-new-layer').click();
 await expect(page.getByTestId('layer-raster')).toHaveCount(1);const s=await state(page),id=s.selection[0];
 await page.evaluate(id=>{const {editor:e,getStage}=(window as any).__DESIGN_EX__,n=e.document.nodes[id],stage=getStage();stage.viewport.x=60-n.transform[4];stage.viewport.y=60-n.transform[5];stage.viewport.zoom=1;stage.schedule();},id);
 return id;
}
async function draw(page:Page,a:[number,number],b:[number,number]){
 const box=await page.getByTestId('canvas-viewport').boundingBox();if(!box)throw Error('Missing canvas');
 await page.mouse.move(box.x+60+a[0],box.y+60+a[1]);await page.mouse.down();await page.mouse.move(box.x+60+b[0],box.y+60+b[1],{steps:10});await page.mouse.up();await expect(page.locator('.busy-shield')).toHaveCount(0);
}
async function pixels(page:Page,id:string,points:[number,number][]){
 return page.evaluate(({id,points})=>{const {editor:e,getStage}=(window as any).__DESIGN_EX__,n=e.document.nodes[id],r=getStage().getRenderer();
 return points.map(([x,y])=>Array.from(r.exportRGBA(e.document,e.assets,{pageId:e.pageId,nodeIds:[id],bounds:{x:n.transform[4]+x,y:n.transform[5]+y,width:1,height:1}})));},{id,points});
}

test('clone source picking and actual pixel editing, transparent sampling and undo/redo',async({page})=>{
 await ready(page);const id=await layer(page);
 const size=page.getByTestId('pixel-brush-size');await size.fill('30');await size.press('Tab');
 await draw(page,[80,80],[140,80]);await expect.poll(async()=>(await pixels(page,id,[[100,80]]))[0]).toEqual([51,102,204,255]);
 const before=(await state(page)).doc;
 await page.getByTestId('pixel-tool-clone').click();
 await page.getByTestId('clone-set-source').click();
 await draw(page,[100,80],[100,80]);await expect(page.getByTestId('clone-source-marker')).toBeVisible();
 expect((await state(page)).doc).toEqual(before);
 await draw(page,[220,140],[240,140]);await expect.poll(async()=>(await pixels(page,id,[[220,140],[240,140]]))).toEqual([[51,102,204,255],[51,102,204,255]]);
 const after=(await state(page)).doc;
 await page.getByTestId('undo').click();expect((await state(page)).doc).toEqual(before);
 await page.getByTestId('redo').click();expect((await state(page)).doc).toEqual(after);
 await page.getByTestId('clone-set-source').click();await draw(page,[360,200],[360,200]);await draw(page,[400,200],[400,200]);
 expect((await state(page)).doc).toEqual(after);
});
