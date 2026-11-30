import type { DesignDocument, SceneNode } from './types';
import { supportsFlexibleSizing } from './layout';
import { validColor, validateCharacterStyle, validateParagraphFormat, type CharacterStyle, type ParagraphFormat } from './styles';
export interface ComponentDefinition {variantSet?:string;variantName?:string}
export const overrideGroups=['name','size','transform','fill','stroke','opacity','blend','content','typography','shape','visibility','layout','placement','asset'] as const;
export type OverrideGroup=typeof overrideGroups[number];
export interface ComponentLink {sourceId:string;overrides:OverrideGroup[]}
export const bindingFields=['fill','stroke','opacity','strokeWidth','cornerRadius','textStyle'] as const;
export type BindingField=typeof bindingFields[number];
export type StyleBindings=Partial<Record<BindingField,string>>;
export type DesignVariable={id:string;name:string;kind:'color';value:string}|{id:string;name:string;kind:'number';value:number};
export interface SharedTextStyle {id:string;name:string;fontFamily:string;fontSize:number;characterStyle?:CharacterStyle;paragraphFormat?:ParagraphFormat}
export interface DesignSystem {variables:Record<string,DesignVariable>;textStyles:Record<string,SharedTextStyle>}
export const emptyDesignSystem=():DesignSystem=>({variables:{},textStyles:{}});
type Nodes=Record<string,SceneNode>;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const safeId=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const named=(v:unknown,max=256):v is string=>typeof v==='string'&&!!v.trim()&&v.length<=max;
const allowed=(o:Record<string,unknown>,keys:readonly string[])=>Object.keys(o).every(k=>keys.includes(k));
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const own=(o:object,k:string)=>Object.hasOwn(o,k);
const finite=(n:unknown,min:number,max:number)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
function require(ok:unknown,message:string):asserts ok{if(!ok)throw Error(message);}
export function validateComponentMetadata(n:SceneNode){
 if(n.component!==undefined){
  const c=n.component;require(n.type==='frame'&&record(c)&&allowed(c,['variantSet','variantName']),'Invalid main component');
  require((c.variantSet===undefined&&c.variantName===undefined)||(named(c.variantSet)&&named(c.variantName)),'Variant set and name must both be present');
 }
 if(n.instanceOf!==undefined)require(n.type==='frame'&&safeId(n.instanceOf)&&!n.component&&n.componentLink?.sourceId===n.instanceOf,'Invalid component instance');
 if(n.componentLink!==undefined){const c=n.componentLink;require(n.type!=='page'&&!n.component&&record(c)&&allowed(c,['sourceId','overrides'])&&safeId(c.sourceId)&&Array.isArray(c.overrides)&&new Set(c.overrides).size===c.overrides.length&&c.overrides.every(g=>overrideGroups.includes(g)),'Invalid component link');}
 if(n.bindings!==undefined)require(n.type!=='page'&&record(n.bindings)&&allowed(n.bindings,bindingFields)&&Object.values(n.bindings).every(safeId),'Invalid style bindings');
}
export function validateLibrary(value:unknown):asserts value is DesignSystem{
 require(record(value)&&allowed(value,['variables','textStyles'])&&record(value.variables)&&record(value.textStyles),'Invalid design system');
 require(Object.keys(value.variables).length<=10000&&Object.keys(value.textStyles).length<=10000,'Design system exceeds resource budget');
 for(const [id,v] of Object.entries(value.variables)){
  require(safeId(id)&&record(v)&&allowed(v,['id','name','kind','value'])&&v.id===id&&named(v.name),'Invalid design variable');
  require(v.kind==='color'?validColor(v.value):v.kind==='number'&&finite(v.value,0,1e6),'Invalid variable value');
 }
 for(const [id,v] of Object.entries(value.textStyles)){
  require(safeId(id)&&record(v)&&allowed(v,['id','name','fontFamily','fontSize','characterStyle','paragraphFormat'])&&v.id===id&&named(v.name)&&named(v.fontFamily)&&finite(v.fontSize,.1,10000),'Invalid shared text style');
  if(v.characterStyle!==undefined){validateCharacterStyle(v.characterStyle);require(v.characterStyle.color===undefined,'Shared typography styles do not own fill color');}
  if(v.paragraphFormat!==undefined)validateParagraphFormat(v.paragraphFormat);
 }
}
export function subtree(nodes:Nodes,id:string):string[]{
 const result:string[]=[],seen=new Set<string>(),stack:[string,number][]=[[id,0]];
 while(stack.length){const [key,depth]=stack.pop()!;if(depth>128||seen.has(key)||!nodes[key])throw Error('Invalid component subtree');seen.add(key);result.push(key);for(const c of [...nodes[key].children].reverse())stack.push([c,depth+1]);}
 return result;
}
export function instanceRoot(nodes:Nodes,id:string):SceneNode|undefined{
 let n=nodes[id];for(let i=0;n&&i<=128;i++){if(n.instanceOf)return n;if(!n.parentId)break;n=nodes[n.parentId];}return undefined;
}
export function componentRoot(nodes:Nodes,id:string):SceneNode|undefined{
 let n=nodes[id];for(let i=0;n&&i<=128;i++){if(n.component)return n;if(!n.parentId)break;n=nodes[n.parentId];}return undefined;
}
export function hasDesignSystem(doc:DesignDocument):boolean{return !!doc.designSystem||Object.values(doc.nodes).some(n=>n.component||n.componentLink||n.instanceOf||n.bindings);}
export function detachMetadata(n:SceneNode,keepBindings=false):SceneNode{
 const copy={...n};delete copy.component;delete copy.instanceOf;delete copy.componentLink;if(!keepBindings)delete copy.bindings;return copy;
}
export function bindingPatch(n:SceneNode,field:BindingField,id:string,library:DesignSystem):Partial<SceneNode>{
 if(field==='textStyle'){
  require(n.type==='text','Text styles require a text layer');const style=library.textStyles[id];require(own(library.textStyles,id)&&style,'Missing shared text style');
  return {fontFamily:style.fontFamily,fontSize:style.fontSize,characterStyle:style.characterStyle,paragraphFormat:style.paragraphFormat};
 }
 const v=library.variables[id];require(own(library.variables,id)&&v,'Missing design variable');
 if(field==='fill'||field==='stroke'){
  require(['frame','rectangle','ellipse','path','text'].includes(n.type)&&v.kind==='color','Color variable requires a paintable layer');
  if(field==='fill')return {fill:v.value,fillGradient:undefined,...(n.type==='text'&&n.characterStyle?.color!==undefined?{characterStyle:{...n.characterStyle,color:undefined}}:{})};
  return {stroke:v.value};
 }
 require(v.kind==='number','Numeric binding requires a number variable');
 if(field==='opacity')require(finite(v.value,0,1),'Opacity variable must be between 0 and 1');
 if(field==='strokeWidth')require(finite(v.value,0,10000)&&['frame','rectangle','ellipse','path','text'].includes(n.type),'Invalid stroke-width binding');
 if(field==='cornerRadius')require(['frame','rectangle'].includes(n.type),'Corner radius requires a rectangle or frame');
 return {[field]:v.value};
}
/** Resolve library values into editable, renderable nodes; the library owns bound fields. */
export function resolveDesignBindings(doc:DesignDocument):DesignDocument{
 if(!doc.designSystem&&!Object.values(doc.nodes).some(n=>n.bindings))return doc;
 const lib=doc.designSystem??emptyDesignSystem();validateLibrary(lib);
 let nodes=doc.nodes;
 for(const n of Object.values(doc.nodes)){if(!n.bindings)continue;let result=n;
  // Apply typography before paint: a bound fill has final precedence.
  for(const key of ['textStyle','fill','stroke','opacity','strokeWidth','cornerRadius'] as BindingField[]){
   const id=n.bindings[key];if(id){const patch=bindingPatch(result,key,id,lib);if(Object.entries(patch).some(([k,v])=>!equal(result[k as keyof SceneNode],v)))result={...result,...structuredClone(patch)};}
  }
  if(result!==n){if(nodes===doc.nodes)nodes={...nodes};nodes[n.id]=result;}
 }
 return nodes===doc.nodes?doc:{...doc,nodes};
}
export function validateDesignSystem(doc:DesignDocument){
 if(doc.designSystem!==undefined)validateLibrary(doc.designSystem);
 const nodes=doc.nodes,masters=Object.values(nodes).filter(n=>n.component),roots=Object.values(nodes).filter(n=>n.instanceOf),variants=new Set<string>(),owned=new Set<string>();
 for(const n of masters){
  if(n.component?.variantSet){const key=JSON.stringify([n.component.variantSet,n.component.variantName]);require(!variants.has(key),'Duplicate component variant');variants.add(key);}
  for(const id of subtree(nodes,n.id).slice(1))require(!nodes[id].component&&!nodes[id].componentLink&&!nodes[id].instanceOf,'Nested components or instances in a master are unsupported');
 }
 for(const root of roots){
  const source=nodes[root.instanceOf!];require(source?.component,'Missing main component');
  const walk=(a:SceneNode,b:SceneNode,depth:number)=>{
   require(depth<=128&&!owned.has(a.id)&&a.type===b.type&&a.componentLink?.sourceId===b.id&&!a.component,'Invalid instance topology');
   owned.add(a.id);require((depth===0&&a.instanceOf===b.id)||(depth>0&&!a.instanceOf),'Nested component instance is unsupported');
   require(a.children.length===b.children.length,'Instance topology differs from main component');
   a.children.forEach((id,i)=>walk(nodes[id],nodes[b.children[i]],depth+1));
  };walk(root,source,0);
 }
 for(const n of Object.values(nodes)){if(n.componentLink)require(owned.has(n.id),'Orphan component link');}
 const resolved=resolveDesignBindings(doc);require(resolved===doc,'Bound values must match the design library');
}
const groupKeys:Record<OverrideGroup,(keyof SceneNode)[]>={
 name:['name'],size:['width','height'],transform:['transform'],fill:['fill','fillGradient'],stroke:['stroke','strokeWidth'],opacity:['opacity'],blend:['blendMode','isolation'],
 content:['text','textRuns'],typography:['fontFamily','fontSize','characterStyle','paragraphFormat'],shape:['pathData','cornerRadius','clip','fillRule'],
 visibility:['visible','locked'],layout:['layout'],placement:['layoutItem','constraints'],asset:['assetId','raster','mask','imageEffects','photo'],
};
const groupBinding:Partial<Record<OverrideGroup,BindingField[]>>={fill:['fill'],stroke:['stroke','strokeWidth'],opacity:['opacity'],typography:['textStyle'],shape:['cornerRadius']};
const rootIndependent=(g:OverrideGroup)=>g==='transform'||g==='placement'||g==='visibility';
function groupValue(n:SceneNode,g:OverrideGroup){return [groupKeys[g].map(k=>n[k]),(groupBinding[g]??[]).map(k=>n.bindings?.[k])];}
function groupEqual(a:SceneNode,b:SceneNode,g:OverrideGroup){return equal(groupValue(a,g),groupValue(b,g));}
function copyGroup(n:SceneNode,source:SceneNode,g:OverrideGroup){
 const out={...n} as SceneNode;
 for(const key of groupKeys[g]){
  if(source[key]===undefined)delete out[key];else (out as unknown as Record<string,unknown>)[key]=structuredClone(source[key]);
 }
 const keys=groupBinding[g];if(keys){const bindings={...out.bindings};for(const key of keys){if(source.bindings?.[key])bindings[key]=source.bindings[key];else delete bindings[key];}if(Object.keys(bindings).length)out.bindings=bindings;else delete out.bindings;}
 return out;
}
/** Direct user edits create overrides; derived layout/library propagation does not. */
export function captureInstanceOverrides(before:DesignDocument,next:DesignDocument):DesignDocument{
 let nodes=next.nodes;
 for(const n of Object.values(next.nodes)){
  const old=before.nodes[n.id];if(!n.componentLink||!old?.componentLink||n.componentLink.sourceId!==old.componentLink.sourceId||!equal(n.componentLink.overrides,old.componentLink.overrides))continue;
  const overrides=new Set(n.componentLink.overrides);for(const g of overrideGroups)if(!(n.instanceOf&&rootIndependent(g))&&!groupEqual(old,n,g))overrides.add(g);
  if(overrides.size!==n.componentLink.overrides.length){if(nodes===next.nodes)nodes={...nodes};nodes[n.id]={...n,componentLink:{...n.componentLink,overrides:overrideGroups.filter(g=>overrides.has(g))}};}
 }
 return nodes===next.nodes?next:{...next,nodes};
}
/** A structural mutation inside a linked instance would violate its master
 * contract; reject it before reconciliation, rather than silently recreating it. */
