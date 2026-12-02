import {spawn,type ChildProcess} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
export const collaborationURL='http://127.0.0.1:18473';
export async function startCollaborationServer(){
 const root=await mkdtemp(join(tmpdir(),'design-ex-collab-browser-')),key=randomBytes(32).toString('hex');
 const child=spawn(process.execPath,[resolve('apps/collaboration/dist/server.mjs')],{env:{...process.env,DESIGN_EX_COLLAB_CREATE_TOKEN:key,DESIGN_EX_COLLAB_DATA:root,DESIGN_EX_COLLAB_HOST:'127.0.0.1',DESIGN_EX_COLLAB_PORT:'18473',DESIGN_EX_COLLAB_ORIGINS:''},stdio:['ignore','pipe','pipe']});
 let output='';child.stdout?.on('data',b=>output+=String(b));child.stderr?.on('data',b=>output+=String(b));
 const close=async()=>{if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');const exited=once(child,'exit');const timer=setTimeout(()=>child.kill('SIGKILL'),5000);await exited;clearTimeout(timer);}await rm(root,{recursive:true,force:true});};
 try{
  for(let i=0;i<100;i++){if(child.exitCode!==null)throw Error('Collaboration server exited: '+output);
   if(output.includes('listening on')){const response=await fetch(collaborationURL+'/health');if(response.ok)return {key,root,close};}
   await new Promise(r=>setTimeout(r,100));}
  throw Error('Collaboration service did not start: '+output);
 }catch(e){await close();throw e;}
}
