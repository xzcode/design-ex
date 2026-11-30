import {test,expect,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {unzipSync,strFromU8} from 'fflate';
async function ready(page:Page){
 await page.addInitScript(()=>{localStorage.setItem('design-ex.snap','false');localStorage.setItem('design-ex.locale','en');});
 await page.goto('/');await expect(page.locator('.canvas-loading')).toBeHidden({timeout:30000});await expect(page.locator('.canvas-error')).toHaveCount(0);
 await page.waitForFunction(()=>!!(window as any).__DESIGN_EX__?.getStage()?.getRenderer());
}
async function state(page:Page){return page.evaluate(()=>{const e=(window as any).__DESIGN_EX__.editor;return {doc:e.document,selection:e.selection,tx:e.inTransaction};});}
async function field(page:Page,id:string,value:string){const el=page.getByTestId(id);await el.fill(value);await el.press('Tab');}
async function select(page:Page,id:string){await page.locator('[data-node-id="'+id+'"]').click();}
async function prepare(page:Page){return page.evaluate(()=>{const {editor:e,getStage}=(window as any).__DESIGN_EX__;const f=e.create('frame',{width:420,height:220,transform:[1,0,0,1,30,30],name:'Container'}),a=e.create('rectangle',{parentId:f,width:65,height:40,transform:[1,0,0,1,20,20],name:'Alpha'}),b=e.create('rectangle',{parentId:f,width:80,height:50,transform:[1,0,0,1,150,60],name:'Beta'}),c=e.create('rectangle',{parentId:f,width:75,height:35,transform:[1,0,0,1,200,120],name:'Gamma'});e.select([f]);const s=getStage();s.viewport.x=80;s.viewport.y=80;s.viewport.zoom=1;s.schedule();return {f,a,b,c};});}
async function screenPoint(page:Page,id:string){return page.evaluate(id=>{const {editor:e,getStage:s}=(window as any).__DESIGN_EX__,n=e.document.nodes[id];let x=n.width/2,y=n.height/2,cur=n;while(cur){const m=cur.transform;[x,y]=[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];cur=cur.parentId?e.document.nodes[cur.parentId]:null;}const r=document.querySelector('[data-testid=canvas-viewport]')!.getBoundingClientRect(),v=s().viewport;return {x:r.x+v.x+x*v.zoom,y:r.y+v.y+y*v.zoom};},id);}
test('frame presets and automatic layout controls produce responsive visible geometry',async({page})=>{
 await ready(page);await page.getByTestId('tool-frame').click();await page.getByTestId('frame-preset').selectOption('phone');
 let s=await state(page),preset=s.doc.nodes[s.selection[0]];expect([preset.width,preset.height]).toEqual([390,844]);expect(preset.type).toBe('frame');
 await page.getByTestId('undo').click();const {f,a,b,c}=await prepare(page);
 await page.getByTestId('add-auto-layout').click();await page.getByTestId('layout-horizontal').click();await field(page,'layout-gap','20');await field(page,'padding-left','30');await field(page,'padding-right','10');await page.getByTestId('layout-align').selectOption('center');
 s=await state(page);expect(s.doc.nodes[a].transform.slice(4)).toEqual([30,90]);expect(s.doc.nodes[b].transform.slice(4)).toEqual([115,85]);expect(s.doc.nodes[c].transform.slice(4)).toEqual([215,92.5]);
 await expect(page.getByTestId('layout-padding-overlay')).toBeVisible();
 await select(page,b);await page.getByTestId('layout-size-width').selectOption('fill');await expect(page.getByTestId('property-x')).toBeDisabled();
 s=await state(page);expect(s.doc.nodes[b].width).toBeCloseTo(200);
 await select(page,f);await field(page,'property-width','520');s=await state(page);expect(s.doc.nodes[b].width).toBeCloseTo(300);expect(s.doc.nodes[c].transform[4]).toBeCloseTo(435);
 await page.getByTestId('undo').click();expect((await state(page)).doc.nodes[b].width).toBeCloseTo(200);
});
test('canvas drag and inspector reorder honor visible flow order, undo and cancel',async({page})=>{
 await ready(page);const {f,a,b,c}=await prepare(page);await page.getByTestId('add-auto-layout').click();await page.getByTestId('layout-horizontal').click();
 const before=(await state(page)).doc;const p=await screenPoint(page,a),q=await screenPoint(page,c);
 await page.mouse.move(p.x,p.y);await page.mouse.down();await page.mouse.move(q.x+40,q.y,{steps:9});await expect(page.getByTestId('layout-insertion')).toBeVisible();await page.mouse.up();
 let s=await state(page);expect(s.doc.nodes[f].children).toEqual([b,c,a]);expect(s.tx).toBe(false);await page.getByTestId('undo').click();expect((await state(page)).doc).toEqual(before);
 const pp=await screenPoint(page,a),qq=await screenPoint(page,c);await page.mouse.move(pp.x,pp.y);await page.mouse.down();await page.mouse.move(qq.x+40,qq.y,{steps:8});await page.keyboard.press('Escape');await page.mouse.up();expect((await state(page)).doc).toEqual(before);
 await select(page,b);await page.getByTestId('layout-earlier').click();expect((await state(page)).doc.nodes[f].children).toEqual([b,a,c]);
 await page.getByTestId('layout-position').selectOption('absolute');await expect(page.getByTestId('property-x')).toBeEnabled();await field(page,'property-x','300');expect((await state(page)).doc.nodes[b].transform[4]).toBe(300);
});
test('wrap selected layers into a hug-sized frame and update nested content',async({page})=>{
 await ready(page);const ids=await page.evaluate(()=>{const {editor:e,getStage:s}=(window as any).__DESIGN_EX__;const a=e.create('rectangle',{width:80,height:35,transform:[1,0,0,1,40,40]}),b=e.create('rectangle',{width:120,height:50,transform:[1,0,0,1,180,60]});e.select([a,b]);s().viewport.x=80;s().viewport.y=80;s().viewport.zoom=1;s().schedule();return {a,b};});
 const before=(await state(page)).doc;await page.getByTestId('wrap-layout-vertical').click();let s=await state(page),f=s.selection[0];
 expect(s.doc.nodes[f].children).toEqual([ids.a,ids.b]);expect([s.doc.nodes[f].width,s.doc.nodes[f].height]).toEqual([144,121]);expect(s.doc.nodes[f].layoutItem.height).toBe('hug');
 await select(page,ids.a);await field(page,'property-width','160');s=await state(page);expect(s.doc.nodes[f].width).toBe(184);
 await page.getByTestId('undo').click();expect((await state(page)).doc.nodes[f].width).toBe(144);await page.getByTestId('undo').click();expect((await state(page)).doc).toEqual(before);
});
test('responsive constraints adjust children on parent resize and survive file reopening',async({page})=>{
 await ready(page);const {f,a,b}=await prepare(page);
 await select(page,a);await page.getByTestId('constraint-horizontal').selectOption('stretch');await page.getByTestId('constraint-vertical').selectOption('end');
 await select(page,b);await page.getByTestId('constraint-horizontal').selectOption('center');await page.getByTestId('constraint-vertical').selectOption('scale');
 await select(page,f);await field(page,'property-width','520');await field(page,'property-height','440');
 const s=await state(page);expect(s.doc.nodes[a].width).toBe(165);expect(s.doc.nodes[a].transform.slice(4)).toEqual([20,240]);expect(s.doc.nodes[b].transform.slice(4)).toEqual([200,120]);expect(s.doc.nodes[b].height).toBe(100);
 const dl=page.waitForEvent('download');await page.getByTestId('save').click();const file=await dl,data=await readFile((await file.path())!);expect(JSON.parse(strFromU8(unzipSync(data)['document.json']))).toEqual(s.doc);
 await page.getByTestId('document-file-input').setInputFiles({name:'layout.exdesign',mimeType:'application/octet-stream',buffer:data});await expect(page.getByTestId('layer-frame')).toHaveCount(1);
 await select(page,a);await expect(page.getByTestId('constraint-horizontal')).toHaveValue('stretch');await expect(page.getByTestId('constraint-vertical')).toHaveValue('end');
});
test('min/max sizing, nested frame drawing and SVG export resolved geometry',async({page})=>{
 await ready(page);const {f,a}=await prepare(page);await page.getByTestId('add-auto-layout').click();await page.getByTestId('layout-horizontal').click();await select(page,a);await page.getByTestId('layout-size-width').selectOption('fill');
 await page.locator('.layout-limits summary').click();await field(page,'layout-maxWidth','130');expect((await state(page)).doc.nodes[a].width).toBe(130);
 await select(page,f);await page.getByTestId('tool-frame').click();const p=await screenPoint(page,f);await page.keyboard.down('Control');await page.mouse.move(p.x,p.y);await page.mouse.down();await page.mouse.move(p.x+55,p.y+45,{steps:6});await page.mouse.up();await page.keyboard.up('Control');
 const s=await state(page);const nested=s.doc.nodes[s.selection[0]];expect(nested.type).toBe('frame');expect(nested.parentId).toBe(f);
 await page.getByTestId('export').click();await page.getByTestId('export-format').selectOption('svg');const dl=page.waitForEvent('download');await page.getByTestId('confirm-export').click();const file=await dl,svg=await readFile((await file.path())!,'utf8');expect(svg).toContain('data-ex-frame=');expect(svg).toContain('width="130"');
});
