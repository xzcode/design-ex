import type { Bounds, DesignDocument, Matrix, SceneNode } from './types';
export type LayoutDirection='horizontal'|'vertical';
export type LayoutAlignment='start'|'center'|'end'|'stretch';
export type LayoutJustify='start'|'center'|'end'|'space-between';
export type SizingMode='fixed'|'hug'|'fill';
export type ConstraintMode='start'|'center'|'end'|'stretch'|'scale';
export interface FrameLayout {
 direction:LayoutDirection;gap:number;padding:{top:number;right:number;bottom:number;left:number};
 align:LayoutAlignment;justify:LayoutJustify;
}
export interface LayoutItem {
 position:'flow'|'absolute';width:SizingMode;height:SizingMode;
 minWidth?:number;maxWidth?:number;minHeight?:number;maxHeight?:number;
}
export interface FrameConstraints {horizontal:ConstraintMode;vertical:ConstraintMode}
export const defaultFrameLayout=(direction:LayoutDirection='vertical'):FrameLayout=>({direction,gap:12,padding:{top:12,right:12,bottom:12,left:12},align:'start',justify:'start'});
export const defaultLayoutItem=():LayoutItem=>({position:'flow',width:'fixed',height:'fixed'});
export const defaultConstraints=():FrameConstraints=>({horizontal:'start',vertical:'start'});
export const FRAME_PRESETS=[
 {id:'phone',name:'Phone · 390 × 844',width:390,height:844},
 {id:'phone-large',name:'Large phone · 430 × 932',width:430,height:932},
 {id:'tablet',name:'Tablet · 768 × 1024',width:768,height:1024},
 {id:'desktop',name:'Desktop · 1440 × 900',width:1440,height:900},
 {id:'laptop',name:'Laptop · 1280 × 800',width:1280,height:800},
 {id:'hd',name:'HD · 1920 × 1080',width:1920,height:1080},
 {id:'square',name:'Square · 1080 × 1080',width:1080,height:1080},
 {id:'a4',name:'A4 · 794 × 1123',width:794,height:1123},
] as const;
const record=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const finite=(x:unknown,min:number,max:number):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max;
const keys=(x:Record<string,unknown>,allowed:string[])=>Object.keys(x).every(k=>allowed.includes(k));
const choices=(x:unknown,values:readonly string[])=>typeof x==='string'&&values.includes(x);
export function validateFrameLayout(x:unknown):asserts x is FrameLayout{
 if(!record(x)||!keys(x,['direction','gap','padding','align','justify'])||!choices(x.direction,['horizontal','vertical'])||!finite(x.gap,0,1e5)||!choices(x.align,['start','center','end','stretch'])||!choices(x.justify,['start','center','end','space-between'])||!record(x.padding)||!keys(x.padding,['top','right','bottom','left'])||!['top','right','bottom','left'].every(k=>finite((x.padding as Record<string,unknown>)[k],0,1e5)))throw Error('Invalid automatic layout');
}
export function validateLayoutItem(x:unknown):asserts x is LayoutItem{
 if(!record(x)||!keys(x,['position','width','height','minWidth','maxWidth','minHeight','maxHeight'])||!choices(x.position,['flow','absolute'])||!choices(x.width,['fixed','hug','fill'])||!choices(x.height,['fixed','hug','fill']))throw Error('Invalid layout sizing');
 for(const [min,max] of [['minWidth','maxWidth'],['minHeight','maxHeight']]){
  if(x[min]!==undefined&&!finite(x[min],1,1e6)||x[max]!==undefined&&!finite(x[max],1,1e6)||Number(x[min]??1)>Number(x[max]??1e6))throw Error('Invalid layout size limits');
 }
}
export function validateConstraints(x:unknown):asserts x is FrameConstraints{
 if(!record(x)||!keys(x,['horizontal','vertical'])||!choices(x.horizontal,['start','center','end','stretch','scale'])||!choices(x.vertical,['start','center','end','stretch','scale']))throw Error('Invalid responsive constraints');
}
type Nodes=Record<string,SceneNode>;
type Axis='width'|'height';
const round=(v:number)=>Math.round(v*1e8)/1e8;
const eq=(a:number,b:number)=>Math.abs(a-b)<1e-7;
const bounded=(v:number,min=1,max=1e6)=>Math.max(min,Math.min(max,v));
const limits=(n:SceneNode,axis:Axis):[number,number]=>axis==='width'?[n.layoutItem?.minWidth??1,n.layoutItem?.maxWidth??1e6]:[n.layoutItem?.minHeight??1,n.layoutItem?.maxHeight??1e6];
const clampSize=(n:SceneNode,axis:Axis,value:number)=>bounded(value,...limits(n,axis));
const axisAligned=(n:SceneNode)=>n.type!=='group'&&Math.abs(n.transform[1])<1e-8&&Math.abs(n.transform[2])<1e-8&&Math.abs(n.transform[0])>1e-8&&Math.abs(n.transform[3])>1e-8;
export const supportsFlexibleSizing=axisAligned;
export function isFlowChild(nodes:Nodes,id:string):boolean{
 const n=nodes[id];return !!(n?.parentId&&nodes[n.parentId]?.layout&&n.layoutItem?.position!=='absolute');
}
function rectUnion(a:Bounds|undefined,b:Bounds):Bounds{if(!a)return b;const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y);return {x,y,width:Math.max(a.x+a.width,b.x+b.width)-x,height:Math.max(a.y+a.height,b.y+b.height)-y};}
function transformed(b:Bounds,m:Matrix):Bounds{
 const pts=[[b.x,b.y],[b.x+b.width,b.y],[b.x+b.width,b.y+b.height],[b.x,b.y+b.height]].map(([x,y])=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]]);
 const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),x=Math.min(...xs),y=Math.min(...ys);
 return {x,y,width:Math.max(...xs)-x,height:Math.max(...ys)-y};
}
function localBox(nodes:Nodes,n:SceneNode):Bounds{
 if(n.type!=='group')return {x:0,y:0,width:n.width,height:n.height};
 let b:Bounds|undefined;for(const id of n.children){const child=nodes[id];if(child?.visible)b=rectUnion(b,layoutBox(nodes,id));}
 return b??{x:0,y:0,width:0,height:0};
}
/** Parent-space visual bounds. Strokes are deliberately excluded from layout measurement. */
export function layoutBox(nodes:Nodes,id:string):Bounds{
 const n=nodes[id];if(!n)throw Error('Unknown layout child');return transformed(localBox(nodes,n),n.transform);
}
function flowChildren(nodes:Nodes,frame:SceneNode):SceneNode[]{return frame.children.map(id=>nodes[id]).filter(n=>n&&n.visible&&n.layoutItem?.position!=='absolute');}
const isHug=(n:SceneNode,axis:Axis)=>!!n.layout&&n.layoutItem?.[axis]==='hug';
const sameGeometry=(a:SceneNode,b:SceneNode)=>a.width===b.width&&a.height===b.height&&a.transform.every((x,i)=>x===b.transform[i]);
/** The solver is pure, deterministic and single pass per axis: measure hug bottom-up,
 * then distribute fixed/fill and anchor free children top-down. No renderer state. */
