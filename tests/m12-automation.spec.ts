import {test,expect,type Page} from '@playwright/test';
import {exampleAutomation,type AutomationPlan,type AutomationPlugin} from '../packages/document-model/src/automation';
import {decodeDocument} from '../packages/file-format/src/index';
import {readFile} from 'node:fs/promises';
async function ready(page:Page){await page.addInitScript(()=>{localStorage.setItem('design-ex.locale','en');localStorage.setItem('design-ex.backend','cpu');});await page.goto('/');await expect(page.locator('.canvas-loading')).toBeHidden({timeout:30000});await page.waitForFunction(()=>!!(window as any).__DESIGN_EX__?.getStage()?.getRenderer());}
async function open(page:Page){await page.getByTestId('file-menu').click();await page.getByTestId('open-automation').click();await expect(page.getByTestId('automation-dialog')).toBeVisible();}
async function state(page:Page){return page.evaluate(()=>{const e=(window as any).__DESIGN_EX__.editor;return {doc:e.document,selection:e.selection,revision:e.documentRevision,dirty:e.isDirty};});}
test('review creates exact artwork with explicit consent, one undo and a saved editable file',async({page})=>{
 await ready(page);const before=await state(page);await open(page);await page.getByTestId('automation-example').click();await page.getByTestId('automation-preview').click();
 await expect(page.getByTestId('automation-preview-image')).toBeVisible();await expect(page.getByTestId('automation-receipt')).toContainText('5');expect(await state(page)).toEqual(before);
 await expect(page.getByTestId('automation-apply')).toBeDisabled();await page.getByTestId('automation-grant-document.create').check();await expect(page.getByTestId('automation-apply')).toBeEnabled();await page.getByTestId('automation-apply').click();await expect(page.getByTestId('automation-dialog')).toHaveCount(0);
 const after=await state(page);expect(Object.keys(after.doc.nodes)).toHaveLength(Object.keys(before.doc.nodes).length+5);expect(after.dirty).toBe(true);
 await page.getByTestId('undo').click();expect((await state(page)).doc).toEqual(before.doc);await page.getByTestId('redo').click();expect((await state(page)).doc).toEqual(after.doc);
 const dl=page.waitForEvent('download');await page.getByTestId('save').click();const download=await dl,loaded=await decodeDocument(new Uint8Array(await readFile((await download.path())!)));expect(loaded.document).toEqual(after.doc);
});
test('plugin install persists without consent, loads an action, and rejects invalid or stale plans',async({page})=>{
 await ready(page);const before=await state(page);await open(page);
 const plugin:AutomationPlugin={version:1,id:'cards',name:'Cards',description:'Editable card',permissions:['document.create'],actions:[exampleAutomation()]};
 await page.getByTestId('automation-file-input').setInputFiles({name:'cards.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(plugin))});
 await expect(page.getByTestId('automation-install')).toBeVisible();expect(await state(page)).toEqual(before);
 await page.getByTestId('automation-install').click();await expect(page.getByTestId('automation-plugin-select')).toHaveValue('cards');expect(await state(page)).toEqual(before);
 await page.getByTestId('automation-close').click();await page.reload();await expect(page.locator('.canvas-loading')).toBeHidden({timeout:30000});await open(page);
 await page.getByTestId('automation-plugin-select').selectOption('cards');await page.getByTestId('automation-load-action').click();await page.getByTestId('automation-preview').click();await expect(page.getByTestId('automation-grant-document.create')).toBeVisible();await page.getByTestId('automation-grant-document.create').check();
 await page.getByTestId('automation-json').fill(JSON.stringify({version:1,name:'bad',commands:[{op:'exec',command:'no'}]}));await expect(page.getByTestId('automation-apply')).toHaveCount(0);
 await page.getByTestId('automation-preview').click();await expect(page.getByTestId('automation-error')).toBeVisible();
 await page.getByTestId('automation-load-action').click();await page.getByTestId('automation-preview').click();await page.getByTestId('automation-grant-document.create').check();
 await page.evaluate(()=>{(window as any).__DESIGN_EX__.editor.renameDocument('Intervening edit');});await expect(page.getByTestId('automation-apply')).toHaveCount(0);
 await page.getByTestId('automation-plugin-remove').click();await expect(page.getByTestId('automation-plugin-select')).toHaveValue('');expect(await page.evaluate(()=>localStorage.getItem('design-ex.automationPlugins'))).toBe('[]');
});
test('selected-node update and destructive dependency changes require separate permission',async({page})=>{
 await ready(page);const id=await page.evaluate(()=>{const e=(window as any).__DESIGN_EX__.editor;return e.create('rectangle',{name:'Original',fill:'#112233'});});const before=await state(page);
 await open(page);const plan:AutomationPlan={version:1,name:'Update',commands:[{op:'update',target:'@selection',props:{name:'Changed',fill:'#ff0000'}}]};
 await page.getByTestId('automation-json').fill(JSON.stringify(plan));await page.getByTestId('automation-preview').click();await expect(page.getByTestId('automation-grant-document.update')).toBeVisible();await expect(page.getByTestId('automation-apply')).toBeDisabled();
 await page.getByTestId('automation-grant-document.update').check();await page.getByTestId('automation-apply').click();expect((await state(page)).doc.nodes[id].fill).toBe('#ff0000');
 await open(page);await page.getByTestId('automation-json').fill(JSON.stringify({version:1,name:'Remove',commands:[{op:'delete',target:id}]}));await page.getByTestId('automation-preview').click();await expect(page.getByTestId('automation-grant-document.delete')).toBeVisible();await expect(page.getByTestId('automation-apply')).toBeDisabled();await page.getByTestId('automation-grant-document.delete').check();await page.getByTestId('automation-close').click();expect((await state(page)).doc.nodes[id].name).toBe('Changed');await page.getByTestId('undo').click();expect((await state(page)).doc).toEqual(before.doc);
});
