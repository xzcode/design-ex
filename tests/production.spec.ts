import { test,expect } from '@playwright/test';
import { textPdfFixture } from './fixtures/m10-text-pdf';
import { decodeDocument, decodeTilePNG } from '../packages/file-format/src/index';
import { readFile } from 'node:fs/promises';
test('shipped bundle boots offline resources under the native CSP without test hooks',async({page})=>{
 const errors:string[]=[],external:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 page.on('request',request=>{if(!request.url().startsWith('http://127.0.0.1:1422')&&!request.url().startsWith('blob:')&&!request.url().startsWith('data:'))external.push(request.url());});
 await page.addInitScript(()=>{Object.assign(window,{__cspViolations:[]});document.addEventListener('securitypolicyviolation',event=>(window as any).__cspViolations.push(event.violatedDirective+': '+event.blockedURI));});
 await page.goto('/');await expect(page.locator('.canvas-loading')).toBeHidden({timeout:30000});await expect(page.locator('.canvas-error')).toHaveCount(0);
 await page.getByTestId('file-menu').click();await page.getByTestId('open-example').click();await expect(page.getByTestId('layer-frame')).toHaveCount(1);
 await page.getByTestId('layer-rectangle').click();await page.getByTestId('property-width').fill('280');await page.getByTestId('property-width').press('Tab');
 const download=page.waitForEvent('download');await page.getByTestId('save').click();expect((await download).suggestedFilename()).toMatch(/\.exdesign$/);
 expect(await page.evaluate(()=>(window as any).__DESIGN_EX__)).toBeUndefined();
 expect(await page.evaluate(()=>(window as any).__cspViolations)).toEqual([]);expect(errors).toEqual([]);expect(external).toEqual([]);
});
test('production PDF import renders text using offline resources under native CSP and leaves document actions inert',async({page})=>{
 const errors:string[]=[],external:string[]=[],requests:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 page.on('request',r=>{requests.push(r.url());if(!r.url().startsWith('http://127.0.0.1:1422')&&!r.url().startsWith('blob:')&&!r.url().startsWith('data:'))external.push(r.url());});
 await page.addInitScript(()=>{localStorage.setItem('design-ex.locale','en');Object.assign(window,{__cspViolations:[]});document.addEventListener('securitypolicyviolation',e=>(window as any).__cspViolations.push(e.violatedDirective+': '+e.blockedURI));});
 await page.goto('/');await expect(page.locator('.canvas-loading')).toBeHidden({timeout:30000});
 await page.getByTestId('interchange-file-input').setInputFiles({name:'offline-text.pdf',mimeType:'application/pdf',buffer:Buffer.from(textPdfFixture())});
 await page.getByTestId('confirm-interchange-import').click();await expect(page.getByTestId('conversion-report')).toBeVisible({timeout:30000});await page.getByTestId('close-conversion-report').click();
 const download=page.waitForEvent('download');await page.getByTestId('save').click();const file=await download,loaded=await decodeDocument(new Uint8Array(await readFile((await file.path())!)));
 const raster=Object.values(loaded.document.nodes).find(n=>n.raster)!;expect(raster.raster?.pixelWidth).toBe(400);expect(raster.raster?.pixelHeight).toBe(160);
 let dark=0;for(const id of Object.values(raster.raster!.tiles)){const a=loaded.document.assets[id],p=decodeTilePNG(loaded.assets.get(id)!,a.width,a.height);for(let i=0;i<p.data.length;i+=4)if(p.data[i]<100&&p.data[i+1]<100&&p.data[i+2]<100&&p.data[i+3]>200)dark++;}
 expect(dark).toBeGreaterThan(300);expect(requests.some(u=>u.includes('/pdfjs/standard_fonts/'))).toBe(true);
 expect(await page.evaluate(()=>(window as any).__pdfActionExecuted)).toBeUndefined();expect(await page.evaluate(()=>(window as any).__DESIGN_EX__)).toBeUndefined();
 expect(await page.evaluate(()=>(window as any).__cspViolations)).toEqual([]);expect(errors).toEqual([]);expect(external).toEqual([]);
});

