import {test,expect,type Page,type BrowserContext} from '@playwright/test';
import {startCollaborationServer,collaborationURL} from './fixtures/collaboration-server';
import {decodeDocument} from '../packages/file-format/src/index';
import {readFile} from 'node:fs/promises';
let service:Awaited<ReturnType<typeof startCollaborationServer>>;
test.beforeAll(async()=>{service=await startCollaborationServer();});test.afterAll(async()=>{await service?.close();});
async function ready(page:Page){await page.addInitScript(()=>{localStorage.setItem('design-ex.locale','en');localStorage.setItem('design-ex.backend','cpu');});await page.goto('/');await expect(page.locator('.canvas-loading')).toBeHidden({timeout:30000});await page.waitForFunction(()=>!!(window as any).__DESIGN_EX__?.getStage()?.getRenderer());}
async function open(page:Page){await page.getByTestId('file-menu').click();await page.getByTestId('open-collaboration').click();await expect(page.getByTestId('collab-dialog')).toBeVisible();}
async function close(page:Page){await page.getByTestId('collab-close').click();await expect(page.getByTestId('collab-dialog')).toBeHidden();}
async function state(page:Page){return page.evaluate(()=>{const e=(window as any).__DESIGN_EX__.editor;return {doc:e.document,dirty:e.isDirty};});}
async function change(page:Page,id:string,fill:string){await page.evaluate(({id,fill})=>{(window as any).__DESIGN_EX__.editor.update(id,{fill});},{id,fill});}
async function create(page:Page){await open(page);await page.getByTestId('collab-mode-create').click();await page.getByTestId('collab-room-name').fill('Team artwork');await page.getByTestId('collab-owner-name').fill('Alice');await page.getByTestId('collab-key').fill(service.key);await page.getByTestId('collab-connect').click();await expect(page.getByTestId('collab-role')).toContainText('Owner');return {id:await page.getByTestId('collab-connected-id').inputValue(),key:await page.getByTestId('collab-issued-key').inputValue()};}
async function invite(page:Page,name:string,role:'editor'|'viewer'){await page.getByTestId('collab-member-name').fill(name);await page.getByTestId('collab-member-role').selectOption(role);await page.getByTestId('collab-invite').click();await expect(page.getByTestId('collab-member').filter({hasText:name})).toBeVisible();return page.getByTestId('collab-issued-key').inputValue();}
async function join(page:Page,id:string,key:string){await open(page);await page.getByTestId('collab-room-id').fill(id);await page.getByTestId('collab-key').fill(key);await page.getByTestId('collab-connect').click();await expect(page.getByTestId('collab-apply')).toBeVisible();await page.getByTestId('collab-apply').click();await expect(page.getByTestId('collab-base')).toHaveText('1');}
test('two clients publish real shared versions, merge independent changes, preserve conflicting work and download history',async({page,browser})=>{
 test.setTimeout(150000);const peer=await browser.newContext(),other=await peer.newPage();
 try{
  await ready(page);await ready(other);
  const ids=await page.evaluate(()=>{const e=(window as any).__DESIGN_EX__.editor;return [e.create('rectangle',{name:'Left',fill:'#ff0000'}),e.create('ellipse',{name:'Right',fill:'#00ff00'})];});
  const base=(await state(page)).doc,room=await create(page),editorKey=await invite(page,'Bob','editor');await close(page);
  await join(other,room.id,editorKey);expect((await state(other)).doc).toEqual(base);await close(other);
  await change(page,ids[0],'#123456');await change(other,ids[1],'#abcdef');
  await open(page);await page.getByTestId('collab-publish').click();await expect(page.getByTestId('collab-head')).toHaveText('2');await close(page);
  const local=(await state(other)).doc;await open(other);await page.waitForTimeout(50);await other.getByTestId('collab-publish').click();await expect(other.getByTestId('collab-head')).toHaveText('2');expect((await state(other)).doc).toEqual(local);
  await other.getByTestId('collab-pull').click();await expect(other.getByTestId('collab-merge-summary')).toBeVisible();expect((await state(other)).doc).toEqual(local);
  await other.getByTestId('collab-apply').click();await expect(other.getByTestId('collab-base')).toHaveText('2');expect((await state(other)).doc.nodes[ids[0]].fill).toBe('#123456');expect((await state(other)).doc.nodes[ids[1]].fill).toBe('#abcdef');
  await other.getByTestId('collab-publish').click();await expect(other.getByTestId('collab-head')).toHaveText('3');const merged=(await state(other)).doc;await close(other);
  await open(page);await page.getByTestId('collab-pull').click();await page.getByTestId('collab-apply').click();await expect(page.getByTestId('collab-base')).toHaveText('3');expect((await state(page)).doc).toEqual(merged);
  const dl=page.waitForEvent('download');await page.getByTestId('collab-history-row').last().getByRole('button').click();const d=await dl;expect((await decodeDocument(new Uint8Array(await readFile((await d.path())!)))).document).toEqual(base);await close(page);
  await change(page,ids[0],'#333333');await change(other,ids[0],'#444444');await open(page);await page.getByTestId('collab-publish').click();await expect(page.getByTestId('collab-head')).toHaveText('4');await close(page);
  const conflictLocal=(await state(other)).doc;await open(other);await other.getByTestId('collab-pull').click();await expect(other.getByTestId('collab-conflicts')).toBeVisible();await expect(other.getByTestId('collab-use-remote')).toBeDisabled();expect((await state(other)).doc).toEqual(conflictLocal);
  const backup=other.waitForEvent('download');await other.getByTestId('collab-save-local').click();const backupFile=await backup;expect((await decodeDocument(new Uint8Array(await readFile((await backupFile.path())!)))).document).toEqual(conflictLocal);
  await other.getByTestId('collab-allow-replace').check();await other.getByTestId('collab-use-remote').click();await expect(other.getByTestId('collab-base')).toHaveText('4');expect((await state(other)).doc.nodes[ids[0]].fill).toBe('#333333');
 }finally{await peer.close();}
});
test('viewer cannot publish, owner revocation is enforced and credentials are not persisted',async({page,browser})=>{
 test.setTimeout(100000);const peer=await browser.newContext(),viewer=await peer.newPage();
 try{
  await ready(page);await ready(viewer);const id=await page.evaluate(()=>{const e=(window as any).__DESIGN_EX__.editor;return e.create('rectangle',{name:'Shared'});});
  const room=await create(page),viewerKey=await invite(page,'Carol','viewer');await join(viewer,room.id,viewerKey);
  await expect(viewer.getByTestId('collab-role')).toContainText('Viewer');await close(viewer);await change(viewer,id,'#eeeeee');await open(viewer);await expect(viewer.getByTestId('collab-publish')).toBeDisabled();
  expect(await viewer.evaluate(key=>JSON.stringify(localStorage).includes(key),viewerKey)).toBe(false);
  await page.getByTestId('collab-member').filter({hasText:'Carol'}).getByTestId('collab-revoke').click();await expect(page.getByTestId('collab-member').filter({hasText:'Carol'})).toContainText('Revoked');
  await viewer.getByTestId('collab-refresh').click();await expect(viewer.getByTestId('collab-error')).toContainText('UNAUTHORIZED');expect((await state(viewer)).doc.nodes[id].fill).toBe('#eeeeee');
 }finally{await peer.close();}
});
