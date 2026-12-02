/** Versioned, bounded, data-only automation protocol. No executable scripts. */
export const AUTOMATION_VERSION=1, MAX_AUTOMATION_COMMANDS=128, MAX_AUTOMATION_BYTES=256*1024;
export type Permission='document.create'|'document.update'|'document.delete';
export const permissions:Permission[]=['document.create','document.update','document.delete'];
export type Ref=string;
export type AutomationKind='frame'|'group'|'rectangle'|'ellipse'|'text'|'path';
export interface AutomationProps {name?:string;x?:number;y?:number;width?:number;height?:number;fill?:string;stroke?:string;strokeWidth?:number;cornerRadius?:number;opacity?:number;text?:string;fontSize?:number;clip?:boolean;pathData?:string}
export type AutomationCommand=
 |{op:'create';kind:AutomationKind;as:string;parent?:Ref;props:AutomationProps}
 |{op:'update';target:Ref;props:AutomationProps}
 |{op:'delete';target:Ref}
 |{op:'renameDocument';name:string};
export interface AutomationPlan {version:1;name:string;commands:AutomationCommand[]}
export interface AutomationPlugin {version:1;id:string;name:string;description:string;permissions:Permission[];actions:AutomationPlan[]}
const obj=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
function assert(ok:unknown,message:string):asserts ok{if(!ok)throw Error(message);}
function keys(v:unknown,required:string[],optional:string[]=[]):v is Record<string,unknown>{return obj(v)&&required.every(k=>Object.hasOwn(v,k))&&Object.keys(v).every(k=>required.includes(k)||optional.includes(k));}
const identifier=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
const ref=(v:unknown):v is Ref=>typeof v==='string'&&/^(@page|@selection|\$[a-zA-Z][a-zA-Z0-9_-]{0,63}|[a-zA-Z0-9_-]{1,128})$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
const finite=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const text=(v:unknown,max:number,empty=false)=>typeof v==='string'&&v.length<=max&&(empty||v.trim().length>0)&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v);
const color=(v:unknown)=>typeof v==='string'&&(v==='transparent'||/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v));
const propKeys=['name','x','y','width','height','fill','stroke','strokeWidth','cornerRadius','opacity','text','fontSize','clip','pathData'];
function validateProps(v:unknown){
 assert(keys(v,[],propKeys),'Unknown or invalid automation property');
 for(const [k,val] of Object.entries(v)){
  const valid=k==='name'?text(val,256):k==='text'?text(val,8192,true):k==='pathData'?text(val,8192):k==='fill'||k==='stroke'?color(val):k==='clip'?typeof val==='boolean':k==='opacity'?finite(val,0,1):k==='x'||k==='y'?finite(val,-1000000,1000000):k==='width'||k==='height'?finite(val,1,16384):k==='fontSize'?finite(val,1,512):finite(val,0,4096);
  assert(valid,'Invalid automation property: '+k);
 }
}
export function validateAutomationPlan(input:unknown):asserts input is AutomationPlan{
 assert(keys(input,['version','name','commands'])&&input.version===1&&text(input.name,128),'Invalid automation plan');
 assert(Array.isArray(input.commands)&&input.commands.length>=1&&input.commands.length<=MAX_AUTOMATION_COMMANDS,'Automation command budget exceeded');
 const aliases=new Set<string>();
 function checkRef(v:unknown){assert(ref(v),'Invalid object reference');if(v.startsWith('$'))assert(aliases.has(v.slice(1)),'Unknown or forward alias: '+v);}
 for(const c of input.commands){
  assert(obj(c),'Invalid command');
  if(c.op==='create'){
   assert(keys(c,['op','kind','as','props'],['parent'])&&typeof c.kind==='string'&&['frame','group','rectangle','ellipse','text','path'].includes(c.kind)&&identifier(c.as)&&!aliases.has(c.as),'Invalid create command');
   if(c.parent!==undefined)checkRef(c.parent);
   validateProps(c.props);aliases.add(c.as);
  }else if(c.op==='update'){
   assert(keys(c,['op','target','props']),'Invalid update command');checkRef(c.target);validateProps(c.props);
  }else if(c.op==='delete'){
   assert(keys(c,['op','target']),'Invalid delete command');checkRef(c.target);
  }else if(c.op==='renameDocument')assert(keys(c,['op','name'])&&text(c.name,128),'Invalid rename command');
  else throw Error('Unsupported automation operation');
 }
 assert(new TextEncoder().encode(JSON.stringify(input)).byteLength<=MAX_AUTOMATION_BYTES,'Automation plan exceeds byte budget');
}
export function requiredPermissions(plan:AutomationPlan):Permission[]{
 const needed=new Set<Permission>();
 for(const c of plan.commands)needed.add(c.op==='create'?'document.create':c.op==='delete'?'document.delete':'document.update');
 return permissions.filter(p=>needed.has(p));
}
export function validateAutomationPlugin(input:unknown):asserts input is AutomationPlugin{
 assert(keys(input,['version','id','name','description','permissions','actions'])&&input.version===1&&identifier(input.id)&&text(input.name,128)&&text(input.description,1024,true),'Invalid plugin manifest');
 assert(Array.isArray(input.permissions)&&input.permissions.every(p=>permissions.includes(p))&&new Set(input.permissions).size===input.permissions.length,'Invalid plugin permissions');
 assert(Array.isArray(input.actions)&&input.actions.length>=1&&input.actions.length<=16,'Invalid plugin action count');
 const names=new Set<string>(),allowed=input.permissions as Permission[];
 for(const plan of input.actions){validateAutomationPlan(plan);assert(!names.has(plan.name),'Duplicate plugin action');names.add(plan.name);assert(requiredPermissions(plan).every(p=>allowed.includes(p)),'Plugin action exceeds declared permissions');}
 assert(new TextEncoder().encode(JSON.stringify(input)).byteLength<=MAX_AUTOMATION_BYTES,'Plugin exceeds byte budget');
}
export function parseAutomationJSON(value:string):AutomationPlan|AutomationPlugin{
 assert(typeof value==='string'&&new TextEncoder().encode(value).byteLength<=MAX_AUTOMATION_BYTES,'Automation JSON exceeds byte budget');
 const data:unknown=JSON.parse(value);
 if(obj(data)&&Object.hasOwn(data,'actions')){validateAutomationPlugin(data);return data;}
 validateAutomationPlan(data);return data;
}
export function exampleAutomation():AutomationPlan{return {version:1,name:'Dashboard card',commands:[
 {op:'create',kind:'frame',as:'card',props:{name:'Dashboard',x:80,y:80,width:320,height:176,fill:'#17243a',clip:true}},
 {op:'create',kind:'text',as:'title',parent:'$card',props:{name:'Title',x:20,y:20,width:280,height:38,text:'Design EX',fontSize:28,fill:'#f8fafc'}},
 {op:'create',kind:'rectangle',as:'track',parent:'$card',props:{name:'Progress track',x:20,y:102,width:280,height:20,cornerRadius:10,fill:'#334155'}},
 {op:'create',kind:'rectangle',as:'value',parent:'$card',props:{name:'Progress',x:20,y:102,width:196,height:20,cornerRadius:10,fill:'#38bdf8'}},
 {op:'create',kind:'text',as:'label',parent:'$card',props:{name:'Label',x:20,y:132,width:280,height:30,text:'70% complete',fontSize:16,fill:'#cbd5e1'}}
]};}
