import {test,expect,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {decodeDocument} from '../packages/file-format/src/index';
async function boot(page:Page){
 await page.addInitScript(()=>{localStorage.setItem('design-ex.locale','en');localStorage.setItem('design-ex.backend','cpu');});
 await page.goto('/');await expect(page.getByTestId('web-projects')).toBeVisible();
 await expect(page.locator('.canvas-loading')).toBeHidden({timeout:45000});
}
async function library(page:Page){await page.getByTestId('open-web-projects').click();await expect(page.getByTestId('web-projects')).toBeVisible();}
async function rename(page:Page,name:string){const input=page.getByTestId('document-name');await input.fill(name);await input.press('Enter');await expect(input).toHaveValue(name);}
async function save(page:Page){await page.getByTestId('save').click();await expect(page.getByTestId('save-status')).toHaveText('Saved in browser');}
async function example(page:Page){await page.getByTestId('web-projects-close').click();await page.getByTestId('file-menu').click();await page.getByTestId('open-example').click();await expect(page.getByTestId('layer-frame')).toHaveCount(1);}
async function row(page:Page,name:string){return page.getByTestId('web-project-row').filter({hasText:name});}
async function openProject(page:Page,name:string){await (await row(page,name)).getByTestId('web-open-entry').click();await expect(page.getByTestId('web-projects')).toHaveCount(0);await expect(page.getByTestId('document-name')).toHaveValue(name);}
test('production web library saves, exports, imports and deletes with explicit confirmation',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await boot(page);await example(page);await rename(page,'M14 Artwork');await save(page);
 await library(page);await expect(await row(page,'M14 Artwork')).toHaveCount(1);
 const download=page.waitForEvent('download');await (await row(page,'M14 Artwork')).getByTestId('web-download-entry').click();const dl=await download;
 const bytes=new Uint8Array(await readFile((await dl.path())!)),loaded=await decodeDocument(bytes);
 expect(loaded.document.name).toBe('M14 Artwork');expect(loaded.document.schemaVersion).toBe(11);expect(Object.values(loaded.document.nodes).some(n=>n.type==='frame')).toBe(true);
 await page.getByTestId('web-projects-close').click();await rename(page,'Unsaved download');
 const copy=page.waitForEvent('download');await page.getByTestId('file-menu').click();await page.getByTestId('web-file-download').click();expect((await copy).suggestedFilename()).toMatch(/\.exdesign$/);
 await expect(page.getByTestId('save-status')).toHaveText('Unsaved changes');
 await page.getByTestId('document-file-input').setInputFiles({name:'M14 Artwork.exdesign',mimeType:'application/octet-stream',buffer:Buffer.from(bytes)});
 await expect(page.getByTestId('discard-changes')).toBeVisible();await page.getByTestId('discard-changes').click();
 await expect(page.getByTestId('document-name')).toHaveValue('M14 Artwork');await rename(page,'Imported copy');await save(page);
 await library(page);await expect(await row(page,'M14 Artwork')).toHaveCount(1);await expect(await row(page,'Imported copy')).toHaveCount(1);
 await (await row(page,'M14 Artwork')).getByTestId('web-remove-entry').click();await expect(page.getByTestId('web-delete-confirm')).toBeVisible();await page.getByTestId('web-confirm-delete').click();await expect(await row(page,'M14 Artwork')).toHaveCount(0);
 expect(await page.evaluate(()=>!!(window as any).__DESIGN_EX__)).toBe(false);expect(errors).toEqual([]);
});
test('cross-tab CAS prevents lost updates, Save As retains both versions and recovery drafts stay separate',async({page,context})=>{
 await boot(page);await example(page);await rename(page,'Shared browser project');await save(page);
 const other=await context.newPage();await boot(other);await openProject(other,'Shared browser project');
 await rename(page,'First tab winner');await rename(other,'Second tab unsaved');
 await expect(page.locator('.recovery-status')).toBeVisible();await expect(other.locator('.recovery-status')).toBeVisible();
 await save(page);await other.getByTestId('save').click();await expect(other.locator('.error-toast')).toContainText('changed or was deleted');await expect(other.getByTestId('save-status')).toHaveText('Unsaved changes');await expect(other.getByTestId('document-name')).toHaveValue('Second tab unsaved');
 await other.getByTestId('file-menu').click();await other.getByTestId('save-as').click();await expect(other.getByTestId('save-status')).toHaveText('Saved in browser');
 await library(other);await expect(await row(other,'First tab winner')).toHaveCount(1);await expect(await row(other,'Second tab unsaved')).toHaveCount(1);await other.getByTestId('web-projects-close').click();
 await rename(page,'First tab draft');await rename(other,'Second tab draft');await expect(page.locator('.recovery-status')).toBeVisible();await expect(other.locator('.recovery-status')).toBeVisible();
 await other.reload();await expect(other.getByTestId('web-projects')).toBeVisible();await other.getByTestId('web-tab-drafts').click();
 await expect(other.getByTestId('web-draft-row').filter({hasText:'First tab draft'})).toHaveCount(1);await expect(other.getByTestId('web-draft-row').filter({hasText:'Second tab draft'})).toHaveCount(1);
 await other.getByTestId('web-draft-row').filter({hasText:'Second tab draft'}).getByTestId('web-open-entry').click();
 await expect(other.getByTestId('document-name')).toHaveValue('Second tab draft');await expect(other.getByTestId('save-status')).toHaveText('Unsaved changes');
 await expect(page.getByTestId('document-name')).toHaveValue('First tab draft');await save(other);await library(other);await other.getByTestId('web-tab-drafts').click();
 await expect(other.getByTestId('web-draft-row').filter({hasText:'First tab draft'})).toHaveCount(1);
 await other.close();
});
test('verified offline cache supports a fresh offline reload, edits, local save and document download',async({page,context})=>{
 test.setTimeout(150000);
 const errors:string[]=[],external:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:1424')&&!r.url().startsWith('blob:')&&!r.url().startsWith('data:'))external.push(r.url());});
 await page.addInitScript(()=>{Object.assign(window,{__cspViolations:[]});document.addEventListener('securitypolicyviolation',e=>(window as any).__cspViolations.push(e.violatedDirective));});
 await boot(page);await expect(page.getByTestId('web-network')).toContainText('Offline cache installed',{timeout:90000});
 const cache=await page.evaluate(async()=>{const keys=await caches.keys(),name=keys.find(k=>k.startsWith('design-ex-web-shell-'))!;return {keys,name,count:(await (await caches.open(name)).keys()).length,controller:!!navigator.serviceWorker.controller};});
 expect(cache.controller).toBe(true);expect(cache.count).toBeGreaterThan(200);
 await example(page);await rename(page,'Offline artwork');await save(page);
 await context.setOffline(true);
 try{
  await page.reload();await expect(page.getByTestId('web-projects')).toBeVisible();await expect(page.getByTestId('web-network')).toContainText('Offline');await expect(page.locator('.canvas-loading')).toBeHidden({timeout:45000});
  await openProject(page,'Offline artwork');await expect(page.getByTestId('layer-frame')).toHaveCount(1);
  await rename(page,'Offline edited');await save(page);
  await library(page);await expect(await row(page,'Offline edited')).toHaveCount(1);
  const dl=page.waitForEvent('download');await (await row(page,'Offline edited')).getByTestId('web-download-entry').click();const file=await dl;
  expect((await decodeDocument(new Uint8Array(await readFile((await file.path())!)))).document.name).toBe('Offline edited');
  expect(await page.evaluate(()=>(window as any).__cspViolations)).toEqual([]);expect(errors).toEqual([]);expect(external).toEqual([]);
 }finally{await context.setOffline(false);}
});
