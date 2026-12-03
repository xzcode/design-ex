import {test,expect,type Page} from '@playwright/test';
import {decodeDocument} from '../packages/file-format/src/index';
import {readFile} from 'node:fs/promises';
async function ready(page:Page){
 await page.addInitScript(()=>{localStorage.setItem('design-ex.locale','en');localStorage.setItem('design-ex.backend','cpu');});
 await page.goto('/');await expect(page.locator('.canvas-loading')).toBeHidden({timeout:45000});await page.waitForFunction(()=>!!(window as any).__DESIGN_EX__?.getStage()?.getRenderer());
}
test('optimized solid leaves preserve pixel output relative to the general paint path',async({page})=>{
 await ready(page);
 const result=await page.evaluate(async()=>{
  const {editor,getStage}=(window as any).__DESIGN_EX__,renderer=getStage().getRenderer();
  const frame=editor.create('frame',{name:'Clip',width:120,height:96,fill:'transparent',stroke:'transparent',clip:true,transform:[1,.125,.25,1,5,5]});
  const nodes=[
   editor.create('rectangle',{parentId:frame,width:50,height:36,cornerRadius:6,fill:'#ec6622',transform:[1,0,0,1,9,8]}),
   editor.create('ellipse',{parentId:frame,width:48,height:40,fill:'#42aaff99',transform:[1,0,0,1,38,25]}),
   editor.create('rectangle',{parentId:frame,width:60,height:48,cornerRadius:0,fill:'#228866',transform:[1,0,0,1,85,65]})
  ];
  editor.update(frame,{opacity:.8,isolation:'isolate'});
  const doc=editor.document,opts={pageId:editor.pageId,bounds:{x:0,y:0,width:180,height:150}};
  const fast=renderer.exportRGBA(doc,editor.assets,opts);
  const fallback=structuredClone(doc);
  // A transparent stroke forces the existing general transform/paint path
  // without changing appearance. Export explicit bounds for exact comparison.
  for(const id of nodes){fallback.nodes[id].stroke='#00000000';fallback.nodes[id].strokeWidth=1;}
  const slow=renderer.exportRGBA(fallback,editor.assets,opts);
  let different=0,maxDelta=0;for(let i=0;i<fast.length;i++){const diff=Math.abs(fast[i]-slow[i]);if(diff)different++;maxDelta=Math.max(maxDelta,diff);}
  return {different,maxDelta,opaque:fast.filter((v:number,i:number)=>i%4===3&&v>0).length};
 });
 expect(result.opaque).toBeGreaterThan(2000);expect(result.different).toBe(0);
});
test('ten thousand layers mount only viewport rows; distant selection, rename, search and undo work',async({page})=>{
 test.setTimeout(120000);await ready(page);
 await page.evaluate(async(root)=>{
  const {createDocument,createNode}=await import('/@fs/'+root+'/packages/document-model/src/index.ts');
  const d=createDocument('Large vector document'),p=d.nodes[d.pageIds[0]];
  for(let i=0;i<10000;i++){const n=createNode('rectangle',{id:'large-'+i,parentId:p.id,name:'Layer '+i,width:8,height:8,cornerRadius:0,transform:[1,0,0,1,(i%100)*12,Math.floor(i/100)*12]});d.nodes[n.id]=n;p.children.push(n.id);}
  const {editor,getStage}=(window as any).__DESIGN_EX__;editor.replaceDocument(d);getStage().fit();
 },process.cwd());
 await expect(page.getByTestId('layer-list')).toBeVisible();await expect(page.locator('[data-node-id="large-9999"]')).toBeVisible();
 const stats=await page.getByTestId('layer-list').evaluate(el=>({height:el.scrollHeight,mounted:el.querySelectorAll('.layer-row').length}));
 expect(stats.height).toBeGreaterThanOrEqual(330000);expect(stats.mounted).toBeLessThan(80);
 await page.evaluate(()=>{(window as any).__DESIGN_EX__.editor.select(['large-100']);});
 await expect(page.locator('[data-node-id="large-100"]')).toBeInViewport();
 await page.locator('[data-node-id="large-100"] .layer-name').dblclick();
 await page.getByTestId('rename-input').fill('Unique selected object');await page.getByTestId('rename-input').press('Enter');
 await expect(page.locator('[data-node-id="large-100"] .layer-name')).toHaveText('Unique selected object');
 await page.getByTestId('layer-search').fill('Unique selected object');await expect(page.locator('.layer-row')).toHaveCount(1);
 await page.getByTestId('undo').click();await expect(page.locator('.layer-row')).toHaveCount(0);
 await page.getByTestId('layer-search').clear();await expect(page.locator('[data-node-id="large-9999"]')).toBeVisible();
 expect(await page.locator('.layer-row').count()).toBeLessThan(80);
 expect(await page.evaluate(()=>Object.keys((window as any).__DESIGN_EX__.editor.document.nodes).length)).toBe(10001);
});
test('undo to saved state deletes obsolete browser recovery and import rejection preserves artwork',async({page})=>{
 await ready(page);await page.getByTestId('file-menu').click();await page.getByTestId('open-example').click();
 await expect(page.getByTestId('layer-frame')).toHaveCount(1);
 const dl=page.waitForEvent('download');await page.getByTestId('save').click();const saved=await dl;const original=await decodeDocument(new Uint8Array(await readFile((await saved.path())!)));
 await expect(page.getByTestId('save-status')).toHaveText('Saved');
 const title=page.getByTestId('document-name');await title.fill('Temporary change');await title.press('Enter');
 await expect(page.locator('.recovery-status')).toBeVisible();
 await page.getByTestId('undo').click();await expect(page.getByTestId('save-status')).toHaveText('Saved');
 const readRecovery=()=>page.evaluate(async()=>new Promise<boolean>((resolve,reject)=>{const request=indexedDB.open('design-ex-recovery',1);request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,tx=db.transaction('documents','readonly'),get=tx.objectStore('documents').get('latest');tx.oncomplete=()=>{db.close();resolve(get.result!==undefined);};};}));
 await expect.poll(readRecovery).toBe(false);
 await page.getByTestId('document-file-input').setInputFiles({name:'broken.exdesign',mimeType:'application/octet-stream',buffer:Buffer.from([1,2,3,4])});
 await expect(page.locator('.error-toast')).toBeVisible();expect(await page.evaluate(()=>(window as any).__DESIGN_EX__.editor.document)).toEqual(original.document);
 await page.reload();await expect(page.locator('.canvas-loading')).toBeHidden({timeout:45000});await expect(page.getByTestId('resume-recovery')).toHaveCount(0);
});
test('modal Tab focus stays within the dialog and restores the opener',async({page})=>{
 await ready(page);
 const opener=page.getByTestId('export');await opener.focus();await opener.press('Enter');const modal=page.locator('.export-modal');
 await expect(modal).toBeVisible();await expect(modal).toHaveAttribute('aria-modal','true');
 for(let i=0;i<12;i++){await page.keyboard.press('Tab');expect(await modal.evaluate(el=>el.contains(document.activeElement))).toBe(true);}
 await page.keyboard.press('Escape');await expect(modal).toBeHidden();await expect(opener).toBeFocused();
});

