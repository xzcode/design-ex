import {test,expect,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {writePsd,readPsd} from '../packages/file-format/src/psd';
import {writeOra,readOra} from '../packages/file-format/src/openraster';
import {encodeRgbaPNG,thumbnailPNG} from '../packages/file-format/src/raster-png';
import {createSrgbIccProfile} from '../packages/file-format/src/color-profile';
import {writeRasterPdf} from '../packages/file-format/src/pdf';
import type {ExchangeImage} from '../packages/file-format/src/interchange-types';

function pixels(width:number,height:number,rgba:number[]):{width:number;height:number;data:Uint8Array}{const data=new Uint8Array(width*height*4);for(let i=0;i<data.length;i+=4)data.set(rgba,i);return {width,height,data};}
function fixture():ExchangeImage{
 const base=pixels(32,24,[30,80,200,255]),top=pixels(8,6,[200,30,60,128]);
 return {name:'M10 layers',width:32,height:24,iccProfile:createSrgbIccProfile(),composite:base,compositePng:encodeRgbaPNG(base),thumbnailPng:thumbnailPNG(base),layers:[
  {name:'Base 蓝色',x:0,y:0,width:32,height:24,visible:true,opacity:1,blendMode:'normal',pixels:base,png:encodeRgbaPNG(base)},
  {name:'Hidden detail',x:2,y:3,width:8,height:6,visible:false,opacity:.5,blendMode:'multiply',pixels:top,png:encodeRgbaPNG(top)},
 ]};
}
async function ready(page:Page){await page.addInitScript(()=>{localStorage.setItem('design-ex.locale','en');localStorage.setItem('design-ex.backend','cpu');});await page.goto('/');await expect(page.locator('.canvas-loading')).toBeHidden({timeout:30000});await page.waitForFunction(()=>!!(window as any).__DESIGN_EX__?.getStage()?.getRenderer());}
async function state(page:Page){return page.evaluate(()=>{const e=(window as any).__DESIGN_EX__.editor;return {document:e.document,dirty:e.isDirty,revision:e.documentRevision};});}
async function openExchange(page:Page,name:string,bytes:Uint8Array,options?:()=>Promise<void>){
 await page.getByTestId('interchange-file-input').setInputFiles({name,mimeType:'application/octet-stream',buffer:Buffer.from(bytes)});
 await expect(page.getByTestId('interchange-import-dialog')).toBeVisible();if(options)await options();await page.getByTestId('confirm-interchange-import').click();
 await page.waitForFunction(()=>!!document.querySelector('[data-testid="conversion-report"], [data-testid="discard-changes"], .error-toast'),undefined,{timeout:30000});
 if(await page.locator('.error-toast').count())throw Error(await page.locator('.error-toast').innerText());
 if(await page.getByTestId('discard-changes').count())await page.getByTestId('discard-changes').click();
 await expect(page.getByTestId('conversion-report')).toBeVisible({timeout:30000});await page.getByTestId('close-conversion-report').click();
}
async function pixel(page:Page,x:number,y:number){return page.evaluate(({x,y})=>{const {editor:e,getStage}=(window as any).__DESIGN_EX__;return Array.from(getStage().getRenderer().exportRGBA(e.document,e.assets,{pageId:e.pageId,bounds:{x,y,width:1,height:1}}));},{x,y});}
async function exported(page:Page,format:string,all=false):Promise<Uint8Array>{
 await page.getByTestId('export').click();await page.getByTestId('export-format').selectOption(format);
 if(all)await page.locator('.export-modal select').first().selectOption('all');
 const download=page.waitForEvent('download');await page.getByTestId('confirm-export').click();const file=await download,bytes=await readFile((await file.path())!);
 if(['psd','ora','pdf'].includes(format)){await expect(page.getByTestId('conversion-report')).toBeVisible();await page.getByTestId('close-conversion-report').click();}
 return new Uint8Array(bytes);
}

test('real GIMP ORA imports editable named layers, exports accurate pixels and preserves the source document',async({page})=>{
 await ready(page);const bytes=await readFile('tests/fixtures/m10-gimp-openraster.ora');await openExchange(page,'gimp.ora',bytes);
 const before=await state(page),layers=Object.values(before.document.nodes).filter((n:any)=>n.type==='raster') as any[];
 expect(layers).toHaveLength(2);expect(layers.map(n=>n.name)).toEqual(['Bottom blue','Hidden red']);expect(layers[1].visible).toBe(false);expect(layers[1].blendMode).toBe('multiply');expect(layers[1].transform.slice(4)).toEqual([2,-1]);
 expect(await pixel(page,1,1)).toEqual([30,80,200,255]);expect(before.dirty).toBe(true);expect(before.document.schemaVersion).toBe(10);
 const ora=await exported(page,'ora'),decoded=await readOra(ora);expect(decoded.value.layers.map(n=>n.name)).toEqual(['Bottom blue','Hidden red']);expect(decoded.value.layers[1].visible).toBe(false);
 expect([decoded.value.layers[1].x,decoded.value.layers[1].y,decoded.value.layers[1].width,decoded.value.layers[1].height]).toEqual([2,-1,8,8]);
 expect((await state(page)).document).toEqual(before.document);
 await openExchange(page,'roundtrip.ora',ora);expect(await pixel(page,1,1)).toEqual([30,80,200,255]);
 const id=await page.evaluate(()=>{const e=(window as any).__DESIGN_EX__.editor,id=Object.values(e.document.nodes).find((n:any)=>n.type==='raster'&&n.visible)!.id;e.select([id]);return id;});
 await page.getByTestId('mode-pixel').click();await expect(page.getByTestId('pixel-tool-brush')).toBeVisible();
 await page.evaluate(async id=>{const e=(window as any).__DESIGN_EX__.editor,d=e.rasterDraft(id);d.stroke({x:1.5,y:1.5},{x:1.5,y:1.5},{color:'#ff0000',size:4,hardness:1,opacity:1,mode:'brush'});await e.commitRasterDraft(id,d,e.documentRevision);},id);
 expect(await pixel(page,1,1)).toEqual([255,0,0,255]);await page.getByTestId('undo').click();expect(await pixel(page,1,1)).toEqual([30,80,200,255]);await page.getByTestId('redo').click();expect(await pixel(page,1,1)).toEqual([255,0,0,255]);
});

test('PSD layer and ICC round trip, source-policy undo and EXDESIGN schema10 save',async({page})=>{
 await ready(page);await openExchange(page,'layers.psd',writePsd(fixture()).value);
 expect(await pixel(page,10,10)).toEqual([30,80,200,255]);const imported=await state(page);expect(imported.document.colorSettings.source.iccBase64.length).toBeGreaterThan(176);
 await page.getByTestId('file-menu').click();await page.getByTestId('color-settings').click();await page.getByTestId('document-source-profile').selectOption('display-p3');await page.getByTestId('color-settings-close').click();
 expect((await state(page)).document.colorSettings.untaggedProfile).toBe('display-p3');expect(await pixel(page,10,10)).toEqual([30,80,200,255]);await page.getByTestId('undo').click();expect((await state(page)).document).toEqual(imported.document);await page.getByTestId('redo').click();
 const psd=readPsd(await exported(page,'psd')).value;expect(psd.layers.map(n=>n.name)).toEqual(['Base 蓝色','Hidden detail']);expect(psd.layers[1].visible).toBe(false);expect(psd.layers[1].opacity).toBeCloseTo(.5,2);expect(psd.iccProfile).toBeDefined();
 const png=await exported(page,'png');expect(new TextDecoder('latin1').decode(png).includes('sRGB')).toBe(true);
 const before=(await state(page)).document,download=page.waitForEvent('download');await page.getByTestId('save').click();const file=await download;
 await page.getByTestId('document-file-input').setInputFiles({name:'m10.exdesign',mimeType:'application/octet-stream',buffer:await readFile((await file.path())!)});await expect.poll(async()=>(await state(page)).document).toEqual(before);
});

test('offline PDF worker imports selected pages and exports all pages with stable physical sizes',async({page})=>{
 await ready(page);const requests:string[]=[];page.on('request',r=>requests.push(r.url()));
 const source=writeRasterPdf([{pixels:pixels(20,10,[230,90,20,255]),widthPoints:15,heightPoints:7.5},{pixels:pixels(12,16,[20,180,80,255]),widthPoints:9,heightPoints:12}],createSrgbIccProfile()).value;
 await openExchange(page,'pages.pdf',source,async()=>{await page.getByTestId('pdf-import-pages').fill('1-2');await page.getByTestId('pdf-import-dpi').selectOption('144');});
 const s=await state(page);expect(s.document.pageIds).toHaveLength(2);const first=Object.values(s.document.nodes).find((n:any)=>n.type==='raster') as any;expect([first.width,first.height]).toEqual([20,10]);expect([first.raster.pixelWidth,first.raster.pixelHeight]).toEqual([30,15]);expect(await pixel(page,5,5)).toEqual([230,90,20,255]);
 expect(requests.some(u=>u.includes('/pdfjs/pdf.worker.min.mjs'))).toBe(true);expect(requests.filter(u=>/^https?:/.test(u)&&!u.startsWith('http://127.0.0.1:1420/'))).toEqual([]);
 const output=await exported(page,'pdf',true);expect((await state(page)).document).toEqual(s.document);
 await openExchange(page,'exported.pdf',output,async()=>{await page.getByTestId('pdf-import-dpi').selectOption('96');});const roundtrip=await state(page);expect(roundtrip.document.pageIds).toHaveLength(2);const frames=Object.values(roundtrip.document.nodes).filter((n:any)=>n.type==='frame') as any[];expect(frames.map(n=>[n.width,n.height])).toEqual([[20,10],[12,16]]);expect(await pixel(page,5,5)).toEqual([230,90,20,255]);
});

test('malformed input leaves the current document intact; backdrop-dependent export explicitly merges',async({page})=>{
 await ready(page);await page.getByTestId('file-menu').click();await page.getByTestId('open-example').click();const before=(await state(page)).document;
 await page.getByTestId('interchange-file-input').setInputFiles({name:'bad.psd',mimeType:'application/octet-stream',buffer:Buffer.from('8BPS corrupt')});await page.getByTestId('confirm-interchange-import').click();await expect(page.locator('.error-toast')).toBeVisible();expect((await state(page)).document).toEqual(before);await page.keyboard.press('Escape');await page.locator('.error-toast button').click();
 await page.evaluate(()=>{const e=(window as any).__DESIGN_EX__.editor,frame=e.document.nodes[e.document.nodes[e.pageId].children[0]];e.select(frame.children);const group=e.groupSelection();e.update(group,{opacity:1});const child=e.document.nodes[group].children[0];e.update(child,{blendMode:'multiply'});});
 const output=await exported(page,'psd');expect(readPsd(output).value.layers).toHaveLength(1);
 await page.getByTestId('file-menu').click();await page.getByTestId('show-conversion-report').click();await expect(page.getByTestId('conversion-report')).toContainText('backdrop-flattened');
});

test('unsupported ICC requires an explicit assumption and failed conversion leaves artwork intact',async({page})=>{
 await ready(page);const image=fixture();image.iccProfile!.set(new TextEncoder().encode('prtr'),12);const bytes=writePsd(image).value,before=(await state(page)).document;
 await page.getByTestId('interchange-file-input').setInputFiles({name:'unsupported-profile.psd',mimeType:'application/octet-stream',buffer:Buffer.from(bytes)});
 await page.getByTestId('confirm-interchange-import').click();await expect(page.locator('.error-toast')).toContainText('Unsupported color profile');expect((await state(page)).document).toEqual(before);
 await page.getByTestId('import-assume-srgb').check();await page.getByTestId('confirm-interchange-import').click();await expect(page.getByTestId('conversion-report')).toContainText('profile-assumed');await expect(page.locator('.error-toast')).toHaveCount(0);await page.getByTestId('close-conversion-report').click();
 const loaded=(await state(page)).document;expect(loaded.colorSettings.source.treatment).toBe('assumed-srgb');expect(loaded.colorSettings.source.iccBase64).toBeTruthy();expect(await pixel(page,10,10)).toEqual([30,80,200,255]);
});
