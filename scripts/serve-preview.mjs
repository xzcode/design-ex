import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
const root=resolve(import.meta.dirname,'..');
const dist=resolve(root,'apps/desktop/dist');
const config=JSON.parse(await readFile(resolve(root,'apps/desktop/src-tauri/tauri.conf.json'),'utf8'));
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.wasm':'application/wasm','.ttf':'font/ttf','.otf':'font/otf','.png':'image/png','.json':'application/json','.map':'application/json'};
http.createServer(async(req,res)=>{
 try{
  const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  const path=resolve(dist,'.'+(pathname==='/'?'/index.html':pathname));
  if(!path.startsWith(dist+sep))throw new Error('Invalid path');
  const bytes=await readFile(path);
  res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream','Content-Security-Policy':config.app.security.csp,'Cache-Control':'no-cache'});res.end(bytes);
 }catch{res.writeHead(404);res.end('Not found');}
}).listen(1422,'127.0.0.1',()=>console.log('Production preview with native CSP on http://127.0.0.1:1422'));
