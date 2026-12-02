// Local production-equivalent static server; use an HTTPS reverse proxy for WAN.
import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {resolve,extname,sep} from 'node:path';
const root=resolve(import.meta.dirname,'..'),dist=resolve(root,'apps/web/dist');
const config=JSON.parse(await readFile(resolve(root,'apps/desktop/src-tauri/tauri.conf.json'),'utf8'));
const csp=config.app.security.csp.replace("default-src 'self';","default-src 'self'; manifest-src 'self'; form-action 'none';");
const port=Number(process.env.DESIGN_EX_WEB_PORT??1424);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid web port');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.wasm':'application/wasm','.ttf':'font/ttf','.otf':'font/otf','.woff':'font/woff','.woff2':'font/woff2','.png':'image/png','.json':'application/json','.webmanifest':'application/manifest+json','.txt':'text/plain; charset=utf-8','.svg':'image/svg+xml','.bcmap':'application/octet-stream','.icc':'application/vnd.iccprofile'};
await stat(resolve(dist,'sw.js'));
http.createServer(async(req,res)=>{
 const headers={'Content-Security-Policy':csp,'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), microphone=(), geolocation=()','Cache-Control':'no-cache'};
 try{
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{...headers,Allow:'GET, HEAD'});res.end();return;}
  const raw=decodeURIComponent((req.url??'/').split('?')[0]);
  if(!raw.startsWith('/')||raw.includes('\\')||raw.split('/').some(part=>part==='..'||part.startsWith('.')))throw Error('Invalid path');
  const path=resolve(dist,'.'+(raw==='/'?'/index.html':raw));if(!path.startsWith(dist+sep)||path.endsWith('.map'))throw Error('Invalid path');
  const file=await stat(path);if(!file.isFile())throw Error('Not a file');
  const cache=/^\/assets\/.+-[A-Za-z0-9_-]{8,}\.(js|css)$/.test(raw)?'public, max-age=31536000, immutable':'no-cache';
  res.writeHead(200,{...headers,'Cache-Control':cache,'Content-Type':types[extname(path)]??'application/octet-stream','Content-Length':file.size});
  if(req.method==='HEAD'){res.end();return;}
  const stream=createReadStream(path);stream.on('error',()=>res.destroy());stream.pipe(res);res.on('close',()=>stream.destroy());
 }catch{if(!res.headersSent){res.writeHead(404,headers);res.end('Not found');}else res.destroy();}
}).listen(port,'127.0.0.1',()=>console.log('EX Design Web on http://127.0.0.1:'+port));
