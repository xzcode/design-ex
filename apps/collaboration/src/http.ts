import http,{type IncomingMessage,type ServerResponse} from 'node:http';
import { COLLAB_LIMITS as L } from '../../../packages/document-model/src/collaboration';
import { CollaborationStore,CollabError } from './store';
const originsDefault=['http://127.0.0.1:1420','http://localhost:1420','http://127.0.0.1:1422','tauri://localhost','http://tauri.localhost','https://tauri.localhost'];
function require(ok:unknown,status:number,code:string):asserts ok{if(!ok)throw new CollabError(status,code);}
async function body(req:IncomingMessage,max:number){
 const length=req.headers['content-length'];require(!length||(Number.isSafeInteger(Number(length))&&Number(length)>=0&&Number(length)<=max),413,'BODY_TOO_LARGE');
 let total=0;const chunks:Buffer[]=[];for await(const part of req){const b=Buffer.isBuffer(part)?part:Buffer.from(part);total+=b.length;if(total>max)throw new CollabError(413,'BODY_TOO_LARGE');chunks.push(b);}
 return Buffer.concat(chunks,total);
}
function header(req:IncomingMessage,name:string){const value=req.headers[name];require(typeof value==='string',400,'MISSING_HEADER');return value;}
function nameHeader(req:IncomingMessage,key:string){try{return decodeURIComponent(header(req,key));}catch{throw new CollabError(400,'INVALID_NAME');}}
function credential(req:IncomingMessage){const h=req.headers.authorization;require(typeof h==='string'&&/^Bearer [0-9a-f]{64}$/.test(h),401,'UNAUTHORIZED');return h.slice(7);}
function json(res:ServerResponse,status:number,value:unknown){const out=JSON.stringify(value);res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Content-Length':Buffer.byteLength(out)});res.end(out);}
function jsonBody(bytes:Buffer){try{const parsed=JSON.parse(bytes.toString('utf8'));require(parsed&&typeof parsed==='object'&&!Array.isArray(parsed),400,'INVALID_JSON');return parsed;}catch{throw new CollabError(400,'INVALID_JSON');}}
export function createCollaborationHttp(store:CollaborationStore,allowedOrigins=originsDefault){
 const origins=new Set(allowedOrigins);let active=0;
 const server=http.createServer({requestTimeout:45000,headersTimeout:10000,maxHeaderSize:8192},async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  const origin=req.headers.origin;
  if(origin&&!origins.has(origin)){json(res,403,{code:'ORIGIN_FORBIDDEN'});return;}
  if(origin){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');}
  if(req.method==='OPTIONS'){res.writeHead(204,{'Access-Control-Allow-Methods':'GET, POST, DELETE, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type, X-Design-Room-Name, X-Design-Member-Name, X-Design-Base-Revision, X-Design-Operation','Access-Control-Max-Age':'300'});res.end();return;}
  if(active>=4){json(res,503,{code:'SERVER_BUSY'});return;}active++;
  try{
   const url=new URL(req.url??'/','http://localhost');require(!url.search&&!url.hash,400,'INVALID_PATH');
   const p=url.pathname.split('/').filter(Boolean),method=req.method;
   if(method==='GET'&&url.pathname==='/health'){json(res,200,{status:'ok',protocol:1});return;}
   require(p[0]==='v1'&&p[1]==='rooms',404,'NOT_FOUND');
   const raw=credential(req);
   if(method==='POST'&&p.length===2){store.checkCreator(raw);const name=nameHeader(req,'x-design-room-name'),owner=nameHeader(req,'x-design-member-name');require(req.headers['content-type']==='application/octet-stream',415,'INVALID_CONTENT_TYPE');json(res,201,await store.create(raw,name,owner,await body(req,L.archiveBytes)));return;}
   const id=p[2];require(id,404,'NOT_FOUND');
   if(method==='GET'&&p.length===3){json(res,200,store.get(id,raw));return;}
   if(p[3]==='revisions'){
    if(method==='GET'&&p.length===5&&/^[1-9][0-9]{0,3}$/.test(p[4])){const bytes=await store.read(id,raw,Number(p[4]));res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':bytes.length});res.end(bytes);return;}
    if(method==='POST'&&p.length===4){store.authorize(id,raw,'editor');require(req.headers['content-type']==='application/octet-stream',415,'INVALID_CONTENT_TYPE');const base=Number(header(req,'x-design-base-revision')),op=header(req,'x-design-operation');json(res,200,await store.commit(id,raw,base,op,await body(req,L.archiveBytes)));return;}
   }
   if(p[3]==='members'){
    if(method==='GET'&&p.length===4){json(res,200,store.members(id,raw));return;}
    if(method==='POST'&&p.length===4){store.authorize(id,raw,'owner');require(req.headers['content-type']==='application/json',415,'INVALID_CONTENT_TYPE');const data=jsonBody(await body(req,4096));require(Object.keys(data).length===2&&Object.hasOwn(data,'name')&&Object.hasOwn(data,'role'),400,'INVALID_MEMBER');json(res,201,await store.invite(id,raw,data.name,data.role));return;}
    if(method==='DELETE'&&p.length===5){json(res,200,await store.revoke(id,raw,p[4]));return;}
   }
   throw new CollabError(404,'NOT_FOUND');
  }catch(e){
   if(!res.headersSent&&!res.destroyed){const err=e instanceof CollabError?e:new CollabError(500,'INTERNAL_ERROR');json(res,err.status,{code:err.code,...(err.details??{})});}
   else res.destroy();
  }finally{active--;}
 });
 server.maxConnections=32;return server;
}
