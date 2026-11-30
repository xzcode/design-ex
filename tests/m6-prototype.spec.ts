import {test,expect,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {unzipSync,strFromU8} from 'fflate';
async function ready(page:Page){
 await page.addInitScript(()=>{localStorage.setItem('design-ex.locale','en');localStorage.setItem('design-ex.backend','cpu');});
 await page.goto('/');await expect(page.locator('.canvas-loading')).toBeHidden({timeout:30000});await page.waitForFunction(()=>!!(window as any).__DESIGN_EX__?.getStage()?.getRenderer());
}
async function state(page:Page){return page.evaluate(()=>{const e=(window as any).__DESIGN_EX__.editor;return {doc:e.document,selection:e.selection,pageId:e.pageId,rev:e.documentRevision,dirty:e.isDirty};});}
async function scene(page:Page){
 return page.evaluate(()=>{const {editor:e,getStage}= (window as any).__DESIGN_EX__;const a=e.create('frame',{name:'Home',width:200,height:320,fill:'#ffffff',clip:true,transform:[1,0,0,1,0,0]}),button=e.create('rectangle',{name:'Next',parentId:a,width:100,height:50,fill:'#336699',transform:[1,0,0,1,30,60]}),b=e.create('frame',{name:'Detail',width:200,height:320,fill:'#ffaa44',transform:[1,0,0,1,250,0]}),back=e.create('rectangle',{name:'Back',parentId:b,width:100,height:50,fill:'#222222',transform:[1,0,0,1,30,60]});e.select([button]);const stage=getStage();stage.viewport.x=90;stage.viewport.y=90;stage.viewport.zoom=1;stage.schedule();return {a,b,button,back};});
}
async function select(page:Page,id:string){await page.locator('[data-node-id="'+id+'"]').click();}
async function hit(page:Page){const screen=page.getByTestId('prototype-screen');await expect(screen).toHaveAttribute('data-ready','true');const box=await screen.boundingBox();if(!box)throw Error('Missing screen');await page.mouse.click(box.x+box.width*.35,box.y+box.height*.25);}
test('create connector by canvas drag, edit transition, present clickable screens, and back without mutation',async({page})=>{
 await ready(page);const s=await scene(page);await page.getByTestId('mode-prototype').click();await page.getByTestId('prototype-start').selectOption(s.a);
 const connector=page.getByTestId('prototype-connector');const point=await connector.boundingBox(),canvas=await page.getByTestId('canvas-viewport').boundingBox();expect(point).not.toBeNull();expect(canvas).not.toBeNull();
 await page.mouse.move(point!.x+point!.width/2,point!.y+point!.height/2);await page.mouse.down();await page.mouse.move(canvas!.x+90+350,canvas!.y+90+160,{steps:8});await page.mouse.up();
 let snapshot=await state(page);const link=snapshot.doc.prototype.interactions.find((e:any)=>e.sourceId===s.button);expect(link.targetId).toBe(s.b);await expect(page.getByTestId('prototype-wire-'+link.id)).toHaveCount(1);
 await page.getByTestId('prototype-transition').selectOption('dissolve');await page.getByTestId('prototype-duration').fill('120');await page.getByTestId('prototype-save-link').click();
 await select(page,s.back);await page.getByTestId('prototype-action').selectOption('back');await page.getByTestId('prototype-save-link').click();snapshot=await state(page);
 await page.getByTestId('preview-start').click();await expect(page.getByTestId('prototype-frame-name')).toHaveText('Home');await hit(page);await expect(page.getByTestId('prototype-frame-name')).toHaveText('Detail');await hit(page);await expect(page.getByTestId('prototype-frame-name')).toHaveText('Home');
 await page.keyboard.press('Delete');await page.keyboard.press('Control+z');await expect(page.getByTestId('prototype-preview')).toBeVisible();await page.getByTestId('prototype-close').click();expect(await state(page)).toEqual(snapshot);
});
test('delay, configured start, restart, save and reopen plus read-only JSON/CSS inspect',async({page})=>{
 await ready(page);const s=await scene(page);await select(page,s.a);await page.getByTestId('mode-prototype').click();await page.getByTestId('prototype-start').selectOption(s.a);await page.getByTestId('prototype-trigger').selectOption('delay');await page.getByTestId('prototype-delay').fill('300');await page.getByTestId('prototype-destination').selectOption(s.b);await page.getByTestId('prototype-save-link').click();
 await page.getByTestId('preview-start').click();await expect(page.getByTestId('prototype-frame-name')).toHaveText('Detail',{timeout:10000});await page.getByTestId('prototype-back').click();await expect(page.getByTestId('prototype-frame-name')).toHaveText('Home');await page.getByTestId('prototype-restart').click();await expect(page.getByTestId('prototype-frame-name')).toHaveText('Home');await page.getByTestId('prototype-close').click();
 await select(page,s.button);await page.getByTestId('mode-inspect').click();await expect(page.getByTestId('inspect-code')).toHaveValue(/width: 100px/);await page.getByTestId('inspect-json').click();await expect(page.getByTestId('inspect-code')).toHaveValue(/"name": "Next"/);
 const dl=page.waitForEvent('download');await page.getByTestId('save').click();const file=await dl,bytes=await readFile((await file.path())!);const snapshot=JSON.parse(strFromU8(unzipSync(bytes)['document.json']));expect(snapshot.schemaVersion).toBe(10);expect(snapshot.prototype.interactions[0].delayMs).toBe(300);
 await page.getByTestId('document-file-input').setInputFiles({name:'prototype.exdesign',mimeType:'application/octet-stream',buffer:bytes});await expect.poll(async()=>(await state(page)).doc).toEqual(snapshot);
 await page.getByTestId('mode-prototype').click();await page.getByTestId('preview-start').click();await expect(page.getByTestId('prototype-frame-name')).toHaveText('Detail',{timeout:10000});await page.getByTestId('prototype-close').click();
});