test('shipped game asset workbench creates a preset and exports a ZIP under native CSP',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{localStorage.setItem('design-ex.locale','en');localStorage.setItem('design-ex.backend','cpu');Object.assign(window,{__cspViolations:[]});document.addEventListener('securitypolicyviolation',e=>(window as any).__cspViolations.push(e.violatedDirective));});
 await page.goto('/');await expect(page.locator('.canvas-loading')).toBeHidden({timeout:30000});
 const open=async()=>{await page.getByTestId('file-menu').click();await page.getByTestId('open-game-assets').click();};
 await open();await page.getByTestId('game-preset-button').click();await open();await page.getByTestId('game-add-selection').click();await expect(page.getByTestId('game-sprite-row')).toHaveCount(1);
 await page.getByTestId('game-preview-atlas').click();await expect(page.getByTestId('game-preview-image')).toBeVisible();
 const dl=page.waitForEvent('download');await page.getByTestId('game-export').click();const d=await dl;expect(d.suggestedFilename()).toMatch(/game-assets.zip$/);
 const data=new Uint8Array(await readFile((await d.path())!)),{unzipSync}=await import('fflate');const files=unzipSync(data);expect(files['1x/atlas.png']).toBeDefined();expect(files['1x/atlas.json']).toBeDefined();
 expect(await page.evaluate(()=>(window as any).__DESIGN_EX__)).toBeUndefined();expect(await page.evaluate(()=>(window as any).__cspViolations)).toEqual([]);expect(errors).toEqual([]);
});

test('shipped automation reviews and applies editable artwork offline under native CSP',async({page})=>{
 const errors:string[]=[],external:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:1422')&&!r.url().startsWith('blob:')&&!r.url().startsWith('data:'))external.push(r.url());});
 await page.addInitScript(()=>{localStorage.setItem('design-ex.locale','en');localStorage.setItem('design-ex.backend','cpu');Object.assign(window,{__cspViolations:[]});document.addEventListener('securitypolicyviolation',e=>(window as any).__cspViolations.push(e.violatedDirective));});
 await page.goto('/');await expect(page.locator('.canvas-loading')).toBeHidden({timeout:30000});
 await page.getByTestId('file-menu').click();await page.getByTestId('open-automation').click();await page.getByTestId('automation-example').click();await page.getByTestId('automation-preview').click();
 await expect(page.getByTestId('automation-preview-image')).toBeVisible();await expect(page.getByTestId('automation-apply')).toBeDisabled();await page.getByTestId('automation-grant-document.create').check();await page.getByTestId('automation-apply').click();await expect(page.getByTestId('layer-frame')).toHaveCount(1);
 await page.getByTestId('undo').click();await expect(page.getByTestId('layer-frame')).toHaveCount(0);await page.getByTestId('redo').click();await expect(page.getByTestId('layer-frame')).toHaveCount(1);
 expect(await page.evaluate(()=>(window as any).__DESIGN_EX__)).toBeUndefined();expect(await page.evaluate(()=>(window as any).__cspViolations)).toEqual([]);expect(errors).toEqual([]);expect(external).toEqual([]);
});

test('production collaboration explicitly uploads an editable revision under native CSP',async({page})=>{
 const {startCollaborationServer,collaborationURL}=await import('./fixtures/collaboration-server');
 const service=await startCollaborationServer();
 try{
  const errors:string[]=[],external:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:1422')&&!r.url().startsWith(collaborationURL+'/')&&!r.url().startsWith('blob:')&&!r.url().startsWith('data:'))external.push(r.url());});
  await page.addInitScript(()=>{localStorage.setItem('design-ex.locale','en');localStorage.setItem('design-ex.backend','cpu');Object.assign(window,{__cspViolations:[]});document.addEventListener('securitypolicyviolation',e=>(window as any).__cspViolations.push(e.violatedDirective));});
  await page.goto('/');await expect(page.locator('.canvas-loading')).toBeHidden({timeout:30000});
  await page.getByTestId('file-menu').click();await page.getByTestId('open-example').click();
  await page.getByTestId('file-menu').click();await page.getByTestId('open-collaboration').click();await page.getByTestId('collab-mode-create').click();await page.getByTestId('collab-room-name').fill('Production room');await page.getByTestId('collab-owner-name').fill('Owner');await page.getByTestId('collab-key').fill(service.key);await page.getByTestId('collab-connect').click();
  await expect(page.getByTestId('collab-head')).toHaveText('1');const id=await page.getByTestId('collab-connected-id').inputValue(),key=await page.getByTestId('collab-issued-key').inputValue();
  const data=await fetch(collaborationURL+'/v1/rooms/'+id+'/revisions/1',{headers:{Authorization:'Bearer '+key}});expect(data.status).toBe(200);expect(Object.values((await decodeDocument(new Uint8Array(await data.arrayBuffer()))).document.nodes).some(n=>n.type==='frame')).toBe(true);
  expect(await page.evaluate(()=>(window as any).__DESIGN_EX__)).toBeUndefined();expect(await page.evaluate(()=>(window as any).__cspViolations)).toEqual([]);expect(errors).toEqual([]);expect(external).toEqual([]);
 }finally{await service.close();}
});
