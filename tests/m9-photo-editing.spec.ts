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

async function field(page:Page,testId:string,v:string){
 const input=page.getByTestId(testId);await input.fill(v);await input.press('Tab');
}
async function canvasPixel(page:Page,x:number,y:number){
 return page.evaluate(({x,y})=>{const c=document.querySelector<HTMLCanvasElement>('[data-testid="artwork-canvas"]')!,b=c.getBoundingClientRect(),ctx=c.getContext('2d');
 return ctx?Array.from(ctx.getImageData(Math.floor((60+x)*c.width/b.width),Math.floor((60+y)*c.height/b.height),1,1).data):null;},{x,y});
}
test('independent adjustment layers have live preview, ordered compositing, opacity and visibility',async({page})=>{
 await ready(page);const id=await layer(page);await field(page,'pixel-brush-size','40');await draw(page,[80,70],[180,70]);
 const raw=(await state(page)).doc.nodes[id].raster;
 await page.getByTestId('pixel-panel-photo').click();await page.getByTestId('photo-add-adjustment').click();
 await page.getByTestId('photo-adjustment').getByTestId('photo-edit-layer').click();
 const before=(await state(page)).doc;
 await page.getByTestId('effect-invert').check();await expect(page.getByTestId('effects-preview-indicator')).toBeVisible();
 expect((await state(page)).doc).toEqual(before);
 expect((await pixels(page,id,[[100,70]]))[0]).toEqual([51,102,204,255]);
 await expect.poll(()=>canvasPixel(page,100,70)).toEqual([204,153,51,255]);
 await page.getByTestId('effects-apply').click();
 await expect.poll(async()=>(await pixels(page,id,[[100,70]]))[0]).toEqual([204,153,51,255]);
 await page.getByTestId('photo-back').click();await page.getByTestId('photo-add-adjustment').click();
 await expect(page.getByTestId('photo-adjustment')).toHaveCount(2);
 const top=page.getByTestId('photo-adjustment').first();
 await top.getByTestId('photo-edit-layer').click();await field(page,'effect-exposure','1');await page.getByTestId('effects-apply').click();
 await page.getByTestId('photo-back').click();await top.getByTestId('photo-opacity').fill('50');await top.getByTestId('photo-opacity').press('Tab');
 await expect.poll(async()=>(await pixels(page,id,[[100,70]]))[0]).toEqual([230,204,77,255]);
 const ordered=(await state(page)).doc;
 await top.getByTestId('photo-down').click();
 await expect.poll(async()=>(await pixels(page,id,[[100,70]]))[0]).toEqual([178,102,25,255]);
 await page.getByTestId('undo').click();expect((await state(page)).doc).toEqual(ordered);
 await page.getByTestId('photo-adjustment').first().getByTestId('photo-visible').click();
 await expect.poll(async()=>(await pixels(page,id,[[100,70]]))[0]).toEqual([204,153,51,255]);
 expect((await state(page)).doc.nodes[id].raster).toEqual(raw);
});
test('embedded source and repair layers are editable and survive file save/reopen and SVG export',async({page})=>{
 await ready(page);const id=await layer(page);await field(page,'pixel-brush-size','35');await draw(page,[80,70],[180,70]);
 const raw=(await state(page)).doc.nodes[id].raster;
 await page.getByTestId('pixel-panel-photo').click();await page.getByTestId('photo-embed-source').click();
 await page.getByTestId('photo-add-retouch').click();await page.getByTestId('photo-retouch').getByTestId('photo-edit-layer').click();
 await expect(page.getByTestId('retouch-paint-state')).toBeVisible();
 await page.getByTestId('clone-set-source').click();await draw(page,[100,70],[100,70]);await draw(page,[220,140],[240,140]);
 await expect.poll(async()=>(await pixels(page,id,[[220,140]]))[0]).toEqual([51,102,204,255]);
 expect((await state(page)).doc.nodes[id].raster).toEqual(raw);
 await page.getByTestId('pixel-tool-heal').click();await page.getByTestId('clone-set-source').click();
 await draw(page,[100,70],[100,70]);await draw(page,[300,180],[300,180]);
 await expect.poll(async()=>(await pixels(page,id,[[300,180]]))[0]).toEqual([51,102,204,255]);
 await page.getByTestId('pixel-panel-photo').click();
 await page.getByTestId('photo-retouch').getByTestId('photo-visible').click();await expect.poll(async()=>(await pixels(page,id,[[220,140]]))[0][3]).toBe(0);
 await page.getByTestId('photo-edit-source').click();await page.getByTestId('pixel-tool-eraser').click();await draw(page,[100,70],[100,70]);
 await expect.poll(async()=>(await pixels(page,id,[[100,70]]))[0][3]).toBe(0);
 await page.getByTestId('pixel-panel-photo').click();await page.getByTestId('photo-restore-source').click();
 await expect.poll(async()=>(await pixels(page,id,[[100,70]]))[0]).toEqual([51,102,204,255]);
 const original=(await state(page)).doc;
 const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=4;c.height=4;const ctx=c.getContext('2d')!;ctx.fillStyle='#12ab34';ctx.fillRect(0,0,4,4);return c.toDataURL('image/png').split(',')[1];});
 const chooser=page.waitForEvent('filechooser');await page.getByTestId('photo-replace-source').click();await (await chooser).setFiles({name:'new.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 await expect.poll(async()=>(await pixels(page,id,[[100,70]]))[0]).toEqual([18,171,52,255]);
 const replaced=(await state(page)).doc;
 expect(replaced.nodes[id].transform).toEqual(original.nodes[id].transform);
 expect(replaced.nodes[id].photo.retouches).toEqual(original.nodes[id].photo.retouches);
 expect(replaced.nodes[id].photo.embeddedSource).toEqual(replaced.nodes[id].raster);
 await page.getByTestId('undo').click();expect((await state(page)).doc).toEqual(original);
 await page.getByTestId('redo').click();expect((await state(page)).doc).toEqual(replaced);
 const dl=page.waitForEvent('download');await page.getByTestId('save').click();const f=await dl;
 const {readFile}=await import('node:fs/promises'),bytes=await readFile((await f.path())!);
 await page.getByTestId('document-file-input').setInputFiles({name:'photo.exdesign',mimeType:'application/octet-stream',buffer:bytes});await expect.poll(async()=>(await state(page)).doc).toEqual(replaced);
 const svgPixel=await page.evaluate(async({root,id})=>{
  const {exportSvg}=await import('/@fs/'+root+'/apps/desktop/src/svg-exchange.ts'),api=(window as any).__DESIGN_EX__,e=api.editor;
  const bytes=exportSvg(e.document,e.assets,e.pageId,[id]),xml=new DOMParser().parseFromString(new TextDecoder().decode(bytes),'image/svg+xml'),img=xml.querySelector('image');
  if(!img)throw Error('Missing photo SVG image');
  const raw=img.getAttribute('href')!.split(',')[1],bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(raw),c=>c.charCodeAt(0))],{type:'image/png'}));
  const c=document.createElement('canvas');c.width=bitmap.width;c.height=bitmap.height;const ctx=c.getContext('2d')!;ctx.drawImage(bitmap,0,0);bitmap.close();return Array.from(ctx.getImageData(100,70,1,1).data);
 },{root:process.cwd(),id});
 expect(svgPixel).toEqual([18,171,52,255]);
});
