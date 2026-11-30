import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { unzipSync, strFromU8 } from 'fflate';

const errors=new WeakMap<Page,string[]>();
async function ready(page:Page){
 const found:string[]=[];errors.set(page,found);page.on('pageerror',e=>found.push(e.message));
 await page.goto('/');await expect(page.locator('.canvas-loading')).toBeHidden({timeout:30000});await expect(page.locator('.canvas-error')).toHaveCount(0);
 await page.waitForFunction(()=>!!(window as any).__DESIGN_EX__?.getStage()?.getRenderer());
}
async function state(page:Page){return page.evaluate(()=>{const ed=(window as any).__DESIGN_EX__.editor;return {document:ed.document,selection:ed.selection,pageId:ed.pageId,revision:ed.documentRevision};});}
async function action(page:Page,id:string,menu='edit'){await page.getByTestId(`${menu}-menu`).click();await page.getByTestId(`action-${id}`).click();}
async function shortcut(page:Page,keys:string){await page.getByTestId('canvas-viewport').focus();await page.keyboard.press(keys);await expect(page.locator('.busy-shield')).toHaveCount(0);}
test.afterEach(async({page})=>{expect(errors.get(page)??[]).toEqual([]);});

test('arrangement, numeric multi-selection transforms and bulk appearance have one undo step',async({page})=>{
 await ready(page);
 const ids=await page.evaluate(()=>{const ed=(window as any).__DESIGN_EX__.editor;const ids=[[20,40,80,60],[190,80,100,50],[390,130,60,80]].map(([x,y,width,height],i)=>ed.create('rectangle',{name:`Card ${i+1}`,transform:[1,0,0,1,x,y],width,height,fill:i===1?'#c17252':'#6485e8'}));ed.select(ids);return ids;});
 const before=(await state(page)).document;
 await page.getByTestId('align-top').click();let s=await state(page);for(const id of ids)expect(s.document.nodes[id].transform[5]).toBe(40);
 await page.getByTestId('undo').click();expect((await state(page)).document).toEqual(before);
 await page.getByTestId('distribute-horizontal').click();s=await state(page);const n=ids.map(id=>s.document.nodes[id]);
 expect(n[1].transform[4]-n[0].transform[4]-n[0].width).toBeCloseTo(n[2].transform[4]-n[1].transform[4]-n[1].width);
 expect(n[0].transform).toEqual(before.nodes[ids[0]].transform);expect(n[2].transform).toEqual(before.nodes[ids[2]].transform);
 await page.getByTestId('undo').click();expect((await state(page)).document).toEqual(before);
 await page.getByTestId('selection-width').fill('860');await page.getByTestId('selection-width').press('Tab');
 await expect(page.getByTestId('selection-width')).toHaveValue('860');s=await state(page);for(const id of ids)expect(s.document.nodes[id].transform[0]).toBeCloseTo(2);
 await page.getByTestId('undo').click();expect((await state(page)).document).toEqual(before);
 await page.getByTestId('selection-fill').fill('#31947a');await page.getByTestId('selection-fill').press('Tab');
 for(const id of ids)expect((await state(page)).document.nodes[id].fill).toBe('#31947a');
 await page.getByTestId('undo').click();expect((await state(page)).document).toEqual(before);
 await page.getByTestId('flip-horizontal').click();s=await state(page);for(const id of ids)expect(s.document.nodes[id].transform[0]).toBe(-1);
 await page.getByTestId('undo').click();expect((await state(page)).document).toEqual(before);
});