test('EX Design branding, old preferences and document recovery format survive the rename',async({page})=>{
 await page.addInitScript(()=>{localStorage.setItem('design-ex.locale','zh-CN');localStorage.setItem('design-ex.theme','soft');localStorage.setItem('design-ex.backend','cpu');});
 await page.goto('/');await expect(page.locator('.canvas-loading')).toBeHidden({timeout:45000});
 await expect(page).toHaveTitle('EX Design');await expect(page.getByTestId('product-name')).toHaveText('EX Design');await expect(page.locator('html')).toHaveAttribute('data-theme','soft');
 await page.getByTestId('document-file-input').setInputFiles('tests/fixtures/m0-native-recovery.exdesign');
 const saved=await decodeDocument(new Uint8Array(await readFile('tests/fixtures/m0-native-recovery.exdesign')));
 await expect(page.getByTestId('document-name')).toHaveValue(saved.document.name);
 expect(await page.evaluate(()=>(window as any).__DESIGN_EX__.editor.document)).toEqual(saved.document);
 await page.getByTestId('settings').click();await expect(page.getByTestId('settings-product')).toContainText('EX Design');
 await expect(page.getByTestId('settings-product')).toContainText('0.16.0-rc.3');
 const options=await page.getByTestId('language-select').locator('option').evaluateAll(els=>els.map(e=>(e as HTMLOptionElement).value).filter(v=>v!=='system'));
 expect(options.length).toBe(13);
 for(const lang of options){
  await page.getByTestId('language-select').selectOption(lang);await expect(page.getByTestId('product-name')).toHaveText('EX Design');
 }
 await page.getByTestId('language-select').selectOption('en');await page.locator('.popover-dismiss').click({position:{x:35,y:250}});
 // The document title must not overlap the menu or title controls at minimum desktop width.
 for(const width of [980,1440]){
  await page.setViewportSize({width,height:760});
  const layout=await page.evaluate(()=>{const names=['.wordmark','.file-control','[data-testid=edit-menu]','[data-testid=view-menu]','.document-title','.title-actions'];return names.map(s=>{const r=document.querySelector(s)!.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width};});});
  expect(layout.every(r=>r.left>=0&&r.right<=width)).toBe(true);
  for(let i=1;i<layout.length;i++)expect(layout[i].left).toBeGreaterThanOrEqual(layout[i-1].right-1);
 }
 await page.getByTestId('file-menu').click();
 const modifier=await page.evaluate(()=>/Mac|iPhone|iPad|iPod/i.test(navigator.platform)?'⌘':'Ctrl');
 await expect(page.getByTestId('new-document').locator('kbd')).toHaveText(modifier+' N');
});
