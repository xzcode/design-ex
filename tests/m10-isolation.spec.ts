import {test,expect,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';

const points=[[2,2],[10,10],[20,10],[30,10],[70,10],[80,10],[90,10]];
const expected=[[255,255,0,255],[255,0,0,255],[0,0,0,255],[0,0,255,255],[255,0,0,255],[0,0,0,255],[0,0,255,255]];
async function ready(page:Page){
 await page.addInitScript(()=>{localStorage.setItem('design-ex.locale','en');localStorage.setItem('design-ex.backend','cpu');});
 await page.goto('/');await expect(page.locator('.canvas-loading')).toBeHidden({timeout:30000});
 await page.waitForFunction(()=>!!(window as any).__DESIGN_EX__?.getStage()?.getRenderer());
}
async function pixels(page:Page,translated=false){
 return page.evaluate(({points,translated})=>{
  const {editor:e,getStage}=(window as any).__DESIGN_EX__,root=e.document.nodes[e.document.nodes[e.pageId].children[0]],offset=translated?root.transform.slice(4):[0,0];
  return points.map(([x,y])=>Array.from(getStage().getRenderer().exportRGBA(e.document,e.assets,{pageId:e.pageId,bounds:{x:x+offset[0],y:y+offset[1],width:1,height:1}})));
 },{points,translated});
}

test('SVG renders and round-trips isolated group/frame blending without inheriting isolation',async({page})=>{
 await ready(page);
 await page.evaluate(()=>{
  const e=(window as any).__DESIGN_EX__.editor;
  e.create('rectangle',{name:'Yellow backdrop',width:100,height:40,cornerRadius:0,fill:'#ffff00',transform:[1,0,0,1,0,0]});
  const group=e.create('group',{name:'Isolated colors',isolation:'isolate',transform:[1,0,0,1,0,0]});
  e.create('rectangle',{parentId:group,name:'Group red',width:20,height:20,cornerRadius:0,fill:'#ff0000',transform:[1,0,0,1,5,5]});
  const auto=e.create('group',{parentId:group,name:'Auto group',isolation:'auto',transform:[1,0,0,1,0,0]}),plain=e.create('group',{parentId:auto,name:'Plain group',transform:[1,0,0,1,0,0]});
  e.create('rectangle',{parentId:plain,name:'Group multiply',width:20,height:20,cornerRadius:0,fill:'#0000ff',blendMode:'multiply',transform:[1,0,0,1,15,5]});
  const frame=e.create('frame',{name:'Isolated frame',isolation:'isolate',width:40,height:30,fill:'transparent',clip:true,transform:[1,0,0,1,60,0]});
  e.create('rectangle',{parentId:frame,name:'Frame red',width:20,height:20,cornerRadius:0,fill:'#ff0000',transform:[1,0,0,1,5,5]});
  e.create('rectangle',{parentId:frame,name:'Frame multiply',width:20,height:20,cornerRadius:0,fill:'#0000ff',blendMode:'multiply',transform:[1,0,0,1,15,5]});
  e.select([]);
 });
 expect(await pixels(page)).toEqual(expected);
 await page.getByTestId('export').click();await page.getByTestId('export-format').selectOption('svg');
 const download=page.waitForEvent('download');await page.getByTestId('confirm-export').click();const file=await download,svg=await readFile((await file.path())!,'utf8');
 expect(svg.match(/isolation:isolate/g)).toHaveLength(2);expect(svg).toContain('isolation:auto');
 // The browser's SVG engine is independent of our scene renderer/importer.
 const svgPixels=await page.evaluate(async({svg,points})=>{
  const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'})),image=new Image(),canvas=document.createElement('canvas');canvas.width=100;canvas.height=40;
  try{image.src=url;await image.decode();const ctx=canvas.getContext('2d')!;ctx.drawImage(image,0,0);return points.map(([x,y])=>Array.from(ctx.getImageData(x,y,1,1).data));}
  finally{URL.revokeObjectURL(url);canvas.width=canvas.height=1;}
 },{svg,points});
 expect(svgPixels).toEqual(expected);
 await page.getByTestId('file-menu').click();await page.getByTestId('new-document').click();await page.getByTestId('discard-changes').click();await expect(page.locator('.layer-row')).toHaveCount(0);
 await page.getByTestId('svg-file-input').setInputFiles({name:'isolated.svg',mimeType:'image/svg+xml',buffer:Buffer.from(svg)});
 await expect(page.getByTestId('layer-rectangle')).toHaveCount(5);
 const isolation=await page.evaluate(()=>Object.fromEntries(Object.values((window as any).__DESIGN_EX__.editor.document.nodes).map((n:any)=>[n.name,n.isolation??null])));
 expect(isolation['Isolated colors']).toBe('isolate');expect(isolation['Isolated frame']).toBe('isolate');expect(isolation['Auto group']).toBe('auto');expect(isolation['Plain group']).toBeNull();expect(isolation['Group multiply']).toBeNull();
 expect(await pixels(page,true)).toEqual(expected);
 await expect(page.locator('.error-toast')).toHaveCount(0);
});

test('invalid SVG isolation is rejected atomically',async({page})=>{
 await ready(page);const before=await page.evaluate(()=>JSON.stringify((window as any).__DESIGN_EX__.editor.document));
 for(const body of ['<g style="isolation:inherit"><rect width="10" height="10"/></g>','<g isolation="unknown"><rect width="10" height="10"/></g>','<rect width="10" height="10" style="isolation:isolate"/>']){
  await page.getByTestId('svg-file-input').setInputFiles({name:'invalid-isolation.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">'+body+'</svg>')});
  await expect(page.locator('.error-toast')).toContainText('isolation');expect(await page.evaluate(()=>JSON.stringify((window as any).__DESIGN_EX__.editor.document))).toBe(before);
  await page.locator('.error-toast button').click();
 }
});