export function reflowLayout(before:DesignDocument,next:DesignDocument):DesignDocument{
 if(!Object.values(next.nodes).some(n=>n.layout||n.layoutItem||n.constraints))return next;
 const nodes={...next.nodes};let changed=false;
 function set(n:SceneNode,patch:Partial<SceneNode>){
  const old=nodes[n.id],width=patch.width??old.width,height=patch.height??old.height,m=patch.transform??old.transform;
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<0||height<0||width>1e6||height>1e6||m.some(v=>!Number.isFinite(v)||Math.abs(v)>1e9)||Math.abs(m[0]*m[3]-m[1]*m[2])<1e-12)throw Error('Layout exceeds coordinate limits');
  if(eq(width,old.width)&&eq(height,old.height)&&m.every((v,i)=>eq(v,old.transform[i])))return;
  nodes[n.id]={...old,...patch,width:round(width),height:round(height),transform:[m[0],m[1],m[2],m[3],round(m[4]),round(m[5])]};changed=true;
 }
 function measure(id:string){
  let n=nodes[id];for(const child of n.children)measure(child);n=nodes[id];
  if(n.layoutItem&&axisAligned(n)){
   set(n,{width:n.layoutItem.width==='fixed'&&(n.layoutItem.minWidth!==undefined||n.layoutItem.maxWidth!==undefined)?clampSize(n,'width',n.width):n.width,height:n.layoutItem.height==='fixed'&&(n.layoutItem.minHeight!==undefined||n.layoutItem.maxHeight!==undefined)?clampSize(n,'height',n.height):n.height});n=nodes[id];
  }
  if(!n.layout)return;
  const l=n.layout,horizontal=l.direction==='horizontal',items=flowChildren(nodes,n).map(c=>layoutBox(nodes,c.id));
  const total=(axis:Axis)=>items.reduce((s,b)=>s+b[axis],0)+Math.max(0,items.length-1)*l.gap;
  const peak=(axis:Axis)=>items.reduce((v,b)=>Math.max(v,b[axis]),0);
  const w=l.padding.left+l.padding.right+(horizontal?total('width'):peak('width')),h=l.padding.top+l.padding.bottom+(horizontal?peak('height'):total('height'));
  set(n,{width:isHug(n,'width')?clampSize(n,'width',w):n.width,height:isHug(n,'height')?clampSize(n,'height',h):n.height});
 }
 /** Resize in parent coordinates when permitted. For rotated or grouped fixed
  * objects only constraints may scale the parent-space transform. */
 function place(n:SceneNode,target:Bounds,resizeX:boolean,resizeY:boolean,allowAffine:boolean){
  n=nodes[n.id];const b=layoutBox(nodes,n.id);let width=n.width,height=n.height,m=[...n.transform] as Matrix;
  if(axisAligned(n)){
   if(resizeX&&!isHug(n,'width'))width=clampSize(n,'width',target.width/Math.abs(m[0]));
   if(resizeY&&!isHug(n,'height'))height=clampSize(n,'height',target.height/Math.abs(m[3]));
  }else if(allowAffine){
   const sx=resizeX&&b.width>1e-8?bounded(target.width,1,1e6)/b.width:1,sy=resizeY&&b.height>1e-8?bounded(target.height,1,1e6)/b.height:1;
   m=[m[0]*sx,m[1]*sy,m[2]*sx,m[3]*sy,m[4]*sx,m[5]*sy];
  }
  const projected=transformed(n.type==='group'?localBox(nodes,n):{x:0,y:0,width,height},m);
  m[4]+=target.x-projected.x;m[5]+=target.y-projected.y;set(n,{width,height,transform:m});
 }
 function constrainChildren(frame:SceneNode){
  const old=before.nodes[frame.id];if(!old||old.type!=='frame'||eq(old.width,frame.width)&&eq(old.height,frame.height))return;
  for(const id of frame.children){
   const n=nodes[id],prev=before.nodes[id],candidate=next.nodes[id];if(!n.constraints||!prev||prev.parentId!==frame.id||!candidate||!sameGeometry(prev,candidate)||isFlowChild(nodes,id))continue;
   const b=layoutBox(nodes,id),c=n.constraints;
   function axis(mode:ConstraintMode,pos:number,size:number,oldSize:number,newSize:number):[number,number,boolean]{
    const delta=newSize-oldSize;
    if(mode==='center')return [pos+delta/2,size,false];
    if(mode==='end')return [pos+delta,size,false];
    if(mode==='stretch')return [pos,Math.max(1,size+delta),true];
    if(mode==='scale'&&oldSize>1e-8)return [pos*newSize/oldSize,Math.max(1,size*newSize/oldSize),true];
    return [pos,size,false];
   }
   const [x,w,rx]=axis(c.horizontal,b.x,b.width,old.width,frame.width),[y,h,ry]=axis(c.vertical,b.y,b.height,old.height,frame.height);
   place(n,{x,y,width:w,height:h},rx,ry,true);
  }
 }
 function arrange(id:string){
  let frame=nodes[id];if(frame.type==='frame'){
   constrainChildren(frame);frame=nodes[id];const l=frame.layout;
   if(l){
    const horizontal=l.direction==='horizontal',main:Axis=horizontal?'width':'height',cross:Axis=horizontal?'height':'width',mainPos=horizontal?'x':'y',crossPos=horizontal?'y':'x';
    const mainStart=horizontal?l.padding.left:l.padding.top,mainEnd=horizontal?l.padding.right:l.padding.bottom,crossStart=horizontal?l.padding.top:l.padding.left,crossEnd=horizontal?l.padding.bottom:l.padding.right;
    const innerMain=Math.max(0,frame[main]-mainStart-mainEnd),innerCross=Math.max(0,frame[cross]-crossStart-crossEnd);
    const items=flowChildren(nodes,frame).map(n=>({n,b:layoutBox(nodes,n.id),flex:axisAligned(n)&&n.layoutItem?.[main]==='fill'&&!isHug(frame,main)}));
    const baseGap=Math.max(0,items.length-1)*l.gap,flex=items.filter(i=>i.flex);
    const fixed=items.filter(i=>!i.flex).reduce((s,i)=>s+i.b[main],0);
    const available=Math.max(0,innerMain-fixed-baseGap);
    // Water-fill a common parent-space size while respecting each child's local min/max.
    const bounds=(n:SceneNode):[number,number]=>{const factor=Math.abs(n.transform[main==='width'?0:3]),[a,b]=limits(n,main);return [a*factor,b*factor];};
    let lo=0,hi=flex.reduce((v,i)=>Math.max(v,bounds(i.n)[0]),Math.max(available,1));
    if(flex.length){for(let k=0;k<45;k++){const mid=(lo+hi)/2,sum=flex.reduce((v,i)=>{const [a,b]=bounds(i.n);return v+bounded(mid,a,b);},0);if(sum>available)hi=mid;else lo=mid;}}
    for(const item of items){
     const mainSize=item.flex?bounded((lo+hi)/2,...bounds(item.n)):item.b[main];
     const crossFlex=axisAligned(item.n)&&!isHug(frame,cross)&&!isHug(item.n,cross)&&(item.n.layoutItem?.[cross]==='fill'||l.align==='stretch');
     const cf=Math.abs(item.n.transform[cross==='width'?0:3]),crossSize=crossFlex?clampSize(item.n,cross,innerCross/cf)*cf:item.b[cross];
     const target={...item.b,[main]:mainSize,[cross]:crossSize};
     place(item.n,target,horizontal?item.flex:crossFlex,horizontal?crossFlex:item.flex,false);
     item.b=layoutBox(nodes,item.n.id);
    }
    const occupied=items.reduce((sum,i)=>sum+i.b[main],0)+baseGap,free=Math.max(0,innerMain-occupied);
    let gap=l.gap,cursor=mainStart;if(l.justify==='center')cursor+=free/2;else if(l.justify==='end')cursor+=free;else if(l.justify==='space-between'&&items.length>1)gap+=free/(items.length-1);
    for(const item of items){const b=item.b;let cp=crossStart;if(l.align==='center')cp+=(innerCross-b[cross])/2;else if(l.align==='end')cp+=innerCross-b[cross];
     place(nodes[item.n.id],{...b,[mainPos]:cursor,[crossPos]:cp},false,false,false);cursor+=b[main]+gap;}
   }
  }
  for(const child of nodes[id].children)arrange(child);
 }
 for(const id of next.pageIds)measure(id);for(const id of next.pageIds)arrange(id);
 return changed?{...next,nodes}:next;
}