function assertUnchangedInstanceStructure(before:DesignDocument,next:DesignDocument){
 for(const root of Object.values(before.nodes).filter(n=>n.instanceOf)){
  const n=next.nodes[root.id];if(!n||!n.instanceOf)continue; // deletion/detachment checked by final graph validation
  const ids=subtree(before.nodes,root.id);
  for(const id of ids){const a=before.nodes[id],b=next.nodes[id];
   require(b&&a.type===b.type&&equal(a.children,b.children)&&(id===root.id||a.parentId===b.parentId),'Detach the instance before changing its layer structure');
   if(n.instanceOf===root.instanceOf)require(b.componentLink?.sourceId===a.componentLink?.sourceId,'Invalid instance source mutation');
  }
 }
}
/** Reconcile materialized instances, preserving stable local IDs and explicit
 * overrides. Variant switches match only unique same-name/type sibling paths. */
export function synchronizeComponents(before:DesignDocument,next:DesignDocument,makeId:()=>string):DesignDocument{
 assertUnchangedInstanceStructure(before,next);
 const original=next.nodes,nodes={...original};let changed=false,count=Object.keys(nodes).length;
 const roots=Object.values(original).filter(n=>n.instanceOf);
 for(const root of roots){
  const master=nodes[root.instanceOf!];require(master?.component,'Cannot remove a main component while instances reference it; detach them first');
  const sourceIds=subtree(nodes,master.id);for(const id of sourceIds.slice(1))require(!nodes[id].component&&!nodes[id].instanceOf&&!nodes[id].componentLink,'Nested components or instances in a master are unsupported');
  const oldIds=subtree(original,root.id),existing=new Map<string,SceneNode>();for(const id of oldIds){const n=original[id];if(n.componentLink)existing.set(n.componentLink.sourceId,n);}
  const oldRoot=before.nodes[root.id],switched=!!oldRoot?.instanceOf&&oldRoot.instanceOf!==root.instanceOf;
  if(switched){
   const oldSource=before.nodes[oldRoot.instanceOf!];const matches=new Map<string,SceneNode>();
   const match=(old:SceneNode,newNode:SceneNode)=>{
    const item=existing.get(old.id);if(item&&item.type===newNode.type)matches.set(newNode.id,item);
    const unique=(items:SceneNode[])=>{const map=new Map<string,SceneNode|null>();for(const n of items){const k=JSON.stringify([n.name,n.type]);map.set(k,map.has(k)?null:n);}return map;};
    const a=unique(old.children.map(id=>before.nodes[id])),b=unique(newNode.children.map(id=>nodes[id]));
    for(const [key,n] of b){const prior=a.get(key);if(prior&&n)match(prior,n);}
   };
   if(oldSource)match(oldSource,master);existing.clear();for(const [key,value]of matches)existing.set(key,value);
  }
  const used=new Set<string>();
  const visit=(source:SceneNode,parentId:string|null,isRoot:boolean,depth:number,sourceParent?:SceneNode,localParent?:SceneNode):string=>{
   require(depth<=128,'Instance exceeds supported nesting depth');
   const prior=isRoot?root:existing.get(source.id),reuse=prior?.type===source.type?prior:undefined;
   const id=reuse?.id??makeId();require(!used.has(id)&&(!own(nodes,id)||!!reuse),'Duplicate component node identity');used.add(id);
   const oldSource=before.nodes[source.id],oldLocal=reuse?before.nodes[reuse.id]:undefined;
   const overrides=reuse?.componentLink?.overrides??[],force=!reuse||!oldLocal||switched||oldSource?.type!==source.type;
   let result:SceneNode=reuse?{...reuse}:{...detachMetadata(structuredClone(source),true),id,children:[],parentId};
   for(const g of overrideGroups){
    if(isRoot&&rootIndependent(g))continue;
    const reset=oldLocal?.componentLink?.overrides.includes(g)&&!overrides.includes(g);
    if(!overrides.includes(g)&&(force||reset||!oldSource||!groupEqual(oldSource,source,g)))result=copyGroup(result,source,g);
   }
   // A resized instance may have a different free-frame constraint basis than
   // its master. Project newly synchronized axis-aligned child geometry from
   // the source parent to the actual instance parent, not from stale pixels.
   const geometryChanged=force||!oldSource||(['size','transform','placement'] as OverrideGroup[]).some(g=>!groupEqual(oldSource,source,g)||!!oldLocal?.componentLink?.overrides.includes(g)&&!overrides.includes(g));
   if(!isRoot&&geometryChanged&&sourceParent?.type==='frame'&&localParent?.type==='frame'&&source.constraints&&(!localParent.layout||result.layoutItem?.position==='absolute')&&supportsFlexibleSizing(source)&&!(['size','transform','placement'] as OverrideGroup[]).some(g=>overrides.includes(g))){
    const m=[...source.transform] as SceneNode['transform'];let w=source.width,h=source.height;
    const project=(axis:'horizontal'|'vertical',size:number,offset:number,factor:number,oldExtent:number,newExtent:number):[number,number]=>{
     const mode=source.constraints![axis],delta=newExtent-oldExtent,span=size*Math.abs(factor),start=offset+Math.min(0,size*factor);
     let pos=start,nextSpan=span;
     if(mode==='center')pos+=delta/2;else if(mode==='end')pos+=delta;else if(mode==='stretch')nextSpan=Math.max(1,span+delta);
     else if(mode==='scale'&&oldExtent>1e-8){pos*=newExtent/oldExtent;nextSpan*=newExtent/oldExtent;}
     const key=axis==='horizontal'?'Width':'Height',item=result.layoutItem as Record<string,unknown>|undefined;
     const nextSize=Math.max(Number(item?.['min'+key]??1),Math.min(Number(item?.['max'+key]??1e6),nextSpan/Math.abs(factor)));
     const actual=(mode==='stretch'||mode==='scale')?nextSize:size;return [actual,pos-Math.min(0,actual*factor)];
    };
    if(sourceParent.width!==localParent.width)[w,m[4]]=project('horizontal',source.width,source.transform[4],source.transform[0],sourceParent.width,localParent.width);
    if(sourceParent.height!==localParent.height)[h,m[5]]=project('vertical',source.height,source.transform[5],source.transform[3],sourceParent.height,localParent.height);
    result={...result,width:w,height:h,transform:m};
   }
   result.id=id;result.parentId=parentId;delete result.component;
   if(!result.layout&&result.layoutItem&&(result.layoutItem.width==='hug'||result.layoutItem.height==='hug'))result.layoutItem={...result.layoutItem,width:result.layoutItem.width==='hug'?'fixed':result.layoutItem.width,height:result.layoutItem.height==='hug'?'fixed':result.layoutItem.height};
   if(isRoot)result.instanceOf=master.id;else delete result.instanceOf;
   result.componentLink={sourceId:source.id,overrides:overrideGroups.filter(g=>overrides.includes(g)&&!(isRoot&&rootIndependent(g)))};
   result.children=source.children.map(child=>visit(nodes[child],id,false,depth+1,source,result));
   if(!reuse){count++;require(count<=100000,'Component instances exceed the node budget');}
   if(!equal(original[id],result)){nodes[id]=result;changed=true;}
   return id;
  };
  visit(master,root.parentId,true,0);
  for(const id of oldIds)if(!used.has(id)){delete nodes[id];count--;changed=true;}
 }
 return changed?{...next,nodes}:next;
}
