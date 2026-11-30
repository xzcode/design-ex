import {createServer} from 'vite';
import {chromium} from '@playwright/test';
import {writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
const root=fileURLToPath(new URL('..',import.meta.url));
const port=Number(process.env.BENCHMARK_PORT || 1422);
const outputPath=resolve(process.env.BENCHMARK_OUTPUT || `${root}/benchmarks/results/renderer-latest.json`);
const software=process.env.BENCHMARK_SOFTWARE_WEBGL==='1';
const server=await createServer({root:`${root}/apps/desktop`,configFile:`${root}/apps/desktop/vite.config.ts`,server:{port,strictPort:true,host:'127.0.0.1',hmr:false}});
await server.listen();
let browser;
try {
 browser=await chromium.launch({headless:true,executablePath:process.env.DESIGN_EX_CHROMIUM_PATH || process.env.CHROMIUM_PATH || undefined,args:software ? ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] : ['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1200,height:900}});
 await page.route('**/__bench',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><body style="margin:0"></body></html>'}));
 await page.goto(`http://127.0.0.1:${port}/__bench`);
 const result=await page.evaluate(async(root)=>{
  const {initRenderer}=await import(`/@fs/${root}/packages/render-engine/src/index.ts`);
  const {createDocument,createNode}=await import(`/@fs/${root}/packages/document-model/src/index.ts`);
  const results=[];
  for(const backend of ['cpu','gpu']) {
   const holder=document.createElement('div');holder.style.cssText='position:relative;width:1000px;height:700px';document.body.append(holder);
   const canvas=document.createElement('canvas');canvas.style.cssText='width:100%;height:100%';holder.append(canvas);
   const renderer=await initRenderer(canvas,{wasmUrl:'/wasm/canvaskit.wasm',backend});renderer.resize(1000,700,1);
   for(const count of [1000,10000]) {
    const doc=createDocument();const parent=doc.nodes[doc.pageIds[0]];
    for(let i=0;i<count;i++){const n=createNode(i%2?'rectangle':'ellipse',{id:`obj-${i}`,parentId:parent.id,width:7,height:7,cornerRadius:0,fill:i%2?'#6688cc':'#66aa88',transform:[1,0,0,1,(i%100)*9,Math.floor(i/100)*9]});doc.nodes[n.id]=n;parent.children.push(n.id);}
    const times=[];let first=performance.now();
    for(let i=0;i<80;i++){
     await new Promise(requestAnimationFrame);
     renderer.render(doc,new Map(),{x:20+i%10,y:20,zoom:.7},{pageId:parent.id,grid:false});
     if(i===19)first=performance.now();
     if(i>=20)times.push(renderer.diagnostics.frameMs);
    }
    const elapsed=performance.now()-first;times.sort((a,b)=>a-b);
    results.push({backend,count,visible:renderer.diagnostics.renderedNodes,canvas:[1000,700],dpr:1,frames:60,meanFrameMs:times.reduce((a,b)=>a+b,0)/times.length,p95FrameMs:times[Math.floor(times.length*.95)],observedLoopFps:60000/elapsed,diagnostics:renderer.diagnostics});
   }
   renderer.dispose();holder.remove();
  }
  return {userAgent:navigator.userAgent,hardwareConcurrency:navigator.hardwareConcurrency,results};
 },root);
 const output={recordedAt:new Date().toISOString(),environment:software ? 'Headless Chromium with explicitly requested ANGLE SwiftShader software adapter' : 'Headless Chromium; inspect recorded WebGL renderer before interpreting results',...result};
 await mkdir(dirname(outputPath),{recursive:true});
 await writeFile(outputPath,JSON.stringify(output,null,2)+'\n');
 console.log(JSON.stringify(output,null,2));
} finally {await browser?.close();await server.close();}
