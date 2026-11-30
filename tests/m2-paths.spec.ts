import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { unzipSync,strFromU8 } from 'fflate';
async function ready(page:Page){
 await page.addInitScript(()=>{localStorage.setItem('design-ex.snap','false');localStorage.setItem('design-ex.locale','en');});
 await page.goto('/');await expect(page.locator('.canvas-loading')).toBeHidden({timeout:30000});await expect(page.locator('.canvas-error')).toHaveCount(0);
 await page.waitForFunction(()=>!!(window as any).__DESIGN_EX__?.getStage()?.getRenderer());
}
async function state(page:Page){return page.evaluate(()=>{const ed=(window as any).__DESIGN_EX__.editor;return {doc:ed.document,selection:ed.selection,dirty:ed.isDirty,tx:ed.inTransaction};});}
async function canvasAt(page:Page,x:number,y:number){const b=(await page.getByTestId('canvas-viewport').boundingBox())!;return {x:b.x+x,y:b.y+y};}
async function clickAt(page:Page,x:number,y:number){const p=await canvasAt(page,x,y);await page.mouse.click(p.x,p.y);}
async function dragAt(page:Page,x:number,y:number,dx:number,dy:number){const p=await canvasAt(page,x,y);await page.mouse.move(p.x,p.y);await page.mouse.down();await page.mouse.move(p.x+dx,p.y+dy,{steps:6});await page.mouse.up();}
async function dragHandle(page:Page,id:string,dx:number,dy:number,abort=false){
 const b=(await page.getByTestId(id).boundingBox())!;const x=b.x+b.width/2,y=b.y+b.height/2;await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:6});if(abort)await page.keyboard.press('Escape');await page.mouse.up();
}
test('pen click and drag creates an open cubic path in one undo, with cancellable draft and closed path',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await ready(page);
 const initial=await state(page);await page.getByTestId('tool-pen').click();
 await clickAt(page,130,140);await dragAt(page,245,220,45,-60);await clickAt(page,420,170);await expect(page.getByTestId('pen-anchor')).toHaveCount(3);
 expect((await state(page)).doc).toEqual(initial.doc);await page.keyboard.press('Enter');
 let s=await state(page),id=s.selection[0];expect(s.doc.nodes[id].type).toBe('path');expect(s.doc.nodes[id].pathData).toContain('C');expect(s.doc.nodes[id].fill).toBe('transparent');expect(s.tx).toBe(false);
 await page.getByTestId('undo').click();expect((await state(page)).doc).toEqual(initial.doc);await page.getByTestId('redo').click();expect((await state(page)).doc.nodes[id]).toBeTruthy();
 await page.getByTestId('tool-pen').click();await clickAt(page,460,250);await clickAt(page,530,250);await page.keyboard.press('Escape');await expect(page.getByTestId('pen-preview')).toHaveCount(0);expect((await state(page)).doc).toEqual(s.doc);
 await clickAt(page,430,280);await clickAt(page,530,280);await clickAt(page,480,390);await clickAt(page,430,280);s=await state(page);expect(s.doc.nodes[s.selection[0]].pathData).toMatch(/Z$/);expect(s.doc.nodes[s.selection[0]].fill).not.toBe('transparent');expect(errors).toEqual([]);
});
test('node editing inserts, drags, changes controls, deletes and rolls back in an affine parent',async({page})=>{
 await ready(page);const id=await page.evaluate(()=>{const {editor:e,getStage}= (window as any).__DESIGN_EX__;const f=e.create('frame',{width:500,height:400,clip:false,transform:[1,.2,.1,1,0,0]});const id=e.create('path',{parentId:f,width:200,height:180,transform:[1,0,0,1,70,70],pathData:'M 0 0 C 25 -20 60 20 100 0 L 90 100 L 0 100 Z'});const s=getStage();s.viewport.x=80;s.viewport.y=80;s.viewport.zoom=1;s.schedule();return id;});
 await page.getByTestId('edit-vector-nodes').click();await expect(page.getByTestId('anchor-0-0')).toBeVisible();
 const before=(await state(page)).doc;await dragHandle(page,'anchor-0-0',-22,35);const moved=(await state(page)).doc;expect(moved.nodes[id].pathData).not.toBe(before.nodes[id].pathData);expect((await state(page)).tx).toBe(false);
 await page.getByTestId('undo').click();expect((await state(page)).doc).toEqual(before);
 await dragHandle(page,'anchor-0-1',25,25,true);expect((await state(page)).doc).toEqual(before);
 await page.getByTestId('anchor-0-1').click();await page.getByTestId('smooth-node').click();await expect(page.getByTestId('control-incoming')).toBeVisible();
 const smooth=(await state(page)).doc;await dragHandle(page,'control-incoming',-20,15);expect((await state(page)).doc.nodes[id].pathData).not.toBe(smooth.nodes[id].pathData);
 // Double-click a straight segment midpoint using real rendered handles.
 const a=(await page.getByTestId('anchor-0-2').boundingBox())!,b=(await page.getByTestId('anchor-0-3').boundingBox())!;
 await page.mouse.dblclick((a.x+b.x+a.width)/2,(a.y+b.y+a.height)/2);await expect(page.getByTestId('anchor-0-4')).toBeVisible();await page.keyboard.press('Delete');await expect(page.getByTestId('anchor-0-4')).toHaveCount(0);
 await page.getByTestId('toggle-path-closed').click();expect((await state(page)).doc.nodes[id].pathData).not.toMatch(/Z$/);
});
test('boolean commands produce editable results and preserve undo, save and source paint order',async({page})=>{
 await ready(page);const ids=await page.evaluate(()=>{const {editor:e}= (window as any).__DESIGN_EX__;const a=e.create('rectangle',{width:200,height:200,cornerRadius:0,fill:'#ff0000'});const b=e.create('ellipse',{width:80,height:80,transform:[1,0,0,1,60,60],fill:'#00ff00'});e.select([b,a]);return [a,b];});
 const before=(await state(page)).doc;
 for(const op of ['union','subtract','intersect','exclude']){
  await page.getByTestId('boolean-'+op).click();let s=await state(page);expect(s.selection.length).toBe(1);expect(s.doc.nodes[s.selection[0]].type).toBe('path');expect(s.doc.nodes[s.selection[0]].fill).toBe('#00ff00');expect(ids.every(id=>!s.doc.nodes[id])).toBe(true);
  await page.getByTestId('undo').click();expect((await state(page)).doc).toEqual(before);
 }
 await page.getByTestId('boolean-subtract').click();const s=await state(page);expect(s.doc.nodes[s.selection[0]].pathData.match(/M/g)).toHaveLength(2);
 const download=page.waitForEvent('download');await page.getByTestId('save').click();const data=await readFile((await (await download).path())!);expect(JSON.parse(strFromU8(unzipSync(data)['document.json']))).toEqual(s.doc);
 await page.getByTestId('edit-vector-nodes').click();await expect(page.getByTestId('anchor-1-0')).toBeVisible();
});
test('converts primitive via explicit inspector action, then undoes conversion',async({page})=>{
 await ready(page);const id=await page.evaluate(()=>{const {editor:e}= (window as any).__DESIGN_EX__;return e.create('ellipse',{width:120,height:70});});
 await page.getByTestId('edit-vector-nodes').click();await expect(page.getByTestId('anchor-0-3')).toBeVisible();expect((await state(page)).doc.nodes[id].type).toBe('path');
 await page.getByTestId('undo').click();expect((await state(page)).doc.nodes[id].type).toBe('ellipse');await expect(page.getByTestId('node-outline')).toHaveCount(0);
});
