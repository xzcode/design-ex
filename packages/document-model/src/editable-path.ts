import type { Matrix, Point, SceneNode } from './types';

export type Anchor = { point: Point; incoming?: Point; outgoing?: Point };
export type Contour = { anchors: Anchor[]; closed: boolean };
export type PathAddress = { contour: number; anchor: number };
export type BooleanOperation = 'union' | 'subtract' | 'intersect' | 'exclude';
export const pathKinds = new Set(['path','rectangle','ellipse']);
const lerp=(a:Point,b:Point,t:number):Point=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
const same=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y)<1e-8;
const reflected=(p:Point,q:Point):Point=>({x:2*p.x-q.x,y:2*p.y-q.y});
const copy=(p:Point):Point=>({...p});
/** SVG endpoint arc conversion, at most 90 degrees per cubic. */
function arcCubics(a:Point,b:Point,rx:number,ry:number,angle:number,large:number,sweep:number):Point[][] {
 if(![0,1].includes(large)||![0,1].includes(sweep))throw Error('Invalid arc flags');
 rx=Math.abs(rx);ry=Math.abs(ry);if(!rx||!ry||same(a,b))return [];
 const phi=angle*Math.PI/180,cp=Math.cos(phi),sp=Math.sin(phi),dx=(a.x-b.x)/2,dy=(a.y-b.y)/2;
 const xp=cp*dx+sp*dy,yp=-sp*dx+cp*dy,ratio=xp*xp/(rx*rx)+yp*yp/(ry*ry);
 if(ratio>1){rx*=Math.sqrt(ratio);ry*=Math.sqrt(ratio);}
 const f=(large===sweep?-1:1)*Math.sqrt(Math.max(0,(rx*rx*ry*ry-rx*rx*yp*yp-ry*ry*xp*xp)/(rx*rx*yp*yp+ry*ry*xp*xp)));
 const ux=f*rx*yp/ry,uy=-f*ry*xp/rx,cx=cp*ux-sp*uy+(a.x+b.x)/2,cy=sp*ux+cp*uy+(a.y+b.y)/2;
 let start=Math.atan2((yp-uy)/ry,(xp-ux)/rx),delta=Math.atan2((-yp-uy)/ry,(-xp-ux)/rx)-start;
 if(!sweep&&delta>0)delta-=2*Math.PI;if(sweep&&delta<0)delta+=2*Math.PI;
 const count=Math.ceil(Math.abs(delta)/(Math.PI/2)),step=delta/count,out:Point[][]=[];
 const pos=(t:number):Point=>({x:cx+cp*rx*Math.cos(t)-sp*ry*Math.sin(t),y:cy+sp*rx*Math.cos(t)+cp*ry*Math.sin(t)});
 const tangent=(t:number):Point=>({x:-cp*rx*Math.sin(t)-sp*ry*Math.cos(t),y:-sp*rx*Math.sin(t)+cp*ry*Math.cos(t)});
 for(let i=0;i<count;i++){const end=start+step,k=4/3*Math.tan(step/4),p=pos(start),q=pos(end),u=tangent(start),v=tangent(end);out.push([{x:p.x+k*u.x,y:p.y+k*u.y},{x:q.x-k*v.x,y:q.y-k*v.y},i===count-1?copy(b):q]);start=end;}
 return out;
}
/** All supported SVG commands become absolute anchors and cubic controls. Arcs
 * use the standard cubic approximation; quadratic conversion is exact. */
