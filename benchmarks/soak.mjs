/** Actual browser soak, with minute checkpoints. Does not validate native WebViews. */
import {createServer} from 'vite';
import {chromium} from '@playwright/test';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';

const root=fileURLToPath(new URL('..',import.meta.url));
const minutes=Number(process.env.SOAK_MINUTES || 30);
if(!Number.isFinite(minutes) || minutes<=0) throw new Error('SOAK_MINUTES must be positive.');
const port=Number(process.env.SOAK_PORT || 1423);
const output=resolve(process.env.SOAK_OUTPUT || `${root}/docs/milestones/M0_BROWSER_SOAK.json`);
const sourceFiles=['packages/render-engine/src/index.ts','packages/render-engine/src/geometry.ts','packages/document-model/src/index.ts','packages/document-model/src/types.ts'];
async function sourceHashes(){return Object.fromEntries(await Promise.all(sourceFiles.map(async file=>[file,createHash('sha256').update(await readFile(`${root}/${file}`)).digest('hex')])));}
const report={status:'starting',requestedMinutes:minutes,startedAt:new Date().toISOString(),environment:'Headless Chromium + ANGLE SwiftShader; no native WebView or physical GPU claim',scene:'1000 nodes:800 shapes,100 normalized paths,99 shaped text nodes,1 encoded bitmap; continuous10Hz pan/zoom; text edits every10s,path edits every30s; fresh renderer/canvas and alternating backend every5min',sourceHashes:await sourceHashes(),sourceUnchanged:null,samples:[],events:[],errors:[]};
await mkdir(dirname(output),{recursive:true});
async function checkpoint(){await writeFile(`${output}.tmp`,JSON.stringify(report,null,2)+'\n');await rename(`${output}.tmp`,output);}
await checkpoint();
const server=await createServer({root:`${root}/apps/desktop`,configFile:`${root}/apps/desktop/vite.config.ts`,server:{port,strictPort:true,host:'127.0.0.1',hmr:false}});
let browser;
try {
 await server.listen();
 browser=await chromium.launch({headless:true,executablePath:process.env.DESIGN_EX_CHROMIUM_PATH || process.env.CHROMIUM_PATH || undefined,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-precise-memory-info','--js-flags=--expose-gc']});
 const page=await browser.newPage({viewport:{width:1100,height:800}});
 page.on('pageerror',error=>report.errors.push({at:new Date().toISOString(),message:String(error)}));
 await page.route('**/__soak',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><body style="margin:0;background:#202328"></body></html>'}));
 await page.exposeFunction('recordSoakSample',async sample=>{
  report.samples.push(sample);report.status='running';await checkpoint();
  console.log(JSON.stringify({minute:sample.minute,frames:sample.frames,backend:sample.diagnostics.backend,wasmMiB:sample.diagnostics.wasmHeapBytes/1048576,jsMiB:sample.jsHeapBytes/1048576,paths:sample.diagnostics.cachedPaths,paragraphs:sample.diagnostics.cachedParagraphs,images:sample.diagnostics.cachedImages,frameP95Ms:sample.frameP95Ms}));
 });
 await page.exposeFunction('recordSoakEvent',async event=>{report.events.push(event);});
 await page.goto(`http://127.0.0.1:${port}/__soak`);
 console.log(`Started ${minutes}-minute browser soak; report: ${output}`);
 const result=await page.evaluate(async({root,durationMs})=>{
  const {initRenderer}=await import(`/@fs/${root}/packages/render-engine/src/index.ts`);
  const {createDocument,createNode}=await import(`/@fs/${root}/packages/document-model/src/index.ts`);
  const doc=createDocument(),parent=doc.nodes[doc.pageIds[0]],assets=new Map();
  const source=document.createElement('canvas');source.width=256;source.height=256;
  const ctx=source.getContext('2d');ctx.fillStyle='#33aacc';ctx.fillRect(0,0,256,256);
  const blob=await new Promise(resolve=>source.toBlob(resolve,'image/png'));
  const bytes=new Uint8Array(await blob.arrayBuffer());source.width=1;source.height=1;
  assets.set('soak-image',bytes);doc.assets['soak-image']={id:'soak-image',name:'Soak raster',mime:'image/png',width:256,height:256,byteLength:bytes.length,sha256:'generated-soak-image'};
  for(let i=0;i<1000;i++){
   const type=i<800?(i%2?'rectangle':'ellipse'):i<900?'path':i<999?'text':'raster';
   const node=createNode(type,{id:`node-${i}`,parentId:parent.id,width:type==='text'?90:type==='raster'?128:12,height:type==='text'?30:type==='raster'?128:12,fontSize:10,text:i%2?'设计 EX':'مرحبا',fill:i%2?'#6688cc':'#66aa88',cornerRadius:2,transform:[1,0,0,1,(i%32)*22,Math.floor(i/32)*20],...(type==='raster'?{assetId:'soak-image'}:{})});
   doc.nodes[node.id]=node;parent.children.push(node.id);
  }
  let renderer,host,canvas,phase=0,frames=0,lastTextTick=-1,lastPathTick=-1,nextSample=0;
  const durations=[];const began=performance.now();
  const create=async backend=>{
   renderer?.dispose();host?.remove();
   host=document.createElement('div');host.style.cssText='position:relative;width:800px;height:700px';document.body.append(host);
   canvas=document.createElement('canvas');canvas.style.cssText='width:100%;height:100%';host.append(canvas);
   renderer=await initRenderer(canvas,{wasmUrl:'/wasm/canvaskit.wasm',backend,onStatus:status=>window.recordSoakEvent({elapsedMs:performance.now()-began,...status})});renderer.resize(800,700,1);
  };
  const sample=async minute=>{
   if(typeof globalThis.gc==='function')globalThis.gc();
   const times=[...durations].sort((a,b)=>a-b);
   await window.recordSoakSample({minute,elapsedMs:performance.now()-began,frames,phase,frameMeanMs:times.length?times.reduce((a,b)=>a+b,0)/times.length:0,frameP95Ms:times.length?times[Math.floor(times.length*.95)]:0,diagnostics:renderer.diagnostics,jsHeapBytes:performance.memory?.usedJSHeapSize || 0,postExplicitGc:typeof globalThis.gc==='function',attachedFallbackCanvases:document.querySelectorAll('[data-renderer-fallback]').length,attachedCanvases:document.querySelectorAll('canvas').length});
  };
  await create('gpu');
  while(performance.now()-began<durationMs){
   const before=performance.now(),elapsed=before-began;
   const desiredPhase=Math.floor(elapsed/300000);
   if(desiredPhase!==phase){phase=desiredPhase;await create(phase%2?'cpu':'gpu');}
   const textTick=Math.floor(elapsed/10000);
   if(textTick!==lastTextTick){lastTextTick=textTick;const id=`node-${900+textTick%99}`;doc.nodes[id]={...doc.nodes[id],text:textTick%2?`设计 ${textTick}`:`EX ${textTick}`};}
   const pathTick=Math.floor(elapsed/30000);
   if(pathTick!==lastPathTick){lastPathTick=pathTick;const id=`node-${800+pathTick%100}`;doc.nodes[id]={...doc.nodes[id],pathData:pathTick%2?'M 0 100 C 0 0 100 0 100 100 Z':'M 50 0 L 100 100 L 0 100 Z'};}
   renderer.render(doc,assets,{x:20+Math.sin(elapsed/3000)*15,y:20+Math.cos(elapsed/4000)*15,zoom:.95+Math.sin(elapsed/5000)*.08},{pageId:parent.id,grid:true});frames++;
   durations.push(renderer.diagnostics.frameMs);if(durations.length>600)durations.shift();
   if(renderer.diagnostics.cachedImages>1 || renderer.diagnostics.cachedParagraphs>99 || renderer.diagnostics.cachedPaths>100) throw new Error('Renderer cache exceeds scene population.');
   if(elapsed>=nextSample){await sample(Math.floor(nextSample/60000));nextSample+=60000;}
   await new Promise(resolve=>setTimeout(resolve,Math.max(0,100-(performance.now()-before))));
  }
  await sample(durationMs/60000);
  const finalDiagnostics=renderer.diagnostics;
  renderer.dispose();host.remove();
  return {userAgent:navigator.userAgent,elapsedMs:performance.now()-began,frames,finalDiagnostics,remainingCanvases:document.querySelectorAll('canvas').length,remainingFallbackCanvases:document.querySelectorAll('[data-renderer-fallback]').length};
 },{root,durationMs:minutes*60000});
 report.completedAt=new Date().toISOString();report.result=result;report.finalSourceHashes=await sourceHashes();report.sourceUnchanged=JSON.stringify(report.sourceHashes)===JSON.stringify(report.finalSourceHashes);
 report.status=report.errors.length || !report.sourceUnchanged || result.remainingCanvases || result.remainingFallbackCanvases ? 'needs-review' : 'passed';
 report.interpretation='The recorded browser workload completed. Stable WASM heap capacity/cache counts are evidence only for this scenario; they do not prove absence of leaks in all workloads. Software-adapter WebGL is not native/hardware GPU validation.';
 await checkpoint();console.log(JSON.stringify({status:report.status,elapsedMinutes:result.elapsedMs/60000,frames:result.frames,sourceUnchanged:report.sourceUnchanged,errors:report.errors.length,output}));
} catch(error) {
 report.status='failed';report.completedAt=new Date().toISOString();report.errors.push({at:new Date().toISOString(),message:String(error)});await checkpoint();console.error(error);process.exitCode=1;
} finally {await browser?.close();await server.close();}
