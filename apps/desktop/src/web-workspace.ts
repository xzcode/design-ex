import { decodeDocument, encodeDocument, FILE_LIMITS, sha256 } from '@design-ex/file-format';
import type { DesignDocument, AssetStore } from '@design-ex/document-model';

export type EntryKind='project'|'draft';
export interface WorkspaceEntry {
 id:string;kind:EntryKind;name:string;documentId:string;revision:number;updatedAt:number;size:number;sha256:string;
}
export interface ProjectReference {id:string;revision:number}
export interface WorkspaceSnapshot {document:DesignDocument;assets:AssetStore}
const DB_NAME='design-ex-web-workspace',META='entries',CONTENT='archives';
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function assert(ok:unknown,message:string):asserts ok {if(!ok)throw Error(message);}
function validateEntry(value:unknown):asserts value is WorkspaceEntry {
 const e=value as WorkspaceEntry;
 assert(!!e&&idPattern.test(e.id)&&['project','draft'].includes(e.kind)&&typeof e.name==='string'&&e.name.length<=1024&&typeof e.documentId==='string'&&Number.isSafeInteger(e.revision)&&e.revision>0&&Number.isSafeInteger(e.updatedAt)&&e.updatedAt>0&&Number.isSafeInteger(e.size)&&e.size>0&&e.size<=FILE_LIMITS.archiveBytes&&/^[a-f0-9]{64}$/.test(e.sha256),'Invalid local workspace metadata');
}
export class WorkspaceConflict extends Error {constructor(){super('LOCAL_PROJECT_CONFLICT');}}
/** Metadata and archives are stored separately, but committed atomically.
 * A compare-and-swap occurs inside the IndexedDB read/write transaction. */