test('system clipboard transfers a nested image selection between windows and keeps text clipboard native',async({page,context})=>{
 await context.grantPermissions(['clipboard-read','clipboard-write']);await ready(page);
 const image=await page.evaluate(async()=>{const c=document.createElement('canvas');c.width=16;c.height=12;const x=c.getContext('2d')!;x.fillStyle='#d38566';x.fillRect(0,0,16,12);x.fillStyle='#316d60';x.fillRect(3,3,5,6);return Array.from(new Uint8Array(await(await new Promise<Blob>(r=>c.toBlob(b=>r(b!),'image/png'))).arrayBuffer()));});
 await page.getByTestId('image-file-input').setInputFiles({name:'clipboard-original.png',mimeType:'image/png',buffer:Buffer.from(image)});await expect(page.getByTestId('layer-image')).toHaveCount(1);
 const source=await page.evaluate(()=>{const ed=(window as any).__DESIGN_EX__.editor,image=ed.selection[0];const text=ed.create('text',{name:'Caption',text:'Original resource',transform:[1,0,0,1,30,110],width:180,height:40});ed.select([image,text]);const group=ed.groupSelection();ed.update(group,{transform:[.8,.2,-.2,.8,110,90]});return {group,document:ed.document};});
 await shortcut(page,'Control+c');await expect(page.getByRole('status')).toContainText('Copied');
 const envelope=await page.evaluate(()=>navigator.clipboard.readText());expect(envelope.startsWith('DESIGN_EX_CLIPBOARD_V1\n')).toBe(true);
 await expect(page.locator('.recovery-status')).toBeVisible();
 // Browser tabs share the development adapter's recovery slot. Explicitly
 // choose a new document before testing the independent system clipboard.
 const second=await context.newPage();await ready(second);await second.getByTestId('discard-recovery').click();await shortcut(second,'Control+Shift+v');await expect(second.getByTestId('layer-group')).toHaveCount(1);
 const pasted=await state(second),root=pasted.document.nodes[pasted.selection[0]],old=source.document.nodes[source.group];
 expect(root.id).not.toBe(old.id);expect(root.transform).toEqual(old.transform);expect(root.children).toHaveLength(2);
 expect(root.children.every((id:string)=>!old.children.includes(id))).toBe(true);
 const bytes=await second.evaluate(()=>Array.from([...(window as any).__DESIGN_EX__.editor.assets.values()][0] as Uint8Array));expect(bytes).toEqual(image);
 const imageNode=Object.values(pasted.document.nodes).find((n:any)=>n.type==='image') as any;expect(pasted.document.assets[imageNode.assetId].byteLength).toBe(image.length);
 await second.getByTestId('undo').click();await expect(second.getByTestId('layer-group')).toHaveCount(0);await second.getByTestId('redo').click();await expect(second.getByTestId('layer-group')).toHaveCount(1);
 // A native Edit menu's WebKit clipboard events use the same object path.
 const events=await second.evaluate(()=>{const canvas=document.querySelector<HTMLElement>('[data-testid="canvas-viewport"]')!;canvas.focus();const before=new Event('beforecopy',{bubbles:true,cancelable:true});canvas.dispatchEvent(before);const copy=new ClipboardEvent('copy',{bubbles:true,cancelable:true});canvas.dispatchEvent(copy);return {before:before.defaultPrevented,copy:copy.defaultPrevented};});
 expect(events).toEqual({before:true,copy:true});await expect(second.locator('.busy-shield')).toHaveCount(0);
 const beforeCut=(await state(second)).document;await action(second,'cut');await expect(second.getByTestId('layer-group')).toHaveCount(0);await second.getByTestId('undo').click();expect((await state(second)).document).toEqual(beforeCut);
 await second.getByTestId('layer-text').click();await second.getByTestId('text-content').focus();
 const nativeText=await second.getByTestId('text-content').evaluate(element=>{const events=['beforecopy','beforecut','beforepaste','copy','cut','paste'].map(type=>{const event=new Event(type,{bubbles:true,cancelable:true});element.dispatchEvent(event);return event.defaultPrevented;});return events;});expect(nativeText).toEqual([false,false,false,false,false,false]);
 expect(errors.get(second)).toEqual([]);await second.close({runBeforeUnload:false});
});