export function parseEditablePath(data:string):Contour[] {
 const re=/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?/g;
 if(data.replace(re,'').replace(/[\s,]/g,''))throw Error('Invalid path characters');
 const tokens=data.match(re)??[];if(tokens.length>50000)throw Error('Path too complex');
 let i=0,cmd='',prev='',p:Point={x:0,y:0},lastControl:Point|undefined,c:Contour|undefined;
 const result:Contour[]=[];
 const read=()=>{const v=Number(tokens[i++]);if(!Number.isFinite(v)||Math.abs(v)>1e7)throw Error('Invalid path coordinate');return v;};
 const add=(q:Point,a?:Point,b?:Point)=>{if(!c||c.closed)throw Error('Path must start with move');const previous=c.anchors.at(-1)!;if(a)previous.outgoing=a;c.anchors.push({point:q,...(b?{incoming:b}:{})});p=q;};
 while(i<tokens.length){if(/^[A-Za-z]$/.test(tokens[i]))cmd=tokens[i++];if(!cmd)throw Error('Missing path command');const op=cmd.toUpperCase(),rel=cmd!==op,base=p;
  const point=():Point=>({x:read()+(rel?base.x:0),y:read()+(rel?base.y:0)});
  if(op==='M'){p=point();c={anchors:[{point:p}],closed:false};result.push(c);cmd=rel?'l':'L';}
  else if(op==='Z'){if(!c||c.closed)throw Error('Invalid close');const first=c.anchors[0],last=c.anchors.at(-1)!;if(c.anchors.length>1&&same(first.point,last.point)){first.incoming=last.incoming;c.anchors.pop();}c.closed=true;p=first.point;cmd='';}
  else if(op==='L')add(point());
  else if(op==='H')add({x:read()+(rel?p.x:0),y:p.y});
  else if(op==='V')add({x:p.x,y:read()+(rel?p.y:0)});
  else if(op==='C'||op==='S'){const a=op==='C'?point():prev==='C'||prev==='S'?reflected(p,lastControl!):copy(p),b=point(),q=point();add(q,a,b);lastControl=b;}
  else if(op==='Q'||op==='T'){const a=op==='Q'?point():prev==='Q'||prev==='T'?reflected(p,lastControl!):copy(p),q=point();add(q,lerp(p,a,2/3),lerp(q,a,2/3));lastControl=a;}
  else if(op==='A'){const rx=read(),ry=read(),angle=read(),large=read(),sweep=read(),q=point();const curves=arcCubics(p,q,rx,ry,angle,large,sweep);if(curves.length){for(const [a,b,end] of curves)add(end,a,b);}else if(!same(p,q))add(q);}
  else throw Error('Unsupported path command');
  prev=op;
 }
 if(result.some(x=>!x.anchors.length))throw Error('Empty path contour');
 return result;
}
export function mapContours(contours:Contour[],map:(p:Point)=>Point):Contour[]{return contours.map(c=>({closed:c.closed,anchors:c.anchors.map(a=>({point:map(a.point),...(a.incoming?{incoming:map(a.incoming)}:{}),...(a.outgoing?{outgoing:map(a.outgoing)}:{})}))}));}
const fmt=(n:number)=>String(Math.round(n*1e9)/1e9);
const pair=(p:Point)=>fmt(p.x)+' '+fmt(p.y);
export function serializePath(contours:Contour[]):string {
 return contours.filter(c=>c.anchors.length).map(c=>{
  const a=c.anchors;let d='M '+pair(a[0].point);
  const segment=(x:Anchor,y:Anchor)=>x.outgoing||y.incoming?' C '+pair(x.outgoing??x.point)+' '+pair(y.incoming??y.point)+' '+pair(y.point):' L '+pair(y.point);
  for(let i=1;i<a.length;i++)d+=segment(a[i-1],a[i]);
  if(c.closed){if(a.at(-1)!.outgoing||a[0].incoming)d+=segment(a.at(-1)!,a[0]);d+=' Z';}
  return d;
 }).join(' ');
}
/** Node-local logical coordinates, not normalized SVG percentages. */
export function editableContours(node:SceneNode):Contour[]{
 const {width:w,height:h}=node;
 if(node.type==='path')return mapContours(parseEditablePath(node.pathData??''),p=>({x:p.x*w/100,y:p.y*h/100}));
 if(node.type==='ellipse'){const k=.5522847498307936;return parseEditablePath(`M ${w/2} 0 C ${w/2*(1+k)} 0 ${w} ${h/2*(1-k)} ${w} ${h/2} C ${w} ${h/2*(1+k)} ${w/2*(1+k)} ${h} ${w/2} ${h} C ${w/2*(1-k)} ${h} 0 ${h/2*(1+k)} 0 ${h/2} C 0 ${h/2*(1-k)} ${w/2*(1-k)} 0 ${w/2} 0 Z`);}
 if(node.type==='rectangle'){
  const rx=Math.max(0,Math.min(node.cornerRadius??0,w/2)),ry=Math.max(0,Math.min(node.cornerRadius??0,h/2)),kx=rx*.5522847498307936,ky=ry*.5522847498307936;
  if(!rx||!ry)return parseEditablePath(`M 0 0 L ${w} 0 L ${w} ${h} L 0 ${h} Z`);
  return parseEditablePath(`M ${rx} 0 L ${w-rx} 0 C ${w-rx+kx} 0 ${w} ${ry-ky} ${w} ${ry} L ${w} ${h-ry} C ${w} ${h-ry+ky} ${w-rx+kx} ${h} ${w-rx} ${h} L ${rx} ${h} C ${rx-kx} ${h} 0 ${h-ry+ky} 0 ${h-ry} L 0 ${ry} C 0 ${ry-ky} ${rx-kx} 0 ${rx} 0 Z`);
 }
 throw Error('Select a vector shape');
}
/** Rebase to the control hull while preserving every point in parent space. */
export function pathPatch(contours:Contour[],basis:Matrix=[1,0,0,1,0,0]):Pick<SceneNode,'width'|'height'|'transform'|'pathData'>{
 const all=contours.flatMap(c=>c.anchors.flatMap(a=>[a.point,...(a.incoming?[a.incoming]:[]),...(a.outgoing?[a.outgoing]:[])]));
 if(!all.length||all.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)))throw Error('Empty or invalid vector path');
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 for(const p of all){minX=Math.min(minX,p.x);minY=Math.min(minY,p.y);maxX=Math.max(maxX,p.x);maxY=Math.max(maxY,p.y);}
 const width=Math.max(1,maxX-minX),height=Math.max(1,maxY-minY),x=(minX+maxX-width)/2,y=(minY+maxY-height)/2;
 return {width,height,transform:[basis[0],basis[1],basis[2],basis[3],basis[4]+basis[0]*x+basis[2]*y,basis[5]+basis[1]*x+basis[3]*y],pathData:serializePath(mapContours(contours,p=>({x:(p.x-x)/width*100,y:(p.y-y)/height*100})))};
}
export function moveAnchor(a:Anchor,p:Point){const dx=p.x-a.point.x,dy=p.y-a.point.y;a.point=copy(p);for(const q of [a.incoming,a.outgoing])if(q){q.x+=dx;q.y+=dy;}}
export function moveControl(a:Anchor,side:'incoming'|'outgoing',p:Point,independent=false){
 const opposite=side==='incoming'?'outgoing':'incoming';const old=a[side],other=a[opposite],v={x:p.x-a.point.x,y:p.y-a.point.y};
 const aligned=old&&other&&Math.abs((old.x-a.point.x)*(other.y-a.point.y)-(old.y-a.point.y)*(other.x-a.point.x))<1e-6&&((old.x-a.point.x)*(other.x-a.point.x)+(old.y-a.point.y)*(other.y-a.point.y))<=0;
 a[side]=copy(p);if(!independent&&aligned&&other){const l=Math.hypot(v.x,v.y),len=Math.hypot(other.x-a.point.x,other.y-a.point.y);a[opposite]=l?{x:a.point.x-v.x/l*len,y:a.point.y-v.y/l*len}:copy(a.point);}
}
export function setAnchorMode(c:Contour,index:number,mode:'corner'|'smooth'){
 const a=c.anchors[index];if(!a)throw Error('Invalid anchor');
 if(mode==='corner'){delete a.incoming;delete a.outgoing;return;}
 const prev=c.anchors[index-1]??(c.closed?c.anchors.at(-1):undefined),next=c.anchors[index+1]??(c.closed?c.anchors[0]:undefined);
 const v=next&&prev?{x:next.point.x-prev.point.x,y:next.point.y-prev.point.y}:next?{x:next.point.x-a.point.x,y:next.point.y-a.point.y}:prev?{x:a.point.x-prev.point.x,y:a.point.y-prev.point.y}:{x:1,y:0};
 const length=Math.hypot(v.x,v.y)||1;const unit={x:v.x/length,y:v.y/length};
 if(prev){const l=Math.hypot(a.point.x-prev.point.x,a.point.y-prev.point.y)/3;a.incoming={x:a.point.x-unit.x*l,y:a.point.y-unit.y*l};}
 if(next){const l=Math.hypot(a.point.x-next.point.x,a.point.y-next.point.y)/3;a.outgoing={x:a.point.x+unit.x*l,y:a.point.y+unit.y*l};}
}
export function splitSegment(c:Contour,index:number,t:number):number{
 const a=c.anchors[index],b=c.anchors[(index+1)%c.anchors.length];if(!a||!b||(!c.closed&&index===c.anchors.length-1)||!(t>0&&t<1))throw Error('Invalid segment');
 let middle:Anchor;
 if(a.outgoing||b.incoming){const u=lerp(a.point,a.outgoing??a.point,t),v=lerp(a.outgoing??a.point,b.incoming??b.point,t),w=lerp(b.incoming??b.point,b.point,t),q=lerp(u,v,t),r=lerp(v,w,t);middle={point:lerp(q,r,t),incoming:q,outgoing:r};a.outgoing=u;b.incoming=w;}
 else middle={point:lerp(a.point,b.point,t)};
 c.anchors.splice(index+1,0,middle);return index+1;
}
export function nearestSegment(contours:Contour[],target:Point):{contour:number;index:number;t:number;distance:number}|null{
 let best:{contour:number;index:number;t:number;distance:number}|null=null;
 contours.forEach((c,ci)=>{for(let i=0;i<c.anchors.length-(c.closed?0:1);i++){const a=c.anchors[i],b=c.anchors[(i+1)%c.anchors.length],curve=!!(a.outgoing||b.incoming),steps=curve?48:1;
  const at=(t:number)=>{if(!curve)return lerp(a.point,b.point,t);const p=lerp(a.point,a.outgoing??a.point,t),q=lerp(a.outgoing??a.point,b.incoming??b.point,t),r=lerp(b.incoming??b.point,b.point,t);return lerp(lerp(p,q,t),lerp(q,r,t),t);};
  let p=at(0);for(let j=1;j<=steps;j++){const q=at(j/steps),dx=q.x-p.x,dy=q.y-p.y,den=dx*dx+dy*dy,k=den?Math.max(0,Math.min(1,((target.x-p.x)*dx+(target.y-p.y)*dy)/den)):0,distance=Math.hypot(target.x-p.x-k*dx,target.y-p.y-k*dy);if(!best||distance<best.distance)best={contour:ci,index:i,t:Math.max(.0001,Math.min(.9999,(j-1+k)/steps)),distance};p=q;}
 }});return best;
}
