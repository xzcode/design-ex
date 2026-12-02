import { decodeDocument, encodeDocument, sha256 } from '@design-ex/file-format';
import type { DesignDocument, AssetStore } from '@design-ex/document-model';
import { COLLAB_LIMITS as L,validateSharedDocument,type SharedRoom,type SharedMember,type SharedRevision,type CollaborationRole } from '../../../packages/document-model/src/collaboration';
export type SharedSnapshot={document:DesignDocument;assets:AssetStore};
export interface LocalSnapshot extends SharedSnapshot {revision:number}
export interface SharedCopy extends SharedSnapshot {revision:number;bytes:Uint8Array}
export interface SharedSession {connection:CollaborationConnection;room:SharedRoom;base:SharedCopy}
export class CollaborationApiError extends Error {constructor(public code:string,public status:number,public head?:number){super(code);}}
const tokenPattern=/^[0-9a-f]{64}$/;
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function ensure(ok:unknown,message:string):asserts ok{if(!ok)throw Error(message);}
export function collaborationOrigin(value:string){
 let u:URL;try{u=new URL(value.trim());}catch{throw Error('Enter an HTTPS server origin or http://127.0.0.1:18473');}
 ensure(!u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash&&(u.protocol==='https:'||u.origin==='http://127.0.0.1:18473'),'Use HTTPS or http://127.0.0.1:18473; no paths, credentials or queries');
 return u.origin;
}
export function validRoomId(id:string){ensure(idPattern.test(id),'Invalid room ID');return id;}
function checkToken(token:string){ensure(tokenPattern.test(token),'Invalid access key');return token;}
function member(value:unknown):SharedMember{
 const m=value as SharedMember;
 ensure(!!m&&idPattern.test(m.id)&&typeof m.name==='string'&&m.name.length<=96&&['owner','editor','viewer'].includes(m.role)&&typeof m.revoked==='boolean','Invalid member response');
 return {id:m.id,name:m.name,role:m.role,revoked:m.revoked};
}
function room(value:unknown,id?:string):SharedRoom{
 const r=value as SharedRoom;
 ensure(!!r&&idPattern.test(r.id)&&(!id||id===r.id)&&typeof r.name==='string'&&typeof r.documentId==='string'&&Number.isInteger(r.head)&&r.head>=1&&r.head<=L.revisions&&Array.isArray(r.history)&&r.history.length===r.head,'Invalid room response');
 const person=member(r.member);ensure(!person.revoked,'Member access was revoked');
 for(const [i,v] of r.history.entries()){
  ensure(v.revision===r.head-i&&v.parent===(v.revision===1?null:v.revision-1)&&typeof v.actorName==='string'&&v.actorName.length<=96&&typeof v.createdAt==='string'&&Number.isFinite(Date.parse(v.createdAt))&&/^[a-f0-9]{64}$/.test(v.sha256)&&Number.isSafeInteger(v.bytes)&&v.bytes>0&&v.bytes<=L.archiveBytes&&v.summary&&[v.summary.created,v.summary.updated,v.summary.deleted,v.summary.assetsChanged].every(n=>Number.isSafeInteger(n)&&n>=0),'Invalid history response');
 }
 return {...r,member:person};
}
async function limitedResponse(response:Response,max:number):Promise<Uint8Array>{
 const header=response.headers.get('content-length');ensure(!header||Number(header)<=max,'Server response exceeds size budget');
 const reader=response.body?.getReader();ensure(reader,'Missing response body');
 let total=0;const parts:Uint8Array[]=[];
 try{for(;;){const next=await reader.read();if(next.done)break;total+=next.value.length;ensure(total<=max,'Server response exceeds size budget');parts.push(next.value);}}
 catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
 const out=new Uint8Array(total);let at=0;for(const part of parts){out.set(part,at);at+=part.length;}return out;
}
async function request(origin:string,accessKey:string,path:string,method='GET',headers:Record<string,string>={},body?:Uint8Array|string,binary=false):Promise<any>{
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),45000);
 try{
  const response=await fetch(origin+path,{method,headers:{Authorization:'Bearer '+checkToken(accessKey),...headers},body:typeof body==='string'?body:body?new Uint8Array(body):undefined,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal});
  const bytes=await limitedResponse(response,binary&&response.ok?L.archiveBytes:4*1024*1024);
  if(!response.ok){let code='HTTP_'+response.status,head:number|undefined;try{const parsed=JSON.parse(new TextDecoder().decode(bytes));if(typeof parsed.code==='string'&&/^[A-Z_0-9]{1,64}$/.test(parsed.code))code=parsed.code;if(Number.isSafeInteger(parsed.head))head=parsed.head;}catch{}throw new CollaborationApiError(code,response.status,head);}
  if(binary)return bytes;
  ensure((response.headers.get('content-type')??'').startsWith('application/json'),'Invalid collaboration response type');return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 }finally{clearTimeout(timeout);}
}
export async function encodeShared(snapshot:SharedSnapshot){
 validateSharedDocument(snapshot.document);
 const jsonSize=new TextEncoder().encode(JSON.stringify(snapshot.document)).length,total=Object.values(snapshot.document.assets).reduce((sum,a)=>sum+a.byteLength,jsonSize);
 ensure(jsonSize<=L.jsonBytes&&total<=L.expandedBytes-1024*1024,'Shared document exceeds expanded budget');
 const bytes=await encodeDocument(snapshot.document,snapshot.assets);ensure(bytes.length<=L.archiveBytes,'Shared archive exceeds 32 MiB');return bytes;
}
export class CollaborationConnection{
 readonly origin:string;readonly id:string;
 // Never serialize this instance or persist the key in preferences.
 constructor(origin:string,id:string,private readonly accessKey:string){this.origin=collaborationOrigin(origin);this.id=validRoomId(id);checkToken(accessKey);}
 private get path(){return '/v1/rooms/'+this.id;}
 async info(){return room(await request(this.origin,this.accessKey,this.path),this.id);}
 async download(info:SharedRoom,revision:number):Promise<SharedCopy>{
  ensure(info.id===this.id,'Wrong room');const entry=info.history.find(v=>v.revision===revision);ensure(entry,'Unknown revision');
  const bytes:Uint8Array=await request(this.origin,this.accessKey,this.path+'/revisions/'+revision,'GET',{},undefined,true);
  ensure(bytes.length===entry.bytes&&await sha256(bytes)===entry.sha256,'Revision checksum mismatch');
  const snapshot=await decodeDocument(bytes,L);validateSharedDocument(snapshot.document);ensure(snapshot.document.id===info.documentId,'Wrong document identity');
  return {...snapshot,revision,bytes};
 }
 async publish(base:number,bytes:Uint8Array,operationId=crypto.randomUUID()){
  const reply=await request(this.origin,this.accessKey,this.path+'/revisions','POST',{'Content-Type':'application/octet-stream','X-Design-Base-Revision':String(base),'X-Design-Operation':operationId},bytes);
  const next=room(reply.room,this.id);ensure(Number.isSafeInteger(reply.acceptedRevision)&&reply.acceptedRevision>=base&&reply.acceptedRevision<=next.head,'Invalid accepted revision');
  return {room:next,acceptedRevision:reply.acceptedRevision as number};
 }
 async members(){const list=await request(this.origin,this.accessKey,this.path+'/members');ensure(Array.isArray(list)&&list.length<=L.members,'Invalid member list');return list.map(member) as SharedMember[];}
 async invite(name:string,role:Exclude<CollaborationRole,'owner'>){const value=await request(this.origin,this.accessKey,this.path+'/members','POST',{'Content-Type':'application/json'},JSON.stringify({name,role}));return {member:member(value.member),token:checkToken(value.token)};}
 async revoke(id:string){ensure(idPattern.test(id),'Invalid member ID');await request(this.origin,this.accessKey,this.path+'/members/'+id,'DELETE');}
}
export async function createSharedRoom(origin:string,creationKey:string,name:string,ownerName:string,snapshot:LocalSnapshot):Promise<{session:SharedSession;token:string}>{
 origin=collaborationOrigin(origin);const bytes=await encodeShared(snapshot);
 const value=await request(origin,creationKey,'/v1/rooms','POST',{'Content-Type':'application/octet-stream','X-Design-Room-Name':encodeURIComponent(name),'X-Design-Member-Name':encodeURIComponent(ownerName)},bytes);
 const info=room(value.room),token=checkToken(value.token);
 ensure(info.documentId===snapshot.document.id&&info.head===1&&info.member.role==='owner'&&await sha256(bytes)===info.history[0].sha256,'Room creation response mismatch');
 return {session:{connection:new CollaborationConnection(origin,info.id,token),room:info,base:{document:snapshot.document,assets:snapshot.assets,revision:1,bytes}},token};
}