export class WebWorkspace {
 private db?:Promise<IDBDatabase>;
 constructor(private readonly databaseName=DB_NAME){}
 private database():Promise<IDBDatabase>{
  if(this.db)return this.db;
  let promise:Promise<IDBDatabase>;
  promise=new Promise((resolve,reject)=>{
   const request=indexedDB.open(this.databaseName,1);let settled=false;
   const fail=(e:unknown)=>{if(!settled){settled=true;reject(e);}};
   request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains(META))db.createObjectStore(META,{keyPath:'id'});if(!db.objectStoreNames.contains(CONTENT))db.createObjectStore(CONTENT);};
   request.onerror=()=>fail(request.error??Error('Unable to open workspace storage'));
   request.onblocked=()=>fail(Error('Workspace storage is blocked by another tab'));
   request.onsuccess=()=>{const db=request.result;if(settled){db.close();return;}settled=true;db.onversionchange=()=>{db.close();if(this.db===promise)this.db=undefined;};resolve(db);};
  });
  this.db=promise;void promise.catch(()=>{if(this.db===promise)this.db=undefined;});return promise;
 }
 async close(){const pending=this.db;this.db=undefined;if(pending)await pending.then(db=>db.close(),()=>{});}
 async list():Promise<WorkspaceEntry[]>{
  const db=await this.database();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction(META,'readonly'),request=tx.objectStore(META).getAll();let entries:WorkspaceEntry[]=[];
   request.onsuccess=()=>{try{entries=request.result.map(e=>{validateEntry(e);return e;}).sort((a,b)=>b.updatedAt-a.updatedAt||a.id.localeCompare(b.id));}catch(e){reject(e);tx.abort();}};
   tx.oncomplete=()=>resolve(entries);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??Error('Workspace read aborted'));
  });
 }
 async read(reference:ProjectReference,kind?:EntryKind):Promise<{entry:WorkspaceEntry;bytes:Uint8Array;snapshot:WorkspaceSnapshot}>{
  assert(idPattern.test(reference.id)&&Number.isSafeInteger(reference.revision)&&reference.revision>0,'Invalid workspace reference');
  const db=await this.database();
  const record=await new Promise<{entry:WorkspaceEntry;bytes:Uint8Array}>((resolve,reject)=>{
   const tx=db.transaction([META,CONTENT],'readonly'),m=tx.objectStore(META).get(reference.id),b=tx.objectStore(CONTENT).get(reference.id);
   tx.oncomplete=()=>{try{
    const entry=m.result;validateEntry(entry);if(entry.revision!==reference.revision||kind&&entry.kind!==kind)throw new WorkspaceConflict();
    assert(b.result instanceof Uint8Array&&b.result.length===entry.size,'Missing or damaged local archive');resolve({entry,bytes:b.result});
   }catch(e){reject(e);}};
   tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??Error('Workspace read aborted'));
  });
  assert(await sha256(record.bytes)===record.entry.sha256,'Local archive checksum mismatch');
  const snapshot=await decodeDocument(record.bytes);
  assert(snapshot.document.id===record.entry.documentId&&snapshot.document.name===record.entry.name,'Local archive identity mismatch');
  return {...record,snapshot};
 }
 private async commit(entry:WorkspaceEntry,bytes:Uint8Array,expected:number|null){
  validateEntry(entry);const db=await this.database();
  return new Promise<void>((resolve,reject)=>{
   const tx=db.transaction([META,CONTENT],'readwrite'),meta=tx.objectStore(META),archive=tx.objectStore(CONTENT);let failure:unknown;
   const req=meta.get(entry.id);
   req.onsuccess=()=>{try{
    const previous=req.result;
    if(expected===null){if(previous!==undefined)throw new WorkspaceConflict();}
    else {if(!previous)throw new WorkspaceConflict();validateEntry(previous);if(previous.revision!==expected||previous.kind!==entry.kind||previous.documentId!==entry.documentId)throw new WorkspaceConflict();}
    meta.put(entry);archive.put(bytes,entry.id);
   }catch(e){failure=e;tx.abort();}};
   tx.oncomplete=()=>resolve();tx.onerror=()=>{failure??=tx.error;};tx.onabort=()=>reject(failure??tx.error??Error('Workspace write aborted'));
  });
 }
 /** Only called with a validated editor snapshot. No caller-supplied archive
  * is trusted as a project: imports go through decodeDocument first. */
 async save(snapshot:WorkspaceSnapshot,kind:EntryKind,reference:ProjectReference|null):Promise<WorkspaceEntry>{
  const bytes=await encodeDocument(snapshot.document,snapshot.assets);
  return this.saveEncoded(snapshot.document,bytes,kind,reference);
 }
 async saveEncoded(document:DesignDocument,bytes:Uint8Array,kind:EntryKind,reference:ProjectReference|null):Promise<WorkspaceEntry>{
  assert(bytes.length>0&&bytes.length<=FILE_LIMITS.archiveBytes,'Workspace archive exceeds byte budget');
  const entry:WorkspaceEntry={id:reference?.id??crypto.randomUUID(),kind,name:document.name,documentId:document.id,revision:(reference?.revision??0)+1,updatedAt:Date.now(),size:bytes.length,sha256:await sha256(bytes)};
  await this.commit(entry,bytes,reference?.revision??null);return entry;
 }
 async remove(reference:ProjectReference,kind:EntryKind):Promise<void>{
  assert(idPattern.test(reference.id)&&Number.isSafeInteger(reference.revision)&&reference.revision>0,'Invalid workspace reference');
  const db=await this.database();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction([META,CONTENT],'readwrite'),meta=tx.objectStore(META),archive=tx.objectStore(CONTENT);let failure:unknown;
   const req=meta.get(reference.id);
   req.onsuccess=()=>{try{
    const previous=req.result;if(!previous)throw new WorkspaceConflict();validateEntry(previous);
    if(previous.revision!==reference.revision||previous.kind!==kind)throw new WorkspaceConflict();
    meta.delete(reference.id);archive.delete(reference.id);
   }catch(e){failure=e;tx.abort();}};
   tx.oncomplete=()=>resolve();tx.onerror=()=>{failure??=tx.error;};tx.onabort=()=>reject(failure??tx.error??Error('Workspace delete aborted'));
  });
 }
}
export const webWorkspace=new WebWorkspace();
