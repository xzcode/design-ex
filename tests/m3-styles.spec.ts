import {test,expect,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {unzipSync,strFromU8} from 'fflate';
async function ready(page:Page){
 await page.addInitScript(()=>{localStorage.setItem('design-ex.snap','false');localStorage.setItem('design-ex.locale','en');});
 await page.goto('/');await expect(page.locator('.canvas-loading')).toBeHidden({timeout:30000});await expect(page.locator('.canvas-error')).toHaveCount(0);
 await page.waitForFunction(()=>!!(window as any).__DESIGN_EX__?.getStage()?.getRenderer());
}
async function state(page:Page){return page.evaluate(()=>{const e=(window as any).__DESIGN_EX__.editor;return {doc:e.document,selection:e.selection,tx:e.inTransaction};});}
async function create(page:Page,kind:string,opts:any){return page.evaluate(({kind,opts})=>{const {editor:e,getStage}=(window as any).__DESIGN_EX__;const id=e.create(kind,opts),s=getStage();s.viewport.x=90;s.viewport.y=90;s.viewport.zoom=1;s.schedule();return id;},{kind,opts});}
async function field(page:Page,id:string,value:string){const input=page.getByTestId(id);await input.fill(value);await input.press('Tab');}
async function svgFile(page:Page,svg:string){await page.getByTestId('svg-file-input').setInputFiles({name:'vector.svg',mimeType:'image/svg+xml',buffer:Buffer.from(svg)});}
test('gradient stops, canvas handles, one-step undo and radial switching',async({page})=>{
 await ready(page);const id=await create(page,'rectangle',{width:220,height:160,transform:[1,0,0,1,40,40],cornerRadius:0,fill:'#ff0000'});
 await page.getByTestId('gradient-kind').selectOption('linear');await field(page,'gradient-color-1','#0000ff');await page.getByTestId('add-gradient-stop').click();
 await field(page,'gradient-offset-1','60');await field(page,'gradient-color-1','#00ff00');
 let s=await state(page);expect(s.doc.nodes[id].fillGradient.stops).toEqual([{offset:0,color:'#ff0000'},{offset:.6,color:'#00ff00'},{offset:1,color:'#0000ff'}]);
 await page.getByTestId('edit-gradient').click();await expect(page.getByTestId('gradient-handle-end')).toBeVisible();
 const h=(await page.getByTestId('gradient-handle-end').boundingBox())!,x=h.x+h.width/2,y=h.y+h.height/2;const before=(await state(page)).doc;
 await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-45,y+40,{steps:6});await page.mouse.up();
 s=await state(page);expect(s.doc.nodes[id].fillGradient.end).not.toEqual(before.nodes[id].fillGradient.end);expect(s.tx).toBe(false);
 await page.getByTestId('undo').click();expect((await state(page)).doc).toEqual(before);
 await page.getByTestId('gradient-kind').selectOption('radial');expect((await state(page)).doc.nodes[id].fillGradient.kind).toBe('radial');await page.getByTestId('gradient-kind').selectOption('solid');expect((await state(page)).doc.nodes[id].fillGradient).toBeUndefined();
});
test('selected characters receive independent size/color/underline and preserve style during editing and save',async({page})=>{
 await ready(page);const id=await create(page,'text',{text:'Hello 世界',width:300,height:140,fontSize:32,fill:'#111111'});
 const text=page.getByTestId('text-content');await text.focus();await text.evaluate(el=>{const t=el as HTMLTextAreaElement;t.setSelectionRange(0,5);t.dispatchEvent(new Event('select'));});
 await expect(page.getByTestId('rich-text-hint')).toContainText('0–5');await field(page,'font-size','48');await page.getByTestId('text-underline').click();
 let s=await state(page);expect(s.doc.nodes[id].textRuns).toEqual([{start:0,end:5,style:{fontSize:48,underline:true}}]);
 await page.getByTestId('text-align-center').click();await field(page,'text-line-height','1.5');await field(page,'text-letter-spacing','2');await field(page,'text-word-spacing','4');await page.getByTestId('text-direction').selectOption('ltr');
 await text.fill('Hello! 世界');await text.press('Tab');s=await state(page);expect(s.doc.nodes[id].textRuns[0].end).toBe(6);expect(s.doc.nodes[id].paragraphFormat).toEqual({align:'center',lineHeight:1.5,letterSpacing:2,wordSpacing:4,direction:'ltr'});
 const dl=page.waitForEvent('download');await page.getByTestId('save').click();const file=await dl,data=await readFile((await file.path())!);const saved=JSON.parse(strFromU8(unzipSync(data)['document.json']));expect(saved).toEqual(s.doc);expect(saved.schemaVersion).toBe(11);
});
test('imports safe editable SVG with gradients, even-odd holes, affine groups and text, then exports and reimports',async({page})=>{
 await ready(page);const svg='<svg xmlns="http://www.w3.org/2000/svg" width="240" height="180" viewBox="0 0 240 180"><defs><linearGradient id="paint"><stop offset="0" stop-color="#ff0000"/><stop offset="1" stop-color="#0000ff"/></linearGradient></defs><g transform="translate(10 15)"><rect id="Card" width="150" height="100" rx="8" fill="url(#paint)"/><path id="Hole" d="M 5 5 L 50 5 L 50 50 L 5 50 Z M 15 15 L 40 15 L 40 40 L 15 40 Z" fill-rule="evenodd" fill="#00ff00"/><text id="Caption" x="10" y="125" font-size="20" fill="#333333">Hello <tspan fill="#ff0000">world</tspan></text></g></svg>';
 await svgFile(page,svg);await expect(page.getByTestId('layer-rectangle')).toHaveCount(1);await expect(page.getByTestId('layer-text')).toHaveCount(1);let s=await state(page);
 const nodes=Object.values(s.doc.nodes) as any[];expect(nodes.find(n=>n.type==='rectangle').fillGradient.stops.length).toBe(2);expect(nodes.find(n=>n.type==='path').fillRule).toBe('evenodd');expect(nodes.find(n=>n.type==='text').textRuns[0].style.color).toBe('#ff0000');
 await page.getByTestId('export').click();await page.getByTestId('export-format').selectOption('svg');const dl=page.waitForEvent('download');await page.getByTestId('confirm-export').click();const file=await dl,exported=await readFile((await file.path())!,'utf8');expect(exported).toContain('linearGradient');expect(exported).toContain('data-ex-text');expect(exported).toContain('fill-rule="evenodd"');expect(exported).toContain('Hello');expect(exported).toContain('world');
 await svgFile(page,exported);await expect(page.getByTestId('layer-rectangle')).toHaveCount(2);s=await state(page);expect((Object.values(s.doc.nodes) as any[]).filter(n=>n.type==='text').every(n=>n.text==='Hello world')).toBe(true);
});
test('rejects malicious and unsupported SVG without touching the active document',async({page})=>{
 await ready(page);const before=(await state(page)).doc;
 for(const input of ['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>','<!DOCTYPE svg [<!ENTITY x SYSTEM "https://example.invalid/x">]><svg xmlns="http://www.w3.org/2000/svg"><text>&x;</text></svg>','<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.invalid/image.png" width="20" height="20"/></svg>']){
  await svgFile(page,input);await expect(page.locator('[role=alert]')).toBeVisible();expect((await state(page)).doc).toEqual(before);await page.locator('[role=alert] button').click();
 }
});
