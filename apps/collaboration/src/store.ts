import { randomBytes, randomUUID, createHash, timingSafeEqual } from 'node:crypto';
import { mkdir, open, readFile, rename, rm, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { decodeDocument } from '@design-ex/file-format';
import { COLLAB_LIMITS as L, summarizeCollaboration, validateSharedDocument, collaborationEqual, type SharedMember,type SharedRevision,type SharedRoom,type CollaborationRole } from '../../../packages/document-model/src/collaboration';
interface StoredMember extends SharedMember {tokenHash:string}
interface Room {id:string;name:string;documentId:string;members:StoredMember[];history:SharedRevision[]}
interface State {version:1;rooms:Room[]}
export class CollabError extends Error{constructor(public status:number,public code:string,public details?:Record<string,unknown>){super(code);}}
function require(ok:unknown,status:number,code:string,details?:Record<string,unknown>):asserts ok{if(!ok)throw new CollabError(status,code,details);}
const hash=(value:string|Uint8Array)=>createHash('sha256').update(value).digest('hex');
const token=()=>randomBytes(32).toString('hex');
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const tokenValid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const text=(v:unknown):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=96&&!/[\u0000-\u001f\u007f]/.test(v);
const publicMember=({tokenHash:_,...member}:StoredMember):SharedMember=>member;
const digestEqual=(a:string,b:string)=>/^[0-9a-f]{64}$/.test(a)&&/^[0-9a-f]{64}$/.test(b)&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
const head=(room:Room)=>room.history.at(-1)!.revision;
async function atomicWrite(path:string,bytes:Uint8Array|string){
 const tmp=path+'.tmp-'+randomUUID(),file=await open(tmp,'wx',0o600);
 try{await file.writeFile(bytes);await file.sync();await file.close();await rename(tmp,path);}
 catch(e){await file.close().catch(()=>{});await rm(tmp,{force:true}).catch(()=>{});throw e;}
}
export class CollaborationStore{
 private state:State={version:1,rooms:[]};
 private queue=Promise.resolve();
 private lock?:Awaited<ReturnType<typeof open>>;
 private closing=false;
 readonly root:string;
 private createHash:string;
 constructor(root:string,createToken:string){
  this.root=resolve(root);require(tokenValid(createToken),500,'INVALID_CREATE_TOKEN');this.createHash=hash(createToken);
 }
 async init(){
  await mkdir(this.root,{recursive:true,mode:0o700});
  this.lock=await open(join(this.root,'server.lock'),'wx',0o600);
  try{
   await this.lock.writeFile(String(process.pid));await this.lock.sync();
   let raw:string|undefined;
   try{raw=await readFile(join(this.root,'state.json'),'utf8');}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
   if(raw!==undefined){require(Buffer.byteLength(raw)<=16*1024*1024,500,'INVALID_STORAGE');this.state=JSON.parse(raw);await this.validateState();}
  }catch(e){await this.close();throw e;}
 }
 private async validateState(){
  const s=this.state;require(s.version===1&&Array.isArray(s.rooms)&&s.rooms.length<=L.rooms,500,'INVALID_STORAGE');
  const seen=new Set<string>();
  for(const r of s.rooms){
   require(uuid(r.id)&&!seen.has(r.id)&&text(r.name)&&typeof r.documentId==='string'&&Array.isArray(r.members)&&r.members.length>=1&&r.members.length<=L.members&&Array.isArray(r.history)&&r.history.length>=1&&r.history.length<=L.revisions,500,'INVALID_STORAGE');seen.add(r.id);
   const members=new Set<string>();let owners=0;
   for(const m of r.members){require(uuid(m.id)&&!members.has(m.id)&&text(m.name)&&['owner','editor','viewer'].includes(m.role)&&typeof m.revoked==='boolean'&&tokenValid(m.tokenHash),500,'INVALID_STORAGE');members.add(m.id);if(m.role==='owner'&&!m.revoked)owners++;}
   require(owners===1,500,'INVALID_STORAGE');
   for(const [i,v] of r.history.entries()){
    require(v.revision===i+1&&v.parent===(i===0?null:i)&&members.has(v.actorId)&&tokenValid(v.sha256)&&Number.isSafeInteger(v.bytes)&&v.bytes>0&&v.bytes<=L.archiveBytes&&uuid(v.operationId),500,'INVALID_STORAGE');
    const f=await stat(this.path(r.id,v.revision));require(f.isFile()&&f.size===v.bytes,500,'INVALID_STORAGE');
   }
  }
  require(this.usage()<=L.totalBytes,500,'INVALID_STORAGE');
 }
 async close(){this.closing=true;await this.queue;const lock=this.lock;this.lock=undefined;if(lock){await lock.close();await rm(join(this.root,'server.lock'),{force:true});}}
 private async serial<T>(fn:()=>Promise<T>):Promise<T>{
  require(!this.closing,503,'SERVER_CLOSING');
  const pending=this.queue.then(fn);this.queue=pending.then(()=>{},()=>{});return pending;
 }
 private path(id:string,rev:number){return join(this.root,id,rev+'.exdesign');}
 private room(id:string){require(uuid(id),404,'ROOM_NOT_FOUND');const r=this.state.rooms.find(x=>x.id===id);require(r,404,'ROOM_NOT_FOUND');return r;}
 private usage(){return this.state.rooms.reduce((sum,r)=>sum+r.history.reduce((n,v)=>n+v.bytes,0),0);}
 checkCreator(raw:string){require(tokenValid(raw)&&digestEqual(hash(raw),this.createHash),401,'UNAUTHORIZED');}
 private auth(id:string,raw:string,role?:'owner'|'editor'){
  const room=this.room(id);require(tokenValid(raw),401,'UNAUTHORIZED');const h=hash(raw);
  const member=room.members.find(m=>digestEqual(m.tokenHash,h)&&!m.revoked);require(member,401,'UNAUTHORIZED');
  require(!role||(role==='owner'?member.role==='owner':member.role!=='viewer'),403,'FORBIDDEN');return {room,member};
 }
 authorize(id:string,raw:string,role?:'owner'|'editor'){this.auth(id,raw,role);}
 private view(room:Room,member:StoredMember):SharedRoom{return {id:room.id,name:room.name,documentId:room.documentId,head:head(room),member:publicMember(member),history:room.history.slice().reverse().map(v=>structuredClone(v))};}
 get(id:string,raw:string){const {room,member}=this.auth(id,raw);return this.view(room,member);}
 members(id:string,raw:string){const {room}=this.auth(id,raw,'owner');return room.members.map(publicMember);}
 async read(id:string,raw:string,revision:number){
  const {room}=this.auth(id,raw);const v=room.history.find(v=>v.revision===revision);require(v,404,'REVISION_NOT_FOUND');
  const bytes=await readFile(this.path(id,revision));require(bytes.length===v.bytes&&hash(bytes)===v.sha256,500,'CORRUPT_REVISION');
  this.auth(id,raw);return bytes;
 }
 private async decode(bytes:Uint8Array){
  try{const value=await decodeDocument(bytes,L);validateSharedDocument(value.document);return value;}
  catch{throw new CollabError(422,'INVALID_DOCUMENT');}
 }
 private async persist(next:State){await atomicWrite(join(this.root,'state.json'),JSON.stringify(next));this.state=next;}
 private async publishFile(room:Room,v:SharedRevision,bytes:Uint8Array,next:State){
  const path=this.path(room.id,v.revision);
  await atomicWrite(path,bytes);
  try{await this.persist(next);}catch(e){await rm(path,{force:true}).catch(()=>{});throw e;}
 }
 async create(raw:string,name:string,ownerName:string,bytes:Uint8Array){
  return this.serial(async()=>{
   this.checkCreator(raw);require(text(name)&&text(ownerName),400,'INVALID_NAME');
   require(this.state.rooms.length<L.rooms&&this.usage()+bytes.length<=L.totalBytes,507,'STORAGE_LIMIT');
   const {document}=await this.decode(bytes),id=randomUUID(),ownerToken=token(),owner:StoredMember={id:randomUUID(),name:ownerName.trim(),role:'owner',revoked:false,tokenHash:hash(ownerToken)};
   const v:SharedRevision={revision:1,parent:null,actorId:owner.id,actorName:owner.name,createdAt:new Date().toISOString(),sha256:hash(bytes),bytes:bytes.length,operationId:randomUUID(),summary:summarizeCollaboration(null,document)};
   const room:Room={id,name:name.trim(),documentId:document.id,members:[owner],history:[v]};
   await mkdir(join(this.root,id),{mode:0o700});
   try{await this.publishFile(room,v,bytes,{version:1,rooms:[...this.state.rooms,room]});}
   catch(e){await rm(join(this.root,id),{recursive:true,force:true}).catch(()=>{});throw e;}
   return {room:this.view(room,owner),token:ownerToken};
  });
 }
 async invite(id:string,raw:string,name:string,role:CollaborationRole){
  return this.serial(async()=>{
   const {room}=this.auth(id,raw,'owner');require(text(name)&&['editor','viewer'].includes(role),400,'INVALID_MEMBER');require(room.members.length<L.members,507,'MEMBER_LIMIT');
   const newToken=token(),member:StoredMember={id:randomUUID(),name:name.trim(),role,revoked:false,tokenHash:hash(newToken)},next=structuredClone(this.state);
   next.rooms.find(r=>r.id===id)!.members.push(member);await this.persist(next);return {member:publicMember(member),token:newToken};
  });
 }
 async revoke(id:string,raw:string,memberId:string){
  return this.serial(async()=>{
   const {room}=this.auth(id,raw,'owner');const member=room.members.find(m=>m.id===memberId);require(member,404,'MEMBER_NOT_FOUND');require(member.role!=='owner',403,'OWNER_REQUIRED');
   const next=structuredClone(this.state);next.rooms.find(r=>r.id===id)!.members.find(m=>m.id===memberId)!.revoked=true;await this.persist(next);return {ok:true};
  });
 }
 async commit(id:string,raw:string,base:number,operationId:string,bytes:Uint8Array){
  return this.serial(async()=>{
   const {room,member}=this.auth(id,raw,'editor');require(Number.isSafeInteger(base)&&base>=1&&uuid(operationId),400,'INVALID_OPERATION');
   const prior=room.history.find(v=>v.operationId===operationId);
   if(prior){require(prior.actorId===member.id&&prior.parent===base&&prior.sha256===hash(bytes),409,'OPERATION_ID_REUSED');return {room:this.view(room,member),acceptedRevision:prior.revision,replayed:true};}
   require(base===head(room),409,'REVISION_CONFLICT',{head:head(room)});
   const {document}=await this.decode(bytes);require(document.id===room.documentId,409,'DOCUMENT_ID_MISMATCH');
   const old=await this.decode(await this.read(id,raw,base));
   if(collaborationEqual(old.document,document))return {room:this.view(room,member),acceptedRevision:base,replayed:false};
   require(room.history.length<L.revisions&&this.usage()+bytes.length<=L.totalBytes,507,'STORAGE_LIMIT');
   const v:SharedRevision={revision:base+1,parent:base,actorId:member.id,actorName:member.name,createdAt:new Date().toISOString(),sha256:hash(bytes),bytes:bytes.length,operationId,summary:summarizeCollaboration(old.document,document)};
   const next=structuredClone(this.state),target=next.rooms.find(r=>r.id===id)!;target.history.push(v);
   await this.publishFile(target,v,bytes,next);return {room:this.view(target,member),acceptedRevision:v.revision,replayed:false};
  });
 }
}
