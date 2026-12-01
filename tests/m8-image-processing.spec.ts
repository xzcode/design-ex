import {test,expect,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {unzipSync,strFromU8} from 'fflate';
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
async function canvasPixel(page:Page,x:number,y:number){
 return page.evaluate(({x,y})=>{const el=document.querySelector<HTMLCanvasElement>('[data-testid="artwork-canvas"]')!,b=el.getBoundingClientRect(),ctx=el.getContext('2d');
 return ctx?Array.from(ctx.getImageData(Math.floor((60+x)*el.width/b.width),Math.floor((60+y)*el.height/b.height),1,1).data):null;},{x,y});
}
async function numberField(page:Page,testId:string,value:string){const input=page.getByTestId(testId);await input.fill(value);await input.press('Tab');}
test('real non-destructive adjustment preview, apply/cancel, curve, filters, save and SVG export',async({page})=>{
 await ready(page);const id=await layer(page);await numberField(page,'pixel-brush-size','40');await draw(page,[80,70],[180,70]);
 const original=await state(page),source=original.doc.nodes[id].raster;expect((await pixels(page,id,[[100,70]]))[0]).toEqual([51,102,204,255]);
 await page.getByTestId('pixel-panel-adjust').click();await expect(page.getByTestId('effects-enabled')).toBeChecked();
 await page.getByTestId('effect-invert').check();await expect(page.getByTestId('effects-preview-indicator')).toBeVisible();
 expect((await state(page)).doc).toEqual(original.doc);expect((await pixels(page,id,[[100,70]]))[0]).toEqual([51,102,204,255]);
 await expect.poll(()=>canvasPixel(page,100,70),{timeout:10000}).toEqual([204,153,51,255]);
 await page.getByTestId('effects-original').check();await expect.poll(()=>canvasPixel(page,100,70)).toEqual([51,102,204,255]);
 await page.getByTestId('effects-original').uncheck();await page.getByTestId('effects-apply').click();
 await expect.poll(async()=>(await pixels(page,id,[[100,70]]))[0]).toEqual([204,153,51,255]);expect((await state(page)).doc.nodes[id].raster).toEqual(source);
 const applied=(await state(page)).doc;
 await numberField(page,'effect-brightness','25');await page.getByTestId('effects-cancel').click();expect((await state(page)).doc).toEqual(applied);
 await page.getByTestId('effect-invert').uncheck();await numberField(page,'effect-exposure','1');await numberField(page,'level-black','20');await numberField(page,'level-white','230');
 const curve=page.getByTestId('effect-curve');await curve.scrollIntoViewIfNeeded();const b=await curve.boundingBox();if(!b)throw Error('Missing curve');
 await page.mouse.click(b.x+b.width*.5,b.y+b.height*.3);await expect(page.getByTestId('curve-delete')).toBeEnabled();
 await numberField(page,'curve-y','.75');await numberField(page,'effect-blur','1.5');await numberField(page,'effect-sharpen','40');
 await page.getByTestId('effects-apply-bottom').click();
 let s=await state(page),fx=s.doc.nodes[id].imageEffects;expect(fx.curve).toHaveLength(3);expect(fx.curve[1].y).toBe(.75);expect(fx.blur).toBe(1.5);expect(fx.sharpen).toBe(40);expect(fx.levels.black).toBe(20);expect(s.doc.nodes[id].raster).toEqual(source);
 await page.getByTestId('undo').click();expect((await state(page)).doc).toEqual(applied);await page.getByTestId('redo').click();
 s=await state(page);const dl=page.waitForEvent('download');await page.getByTestId('save').click();const file=await dl,bytes=await readFile((await file.path())!),saved=JSON.parse(strFromU8(unzipSync(bytes)['document.json']));expect(saved.schemaVersion).toBe(11);expect(saved.nodes[id].imageEffects).toEqual(s.doc.nodes[id].imageEffects);
 await page.getByTestId('document-file-input').setInputFiles({name:'adjustments.exdesign',mimeType:'application/octet-stream',buffer:bytes});await expect.poll(async()=>(await state(page)).doc).toEqual(saved);
 // SVG must include processed image samples rather than the source tiles.
 const result=await page.evaluate(async({root,id})=>{
  const {exportSvg}=await import('/@fs/'+root+'/apps/desktop/src/svg-exchange.ts'),api=(window as any).__DESIGN_EX__,e=api.editor;
  const data=exportSvg(e.document,e.assets,e.pageId,[id]);const xml=new DOMParser().parseFromString(new TextDecoder().decode(data),'image/svg+xml'),img=xml.querySelector('image');
  if(!img)throw Error('Missing processed SVG image');const raw=img.getAttribute('href')!.split(',')[1],image=await createImageBitmap(new Blob([Uint8Array.from(atob(raw),c=>c.charCodeAt(0))],{type:'image/png'}));
  const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const ctx=c.getContext('2d')!;ctx.drawImage(image,0,0);image.close();return Array.from(ctx.getImageData(100,70,1,1).data);
 },{root:process.cwd(),id});
 expect(result).toEqual((await pixels(page,id,[[100,70]]))[0]);
});
test('selection mask, brush hide/reveal, inversion, density and original tile bytes',async({page})=>{
 await ready(page);const id=await layer(page);await numberField(page,'pixel-brush-size','50');await draw(page,[80,80],[300,80]);
 const source=(await state(page)).doc.nodes[id].raster;
 await page.getByTestId('pixel-tool-rectangle').click();await draw(page,[90,50],[180,110]);await expect(page.getByTestId('pixel-selection-outline')).toHaveCount(1);
 await page.getByTestId('pixel-panel-adjust').click();await page.getByTestId('mask-show-selection').click();await expect.poll(async()=>(await pixels(page,id,[[120,80],[250,80]]))[1][3]).toBe(0);
 expect((await pixels(page,id,[[120,80]]))[0]).toEqual([51,102,204,255]);let s=await state(page);expect(s.doc.nodes[id].mask.inverted).toBe(true);expect(s.doc.nodes[id].raster).toEqual(source);
 await page.getByTestId('mask-edit').click();await expect(page.getByTestId('mask-paint-state')).toBeVisible();await page.getByTestId('pixel-deselect').click();
 await numberField(page,'pixel-brush-size','20');await draw(page,[120,80],[120,80]);await expect.poll(async()=>(await pixels(page,id,[[120,80]]))[0][3]).toBe(0);
 await page.getByTestId('pixel-tool-eraser').click();await draw(page,[120,80],[120,80]);await expect.poll(async()=>(await pixels(page,id,[[120,80]]))[0][3]).toBe(255);
 await page.getByTestId('pixel-panel-adjust').click();await page.getByTestId('mask-inverted').uncheck();expect((await pixels(page,id,[[250,80]]))[0][3]).toBe(255);
 const density=page.getByTestId('mask-density');await density.fill('50');await density.dispatchEvent('change');await expect.poll(async()=>(await state(page)).doc.nodes[id].mask.density).toBe(.5);expect((await pixels(page,id,[[120,80]]))[0][3]).toBe(128);
 await page.getByTestId('mask-enabled').uncheck();expect((await pixels(page,id,[[120,80]]))[0][3]).toBe(255);
 await page.getByTestId('mask-remove').click();s=await state(page);expect(s.doc.nodes[id].mask).toBeUndefined();expect(s.doc.nodes[id].raster).toEqual(source);
 await page.getByTestId('undo').click();expect((await state(page)).doc.nodes[id].mask.enabled).toBe(false);
});
test('8K sparse effects keep bounded tile cache and blur crosses tile seam',async({page})=>{
 await ready(page);const result=await page.evaluate(async({root})=>{
  const {defaultImageEffects}=await import('/@fs/'+root+'/packages/document-model/src/index.ts');
  const {editor:e,getStage}=(window as any).__DESIGN_EX__,id=e.createRasterLayer(8192,8192,{at:{x:0,y:0}}),d=e.rasterDraft(id);
  d.stroke({x:7935.5,y:8190.5},{x:7935.5,y:8190.5},{mode:'pencil',size:1,hardness:1,opacity:1,color:'#44aa22'});await e.commitRasterDraft(id,d,e.documentRevision);
  e.setImageEffects(id,{...defaultImageEffects(),blur:2});const r=getStage().getRenderer(),read=(x:number,y:number)=>Array.from(r.exportRGBA(e.document,e.assets,{bounds:{x,y,width:1,height:1}}));
  const a=read(7934,8190),b=read(7936,8190),transparent=read(4000,4000),png=r.exportPNG(e.document,e.assets,{scale:1/16});
  return {a,b,transparent,png:png.length,tiles:Object.keys(e.document.nodes[id].raster.tiles),diagnostics:r.diagnostics};
 },{root:process.cwd()});
 expect(result.a).toEqual(result.b);expect(result.a[3]).toBeGreaterThan(0);expect(result.transparent).toEqual([0,0,0,0]);expect(result.tiles).toEqual(['30,31']);expect(result.diagnostics.processedTileBytes).toBeLessThanOrEqual(48*1024*1024);expect(result.diagnostics.decodedTileBytes).toBeLessThanOrEqual(24*1024*1024);expect(result.png).toBeGreaterThan(100);
});
