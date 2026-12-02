// Prepare a complete versioned, same-origin web application shell.
// No user files, collaboration API responses or credentials are precached.
import {readdir,readFile,writeFile,copyFile,unlink} from 'node:fs/promises';
import {join,resolve,relative,sep} from 'node:path';
import {createHash} from 'node:crypto';
const root=resolve(import.meta.dirname,'..'),dist=join(root,'apps/web/dist');
await copyFile(join(root,'assets/ex-brand/icon.png'),join(dist,'app-icon-256.png'));
await copyFile(join(root,'apps/desktop/src-tauri/icons/icon.png'),join(dist,'app-icon-1024.png'));
const manifest={id:'/',name:'EX Design',short_name:'EX Design',description:'Local-first graphics and UI design studio',start_url:'/',scope:'/',display:'standalone',background_color:'#202226',theme_color:'#24262a',icons:[{src:'/app-icon-256.png',sizes:'256x256',type:'image/png',purpose:'any'},{src:'/app-icon-1024.png',sizes:'1024x1024',type:'image/png',purpose:'any'}]};
await writeFile(join(dist,'manifest.webmanifest'),JSON.stringify(manifest,null,2)+'\n');
const indexPath=join(dist,'index.html'),html=await readFile(indexPath,'utf8');
if(!html.includes('</head>'))throw Error('Missing HTML head');
await writeFile(indexPath,html.replace('</head>','<link rel="manifest" href="/manifest.webmanifest"><meta name="apple-mobile-web-app-capable" content="yes"></head>'));
async function walk(path){
 const files=[];for(const e of await readdir(path,{withFileTypes:true})){
  const p=join(path,e.name);if(e.isDirectory())files.push(...await walk(p));else if(e.isFile()){
   if(e.name.endsWith('.map'))await unlink(p);
   else if(!['sw.js','web-build.json'].includes(e.name))files.push(p);
  }else throw Error('Unexpected non-regular build asset');
 }return files;
}
const files=(await walk(dist)).sort(),assets=[];let bytes=0;
for(const path of files){
 const contents=await readFile(path),url='/'+relative(dist,path).split(sep).map(encodeURIComponent).join('/');
 const hash=createHash('sha256').update(contents).digest('base64');bytes+=contents.length;
 assets.push({url,integrity:'sha256-'+hash});
}
const version=createHash('sha256').update(JSON.stringify(assets)).digest('hex').slice(0,24);
const source=`'use strict';
const PREFIX='design-ex-web-shell-',CACHE=PREFIX+${JSON.stringify(version)};
const ASSETS=${JSON.stringify(assets)},KNOWN=new Set(ASSETS.map(a=>a.url));
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  try{await cache.addAll(ASSETS.map(a=>new Request(a.url,{cache:'reload',credentials:'omit',integrity:a.integrity,redirect:'error'})));}
  catch(error){await caches.delete(CACHE);throw error;}
 })());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);
  await self.clients.claim();
 })());
});
self.addEventListener('fetch',event=>{
 const r=event.request,u=new URL(r.url);
 if(r.method!=='GET'||u.origin!==self.location.origin||r.headers.has('Authorization')||u.search)return;
 const path=r.mode==='navigate'&&(u.pathname==='/'||u.pathname==='/index.html')?'/index.html':u.pathname;
 if(!KNOWN.has(path))return;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE),response=await cache.match(path);
  if(response)return response;
  // Evicted/missing bytes are fetched only as static assets; never cache API data.
  return fetch(r);
 })());
});
`;
await writeFile(join(dist,'sw.js'),source);
await writeFile(join(dist,'web-build.json'),JSON.stringify({version,assets:assets.length,bytes},null,2)+'\n');
console.log('Web shell '+version+': '+assets.length+' assets, '+(bytes/1048576).toFixed(1)+' MiB');
