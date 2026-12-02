import { CollaborationStore } from './store';
import { createCollaborationHttp } from './http';
const token=process.env.DESIGN_EX_COLLAB_CREATE_TOKEN??'';
const root=process.env.DESIGN_EX_COLLAB_DATA??'./collaboration-data';
const port=Number(process.env.DESIGN_EX_COLLAB_PORT??18473);
const host=process.env.DESIGN_EX_COLLAB_HOST??'127.0.0.1';
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid collaboration port');
if(!['127.0.0.1','::1'].includes(host))throw Error('M13 listens on loopback only; use an authenticated HTTPS reverse proxy for remote clients');
const store=new CollaborationStore(root,token);
await store.init();
const origins=process.env.DESIGN_EX_COLLAB_ORIGINS?.split(',').map(v=>v.trim()).filter(Boolean);
const server=createCollaborationHttp(store,origins?.length?origins:undefined);
let stopping=false;
async function stop(){if(stopping)return;stopping=true;await new Promise<void>(resolve=>server.close(()=>resolve()));await store.close();}
server.on('error',async()=>{await stop();process.exitCode=1;});
process.on('SIGINT',()=>void stop());process.on('SIGTERM',()=>void stop());
server.listen(port,host,()=>console.log('Design EX collaboration listening on '+host+':'+port));
