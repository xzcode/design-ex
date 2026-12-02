import {describe,it,expect} from 'vitest';
import {mkdtemp,rm,unlink,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {Editor} from '@design-ex/editor-core';
import {encodeDocument,decodeDocument} from '@design-ex/file-format';
import {mergeCollaboration,summarizeCollaboration,collaborationEqual,COLLAB_LIMITS} from '../../packages/document-model/src/collaboration';
import {CollaborationStore} from '../../apps/collaboration/src/store';
import {createCollaborationHttp} from '../../apps/collaboration/src/http';
function artwork(){
 const e=new Editor(),a=e.create('rectangle',{name:'Left',width:100,height:100,fill:'#ff0000'}),b=e.create('ellipse',{name:'Right',width:60,height:60,fill:'#00ff00'});
 return {e,a,b,base:e.document};
}
function changed(base:ReturnType<typeof artwork>['base'],id:string,fill:string){const e=new Editor(base);e.update(id,{fill});return e.document;}
describe('M13 shared revisions',()=>{
 it('merges independent ordinary leaf edits, rejects same-object and structural conflicts, and preserves input snapshots',()=>{
  const {e,a,b,base}=artwork(),local=changed(base,a,'#112233'),remote=changed(base,b,'#445566'),result=mergeCollaboration(base,local,remote);
  expect(result.ok).toBe(true);if(result.ok){expect(result.document.nodes[a].fill).toBe('#112233');expect(result.document.nodes[b].fill).toBe('#445566');expect(result.summary.updated).toBe(1);}
  expect(base.nodes[a].fill).toBe('#ff0000');expect(local.nodes[b].fill).toBe('#00ff00');expect(remote.nodes[a].fill).toBe('#ff0000');
  expect(mergeCollaboration(base,local,changed(base,a,'#ffffff'))).toEqual({ok:false,conflicts:[{path:'nodes.'+a,reason:'concurrent-change'}]});
  e.create('rectangle');expect(mergeCollaboration(base,local,e.document).ok).toBe(false);
  expect(mergeCollaboration(base,base,e.document)).toMatchObject({ok:true,document:e.document});
  expect(mergeCollaboration(base,local,local)).toMatchObject({ok:true,document:local});
  expect(collaborationEqual({b:2,a:1},{a:1,b:2})).toBe(true);expect(summarizeCollaboration(base,local)).toMatchObject({created:0,updated:1,deleted:0,nodeIds:[a]});
 });
 it('rejects concurrent edits in layout and component graphs and mismatched document identity',()=>{
  const {e,a,b}=artwork();
  e.select([a,b]);const frame=e.wrapAutoLayout('horizontal'),base=e.document;
  expect(base.nodes[frame].layout).toBeDefined();
  expect(mergeCollaboration(base,changed(base,a,'#111111'),changed(base,b,'#222222')).ok).toBe(false);
  expect(mergeCollaboration(base,base,new Editor().document).ok).toBe(false);
 });
 it('serves real authenticated HTTP, enforces CAS/roles and idempotency, persists and validates archives across restart',async()=>{
  const root=await mkdtemp(join(tmpdir(),'design-ex-collab-unit-')),creator=randomBytes(32).toString('hex');let store:CollaborationStore|undefined,server:ReturnType<typeof createCollaborationHttp>|undefined;
  let origin='';const boot=async()=>{store=new CollaborationStore(root,creator);await store.init();server=createCollaborationHttp(store);server.listen(0,'127.0.0.1');await once(server,'listening');origin='http://127.0.0.1:'+(server.address() as {port:number}).port;};
  const stop=async()=>{if(server){await new Promise<void>(r=>server!.close(()=>r()));server=undefined;}if(store){await store.close();store=undefined;}};
  const req=(method:string,path:string,token:string,body?:Uint8Array|string,headers:Record<string,string>={})=>fetch(origin+path,{method,headers:{Authorization:'Bearer '+token,...headers},body:typeof body==='string'?body:body?new Uint8Array(body):undefined});
  try{
   await boot();const {a,b,base}=artwork(),bytes=await encodeDocument(base,new Map()),headers={'Content-Type':'application/octet-stream','X-Design-Room-Name':'Shared%20art','X-Design-Member-Name':'Alice'};
   expect((await req('POST','/v1/rooms','0'.repeat(64),bytes,headers)).status).toBe(401);
   expect((await req('POST','/v1/rooms',creator,Uint8Array.of(1,2,3),headers)).status).toBe(422);
   const response=await req('POST','/v1/rooms',creator,bytes,headers);expect(response.status).toBe(201);const created=await response.json(),owner=created.token,path='/v1/rooms/'+created.room.id;
   expect(created.room.head).toBe(1);expect(created.room.member.role).toBe('owner');expect(JSON.stringify(created.room)).not.toContain(owner);
   const invite=async(name:string,role:string)=>{const r=await req('POST',path+'/members',owner,JSON.stringify({name,role}),{'Content-Type':'application/json'});expect(r.status).toBe(201);return r.json();};
   const editor=await invite('Bob','editor'),viewer=await invite('Carol','viewer');
   expect((await req('GET',path+'/members',viewer.token)).status).toBe(403);
   expect((await req('GET',path,viewer.token)).status).toBe(200);
   const commit=(key:string,rev:number,payload:Uint8Array,op=randomUUID())=>req('POST',path+'/revisions',key,payload,{'Content-Type':'application/octet-stream','X-Design-Base-Revision':String(rev),'X-Design-Operation':op});
   const left=changed(base,a,'#123456'),right=changed(base,b,'#abcdef'),leftBytes=await encodeDocument(left,new Map()),rightBytes=await encodeDocument(right,new Map());
   expect((await commit(viewer.token,1,leftBytes)).status).toBe(403);
   const foreign=await encodeDocument(new Editor().document,new Map());expect((await commit(editor.token,1,foreign)).status).toBe(409);
   const op=randomUUID(),[r1,r2]=await Promise.all([commit(owner,1,leftBytes,op),commit(editor.token,1,rightBytes)]);
   expect([r1.status,r2.status].sort()).toEqual([200,409]);
   const won=r1.status===200?left:right,lost=r1.status===200?right:left,winner=r1.status===200?owner:editor.token;
   const info=await (await req('GET',path,winner)).json();expect(info.head).toBe(2);expect(info.history[0].summary.updated).toBe(1);
   if(r1.status===200){const retry=await commit(owner,1,leftBytes,op);expect(await retry.json()).toMatchObject({acceptedRevision:2,replayed:true});expect((await commit(owner,1,rightBytes,op)).status).toBe(409);}
   const remote=await req('GET',path+'/revisions/2',viewer.token);expect((await decodeDocument(new Uint8Array(await remote.arrayBuffer()))).document).toEqual(won);
   const result=mergeCollaboration(base,lost,won);expect(result.ok).toBe(true);if(!result.ok)throw Error('merge failed');
   const merged=await encodeDocument(result.document,new Map());expect((await commit(editor.token,2,merged)).status).toBe(200);
   expect((await req('DELETE',path+'/members/'+editor.member.id,viewer.token)).status).toBe(403);
   expect((await req('DELETE',path+'/members/'+editor.member.id,owner)).status).toBe(200);
   expect((await req('GET',path,editor.token)).status).toBe(401);
   expect((await commit(editor.token,3,rightBytes)).status).toBe(401);
   const badOrigin=await fetch(origin+path,{headers:{Origin:'https://untrusted.example',Authorization:'Bearer '+owner}});expect(badOrigin.status).toBe(403);
   const preflight=await fetch(origin+path,{method:'OPTIONS',headers:{Origin:'http://127.0.0.1:1420','Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization'}});expect(preflight.status).toBe(204);expect(preflight.headers.get('access-control-allow-origin')).toBe('http://127.0.0.1:1420');
   await stop();const persisted=await readFile(join(root,'state.json'),'utf8');expect(persisted).not.toContain(owner);expect(persisted).not.toContain(editor.token);
   await boot();const reopened=await (await req('GET',path,owner)).json();expect(reopened.head).toBe(3);expect(reopened.history.map((v:any)=>v.revision)).toEqual([3,2,1]);expect((await req('GET',path,editor.token)).status).toBe(401);
   expect((await decodeDocument(new Uint8Array(await (await req('GET',path+'/revisions/3',owner)).arrayBuffer()))).document).toEqual(result.document);
   await stop();await unlink(join(root,created.room.id,'3.exdesign'));const invalid=new CollaborationStore(root,creator);await expect(invalid.init()).rejects.toThrow();
  }finally{await stop();await rm(root,{recursive:true,force:true});}
 },30000);
 it('uses archive preflight budgets without affecting ordinary EXDESIGN decoding',async()=>{
  const bytes=await encodeDocument(new Editor().document,new Map());
  await expect(decodeDocument(bytes,{...COLLAB_LIMITS,archiveBytes:bytes.length-1})).rejects.toThrow(/compressed byte budget/);
  await expect(decodeDocument(bytes,{...COLLAB_LIMITS,expandedBytes:1})).rejects.toThrow(/expanded byte budget/);
  expect((await decodeDocument(bytes)).document.schemaVersion).toBe(11);
 });
});
