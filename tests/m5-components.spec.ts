import {test,expect,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {unzipSync,strFromU8} from 'fflate';
async function ready(page:Page){
 await page.addInitScript(()=>{localStorage.setItem('design-ex.snap','false');localStorage.setItem('design-ex.locale','en');});
 await page.goto('/');await expect(page.locator('.canvas-loading')).toBeHidden({timeout:30000});await expect(page.locator('.canvas-error')).toHaveCount(0);
 await page.waitForFunction(()=>!!(window as any).__DESIGN_EX__?.getStage()?.getRenderer());
}
async function state(page:Page){return page.evaluate(()=>{const e=(window as any).__DESIGN_EX__.editor;return {doc:e.document,selection:e.selection,pageId:e.pageId,tx:e.inTransaction};});}
async function field(page:Page,id:string,value:string){const el=page.getByTestId(id);await el.fill(value);await el.press('Tab');}
async function select(page:Page,id:string){await page.locator('[data-node-id="'+id+'"]').click();}
async function button(page:Page,name:string,text:string,fill:string,x=50,y=60){
 return page.evaluate(({name,text,fill,x,y})=>{const {editor:e,getStage:s}=(window as any).__DESIGN_EX__;const f=e.create('frame',{name,fill,width:180,height:80,transform:[1,0,0,1,x,y],clip:false,cornerRadius:10}),label=e.create('text',{parentId:f,name:'Label',text,width:156,height:50,fontSize:24,fill:'#ffffff',transform:[1,0,0,1,12,15]});e.select([f]);s().viewport.x=80;s().viewport.y=80;s().viewport.zoom=1;s().schedule();return {f,label};},{name,text,fill,x,y});
}
async function makeMaster(page:Page,id:string){await select(page,id);await page.getByTestId('create-component').click();}
async function setVariant(page:Page,set:string,name:string){await page.getByTestId('variant-set').fill(set);await page.getByTestId('variant-name').fill(name);await page.getByTestId('save-variant').click();}
function linkedChild(doc:any,root:string,source:string){return doc.nodes[doc.nodes[root].children.find((id:string)=>doc.nodes[id].componentLink?.sourceId===source)];}
test('master creation, insertion, child override, source navigation, reset and detach',async({page})=>{
 await ready(page);const {f,label}=await button(page,'Primary button','Confirm','#2847aa');
 await makeMaster(page,f);await page.getByTestId('insert-instance').click();let s=await state(page),i=s.selection[0],il=linkedChild(s.doc,i,label).id;
 expect(s.doc.nodes[i].instanceOf).toBe(f);expect(s.doc.nodes[il].text).toBe('Confirm');
 await select(page,il);await field(page,'text-content','Purchase');s=await state(page);expect(s.doc.nodes[il].componentLink.overrides).toContain('content');
 await page.getByTestId('go-main-component').click();expect((await state(page)).selection).toEqual([label]);await field(page,'text-content','Continue');await field(page,'font-size','30');
 s=await state(page);expect(s.doc.nodes[il].text).toBe('Purchase');expect(s.doc.nodes[il].fontSize).toBe(30);
 await select(page,il);await page.getByTestId('reset-override-content').click();expect((await state(page)).doc.nodes[il].text).toBe('Continue');
 await field(page,'text-content','Independent');await page.getByTestId('detach-instance').click();s=await state(page);expect(s.doc.nodes[i].instanceOf).toBeUndefined();expect(s.doc.nodes[il].componentLink).toBeUndefined();
 await select(page,label);await field(page,'text-content','Changed master');expect((await state(page)).doc.nodes[il].text).toBe('Independent');
});
test('library insert, variant switch preserves child override and save/reopen',async({page})=>{
 await ready(page);const a=await button(page,'Primary','Buy','#3059cc'),b=await button(page,'Secondary','Cancel','#666666',290,60);
 await makeMaster(page,a.f);await setVariant(page,'Buttons','Primary');await makeMaster(page,b.f);await setVariant(page,'Buttons','Secondary');
 await page.getByTestId('design-library-tab').click();await page.getByTestId('library-search').fill('Primary');await expect(page.getByTestId('library-insert-'+a.f)).toBeVisible();await expect(page.getByTestId('library-insert-'+b.f)).toHaveCount(0);
 await page.getByTestId('library-insert-'+a.f).click();let s=await state(page),i=s.selection[0],label=linkedChild(s.doc,i,a.label).id;
 await select(page,label);await field(page,'text-content','Custom');await select(page,i);await page.getByTestId('switch-variant').selectOption(b.f);
 s=await state(page);expect(s.doc.nodes[i].instanceOf).toBe(b.f);expect(linkedChild(s.doc,i,b.label).id).toBe(label);expect(s.doc.nodes[label].text).toBe('Custom');expect(s.doc.nodes[i].fill).toBe('#666666');
 const dl=page.waitForEvent('download');await page.getByTestId('save').click();const file=await dl,bytes=await readFile((await file.path())!);expect(JSON.parse(strFromU8(unzipSync(bytes)['document.json']))).toEqual(s.doc);
 await page.getByTestId('document-file-input').setInputFiles({name:'components.exdesign',mimeType:'application/octet-stream',buffer:bytes});await expect(page.getByTestId('layer-frame')).toHaveCount(3);
 await select(page,i);await expect(page.getByTestId('switch-variant')).toHaveValue(b.f);
 await select(page,b.f);await field(page,'fill-hex','#cc8800');expect((await state(page)).doc.nodes[i].fill).toBe('#cc8800');
 await select(page,i);await page.getByTestId('settings').click();await page.getByTestId('language-select').selectOption('zh-CN');await page.locator('.popover-dismiss').click({position:{x:400,y:300}});await page.getByTestId('design-library-tab').click();
 await page.screenshot({path:'test-results/m5-design-system-zh-CN.png'});
});
test('library color and number variables bind and update linked layers, including instance overrides',async({page})=>{
 await ready(page);const {f}=await button(page,'Token button','OK','#2244aa');await makeMaster(page,f);
 await page.getByTestId('design-library-tab').click();await page.getByTestId('library-variables').click();await page.getByTestId('variable-name').fill('Brand');await page.getByTestId('variable-value').fill('#336699');await page.getByTestId('create-variable').click();
 let s=await state(page),v=Object.values(s.doc.designSystem.variables)[0] as any;await page.getByTestId('bind-fill').selectOption(v.id);expect((await state(page)).doc.nodes[f].fill).toBe('#336699');
 await page.getByTestId('insert-instance').click();s=await state(page);const i=s.selection[0];expect(s.doc.nodes[i].bindings.fill).toBe(v.id);
 await page.getByTestId('design-library-tab').click();await page.getByTestId('library-variables').click();await field(page,'variable-value-'+v.id,'#993366');
 expect((await state(page)).doc.nodes[i].fill).toBe('#993366');
 await field(page,'fill-hex','#ff0000');await field(page,'variable-value-'+v.id,'#228866');s=await state(page);expect(s.doc.nodes[f].fill).toBe('#228866');expect(s.doc.nodes[i].fill).toBe('#ff0000');
 await page.getByTestId('reset-override-fill').click();expect((await state(page)).doc.nodes[i].fill).toBe('#228866');
 await page.getByTestId('variable-name').fill('Opacity');await page.getByTestId('variable-kind').selectOption('number');await page.getByTestId('variable-value').fill('0.5');await page.getByTestId('create-variable').click();s=await state(page);const opacity=(Object.values(s.doc.designSystem.variables) as any[]).find(v=>v.name==='Opacity');
 await page.getByTestId('bind-opacity').selectOption(opacity.id);expect((await state(page)).doc.nodes[i].opacity).toBe(.5);await field(page,'variable-value-'+opacity.id,'0.7');expect((await state(page)).doc.nodes[i].opacity).toBe(.7);
});
test('shared typography captures text style, propagates changes and detaches direct edits',async({page})=>{
 await ready(page);const a=await button(page,'A','Heading','#4455aa'),b=await button(page,'B','Another','#555555',300,90);await select(page,a.label);await field(page,'font-size','40');await page.getByTestId('text-align-center').click();
 await page.getByTestId('design-library-tab').click();await page.getByTestId('library-text-styles').click();await page.getByTestId('text-style-name').fill('Heading');await page.getByTestId('create-text-style').click();
 let s=await state(page),style=Object.values(s.doc.designSystem.textStyles)[0] as any;
 await page.getByTestId('bind-textStyle').selectOption(style.id);await page.getByTestId('layers-tab').click();await select(page,b.label);await page.getByTestId('bind-textStyle').selectOption(style.id);expect((await state(page)).doc.nodes[b.label].fontSize).toBe(40);
 await page.getByTestId('design-library-tab').click();await page.getByTestId('library-text-styles').click();await field(page,'style-size-'+style.id,'56');s=await state(page);expect(s.doc.nodes[a.label].fontSize).toBe(56);expect(s.doc.nodes[b.label].fontSize).toBe(56);expect(s.doc.nodes[b.label].text).toBe('Another');
 await field(page,'font-size','28');expect((await state(page)).doc.nodes[b.label].bindings?.textStyle).toBeUndefined();await field(page,'style-size-'+style.id,'60');expect((await state(page)).doc.nodes[b.label].fontSize).toBe(28);expect((await state(page)).doc.nodes[a.label].fontSize).toBe(60);
});
test('blocks instance topology editing and used-master deletion without changing document',async({page})=>{
 await ready(page);const {f,label}=await button(page,'Master','OK','#123456');await makeMaster(page,f);await page.getByTestId('insert-instance').click();const s=await state(page),i=s.selection[0],il=linkedChild(s.doc,i,label).id;
 await select(page,il);await page.keyboard.press('Delete');await expect(page.locator('[role=alert]')).toContainText('Detach');expect((await state(page)).doc).toEqual(s.doc);
 await page.locator('[role=alert] button').click();await select(page,f);await expect(page.getByTestId('remove-main-component')).toBeDisabled();await page.keyboard.press('Delete');await expect(page.locator('[role=alert]')).toContainText('Cannot remove');expect((await state(page)).doc).toEqual(s.doc);
});
