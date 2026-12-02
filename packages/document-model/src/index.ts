import { validateColorSettings } from './color';
export * from './color';
import { validateGameSettings } from './game';
export * from './game';
import { blendModes, validateImageEffects, validateLayerMask } from './image-processing';
export * from './image-processing';
import { validatePhotoObject } from './photo';
export * from './photo';
import { validateRasterData } from './raster';
export * from './raster';
import { validatePrototype } from './prototype';
export * from './prototype';
import type { AssetDescriptor, Bounds, DesignDocument, LegacyDesignDocument, Matrix, NodeKind, Point, SceneNode } from './types';
export * from './types';
export * from './shapes';
export * from './snapping';
import { validateGradient, validateCharacterStyle, validateParagraphFormat, validateTextRuns } from './styles';
export * from './styles';
import { validateFrameLayout, validateLayoutItem, validateConstraints } from './layout';
export * from './layout';
import { validateComponentMetadata, validateDesignSystem } from './design-system';
export * from './design-system';
export const CURRENT_SCHEMA_VERSION = 11;
export const MAX_GUIDES = 10000;
export const identity = (): Matrix => [1, 0, 0, 1, 0, 0];
export const newId = (): string => globalThis.crypto?.randomUUID?.() ?? `n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
export const multiply = (a: Matrix, b: Matrix): Matrix => [a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
export function invert(m: Matrix): Matrix {
  const d=m[0]*m[3]-m[1]*m[2];
  if (!Number.isFinite(d)||Math.abs(d)<1e-12) throw new Error('Singular transform');
  return [m[3]/d,-m[1]/d,-m[2]/d,m[0]/d,(m[2]*m[5]-m[3]*m[4])/d,(m[1]*m[4]-m[0]*m[5])/d];
}
export const applyMatrix=(m:Matrix,p:Point):Point=>({x:m[0]*p.x+m[2]*p.y+m[4],y:m[1]*p.x+m[3]*p.y+m[5]});
export function boundsFromPoints(points: Point[]): Bounds {
  if(!points.length)return {x:0,y:0,width:0,height:0};
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(const p of points){minX=Math.min(minX,p.x);minY=Math.min(minY,p.y);maxX=Math.max(maxX,p.x);maxY=Math.max(maxY,p.y);}
  return {x:minX,y:minY,width:maxX-minX,height:maxY-minY};
}
export const boundsCorners=(b:Bounds):Point[]=>[{x:b.x,y:b.y},{x:b.x+b.width,y:b.y},{x:b.x+b.width,y:b.y+b.height},{x:b.x,y:b.y+b.height}];
export const unionBounds=(bounds:Bounds[]):Bounds=>boundsFromPoints(bounds.flatMap(boundsCorners));
export function createNode(type:NodeKind,overrides:Partial<SceneNode>={}):SceneNode {
  const n:SceneNode={id:newId(),type,name:type[0].toUpperCase()+type.slice(1),parentId:null,children:[],transform:identity(),width:type==='frame'?800:160,height:type==='frame'?600:120,visible:true,locked:false,opacity:1,blendMode:'normal',fill:type==='page'||type==='group'?'transparent':type==='frame'?'#ffffff':'#6485e8',stroke:'transparent',strokeWidth:0};
  if(type==='rectangle')n.cornerRadius=8;
  if(type==='page')n.guides=[];
  if(type==='frame')n.clip=true;
  if(type==='text'){n.text='Design EX';n.fontSize=28;n.fontFamily='Noto Sans';n.fill='#252e42';n.width=240;n.height=64;}
  if(type==='path')n.pathData='M 50 0 L 100 100 L 0 100 Z';
  return {...n,...overrides};
}
export function createDocument(name='Untitled'):DesignDocument {
  const p=createNode('page',{name:'Page 1',width:0,height:0});
  return {schemaVersion:11,id:newId(),name,colorSpace:'srgb',pageIds:[p.id],nodes:{[p.id]:p},assets:{}};
}
export function createSampleDocument():DesignDocument {
  const d=createDocument('First canvas');const page=d.nodes[d.pageIds[0]];
  const frame=createNode('frame',{name:'Canvas',parentId:page.id,width:960,height:640,transform:[1,0,0,1,80,70],fill:'#f6f4ef'});
  page.children.push(frame.id);d.nodes[frame.id]=frame;
  const children=[
    createNode('text',{name:'Title',text:'Make something\nbeautiful.',fontSize:58,width:700,height:160,fill:'#252a38',transform:[1,0,0,1,60,65]}),
    createNode('text',{name:'Subtitle',text:'DESIGN EX  /  YOUR NEXT IDEA STARTS HERE',fontSize:14,width:700,height:30,fill:'#7b7d88',transform:[1,0,0,1,64,248]}),
    createNode('rectangle',{name:'Blue card',width:244,height:230,cornerRadius:24,fill:'#687cda',transform:[1,0,0,1,60,330]}),
    createNode('ellipse',{name:'Green circle',width:230,height:230,fill:'#6c9f8a',transform:[1,0,0,1,362,330]}),
    createNode('path',{name:'Amber triangle',width:230,height:230,fill:'#d2a36b',transform:[1,0,0,1,658,330]})
  ];
  for(const n of children){n.parentId=frame.id;d.nodes[n.id]=n;frame.children.push(n.id);}return d;
}
export function worldMatrix(doc:DesignDocument,id:string):Matrix {
  const chain:SceneNode[]=[];let n=doc.nodes[id];const seen=new Set<string>();
  while(n){if(seen.has(n.id))throw new Error('Cyclic scene graph');seen.add(n.id);chain.push(n);if(n.parentId===null)break;n=doc.nodes[n.parentId];}
  return chain.reverse().reduce((m,node)=>multiply(m,node.transform),identity());
}
export function effectiveState(doc:DesignDocument,id:string):{visible:boolean;locked:boolean} {
  let n=doc.nodes[id],visible=true,locked=false;const seen=new Set<string>();
  while(n){if(seen.has(n.id))break;seen.add(n.id);visible=visible&&n.visible;locked=locked||n.locked;if(!n.parentId)break;n=doc.nodes[n.parentId];}
  return {visible,locked};
}
export function descendants(doc:DesignDocument,id:string):string[]{
  const result:string[]=[],seen=new Set<string>(),stack=[id];
  while(stack.length){const cur=stack.pop()!;if(seen.has(cur))continue;seen.add(cur);const n=doc.nodes[cur];if(!n)continue;result.push(cur);stack.push(...n.children);}return result;
}
export function topLevelSelection(doc:DesignDocument,ids:string[]):string[]{
  const set=new Set(ids);return [...set].filter(id=>{let n=doc.nodes[id];if(!n)return false;while(n.parentId){if(set.has(n.parentId))return false;n=doc.nodes[n.parentId];if(!n)break;}return true;});
}
/** Bounds in the node's own coordinate system; groups derive geometry from current children. */
export function localBounds(doc:DesignDocument,id:string):Bounds {
  const n=doc.nodes[id];if(!n)return {x:0,y:0,width:0,height:0};
  if(n.type!=='group'&&n.type!=='page')return {x:0,y:0,width:n.width,height:n.height};
  return boundsFromPoints(n.children.flatMap(child=>boundsCorners(localBounds(doc,child)).map(p=>applyMatrix(doc.nodes[child].transform,p))));
}
export function nodeBounds(doc:DesignDocument,id:string):Bounds {
  const n=doc.nodes[id];if(!n)return {x:0,y:0,width:0,height:0};
  if((n.type==='group'||n.type==='page')&&n.children.length)return unionBounds(n.children.map(c=>nodeBounds(doc,c)));
  const m=worldMatrix(doc,id);return boundsFromPoints(boundsCorners({x:0,y:0,width:n.width,height:n.height}).map(p=>applyMatrix(m,p)));
}
export function documentBounds(doc:DesignDocument,pageId=doc.pageIds[0]):Bounds {
  const p=doc.nodes[pageId];return unionBounds((p?.children??[]).filter(id=>doc.nodes[id].visible).map(id=>nodeBounds(doc,id)));
}
export const containsPoint=(b:Bounds,p:Point):boolean=>p.x>=b.x&&p.y>=b.y&&p.x<=b.x+b.width&&p.y<=b.y+b.height;
export const intersects=(a:Bounds,b:Bounds):boolean=>a.x<=b.x+b.width&&a.x+a.width>=b.x&&a.y<=b.y+b.height&&a.y+a.height>=b.y;

/** M0 paths use an SVG path in normalized 0..100 coordinates. Curves are flattened for picking. */
export function flattenPath(data:string):{points:Point[];closed:boolean}[]{
  const tokenPattern=/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?/g;
  if(data.replace(tokenPattern,'').replace(/[\s,]/g,'').length)throw new Error('Invalid SVG path characters');
  const tokens=data.match(tokenPattern)??[];if(tokens.length>50000)throw new Error('Path too complex');
  const contours:{points:Point[];closed:boolean}[]=[];
  let pointCount=0;let i=0,cmd='',x=0,y=0,sx=0,sy=0,prev='',cx=0,cy=0,current:{points:Point[];closed:boolean}|undefined;
  const number=()=>{if(i>=tokens.length||/^[a-zA-Z]$/.test(tokens[i]))throw new Error('Invalid SVG path');const v=Number(tokens[i++]);if(!Number.isFinite(v)||Math.abs(v)>1e7)throw new Error('Invalid path coordinate');return v;};
  const add=(px:number,py:number)=>{if(++pointCount>50000)throw new Error('Path too complex');x=px;y=py;if(!current){current={points:[],closed:false};contours.push(current);}current.points.push({x,y});};
  while(i<tokens.length){if(/^[a-zA-Z]$/.test(tokens[i]))cmd=tokens[i++];if(!cmd)throw new Error('Missing SVG command');
    const upper=cmd.toUpperCase(),rel=cmd!==upper,ox=x,oy=y;const px=()=>number()+(rel?ox:0),py=()=>number()+(rel?oy:0);
    if(upper==='Z'){if(current)current.closed=true;x=sx;y=sy;cmd='';prev='Z';continue;}
    if(upper==='M'){const a=px(),b=py();current={points:[],closed:false};contours.push(current);add(a,b);sx=x;sy=y;cmd=rel?'l':'L';prev='M';continue;}
    if(upper==='L'){add(px(),py());}
    else if(upper==='H'){add(px(),y);}
    else if(upper==='V'){add(x,py());}
    else if(upper==='C'||upper==='S'){
      let x1:number,y1:number;if(upper==='S'){x1=prev==='C'||prev==='S'?2*x-cx:x;y1=prev==='C'||prev==='S'?2*y-cy:y;}else{x1=px();y1=py();}
      const x2=px(),y2=py(),ex=px(),ey=py();for(let k=1;k<=24;k++){const t=k/24,u=1-t;add(u*u*u*ox+3*u*u*t*x1+3*u*t*t*x2+t*t*t*ex,u*u*u*oy+3*u*u*t*y1+3*u*t*t*y2+t*t*t*ey);}cx=x2;cy=y2;
    }else if(upper==='Q'||upper==='T'){
      let qx:number,qy:number;if(upper==='T'){qx=prev==='Q'||prev==='T'?2*x-cx:x;qy=prev==='Q'||prev==='T'?2*y-cy:y;}else{qx=px();qy=py();}const ex=px(),ey=py();for(let k=1;k<=24;k++){const t=k/24,u=1-t;add(u*u*ox+2*u*t*qx+t*t*ex,u*u*oy+2*u*t*qy+t*t*ey);}cx=qx;cy=qy;
    }else if(upper==='A'){
      let rx=Math.abs(number()),ry=Math.abs(number());const phi=number()*Math.PI/180,large=number(),sweep=number(),ex=px(),ey=py();
      if((large!==0&&large!==1)||(sweep!==0&&sweep!==1))throw new Error('Invalid arc flags');
      if(!rx||!ry||(ex===ox&&ey===oy)){add(ex,ey);}else{
        const cp=Math.cos(phi),sp=Math.sin(phi),dx=(ox-ex)/2,dy=(oy-ey)/2,xp=cp*dx+sp*dy,yp=-sp*dx+cp*dy;const ratio=xp*xp/(rx*rx)+yp*yp/(ry*ry);if(ratio>1){rx*=Math.sqrt(ratio);ry*=Math.sqrt(ratio);}
        const f=(large===sweep?-1:1)*Math.sqrt(Math.max(0,(rx*rx*ry*ry-rx*rx*yp*yp-ry*ry*xp*xp)/(rx*rx*yp*yp+ry*ry*xp*xp)));
        const cpx=f*rx*yp/ry,cpy=-f*ry*xp/rx,acx=cp*cpx-sp*cpy+(ox+ex)/2,acy=sp*cpx+cp*cpy+(oy+ey)/2;
        const start=Math.atan2((yp-cpy)/ry,(xp-cpx)/rx);let delta=Math.atan2((-yp-cpy)/ry,(-xp-cpx)/rx)-start;
        if(!sweep&&delta>0)delta-=2*Math.PI;if(sweep&&delta<0)delta+=2*Math.PI;
        const steps=Math.ceil(Math.abs(delta)*12);for(let k=1;k<=steps;k++){const a=start+delta*k/steps;add(acx+cp*rx*Math.cos(a)-sp*ry*Math.sin(a),acy+sp*rx*Math.cos(a)+cp*ry*Math.sin(a));}
      }
    }else throw new Error(`Unsupported SVG command: ${cmd}`);
    prev=upper;
  }
  return contours;
}
const pathCache=new Map<string,ReturnType<typeof flattenPath>>();
function localContains(n:SceneNode,p:Point,tolerance=3):boolean {
  const padding=tolerance+(n.stroke!=='transparent'?n.strokeWidth/2:0);
  const inRect=containsPoint({x:-padding,y:-padding,width:n.width+2*padding,height:n.height+2*padding},p);
  if(!inRect||n.width<=0||n.height<=0)return false;
  if(n.type==='ellipse'){const nx=(p.x-n.width/2)/(n.width/2+tolerance),ny=(p.y-n.height/2)/(n.height/2+tolerance);return nx*nx+ny*ny<=1;}
  if(n.type==='path'&&n.pathData){
    let contours=pathCache.get(n.pathData);if(!contours){contours=flattenPath(n.pathData);if(pathCache.size>512)pathCache.clear();pathCache.set(n.pathData,contours);}
    // Stroke width is in node-local pixels. Measure after scaling the normalized
    // path so a long, one-pixel-high line does not gain an enormous hit region.
    let winding=0;const q=p,tol=tolerance+n.strokeWidth/2;
    for(const c of contours){const pts=c.points;if(!pts.length)continue;for(let i=0;i<pts.length;i++){const pa=pts[i],pb=pts[(i+1)%pts.length],a={x:pa.x*n.width/100,y:pa.y*n.height/100},b={x:pb.x*n.width/100,y:pb.y*n.height/100};const cross=(b.x-a.x)*(q.y-a.y)-(q.x-a.x)*(b.y-a.y);if(a.y<=q.y){if(b.y>q.y&&cross>0)winding++;}else if(b.y<=q.y&&cross<0)winding--;
      if(n.stroke!=='transparent'&&n.strokeWidth>0&&(i<pts.length-1||c.closed)){const dx=b.x-a.x,dy=b.y-a.y,den=dx*dx+dy*dy,t=den?Math.min(1,Math.max(0,((q.x-a.x)*dx+(q.y-a.y)*dy)/den)):0;if(Math.hypot(q.x-a.x-t*dx,q.y-a.y-t*dy)<=tol)return true;}
    }}return (n.fill!=='transparent'||!!n.fillGradient)&&(n.fillRule==='evenodd'?Math.abs(winding)%2!==0:winding!==0);
  }
  return true;
}
export function hitTest(doc:DesignDocument,pageId:string,p:Point,tolerance=3):string|null {
  const visit=(id:string):string|null=>{
    const n=doc.nodes[id];if(!n||!n.visible||n.locked)return null;
    let local:Point;try{local=applyMatrix(invert(worldMatrix(doc,id)),p);}catch{return null;}
    if(n.type==='frame'&&n.clip&&!containsPoint({x:0,y:0,width:n.width,height:n.height},local))return null;
    for(let i=n.children.length-1;i>=0;i--){const hit=visit(n.children[i]);if(hit)return hit;}
    if(n.type==='page'||n.type==='group')return null;return localContains(n,local,tolerance)?id:null;
  };return visit(pageId);
}
export function boxSelect(doc:DesignDocument,pageId:string,bounds:Bounds):string[]{
  const selected:string[]=[];
  const visit=(id:string,clip?:Bounds)=>{const n=doc.nodes[id];if(!n||!n.visible||n.locked)return;const b=nodeBounds(doc,id);if(clip&&!intersects(clip,b))return;
    const frameContained=n.type!=='frame'||(bounds.x<=b.x&&bounds.y<=b.y&&bounds.x+bounds.width>=b.x+b.width&&bounds.y+bounds.height>=b.y+b.height);
    if(n.type!=='page'&&n.type!=='group'&&frameContained&&intersects(bounds,b)&&(!clip||intersects(bounds,clip)))selected.push(id);
    for(const child of n.children)visit(child,n.type==='frame'&&n.clip?b:clip);
  };visit(pageId);return topLevelSelection(doc,selected);
}

const kinds=new Set<NodeKind>(['page','frame','group','rectangle','ellipse','path','text','image','raster']);
const containerKinds=new Set(['page','frame','group']);
const nodeKeys=new Set(['id','type','name','parentId','children','transform','width','height','visible','locked','opacity','blendMode','fill','stroke','strokeWidth','cornerRadius','clip','text','fontSize','fontFamily','pathData','assetId']);
function assert(ok:unknown,message:string):asserts ok{if(!ok)throw new Error(message);}
function record(value:unknown):value is Record<string,unknown>{return typeof value==='object'&&value!==null&&!Array.isArray(value);}
function text(value:unknown,max=1024):value is string{return typeof value==='string'&&value.length<=max;}
function safeId(value:unknown):value is string{return typeof value==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(value)&&!['__proto__','prototype','constructor'].includes(value);}
function num(value:unknown,min=-1e9,max=1e9):value is number{return typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max;}
function color(value:unknown):boolean{return typeof value==='string'&&(value==='transparent'||/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value));}
function validateDocumentVersion(input:unknown,version:1|2|3|4|5|6|7|8|9|10|11):void {
  assert(record(input),'Invalid document');assert(Object.keys(input).every(k=>['schemaVersion','id','name','colorSpace','pageIds','nodes','assets'].includes(k)||(version>=5&&k==='designSystem')||(version>=6&&k==='prototype')||(version>=10&&k==='colorSettings')||(version>=11&&k==='game')),'Unsupported document field');
  assert(input.schemaVersion===version,'Unsupported document version');assert(safeId(input.id)&&text(input.name),'Invalid document identity');assert(input.colorSpace==='srgb','Unsupported color space');
  if(input.colorSettings!==undefined){assert(version>=10,'Color settings require schema 10');validateColorSettings(input.colorSettings);}
  assert(Array.isArray(input.pageIds)&&input.pageIds.length>0&&input.pageIds.length<=10000&&input.pageIds.every(safeId),'Invalid pages');assert(new Set(input.pageIds).size===input.pageIds.length,'Duplicate page');
  assert(record(input.nodes)&&Object.keys(input.nodes).length<=100000,'Invalid node collection');assert(record(input.assets)&&Object.keys(input.assets).length<=10000,'Invalid asset collection');
  const nodes=input.nodes as unknown as Record<string,SceneNode>;const assets=input.assets as unknown as Record<string,AssetDescriptor>;
  const guideIds=new Set<string>();
  for(const [id,n] of Object.entries(nodes)){
    assert(safeId(id)&&record(n)&&n.id===id,'Invalid node identity');assert(Object.keys(n).every(k=>nodeKeys.has(k)||(version>=2&&k==='guides')||(version>=3&&['fillGradient','characterStyle','paragraphFormat','textRuns','fillRule'].includes(k))||(version>=4&&['layout','layoutItem','constraints'].includes(k))||(version>=5&&['component','instanceOf','componentLink','bindings'].includes(k))||(version>=7&&k==='raster')||(version>=8&&['imageEffects','mask'].includes(k))||(version>=9&&k==='photo')||(version>=10&&k==='isolation')),'Unsupported node field');assert(kinds.has(n.type),'Unsupported node type');assert(text(n.name),'Invalid node name');
    if(Object.hasOwn(n,'isolation'))assert(version>=10&&['group','frame'].includes(n.type)&&(n.isolation===undefined||n.isolation==='isolate'||n.isolation==='auto'),'Isolation is only supported on schema 10 groups or frames');
    if(Object.hasOwn(n,'guides')){
      assert(version>=2&&n.type==='page','Guides are only supported on schema 2 pages');
      if(n.guides!==undefined){assert(Array.isArray(n.guides),'Invalid page guides');for(const guide of n.guides){
        assert(record(guide)&&Object.keys(guide).every(k=>['id','axis','position'].includes(k))&&safeId(guide.id)&&(guide.axis==='x'||guide.axis==='y')&&num(guide.position),'Invalid guide');
        assert(!guideIds.has(guide.id),'Duplicate guide');guideIds.add(guide.id);assert(guideIds.size<=MAX_GUIDES,'Document exceeds guide budget');
      }}
    }
    assert(n.parentId===null||safeId(n.parentId),'Invalid parent');assert(Array.isArray(n.children)&&n.children.every(safeId)&&new Set(n.children).size===n.children.length,'Invalid children');assert(containerKinds.has(n.type)||n.children.length===0,'Leaf node has children');
    assert(Array.isArray(n.transform)&&n.transform.length===6&&n.transform.every(v=>num(v)),'Invalid transform');assert(Math.abs(n.transform[0]*n.transform[3]-n.transform[1]*n.transform[2])>=1e-12,'Singular transform');
    assert(num(n.width,0,1e6)&&num(n.height,0,1e6),'Invalid dimensions');assert(typeof n.visible==='boolean'&&typeof n.locked==='boolean','Invalid node flags');assert(num(n.opacity,0,1)&&(version>=8?blendModes:['normal','multiply','screen']).includes(n.blendMode),'Invalid appearance');
    assert(color(n.fill)&&color(n.stroke)&&num(n.strokeWidth,0,10000),'Invalid paint');assert(n.cornerRadius===undefined||num(n.cornerRadius,0,1e6),'Invalid radius');assert(n.clip===undefined||typeof n.clip==='boolean','Invalid clipping');
    if(n.type==='text'){assert(text(n.text,1e6)&&num(n.fontSize,0.1,10000)&&text(n.fontFamily,256),'Invalid text');}
    if(version>=5)validateComponentMetadata(n);
    if(n.layout!==undefined){assert(version>=4&&n.type==='frame','Automatic layout requires a frame');validateFrameLayout(n.layout);}
    if(n.layoutItem!==undefined){assert(version>=4&&n.type!=='page','Layout sizing requires an object');validateLayoutItem(n.layoutItem);assert((n.layoutItem.width!=='hug'&&n.layoutItem.height!=='hug')||n.type==='frame'&&!!n.layout,'Hug sizing requires an automatic layout frame');}
    if(n.constraints!==undefined){assert(version>=4&&n.type!=='page','Responsive constraints require an object');validateConstraints(n.constraints);}
    if(n.fillGradient!==undefined){assert(version>=3&&['frame','rectangle','ellipse','path'].includes(n.type),'Gradient requires a vector fill');validateGradient(n.fillGradient);}
    if(n.characterStyle!==undefined||n.paragraphFormat!==undefined||n.textRuns!==undefined){
      assert(version>=3&&n.type==='text','Text styles require a text node');
      if(n.characterStyle!==undefined)validateCharacterStyle(n.characterStyle);
      if(n.paragraphFormat!==undefined)validateParagraphFormat(n.paragraphFormat);
      if(n.textRuns!==undefined)validateTextRuns(n.text!,n.textRuns);
    }
    if(n.fillRule!==undefined)assert(version>=3&&n.type==='path'&&['nonzero','evenodd'].includes(n.fillRule),'Invalid path fill rule');
    if(n.type==='path'){assert(text(n.pathData,1000000),'Invalid path');flattenPath(n.pathData!);}
    if(n.raster!==undefined){assert(version>=7&&n.type==='raster'&&n.assetId===undefined,'Invalid editable raster');validateRasterData(n.raster,assets);}
    else if(n.type==='image'||n.type==='raster')assert(safeId(n.assetId)&&Object.hasOwn(assets,n.assetId),'Missing image asset');
    if(n.imageEffects!==undefined){assert(version>=8&&!!n.raster,'Image effects require an editable raster');validateImageEffects(n.imageEffects);}
    if(n.mask!==undefined){assert(version>=8&&!!n.raster,'Layer mask requires an editable raster');validateLayerMask(n.mask,n.raster!,assets);}
    if(Object.hasOwn(n,'photo')){assert(version>=9&&!!n.raster,'Photo metadata requires editable raster');validatePhotoObject(n.photo,n.raster!,assets);}
    for(const child of n.children)assert(Object.hasOwn(nodes,child)&&nodes[child].parentId===id&&nodes[child].type!=='page','Inconsistent parent/child relationship');
    if(n.type==='page')assert(n.parentId===null&&input.pageIds.includes(id),'Invalid page root');else assert(n.parentId!==null&&Object.hasOwn(nodes,n.parentId)&&nodes[n.parentId].children.includes(id),'Orphan node');
  }
  for(const id of input.pageIds)assert(Object.hasOwn(nodes,id)&&nodes[id].type==='page','Missing page');
  const seen=new Set<string>();const visit=(id:string,depth:number)=>{assert(depth<=128,'Scene graph too deep');assert(!seen.has(id),'Cyclic or duplicate graph reference');seen.add(id);for(const child of nodes[id].children)visit(child,depth+1);};for(const id of input.pageIds)visit(id,0);assert(seen.size===Object.keys(nodes).length,'Unreachable scene nodes');
  if(version>=5)validateDesignSystem(input as unknown as DesignDocument);
  if(version>=6)validatePrototype(input as unknown as DesignDocument);
  if(input.game!==undefined){assert(version>=11,"Game metadata requires schema 11");validateGameSettings(input.game,input as unknown as DesignDocument);}
  for(const [id,a] of Object.entries(assets)){
    assert(safeId(id)&&record(a)&&a.id===id,'Invalid asset identity');assert(Object.keys(a).every(k=>['id','name','mime','width','height','byteLength','sha256'].includes(k)),'Unsupported asset field');assert(text(a.name)&&['image/png','image/jpeg'].includes(a.mime),'Invalid asset metadata');
    assert(Number.isInteger(a.width)&&Number.isInteger(a.height)&&num(a.width,1,32768)&&num(a.height,1,32768)&&a.width*a.height<=67108864,'Image dimensions exceed supported budget');assert(Number.isInteger(a.byteLength)&&num(a.byteLength,1,128*1024*1024),'Invalid asset size');assert(typeof a.sha256==='string'&&/^[0-9a-f]{64}$/.test(a.sha256),'Invalid asset checksum');
  }
}

/** Strict current-schema validation. Migrations must be requested explicitly. */
export function validateDocument(input:unknown):asserts input is DesignDocument {validateDocumentVersion(input,11);}
/** Strict M0 validation, including rejection of fields introduced in schema 2. */
export function validateLegacyDocument(input:unknown):asserts input is LegacyDesignDocument {validateDocumentVersion(input,1);}
/** Validate before migration and never mutate the caller's original document. */
export function migrateDocument(input:unknown):DesignDocument {
  assert(record(input),'Invalid document');
  if(input.schemaVersion===1){
    validateLegacyDocument(input);const result=structuredClone(input) as unknown as DesignDocument;
    result.schemaVersion=11;for(const id of result.pageIds)result.nodes[id].guides=[];
    validateDocument(result);return result;
  }
  if(input.schemaVersion===2||input.schemaVersion===3||input.schemaVersion===4||input.schemaVersion===5||input.schemaVersion===6||input.schemaVersion===7||input.schemaVersion===8||input.schemaVersion===9||input.schemaVersion===10){validateDocumentVersion(input,input.schemaVersion);const result={...structuredClone(input),schemaVersion:11};validateDocument(result);return result;}
  validateDocument(input);return structuredClone(input);
}

export * from './editable-path';

export * from './automation';
