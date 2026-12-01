import {test,expect,type Page} from '@playwright/test';
import {unzipSync,strFromU8} from 'fflate';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
async function ready(page:Page){await page.addInitScript(()=>{localStorage.setItem('design-ex.locale','en');localStorage.setItem('design-ex.backend','cpu');});await page.goto('/');await expect(page.locator('.canvas-loading')).toBeHidden({timeout:30000});await page.waitForFunction(()=>!!(window as any).__DESIGN_EX__?.getStage()?.getRenderer());}
async function state(page:Page){return page.evaluate(()=>{const e=(window as any).__DESIGN_EX__.editor;return {doc:e.document,selection:e.selection,dirty:e.isDirty};});}
async function sheet(page:Page){return page.evaluate(()=>{const e=(window as any).__DESIGN_EX__.editor;const id=e.create('frame',{name:'sheet',width:32,height:16,fill:'transparent',stroke:'transparent',strokeWidth:0,clip:true,transform:[1,0,0,1,100,100]});e.create('rectangle',{parentId:id,name:'red',width:16,height:16,fill:'#cc2211',stroke:'transparent',strokeWidth:0,transform:[1,0,0,1,0,0]});e.create('rectangle',{parentId:id,name:'green',width:16,height:16,fill:'#118844',stroke:'transparent',strokeWidth:0,transform:[1,0,0,1,16,0]});e.select([id]);return id;});}
async function openGame(page:Page){await page.getByTestId('file-menu').click();await page.getByTestId('open-game-assets').click();await expect(page.getByTestId('game-dialog')).toBeVisible();}
async function numberField(page:Page,id:string,value:string){const input=page.getByTestId(id);await input.fill(value);await input.press('Tab');}
test('grid sprites, nine-slice, animation, per-scale atlas ZIP and save/reopen use actual rendered pixels',async({page})=>{
 await ready(page);const id=await sheet(page),initial=(await state(page)).doc.nodes;
 await openGame(page);await page.getByTestId('game-rows').fill('1');await page.getByTestId('game-columns').fill('2');await page.getByTestId('game-slice-grid').click();
 const sprites=page.getByTestId('game-sprite-row');await expect(sprites).toHaveCount(2);
 await sprites.first().getByRole('button',{name:/sheet_01/}).click();
 await page.getByTestId('game-nine-enabled').check();for(const k of ['left','top','right','bottom'])await numberField(page,'game-nine-'+k,'2');
 await page.getByTestId('game-preview-nine').click();await expect(page.getByTestId('game-preview-image')).toBeVisible();
 await page.getByTestId('game-new-animation').click();await sprites.last().getByRole('button',{name:/sheet_02/}).click();
 await page.getByTestId('game-add-frame').click();await expect(page.getByTestId('game-frame-row')).toHaveCount(2);
 await page.getByTestId('game-play').click();await expect(page.getByTestId('game-preview-image')).toBeVisible();await page.getByTestId('game-play').click();
 await page.getByTestId('game-preview-atlas').click();await expect(page.getByTestId('game-atlas-stats')).toBeVisible();
 await page.getByTestId('game-loose').check();await page.getByTestId('game-scale-2').check();await page.getByTestId('game-scale-3').check();
 const before=(await state(page)).doc;expect(before.nodes).toEqual(initial);expect(before.game.animations[0].frames).toHaveLength(2);expect(before.game.sprites[0].nineSlice).toEqual({left:2,top:2,right:2,bottom:2});
 const dl=page.waitForEvent('download');await page.getByTestId('game-export').click();const download=await dl,bytes=new Uint8Array(await readFile((await download.path())!));expect(download.suggestedFilename()).toMatch(/game-assets.zip$/);
 await mkdir('test-results',{recursive:true});await writeFile('test-results/m11-phaser-bundle.zip',bytes);
 const files=unzipSync(bytes);
 for(const scale of [1,2,3]){
  const prefix=scale+'x/',manifest=JSON.parse(strFromU8(files[prefix+'manifest.json'])),atlas=JSON.parse(strFromU8(files[prefix+'atlas.json']));
  expect(manifest.frames[0].sourceSize).toEqual({w:16*scale,h:16*scale});expect(manifest.frames[0].nineSlice.left).toBe(2*scale);expect(manifest.animations[0].frames).toEqual(['sheet_01','sheet_02']);
  const samples=await page.evaluate(async({bytes,frames})=>{const image=await createImageBitmap(new Blob([Uint8Array.from(bytes)],{type:'image/png'}));const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const ctx=c.getContext('2d',{willReadFrequently:true})!;ctx.drawImage(image,0,0);image.close();return frames.map((f:any)=>({center:Array.from(ctx.getImageData(f.x+Math.floor(f.w/2),f.y+Math.floor(f.h/2),1,1).data),corner:Array.from(ctx.getImageData(f.x,f.y,1,1).data)}));},{bytes:Array.from(files[prefix+'atlas.png']),frames:[atlas.frames.sheet_01.frame,atlas.frames.sheet_02.frame]});
  expect(samples).toEqual([{center:[204,34,17,255],corner:[0,0,0,0]},{center:[17,136,68,255],corner:[0,0,0,0]}]);expect(files[prefix+'sprites/sheet_01.png']).toBeDefined();
 }
 expect((await state(page)).doc).toEqual(before);await page.getByTestId('game-close').click();
 const save=page.waitForEvent('download');await page.getByTestId('save').click();const ex=await save,docBytes=await readFile((await ex.path())!);
 const saved=JSON.parse(strFromU8(unzipSync(docBytes)['document.json']));expect(saved.schemaVersion).toBe(11);expect(saved.game).toEqual(before.game);
 await page.getByTestId('document-file-input').setInputFiles({name:'game.exdesign',mimeType:'application/octet-stream',buffer:docBytes});await expect.poll(async()=>(await state(page)).doc).toEqual(before);
 await openGame(page);await expect(page.getByTestId('game-sprite-row')).toHaveCount(2);await page.getByTestId('game-close').click();
 await page.evaluate(id=>{const e=(window as any).__DESIGN_EX__.editor;e.select([id]);e.deleteSelection();},id);expect((await state(page)).doc.game.sprites).toHaveLength(0);expect((await state(page)).doc.game.animations).toHaveLength(0);await page.getByTestId('undo').click();expect((await state(page)).doc).toEqual(before);
});
test('game presets are editable ordinary scene frames and invalid slice is atomic',async({page})=>{
 await ready(page);await openGame(page);await page.getByTestId('game-preset-health').click();await expect(page.getByTestId('game-dialog')).toHaveCount(0);
 const before=(await state(page)).doc;const frame=Object.values(before.nodes).find((n:any)=>n.type==='frame') as any;expect(frame.children).toHaveLength(2);
 await openGame(page);await page.getByTestId('game-rows').fill('7');await page.getByTestId('game-columns').fill('3');await page.getByTestId('game-slice-grid').click();await expect(page.getByTestId('game-error')).toBeVisible();expect((await state(page)).doc).toEqual(before);
 await page.getByTestId('game-add-selection').click();await expect(page.getByTestId('game-sprite-row')).toHaveCount(1);await page.getByTestId('game-undo').click();await expect(page.getByTestId('game-sprite-row')).toHaveCount(0);await page.getByTestId('game-redo').click();await expect(page.getByTestId('game-sprite-row')).toHaveCount(1);
});

test('3x source rendering crosses 256-pixel tile boundaries without gaps',async({page})=>{
 await ready(page);
 const result=await page.evaluate(async({root})=>{
  const {editor:e,getStage}=(window as any).__DESIGN_EX__;
  const id=e.create('rectangle',{name:'wide',width:100,height:10,cornerRadius:0,fill:'#55aa33',stroke:'transparent',strokeWidth:0,transform:[1,0,0,1,11,17]});
  const {renderSprite}=await import('/@fs/'+root+'/apps/desktop/src/game-workflow.ts');
  const s=renderSprite(getStage().getRenderer(),e.document,e.assets,{id:'wide',nodeId:id,name:'wide',category:''},3).image;
  const pixel=(x:number,y:number)=>Array.from(s.data.slice((y*s.width+x)*4,(y*s.width+x)*4+4));
  return {size:[s.width,s.height],colors:[pixel(0,0),pixel(255,15),pixel(256,15),pixel(299,29)]};
 },{root:process.cwd()});
 expect(result.size).toEqual([300,30]);expect(result.colors).toEqual(Array.from({length:4},()=>[85,170,51,255]));
});