test('denied clipboard keeps Cut originals and uses the disclosed local copy; corrupt paste preserves work',async({page})=>{
 await page.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw new Error('denied');},readText:async()=>{throw new Error('should use local fallback');}}});});
 await ready(page);const id=await page.evaluate(()=>{const ed=(window as any).__DESIGN_EX__.editor;return ed.create('rectangle',{name:'Preserved',width:90,height:60,transform:[1,0,0,1,45,65]});});
 const before=(await state(page)).document;await action(page,'cut');await expect(page.getByRole('status')).toContainText('in this window');await expect(page.getByTestId('layer-rectangle')).toHaveCount(1);expect((await state(page)).document).toEqual(before);
 await shortcut(page,'Control+Shift+v');await expect(page.getByTestId('layer-rectangle')).toHaveCount(2);const s=await state(page);expect(s.document.nodes[s.selection[0]].transform).toEqual(before.nodes[id].transform);
 const beforeInvalid=(await state(page)).document;
 await page.evaluate(()=>{const transfer=new DataTransfer();transfer.setData('text/plain','DESIGN_EX_CLIPBOARD_V1\n!!!=');document.querySelector<HTMLElement>('[data-testid="canvas-viewport"]')!.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:transfer}));});
 await expect(page.getByRole('alert')).toBeVisible();expect((await state(page)).document).toEqual(beforeInvalid);
});

test('page commands and layer search/rename/drop preserve hierarchy and world placement',async({page})=>{
 await ready(page);const ids=await page.evaluate(()=>{const ed=(window as any).__DESIGN_EX__.editor;const frame=ed.create('frame',{name:'Rotated frame',width:350,height:280,transform:[0,1,-1,0,420,30],clip:false});const child=ed.create('rectangle',{name:'Move me',width:80,height:60,transform:[1,0,0,1,190,110]});ed.select([child]);return {frame,child,page:ed.pageId};});
 const initial=(await state(page)).document;
 const source=page.locator(`[data-node-id="${ids.child}"]`),target=page.locator(`[data-node-id="${ids.frame}"]`);await source.dragTo(target);
 let s=await state(page),n=s.document.nodes[ids.child];expect(n.parentId).toBe(ids.frame);
 // Parent [0,1,-1,0,420,30] composed with the new local matrix must equal the original world matrix.
 [ -n.transform[1],n.transform[0],-n.transform[3],n.transform[2],420-n.transform[5],30+n.transform[4] ].forEach((value,index)=>expect(value).toBeCloseTo(initial.nodes[ids.child].transform[index]));
 await page.getByTestId('undo').click();expect((await state(page)).document).toEqual(initial);await page.getByTestId('redo').click();
 await source.click();await page.keyboard.press('F2');await page.getByTestId('rename-input').fill('Hero illustration');await page.getByTestId('rename-input').press('Enter');
 await page.getByTestId('layer-search').fill('Hero');await expect(page.getByTestId('layer-frame')).toHaveCount(1);await expect(page.getByTestId('layer-rectangle')).toHaveCount(1);
 await page.getByTestId('layer-search').fill('Nothing matches');await expect(page.getByTestId('layer-rectangle')).toHaveCount(0);await page.getByTestId('layer-search').fill('');
 await source.click({button:'right'});await page.getByTestId('action-moveToPage').click();s=await state(page);expect(s.document.nodes[ids.child].parentId).toBe(ids.page);s.document.nodes[ids.child].transform.forEach((value:number,index:number)=>expect(value).toBeCloseTo(initial.nodes[ids.child].transform[index]));
 await page.getByTestId('page-actions-0').click();await page.getByTestId('action-pageRename').click();await page.getByTestId('rename-input').fill('Layout');await page.getByTestId('rename-input').press('Enter');
 await expect(page.getByTestId('page-0')).toContainText('Layout');await page.getByTestId('page-actions-0').click();await page.getByTestId('action-pageDuplicate').click();
 s=await state(page);expect(s.document.pageIds).toHaveLength(2);expect(s.pageId).toBe(s.document.pageIds[1]);expect(s.document.nodes[s.pageId].children).toHaveLength(2);
 await page.getByTestId('page-actions-1').click();await page.getByTestId('action-pageMoveUp').click();expect((await state(page)).document.pageIds[0]).toBe(s.pageId);
 await page.getByTestId('page-actions-0').click();await page.getByTestId('action-pageDelete').click();expect((await state(page)).document.pageIds).toEqual([ids.page]);
 await page.getByTestId('undo').click();expect((await state(page)).pageId).toBe(s.pageId);expect((await state(page)).document.pageIds[0]).toBe(s.pageId);
});

