import { test, expect } from '@playwright/test';

const rendererUrl=`/@fs/${process.cwd()}/packages/render-engine/src/index.ts`;
const modelUrl=`/@fs/${process.cwd()}/packages/document-model/src/index.ts`;

// This suite loads production modules through the local Vite development server.
// It adds no application test hooks, and deliberately does not assert that WebGL
// means physical hardware: software adapters such as SwiftShader are recorded.
test('CanvasKit CPU: offline mixed document, export and DPR resizing',async({page})=>{
  await page.goto('/');
  const externalRequests:string[]=[];
  page.on('request',request=>{if(!request.url().startsWith(new URL(page.url()).origin) && !request.url().startsWith('data:')) externalRequests.push(request.url());});
  const result=await page.evaluate(async({rendererUrl,modelUrl})=>{
    const {initRenderer}=await import(/* @vite-ignore */ rendererUrl);
    const {createDocument,createNode}=await import(/* @vite-ignore */ modelUrl);
    const host=document.createElement('div');host.style.cssText='position:relative;width:500px;height:360px';document.body.append(host);
    const canvas=document.createElement('canvas');canvas.style.cssText='width:100%;height:100%';host.append(canvas);
    const renderer=await initRenderer(canvas,{wasmUrl:'/wasm/canvaskit.wasm',backend:'cpu'});
    const doc=createDocument(),assets=new Map();
    const add=(type:string,options:Record<string,unknown>,parentId=doc.pageIds[0])=>{
      const n=createNode(type,{...options,parentId});doc.nodes[n.id]=n;doc.nodes[parentId].children.push(n.id);return n;
    };
    const frame=add('frame',{width:440,height:300,fill:'#ffffff',transform:[1,0,0,1,20,20]});
    add('text',{width:360,height:70,text:'Design EX · 设计工作台',fontSize:26,fill:'#222222',transform:[1,0,0,1,20,15]},frame.id);
    add('text',{width:360,height:50,text:'مرحبا',fontSize:24,fill:'#225555',transform:[1,0,0,1,20,80]},frame.id);
    add('ellipse',{width:100,height:100,fill:'#00aa88',transform:[1,0,0,1,20,150]},frame.id);
    add('path',{width:100,height:100,fill:'#5577dd',pathData:'M 0 100 C 0 0 100 0 100 100 Z',transform:[1,0,0,1,160,150]},frame.id);
    const source=document.createElement('canvas');source.width=32;source.height=32;
    const sourceContext=source.getContext('2d')!;sourceContext.fillStyle='#ff00ff';sourceContext.fillRect(0,0,32,32);
    const blob=await new Promise<Blob>(resolve=>source.toBlob(value=>resolve(value!),'image/png'));
    const bytes=new Uint8Array(await blob.arrayBuffer());
    assets.set('image-1',bytes);doc.assets['image-1']={id:'image-1',name:'Fixture',mime:'image/png',width:32,height:32,byteLength:bytes.length,sha256:'test-png'};
    add('raster',{width:100,height:100,assetId:'image-1',transform:[1,0,0,1,300,150]},frame.id);
    renderer.resize(500,360,1.5);renderer.render(doc,assets,{x:0,y:0,zoom:1},{pageId:doc.pageIds[0],grid:false});
    const png=renderer.exportPNG(doc,assets,{pageId:doc.pageIds[0]});
    const bitmap=await createImageBitmap(new Blob([png],{type:'image/png'}));
    const output=document.createElement('canvas');output.width=bitmap.width;output.height=bitmap.height;
    const context=output.getContext('2d')!;context.drawImage(bitmap,0,0);bitmap.close();
    const pixel=Array.from(context.getImageData(330,180,1,1).data);
    const dimensions=[output.width,output.height],diagnostics=renderer.diagnostics;
    renderer.dispose();host.remove();
    return {pixel,dimensions,diagnostics,pngLength:png.length};
  },{rendererUrl,modelUrl});
  expect(result.pixel).toEqual([255,0,255,255]);
  expect(result.dimensions).toEqual([440,300]);
  expect(result.diagnostics.backend).toBe('cpu');
  expect([result.diagnostics.surfaceWidth,result.diagnostics.surfaceHeight]).toEqual([750,540]);
  expect(result.diagnostics.cachedImages).toBe(1);
  expect(result.pngLength).toBeGreaterThan(500);
  expect(externalRequests).toEqual([]);
  await test.info().attach('cpu-renderer-diagnostics',{body:JSON.stringify(result,null,2),contentType:'application/json'});
});

test('CanvasKit WebGL: context loss falls back to software and restores',async({page})=>{
  await page.goto('/');
  const result=await page.evaluate(async({rendererUrl,modelUrl})=>{
    const {initRenderer}=await import(/* @vite-ignore */ rendererUrl);
    const {createDocument,createNode}=await import(/* @vite-ignore */ modelUrl);
    const host=document.createElement('div');host.style.cssText='position:relative;width:300px;height:220px';document.body.append(host);
    const canvas=document.createElement('canvas');canvas.style.cssText='width:100%;height:100%';host.append(canvas);
    const states:{backend:string;state:string}[]=[];
    const renderer=await initRenderer(canvas,{wasmUrl:'/wasm/canvaskit.wasm',backend:'auto',onStatus:(s:{backend:string;state:string})=>states.push(s)});
    const doc=createDocument(),assets=new Map();
    const node=createNode('rectangle',{parentId:doc.pageIds[0],width:120,height:80,fill:'#ff8800'});
    doc.nodes[node.id]=node;doc.nodes[doc.pageIds[0]].children.push(node.id);
    renderer.render(doc,assets,{x:10,y:10,zoom:1},{pageId:doc.pageIds[0],grid:false});
    const original=renderer.diagnostics;
    if(renderer.backend!=='gpu') {renderer.dispose();host.remove();return {available:false,original,states,restored:false,fallback:false,overlays:0};}
    const gl=canvas.getContext('webgl2') || canvas.getContext('webgl');
    const extension=gl?.getExtension('WEBGL_lose_context');
    if(!extension) {renderer.dispose();host.remove();return {available:false,original,states,restored:false,fallback:false,overlays:0};}
    const waitFor=async(predicate:()=>boolean)=>{
      const start=performance.now();while(!predicate()){if(performance.now()-start>5000) throw new Error('Renderer context transition timed out');await new Promise(resolve=>setTimeout(resolve,25));}
    };
    extension.loseContext();
    await waitFor(()=>states.some(s=>s.state==='context-lost'));
    const fallback=renderer.backend==='cpu' && !!host.querySelector('[data-renderer-fallback]');
    renderer.render(doc,assets,{x:10,y:10,zoom:1},{pageId:doc.pageIds[0],grid:false});
    extension.restoreContext();
    await waitFor(()=>renderer.backend==='gpu');
    const restored=renderer.backend==='gpu';
    const recovered=renderer.diagnostics;
    renderer.dispose();const overlays=host.querySelectorAll('[data-renderer-fallback]').length;host.remove();
    return {available:true,original,states,restored,fallback,overlays,recovered};
  },{rendererUrl,modelUrl});
  await test.info().attach('webgl-renderer-diagnostics',{body:JSON.stringify(result,null,2),contentType:'application/json'});
  test.skip(!result.available,'WebGL / WEBGL_lose_context unavailable; CPU fallback recorded, GPU not verified.');
  expect(result.fallback).toBe(true);expect(result.restored).toBe(true);expect(result.overlays).toBe(0);
  expect(result.recovered?.contextLosses).toBe(1);
});
