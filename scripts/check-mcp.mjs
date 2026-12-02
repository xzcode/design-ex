import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { exampleAutomation } from '../packages/document-model/src/automation.ts';
const rpc=(id,method,params={})=>({jsonrpc:'2.0',id,method,params});
const p=exampleAutomation(),plugin={version:1,id:'cards',name:'Cards',description:'Cards',permissions:['document.create'],actions:[p]};
const requests=[
 rpc(0,'tools/list'),
 rpc(1,'initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'design-ex-check',version:'1'}}),
 {jsonrpc:'2.0',method:'notifications/initialized'},
 rpc(2,'tools/list'),
 rpc(3,'tools/call',{name:'design_ex_prepare_plan',arguments:{plan:p}}),
 rpc(4,'tools/call',{name:'design_ex_prepare_plugin',arguments:{plugin}}),
 rpc(5,'tools/call',{name:'design_ex_prepare_plugin',arguments:{plugin:{...plugin,permissions:[]}}}),
 rpc(6,'tools/call',{name:'design_ex_prepare_plan',arguments:{plan:{version:1,name:'bad',commands:[{op:'exec',command:'whoami'}]}}}),
 rpc(7,'tools/call',{name:'design_ex_example',arguments:{}}),
 rpc(8,'missing'),
];
const input=requests.map(x=>JSON.stringify(x)).join('\n')+'\n'+('x'.repeat(290*1024))+'\n{bad json}\n'+JSON.stringify(rpc(9,'ping'))+'\n';
const run=spawnSync(process.execPath,['scripts/design-ex-mcp.mjs'],{input,encoding:'utf8',timeout:15000,maxBuffer:2*1024*1024});
assert.equal(run.status,0,run.stderr);const replies=run.stdout.trim().split('\n').map(line=>JSON.parse(line));
const byId=id=>replies.find(r=>r.id===id);
assert.equal(byId(0).error.code,-32002);assert.equal(byId(1).result.protocolVersion,'2025-11-25');
assert.equal(byId(2).result.tools.length,3);assert.deepEqual(JSON.parse(byId(3).result.content[0].text),p);assert.deepEqual(JSON.parse(byId(4).result.content[0].text),plugin);
assert.equal(byId(5).result.isError,true);assert.equal(byId(6).result.isError,true);assert.deepEqual(JSON.parse(byId(7).result.content[0].text),p);assert.equal(byId(8).error.code,-32601);
assert.ok(replies.some(r=>r.error?.message==='Request exceeds byte budget'));assert.ok(replies.some(r=>r.error?.code===-32700));assert.deepEqual(byId(9).result,{});
console.log('MCP stdio: lifecycle, schemas, plan/plugin handoff, denied operations, bounded input and recovery passed');