test('genuine M0 native file migrates, guides round-trip, and editing overlays never enter PNG export',async({page})=>{
 await ready(page);await page.getByTestId('document-file-input').setInputFiles('tests/fixtures/m0-native-recovery.exdesign');await expect(page.getByTestId('layer-raster')).toHaveCount(1);
 let snapshot=await state(page);expect(snapshot.document.schemaVersion).toBe(10);expect(snapshot.document.nodes[snapshot.pageId].guides).toEqual([]);
 const pixels=()=>page.evaluate(()=>{const api=(window as any).__DESIGN_EX__,ed=api.editor;return Array.from(api.getStage().getRenderer().exportPNG(ed.document,ed.assets,{pageId:ed.pageId}));});
 const beforeExport=await pixels(),originalAssets=await page.evaluate(()=>[...(window as any).__DESIGN_EX__.editor.assets.entries()].map(([id,bytes]:any)=>[id,Array.from(bytes)]));
 await page.getByTestId('add-guide-y').click();await page.getByTestId('guide-position').fill('125.5');await page.getByTestId('guide-position').press('Tab');
 await page.getByTestId('add-guide-x').click();await page.getByTestId('guide-position').last().fill('-48');await page.getByTestId('guide-position').last().press('Tab');
 expect(await pixels()).toEqual(beforeExport);snapshot=await state(page);expect(snapshot.document.nodes[snapshot.pageId].guides.map((g:any)=>g.position)).toEqual([125.5,-48]);
 await page.getByTestId('lock-guides').click();await expect(page.getByTestId('guide-position').first()).toBeDisabled();await expect(page.getByTestId('clear-guides')).toBeDisabled();await page.getByTestId('lock-guides').click();
 const download=page.waitForEvent('download');await page.getByTestId('save').click();const file=await download,bytes=await readFile((await file.path())!);const zip=unzipSync(bytes),saved=JSON.parse(strFromU8(zip['document.json'])),manifest=JSON.parse(strFromU8(zip['manifest.json']));expect(saved).toEqual(snapshot.document);expect(manifest.version).toBe(1);
 await page.getByTestId('file-menu').click();await page.getByTestId('new-document').click();await page.getByTestId('document-file-input').setInputFiles({name:'m1-guides.exdesign',mimeType:'application/octet-stream',buffer:bytes});
 // File selection starts asynchronous archive/hash validation; wait for its
 // atomic document replacement before comparing every field and resource.
 await expect.poll(async()=>(await state(page)).document).toEqual(snapshot.document);expect(await page.evaluate(()=>[...(window as any).__DESIGN_EX__.editor.assets.entries()].map(([id,bytes]:any)=>[id,Array.from(bytes)]))).toEqual(originalAssets);
 expect(await pixels()).toEqual(beforeExport);
});

test('view controls persist without dirtying the document and the M1 toolbar fits a 1024px desktop',async({page})=>{
 await page.setViewportSize({width:1024,height:768});await ready(page);
 const initial=await state(page);await action(page,'rulers','view');await action(page,'guides','view');await action(page,'snap','view');await action(page,'snapGrid','view');
 expect((await state(page)).revision).toBe(initial.revision);await expect(page.getByTestId('save-status')).toHaveText('Saved');
 await page.reload();await expect(page.locator('.canvas-loading')).toBeHidden({timeout:30000});
 await page.getByTestId('view-menu').click();await expect(page.getByTestId('action-rulers')).toHaveAttribute('aria-checked','false');await expect(page.getByTestId('action-guides')).toHaveAttribute('aria-checked','false');await expect(page.getByTestId('action-snap')).toHaveAttribute('aria-checked','false');await expect(page.getByTestId('action-snapGrid')).toHaveAttribute('aria-checked','true');await page.keyboard.press('Escape');
 for(const id of ['tool-select','tool-star','tool-hand','undo','redo','export','edit-menu','view-menu']){const box=(await page.getByTestId(id).boundingBox())!;expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(1024);}
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(1024);
 await page.getByTestId('tool-polygon').click();await page.getByTestId('polygon-sides').fill('8');await page.getByTestId('polygon-sides').press('Tab');await expect(page.getByTestId('polygon-sides')).toHaveValue('8');
 await test.info().attach('m1-1024-workbench',{body:await page.screenshot(),contentType:'image/png'});
});
