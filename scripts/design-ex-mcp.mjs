// Local, stdio-only MCP server. No file reads/writes or shell/network tools.
// Import the exact same portable plan validator used by the desktop workbench.
import { validateAutomationPlan, validateAutomationPlugin, exampleAutomation, MAX_AUTOMATION_BYTES } from '../packages/document-model/src/automation.ts';
const versions=['2025-11-25','2025-06-18','2025-03-26','2024-11-05'];
const tools=[
 {name:'design_ex_prepare_plan',description:'Validate a declarative Design EX command plan and return import-ready JSON. Import into Design EX > File > Automation to review and apply. Does not alter any file or live editor.',inputSchema:{type:'object',required:['plan'],additionalProperties:false,properties:{plan:{type:'object',description:'Version 1 plan: {version:1,name,commands:[{op:"create",kind:"frame|group|rectangle|ellipse|text|path",as:"alias",parent:"@page|$alias|nodeId",props:{name,x,y,width,height,fill,stroke,strokeWidth,cornerRadius,opacity,text,fontSize,clip,pathData}}, {op:"update",target:"@selection|$alias|nodeId",props:{...}}, {op:"delete",target:"..."}, {op:"renameDocument",name:"..."}]}. IDs are current-page only. Max 128 commands. No executable code.',additionalProperties:true}}},annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false}},
 {name:'design_ex_prepare_plugin',description:'Validate a data-only plugin manifest with explicit permissions and named plans. Returns import-ready JSON for installation into the local workbench; does not install or execute it.',inputSchema:{type:'object',required:['plugin'],additionalProperties:false,properties:{plugin:{type:'object',description:'{version:1,id,name,description,permissions:["document.create","document.update","document.delete"],actions:[plan,...]}',additionalProperties:true}}},annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false}},
 {name:'design_ex_example',description:'Return a working sample Design EX automation plan and the supported reference syntax.',inputSchema:{type:'object',additionalProperties:false,properties:{}},annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false}}
];
const refSchema={type:'string',maxLength:128,pattern:'^(@page|@selection|[$][A-Za-z][A-Za-z0-9_-]{0,63}|[A-Za-z0-9_-]{1,128})$'};
const str=(maxLength)=>({type:'string',minLength:1,maxLength});
const number=(minimum,maximum)=>({type:'number',minimum,maximum});
const properties={name:str(256),x:number(-1000000,1000000),y:number(-1000000,1000000),width:number(1,16384),height:number(1,16384),fill:{type:'string',pattern:'^(transparent|#(?:[0-9A-Fa-f]{3,4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8}))$'},stroke:{type:'string',pattern:'^(transparent|#(?:[0-9A-Fa-f]{3,4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8}))$'},strokeWidth:number(0,4096),cornerRadius:number(0,4096),opacity:number(0,1),text:{type:'string',maxLength:8192},fontSize:number(1,512),clip:{type:'boolean'},pathData:str(8192)};
const props={type:'object',additionalProperties:false,properties};
const command=(op,required,fields)=>({type:'object',required:['op',...required],additionalProperties:false,properties:{op:{const:op},...fields}});
const planSchema={type:'object',required:['version','name','commands'],additionalProperties:false,properties:{version:{const:1},name:str(128),commands:{type:'array',minItems:1,maxItems:128,items:{oneOf:[
 command('create',['kind','as','props'],{kind:{enum:['frame','group','rectangle','ellipse','text','path']},as:{type:'string',pattern:'^[A-Za-z][A-Za-z0-9_-]{0,63}$'},parent:refSchema,props}),
 command('update',['target','props'],{target:refSchema,props}),command('delete',['target'],{target:refSchema}),command('renameDocument',['name'],{name:str(128)})
]}}}};
tools[0].inputSchema.properties.plan=planSchema;
tools[1].inputSchema.properties.plugin={type:'object',required:['version','id','name','description','permissions','actions'],additionalProperties:false,properties:{version:{const:1},id:{type:'string',pattern:'^[A-Za-z][A-Za-z0-9_-]{0,63}$'},name:str(128),description:{type:'string',maxLength:1024},permissions:{type:'array',uniqueItems:true,maxItems:3,items:{enum:['document.create','document.update','document.delete']}},actions:{type:'array',minItems:1,maxItems:16,items:planSchema}}};
let phase='new';
const result=(id,value)=>({jsonrpc:'2.0',id,result:value});
const error=(id,code,message)=>({jsonrpc:'2.0',id,error:{code,message}});
function toolText(value,isError=false){return {content:[{type:'text',text:typeof value==='string'?value:JSON.stringify(value,null,2)}],...(isError?{isError:true}:{})};}
function handle(message){
 if(!message||typeof message!=='object'||Array.isArray(message)||message.jsonrpc!=='2.0'||typeof message.method!=='string')return error(null,-32600,'Invalid Request');
 const hasId=Object.hasOwn(message,'id'),id=message.id,params=message.params??{};
 if(!hasId){if(message.method==='notifications/initialized'&&phase==='negotiated')phase='ready';return null;}
 if(typeof id!=='string'&&!Number.isSafeInteger(id))return error(null,-32600,'Invalid request ID');
 if(message.method==='initialize'){if(phase!=='new')return error(id,-32600,'Already initialized');if(typeof params.protocolVersion!=='string')return error(id,-32602,'Missing protocol version');phase='negotiated';return result(id,{protocolVersion:versions.includes(params.protocolVersion)?params.protocolVersion:versions[0],capabilities:{tools:{listChanged:false}},serverInfo:{name:'design-ex-automation',version:'0.13.0-alpha.1'},instructions:'This server produces data-only plans. The desktop must preview and authorize every execution.'});}
 if(message.method==='ping')return result(id,{});
 if(phase!=='ready')return error(id,-32002,'Server not initialized');
 if(message.method==='tools/list')return result(id,{tools});
 if(message.method==='tools/call'){
  if(!tools.some(t=>t.name===params.name))return error(id,-32602,'Unknown tool');
  try{
   const args=params.arguments??{};
   if(!args||typeof args!=='object'||Array.isArray(args))throw Error('Invalid arguments');
   if(params.name==='design_ex_example'){if(Object.keys(args).length)throw Error('Unexpected arguments');return result(id,toolText(exampleAutomation()));}
   if(params.name==='design_ex_prepare_plan'){if(Object.keys(args).length!==1)throw Error('Expected plan');validateAutomationPlan(args.plan);return result(id,toolText(args.plan));}
   if(Object.keys(args).length!==1)throw Error('Expected plugin');validateAutomationPlugin(args.plugin);return result(id,toolText(args.plugin));
  }catch(e){return result(id,toolText(e instanceof Error?e.message:String(e),true));}
 }
 return error(id,-32601,'Method not found');
}
// Bound input before parsing. Process newline-delimited UTF-8; ignore
// oversized records through their next newline, then recover.
let buffer=Buffer.alloc(0),dropping=false;
process.stdin.on('data',chunk=>{
 let start=0;
 while(start<chunk.length){
  const end=chunk.indexOf(10,start),part=chunk.subarray(start,end<0?chunk.length:end);
  if(!dropping){
   if(buffer.length+part.length>MAX_AUTOMATION_BYTES+16384){dropping=true;buffer=Buffer.alloc(0);process.stdout.write(JSON.stringify(error(null,-32600,'Request exceeds byte budget'))+'\n');}
   else buffer=Buffer.concat([buffer,part]);
  }
  if(end<0)break;
  if(!dropping&&buffer.length){let response;try{response=handle(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buffer)));}catch{response=error(null,-32700,'Parse error');}if(response)process.stdout.write(JSON.stringify(response)+'\n');}
  buffer=Buffer.alloc(0);dropping=false;start=end+1;
 }
});
