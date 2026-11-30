import { TILE_SIZE, tileCoordinates, tileDimensions, imageEffectsActive, maskActive, processImageTile, processedTileKeys, createPhotoPipeline, type RasterData, type PixelTile } from '@design-ex/document-model';
import { createDocument,createNode,validateDocument,parseEditablePath,pathPatch,mapContours,editableContours,serializePath,multiply,identity,styledSegments,validColor,validateGradient,type SceneNode,type Matrix,type AssetStore,type DesignDocument,type FillGradient,type CharacterStyle,type ParagraphFormat,type TextRun } from '@design-ex/document-model';
import { sha256,validateImageBytes,decodeTilePNG,encodeTilePNG } from '@design-ex/file-format';
import { exportBounds } from '@design-ex/render-engine';
export const MAX_SVG_BYTES=16*1024*1024;
const NS='http://www.w3.org/2000/svg';
const esc=(s:unknown)=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
const fmt=(n:number)=>String(Math.round(n*1e9)/1e9);
const matrix=(m:Matrix)=>'matrix('+m.map(fmt).join(' ')+')';
const numberPattern=/[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?/g;
function numbers(s:string):number[]{const values=(s.match(numberPattern)??[]).map(Number);if(s.replace(numberPattern,'').replace(/[\s,]/g,'')||values.some(v=>!Number.isFinite(v)||Math.abs(v)>1e8))throw Error('Invalid SVG numbers');return values;}
function number(s:string|null,fallback=0):number{if(s===null)return fallback;const match=s.trim().match(/^([-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?)(?:px)?$/);if(!match)throw Error('Unsupported SVG length: '+s.slice(0,60));const n=Number(match[1]);if(!Number.isFinite(n)||Math.abs(n)>1e8)throw Error('Invalid SVG length');return n;}
function fraction(s:string|null,fallback:number):number{if(s===null)return fallback;return s.trim().endsWith('%')?number(s.trim().slice(0,-1))/100:number(s);}
export function parseTransform(s:string|null):Matrix{
 let result=identity();if(!s)return result;let tail=s;
 const re=/^\s*,?\s*([a-zA-Z]+)\s*\(([^()]*)\)/;
 while(tail.trim()){const m=tail.match(re);if(!m)throw Error('Unsupported SVG transform');tail=tail.slice(m[0].length);const a=numbers(m[2]);let t:Matrix;
  if(m[1]==='matrix'&&a.length===6)t=a as Matrix;
  else if(m[1]==='translate'&&(a.length===1||a.length===2))t=[1,0,0,1,a[0],a[1]??0];
  else if(m[1]==='scale'&&(a.length===1||a.length===2))t=[a[0],0,0,a[1]??a[0],0,0];
  else if(m[1]==='rotate'&&(a.length===1||a.length===3)){const c=Math.cos(a[0]*Math.PI/180),s=Math.sin(a[0]*Math.PI/180),x=a[1]??0,y=a[2]??0;t=[c,s,-s,c,x-c*x+s*y,y-s*x-c*y];}
  else if(m[1]==='skewX'&&a.length===1)t=[1,0,Math.tan(a[0]*Math.PI/180),1,0,0];
  else if(m[1]==='skewY'&&a.length===1)t=[1,Math.tan(a[0]*Math.PI/180),0,1,0,0];
  else throw Error('Unsupported SVG transform: '+m[1]);
  result=multiply(result,t);
 }
 return result;
}
const inheritedKeys=['fill','stroke','stroke-width','fill-opacity','stroke-opacity','font-family','font-size','text-anchor','direction','letter-spacing','word-spacing','text-decoration','fill-rule','stroke-linecap','stroke-linejoin'] as const;
const acceptedStyle=new Set([...inheritedKeys,'opacity','display','visibility','stop-color','stop-opacity','mix-blend-mode','isolation']);
const styleMap=(e:Element):Record<string,string>=>{
 const values:Record<string,string>={};for(const name of acceptedStyle){const v=e.getAttribute(name);if(v!==null)values[name]=v.trim();}
 const inline=e.getAttribute('style');if(inline)for(const entry of inline.split(';').filter(x=>x.trim())){const pos=entry.indexOf(':');if(pos<1)throw Error('Invalid inline SVG style');const k=entry.slice(0,pos).trim(),v=entry.slice(pos+1).trim();if(!acceptedStyle.has(k))throw Error('Unsupported SVG style: '+k);values[k]=v;}
 if(values.isolation!==undefined&&values.isolation!=='isolate'&&values.isolation!=='auto')throw Error('Unsupported SVG isolation value');
 return values;
};
// Isolation is a container's own compositing boundary, never inherited paint.
const isolationPatch=(style:Record<string,string>):Pick<SceneNode,'isolation'>=>style.isolation?{isolation:style.isolation as 'isolate'|'auto'}:{};
function rgbaColor(input:string,opacity=1):string{
 const s=input.trim().toLowerCase();if(s==='none'||s==='transparent')return 'transparent';
 let hex:string;
 if(/^#[0-9a-f]{3,4}$/.test(s))hex='#'+s.slice(1).split('').map(v=>v+v).join('');
 else if(/^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(s))hex=s;
 else {const rgb=s.match(/^rgba?\(([^)]+)\)$/);if(rgb){const v=rgb[1].split(',').map(x=>x.trim());if(v.length!==3&&v.length!==4)throw Error('Invalid SVG color');
   const c=v.slice(0,3).map(x=>Math.round(Math.min(255,Math.max(0,x.endsWith('%')?number(x.slice(0,-1))*2.55:number(x)))));const a=v.length===4?Math.round(Math.min(1,Math.max(0,fraction(v[3],1)))*255):255;hex='#'+[...c,a].map(n=>n.toString(16).padStart(2,'0')).join('');
  }else{const map:Record<string,string>={black:'#000000',white:'#ffffff',red:'#ff0000',green:'#008000',blue:'#0000ff',yellow:'#ffff00',gray:'#808080',grey:'#808080',orange:'#ffa500',purple:'#800080',navy:'#000080',teal:'#008080',cyan:'#00ffff',magenta:'#ff00ff',silver:'#c0c0c0',lime:'#00ff00',aqua:'#00ffff',fuchsia:'#ff00ff',maroon:'#800000',olive:'#808000'};hex=map[s];if(!hex)throw Error('Unsupported SVG color: '+s.slice(0,60));}}
 const alpha=(hex.length===9?parseInt(hex.slice(7),16):255)*opacity;if(!Number.isFinite(alpha)||opacity<0||opacity>1)throw Error('Invalid SVG opacity');
 return hex.slice(0,7)+(Math.round(alpha)===255?'':Math.round(alpha).toString(16).padStart(2,'0'));
}
function checkedOpacity(v:string|undefined):number{const n=fraction(v??null,1);if(n<0||n>1)throw Error('Invalid SVG opacity');return n;}
function safeName(s:string|undefined,fallback:string){return (s||fallback).slice(0,1024);}
const shapes=new Set(['rect','circle','ellipse','path','line','polygon','polyline','g','text','tspan','image']);
const allowed=new Set(['svg','defs','linearGradient','radialGradient','stop','clipPath','title','desc',...shapes]);
const geometryAttributes=new Set(['id','x','y','width','height','rx','ry','cx','cy','r','d','points','x1','y1','x2','y2','fx','fy','offset','gradientUnits','gradientTransform','spreadMethod','transform','viewBox','preserveAspectRatio','href','style','clip-path','clipPathUnits','textLength','lengthAdjust','dy','xmlns','version','xml:space','data-ex-frame','data-ex-text','data-ex-name','data-ex-size','data-ex-gradient','data-ex-path']);
function preflight(root:Element){
 if(root.localName!=='svg'||(root.namespaceURI&&root.namespaceURI!==NS))throw Error('Not an SVG document');
 const stack:[Element,number][]=[[root,0]];let count=0;const ids=new Set<string>();
 while(stack.length){const [el,depth]=stack.pop()!;if(++count>20000||depth>100)throw Error('SVG exceeds element or nesting limit');if(!allowed.has(el.localName)||el.namespaceURI!==root.namespaceURI)throw Error('Unsupported SVG element: '+el.localName);
  for(const a of Array.from(el.attributes)){if(a.name.startsWith('xmlns'))continue;if(/^on/i.test(a.name)||(!geometryAttributes.has(a.name)&&!geometryAttributes.has(a.localName)&&!acceptedStyle.has(a.name)))throw Error('Unsupported SVG attribute: '+a.name);
   if(a.localName==='href'&&!(el.localName==='image'&&/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=\s]+$/.test(a.value)))throw Error('External SVG resources are not supported');}
  const id=el.getAttribute('id');if(id){if(ids.has(id))throw Error('Duplicate SVG id');ids.add(id);}
  for(const child of Array.from(el.children))stack.push([child,depth+1]);
 }
}
function readGradient(e:Element,opacity:number):FillGradient{
 const marker=e.getAttribute('data-ex-gradient');if(marker){
  const g=JSON.parse(marker) as FillGradient;validateGradient(g);
  return {...g,stops:g.stops.map(s=>({offset:s.offset,color:rgbaColor(s.color,opacity)}))};
 }
 if(e.hasAttribute('gradientTransform')||e.getAttribute('gradientUnits')==='userSpaceOnUse'||(e.getAttribute('spreadMethod')??'pad')!=='pad')throw Error('Only untransformed object-bounding-box SVG gradients are supported');
 const radial=e.localName==='radialGradient';
 const start=radial?{x:fraction(e.getAttribute('cx'),.5),y:fraction(e.getAttribute('cy'),.5)}:{x:fraction(e.getAttribute('x1'),0),y:fraction(e.getAttribute('y1'),0)};
 const end=radial?{x:start.x+fraction(e.getAttribute('r'),.5),y:start.y}:{x:fraction(e.getAttribute('x2'),1),y:fraction(e.getAttribute('y2'),0)};
 if(radial&&(fraction(e.getAttribute('fx'),start.x)!==start.x||fraction(e.getAttribute('fy'),start.y)!==start.y))throw Error('Off-center radial gradient is unsupported');
 const stops=Array.from(e.children).map(stop=>{if(stop.localName!=='stop')throw Error('Invalid SVG gradient');const s=styleMap(stop);return {offset:Math.min(1,Math.max(0,fraction(stop.getAttribute('offset'),0))),color:rgbaColor(s['stop-color']??'black',opacity*checkedOpacity(s['stop-opacity']))};});
 let previous=0;for(const stop of stops){stop.offset=Math.max(previous,stop.offset);previous=stop.offset;}
 const result:FillGradient={kind:radial?'radial':'linear',start,end,stops};validateGradient(result);return result;
}
const attr=(e:Element,k:string,f=0)=>number(e.getAttribute(k),f);
function decodeDataUri(uri:string):{mime:'image/png'|'image/jpeg';bytes:Uint8Array}{
 const m=uri.match(/^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=\s]+)$/);if(!m)throw Error('External SVG images are not supported');const raw=atob(m[2].replace(/\s/g,''));return {mime:m[1] as 'image/png'|'image/jpeg',bytes:Uint8Array.from(raw,c=>c.charCodeAt(0))};
}
/** Never attach the parsed XML to the live DOM, fetch a reference or execute style. */
export async function importSvg(bytes:Uint8Array,name='Imported SVG'):Promise<{document:DesignDocument;assets:AssetStore}>{
 if(!bytes.length||bytes.length>MAX_SVG_BYTES)throw Error('SVG exceeds import limit (16 MiB)');
 const xml=new TextDecoder('utf-8',{fatal:true}).decode(bytes);if(/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(xml))throw Error('SVG declarations or external stylesheets are not supported');
 const parsed=new DOMParser().parseFromString(xml,'image/svg+xml');if(parsed.querySelector('parsererror'))throw Error('Invalid SVG XML');const root=parsed.documentElement;preflight(root);
 const doc=createDocument(name.slice(0,1024)),page=doc.nodes[doc.pageIds[0]],assets:AssetStore=new Map(),defs=new Map<string,Element>();
 for(const e of Array.from(root.querySelectorAll('linearGradient,radialGradient,clipPath'))){const id=e.getAttribute('id');if(!id)throw Error('SVG definition requires an id');defs.set(id,e);}
 function add(node:SceneNode,parent:SceneNode){node.parentId=parent.id;doc.nodes[node.id]=node;parent.children.push(node.id);return node;}
 function paint(e:Element,s:Record<string,string>):Partial<SceneNode>{
  const fill=s.fill??'black',gradientRef=fill.match(/^url\(#([^)]+)\)$/),opacity=checkedOpacity(s['fill-opacity']);let fillGradient:FillGradient|undefined;
  if(gradientRef){const d=defs.get(gradientRef[1]);if(!d||!['linearGradient','radialGradient'].includes(d.localName))throw Error('Unknown SVG gradient');fillGradient=readGradient(d,opacity);}
  else if(fill.includes('url('))throw Error('External SVG fills are unsupported');
  if(s['fill-rule']&&!['nonzero','evenodd'].includes(s['fill-rule']))throw Error('Unknown SVG fill rule');
  if(s['stroke-linecap']&&!['round','butt'].includes(s['stroke-linecap']))throw Error('Unsupported SVG stroke cap');
  if(s['stroke-linejoin']&&!['round','miter'].includes(s['stroke-linejoin']))throw Error('Unsupported SVG stroke join');
  return {fill:fillGradient?'transparent':rgbaColor(fill,opacity),...(fillGradient?{fillGradient}:{}),stroke:rgbaColor(s.stroke??'none',checkedOpacity(s['stroke-opacity'])),strokeWidth:s.stroke&&s.stroke!=='none'?number(s['stroke-width']??null,1):0,opacity:checkedOpacity(styleMap(e).opacity),visible:styleMap(e).display!=='none'&&styleMap(e).visibility!=='hidden',blendMode:(styleMap(e)['mix-blend-mode']??'normal') as SceneNode['blendMode']};
 }
 function textStyle(s:Record<string,string>):CharacterStyle{
  const style:CharacterStyle={};if(s['font-family'])style.fontFamily=s['font-family'].replace(/["']/g,'').split(',')[0].trim();if(s['font-size'])style.fontSize=number(s['font-size']);if(s.fill)style.color=rgbaColor(s.fill,checkedOpacity(s['fill-opacity']));if(s['text-decoration']){style.underline=s['text-decoration'].includes('underline');style.strike=s['text-decoration'].includes('line-through');}return style;
 }
 async function visit(e:Element,parent:SceneNode,inherited:Record<string,string>):Promise<void>{
  const tag=e.localName;if(['defs','title','desc'].includes(tag))return;if(!shapes.has(tag)||tag==='tspan')throw Error('Unsupported SVG structure: '+tag);
  const own=styleMap(e),s={...inherited,...own},nextInherited=Object.fromEntries(inheritedKeys.filter(k=>s[k]!==undefined).map(k=>[k,s[k]]));const name=safeName(e.getAttribute('data-ex-name')??e.getAttribute('id')??undefined,tag),base=parseTransform(e.getAttribute('transform'));
  const translated=(x:number,y:number)=>multiply(base,[1,0,0,1,x,y]);
  const clip=e.getAttribute('clip-path');
  if(tag==='g'){
   const marker=e.getAttribute('data-ex-frame');if(marker){
    const [w,h,clipFlag]=numbers(marker),items=Array.from(e.children),background=items[0],content=items[1];if(!background||background.localName!=='rect'||!content||content.localName!=='g'||items.length!==2||!(clipFlag===0||clipFlag===1)||w<=0||h<=0||attr(background,'width')!==w||attr(background,'height')!==h)throw Error('Invalid Design EX frame');
    const contentHasIsolation=content.hasAttribute('isolation')||/(?:^|;)\s*isolation\s*:/.test(content.getAttribute('style')??'');
    if(styleMap(background).isolation!==undefined||contentHasIsolation&&styleMap(content).isolation!==undefined)throw Error('SVG frame isolation must be declared on the frame group');
    const node=add(createNode('frame',{...paint(background,{...s,...styleMap(background)}),...isolationPatch(own),name,width:w,height:h,transform:base,opacity:checkedOpacity(own.opacity),blendMode:(own['mix-blend-mode']??'normal') as SceneNode['blendMode'],clip:clipFlag===1,cornerRadius:attr(background,'rx')}),parent);
    const ref=content.getAttribute('clip-path');if(clipFlag===1){const def=defs.get(ref?.match(/^url\(#([^)]+)\)$/)?.[1]??'');const r=def?.children[0];if(!r||def!.localName!=='clipPath'||r.localName!=='rect'||attr(r,'x')!==0||attr(r,'y')!==0||attr(r,'width')!==w||attr(r,'height')!==h)throw Error('Unsupported frame clipping');}
    else if(ref)throw Error('Unexpected SVG clipping');
    for(const child of Array.from(content.children))await visit(child,node,nextInherited);return;
   }
   if(clip)throw Error('Arbitrary SVG clipping is not supported');
   const node=add(createNode('group',{...isolationPatch(own),name,transform:base,width:0,height:0,opacity:checkedOpacity(own.opacity),visible:own.display!=='none'&&own.visibility!=='hidden',blendMode:(own['mix-blend-mode']??'normal') as SceneNode['blendMode']}),parent);
   for(const child of Array.from(e.children))await visit(child,node,nextInherited);return;
  }
  if(own.isolation!==undefined)throw Error('SVG isolation is supported only on container groups');
  if(clip&&!(tag==='text'&&e.hasAttribute('data-ex-text')))throw Error('Unsupported SVG clipping');
  let node:SceneNode;
  if(tag==='image'){
   const href=e.getAttribute('href')??e.getAttributeNS('http://www.w3.org/1999/xlink','href')??'',decoded=decodeDataUri(href),dim=validateImageBytes(decoded.bytes,decoded.mime),digest=await sha256(decoded.bytes),id='img-'+digest;assets.set(id,decoded.bytes);doc.assets[id]={id,name,mime:decoded.mime,...dim,byteLength:decoded.bytes.length,sha256:digest};
   const w=attr(e,'width',dim.width),h=attr(e,'height',dim.height);if(e.getAttribute('preserveAspectRatio')!=='none'&&Math.abs(w/h-dim.width/dim.height)>1e-6)throw Error('SVG image aspect-ratio fitting unsupported; use preserveAspectRatio="none"');
   node=createNode('image',{name,width:w,height:h,assetId:id,transform:translated(attr(e,'x'),attr(e,'y')),opacity:checkedOpacity(own.opacity),visible:own.display!=='none'&&own.visibility!=='hidden',blendMode:(own['mix-blend-mode']??'normal') as SceneNode['blendMode']});
  }else if(tag==='text'){
   const metadata=e.getAttribute('data-ex-text');if(metadata){
    let meta:unknown;try{meta=JSON.parse(metadata);}catch{throw Error('Invalid Design EX text metadata');}if(!meta||typeof meta!=='object'||Array.isArray(meta))throw Error('Invalid text metadata');
    const m=meta as Record<string,unknown>;if(!Object.keys(m).every(k=>['text','width','height','fontFamily','fontSize','fill','characterStyle','paragraphFormat','textRuns'].includes(k)))throw Error('Unknown text metadata');
    node=createNode('text',{...m as Partial<SceneNode>,name,transform:base,opacity:checkedOpacity(own.opacity),visible:own.display!=='none'&&own.visibility!=='hidden',blendMode:(own['mix-blend-mode']??'normal') as SceneNode['blendMode']});
   }else{
    if(clip||e.hasAttribute('textLength')||e.hasAttribute('lengthAdjust'))throw Error('Unsupported SVG text layout');const style=textStyle(s),fontSize=style.fontSize??16,fontFamily=style.fontFamily??'Noto Sans';let content='';const runs:TextRun[]=[];
    for(const child of Array.from(e.childNodes)){if(child.nodeType===3){content+=child.textContent??'';}else if(child.nodeType===1){const span=child as Element;if(span.localName!=='tspan'||span.children.length||['x','y','dx','dy','transform'].some(k=>span.hasAttribute(k)))throw Error('Positioned or nested SVG tspans are unsupported');
      const start=content.length;content+=span.textContent??'';if(content.length>start)runs.push({start,end:content.length,style:textStyle({...s,...styleMap(span)})});}}
    const align=s['text-anchor']==='middle'?'center':s['text-anchor']==='end'?'right':'left',width=Math.max(fontSize,content.length*fontSize*.8),height=Math.max(fontSize*1.8,(content.split('\n').length+1)*fontSize*1.2);
    const x=attr(e,'x')-(align==='center'?width/2:align==='right'?width:0),y=attr(e,'y')-fontSize;
    node=createNode('text',{name,text:content,width,height,fontSize,fontFamily,fill:style.color??'#000000',characterStyle:{underline:style.underline??false,strike:style.strike??false},textRuns:runs,paragraphFormat:{align,direction:s.direction==='rtl'?'rtl':s.direction==='ltr'?'ltr':'auto',letterSpacing:number(s['letter-spacing']??null),wordSpacing:number(s['word-spacing']??null)},transform:translated(x,y),opacity:checkedOpacity(own.opacity)});
   }
  }else{
   const appearance=paint(e,s);
   if(tag==='rect'){const w=attr(e,'width'),h=attr(e,'height'),rx=attr(e,'rx',attr(e,'ry')),ry=attr(e,'ry',rx);if(rx!==ry)throw Error('Distinct SVG rectangle corner radii are unsupported');node=createNode('rectangle',{...appearance,name,width:w,height:h,cornerRadius:rx,transform:translated(attr(e,'x'),attr(e,'y'))});}
   else if(tag==='circle'||tag==='ellipse'){const rx=attr(e,tag==='circle'?'r':'rx'),ry=attr(e,tag==='circle'?'r':'ry');node=createNode('ellipse',{...appearance,name,width:2*rx,height:2*ry,transform:translated(attr(e,'cx')-rx,attr(e,'cy')-ry)});}
   else{let d=e.getAttribute('d')??'';if(tag==='line')d='M '+attr(e,'x1')+' '+attr(e,'y1')+' L '+attr(e,'x2')+' '+attr(e,'y2');
    if(tag==='polygon'||tag==='polyline'){const points=numbers(e.getAttribute('points')??'');if(points.length<4||points.length%2)throw Error('Invalid SVG points');d='M '+points.slice(0,2).join(' ');for(let i=2;i<points.length;i+=2)d+=' L '+points.slice(i,i+2).join(' ');if(tag==='polygon')d+=' Z';}
    let geometry=pathPatch(parseEditablePath(d),base);
    const meta=e.getAttribute('data-ex-path');if(meta){const m=JSON.parse(meta);if(!m||typeof m!=='object'||!Object.keys(m).every(k=>['width','height','pathData'].includes(k))||typeof m.pathData!=='string')throw Error('Invalid path metadata');geometry={width:m.width,height:m.height,pathData:m.pathData,transform:base};}
    node=createNode('path',{...appearance,...geometry,name,fillRule:s['fill-rule']==='evenodd'?'evenodd':undefined,...(tag==='line'?{fill:'transparent',fillGradient:undefined}:{})});
   }
  }
  add(node,parent);
 }
 const rootStyle=styleMap(root);const view=root.getAttribute('viewBox');let frame:SceneNode;
 if(view){const v=numbers(view);if(v.length!==4||v[2]<=0||v[3]<=0)throw Error('Invalid SVG viewBox');const w=attr(root,'width',v[2]),h=attr(root,'height',v[3]);if(w<=0||h<=0)throw Error('Invalid SVG viewport');const ratio=root.getAttribute('preserveAspectRatio')??'xMidYMid meet';let sx=w/v[2],sy=h/v[3],dx=0,dy=0;
  if(ratio!=='none'){if(ratio!=='xMidYMid meet')throw Error('Unsupported SVG viewBox alignment');sx=sy=Math.min(sx,sy);dx=(w-v[2]*sx)/2;dy=(h-v[3]*sy)/2;}
  frame=add(createNode('frame',{...isolationPatch(rootStyle),name:'SVG viewport',width:w,height:h,fill:'transparent',clip:true}),page);
  const group=add(createNode('group',{name:'SVG content',width:0,height:0,transform:[sx,0,0,sy,dx-v[0]*sx,dy-v[1]*sy]}),frame);
  for(const child of Array.from(root.children))await visit(child,group,rootStyle);
 }else{const parent=rootStyle.isolation!==undefined?add(createNode('group',{...isolationPatch(rootStyle),name:'SVG content',width:0,height:0}),page):page;for(const child of Array.from(root.children))await visit(child,parent,rootStyle);}
 if(!page.children.length)throw Error('SVG contains no editable artwork');validateDocument(doc);return {document:doc,assets};
}
function encodeBase64(bytes:Uint8Array):string{let s='';for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384));return btoa(s);}
function svgColor(value:string){return value==='transparent'?'none':value;}
export interface SvgLine {start:number;end:number;baseline:number;left:number}
export function exportSvg(doc:DesignDocument,assets:AssetStore,pageId:string,nodeIds?:string[],layout?:(node:SceneNode)=>SvgLine[]):Uint8Array{
 validateDocument(doc);const selected=nodeIds?new Set(nodeIds):null,defs:string[]=[];let counter=0;
 const bounds=exportBounds(doc,pageId,selected??undefined);
 const common=(n:SceneNode)=>{const style=[n.blendMode!=='normal'?'mix-blend-mode:'+n.blendMode:'',n.isolation?'isolation:'+n.isolation:''].filter(Boolean).join(';');return ' transform="'+matrix(n.transform)+'" data-ex-name="'+esc(n.name)+'" opacity="'+n.opacity+'"'+(style?' style="'+style+'"':'');};
 function fill(n:SceneNode):string{
  const g=n.fillGradient;if(!g)return svgColor(n.fill);const id='ex-gradient-'+(++counter),stops=g.stops.map(s=>'<stop offset="'+fmt(s.offset)+'" stop-color="'+esc(s.color==='transparent'?'#000000':s.color)+'"'+(s.color==='transparent'?' stop-opacity="0"':'')+'/>').join('');
  const units=' gradientUnits="userSpaceOnUse" gradientTransform="matrix('+[n.width,0,0,n.height,0,0].join(' ')+')" data-ex-gradient="'+esc(JSON.stringify(g))+'"';
  defs.push(g.kind==='linear'?'<linearGradient id="'+id+'"'+units+' x1="'+g.start.x+'" y1="'+g.start.y+'" x2="'+g.end.x+'" y2="'+g.end.y+'">'+stops+'</linearGradient>':
   '<radialGradient id="'+id+'"'+units+' cx="'+g.start.x+'" cy="'+g.start.y+'" r="'+Math.hypot(g.end.x-g.start.x,g.end.y-g.start.y)+'">'+stops+'</radialGradient>');return 'url(#'+id+')';
 }
 const paint=(n:SceneNode)=>' fill="'+esc(fill(n))+'" stroke="'+esc(svgColor(n.stroke))+'" stroke-width="'+n.strokeWidth+'" stroke-linejoin="round" stroke-linecap="round"';
 const rect=(n:SceneNode)=>'<rect width="'+n.width+'" height="'+n.height+'" rx="'+(n.cornerRadius??0)+'"'+paint(n)+'/>';
 function clipRect(n:SceneNode){const id='ex-clip-'+(++counter);defs.push('<clipPath id="'+id+'"><rect width="'+n.width+'" height="'+n.height+'"/></clipPath>');return ' clip-path="url(#'+id+')"';}
 function draw(id:string,inside=false):string{
  const n=doc.nodes[id];if(!n.visible||!n.opacity)return '';const include=!selected||inside||selected.has(id),children=n.children.map(c=>draw(c,include)).join('');
  if(n.type==='page')return '<g'+common(n)+'>'+children+'</g>';
  if(!include&&!children)return '';
  if(n.type==='group')return '<g'+common(n)+'>'+children+'</g>';
  if(n.type==='frame'){if(!include){const clipped={...n,fill:'transparent',fillGradient:undefined,stroke:'transparent',strokeWidth:0};return '<g'+common(n)+' data-ex-frame="'+[n.width,n.height,n.clip?1:0].join(' ')+'">'+rect(clipped)+'<g'+(n.clip?clipRect(n):'')+'>'+children+'</g></g>';}return '<g'+common(n)+' data-ex-frame="'+[n.width,n.height,n.clip?1:0].join(' ')+'">'+rect(n)+'<g'+(n.clip?clipRect(n):'')+'>'+children+'</g></g>';}
  if(!include)return '';
  const attrs=common(n);
  if(n.type==='rectangle')return rect(n).replace('<rect','<rect'+attrs);
  if(n.type==='ellipse')return '<ellipse'+attrs+' cx="'+n.width/2+'" cy="'+n.height/2+'" rx="'+n.width/2+'" ry="'+n.height/2+'"'+paint(n)+'/>';
  if(n.type==='path')return '<path'+attrs+' data-ex-path="'+esc(JSON.stringify({width:n.width,height:n.height,pathData:n.pathData}))+'" fill-rule="'+(n.fillRule??'nonzero')+'" d="'+esc(serializePath(editableContours(n)))+'"'+paint(n)+'/>';
  if(n.type==='raster'&&n.raster){
   const r=n.raster,sx=n.width/r.pixelWidth,sy=n.height/r.pixelHeight,processed=!!n.photo||imageEffectsActive(n.imageEffects)||maskActive(n.mask);
   const cache=new Map<string,PixelTile>(),read=(data:RasterData,key:string)=>{const id=data.tiles[key];if(!id)return;const old=cache.get(id);if(old)return old;const a=doc.assets[id],bytes=assets.get(id);if(!a||!bytes)throw Error('Missing SVG raster tile');const tile=decodeTilePNG(bytes,a.width,a.height);if(cache.size>=32)cache.delete(cache.keys().next().value!);cache.set(id,tile);return tile;};
   const pipeline=n.photo?createPhotoPipeline(n,read):undefined;
   let output='',bytesTotal=0;
   for(const key of pipeline?.keys??processedTileKeys(r,n.imageEffects)){
    const [x,y]=tileCoordinates(key),d=tileDimensions(r,key);let bytes:Uint8Array|undefined;
    if(processed){const tile=pipeline?pipeline.read(key):processImageTile(r,key,k=>read(r,k),n.imageEffects,n.mask,k=>n.mask?read(n.mask.data,k):undefined);if(!tile)continue;let visible=false;for(let i=3;i<tile.data.length;i+=4)if(tile.data[i]){visible=true;break;}if(!visible)continue;bytes=encodeTilePNG(tile);}
    else bytes=assets.get(r.tiles[key]);
    if(!bytes)throw Error('Missing SVG raster tile');bytesTotal+=bytes.length;if(bytesTotal>MAX_SVG_BYTES*.7)throw Error('SVG raster export exceeds memory budget; export PNG instead');
    output+='<image x="'+x*TILE_SIZE*sx+'" y="'+y*TILE_SIZE*sy+'" width="'+d.width*sx+'" height="'+d.height*sy+'" preserveAspectRatio="none" href="data:image/png;base64,'+encodeBase64(bytes)+'"/>';
   }
   return '<g'+attrs+'>'+output+'</g>';
  }
  if(n.type==='image'||n.type==='raster'){const a=doc.assets[n.assetId!],bytes=assets.get(n.assetId!);if(!a||!bytes)throw Error('Missing SVG image resource');return '<image'+attrs+' width="'+n.width+'" height="'+n.height+'" preserveAspectRatio="none" href="data:'+a.mime+';base64,'+encodeBase64(bytes)+'"/>';}
  if(n.type==='text'){
   const text=n.text??'',p=n.paragraphFormat??{},meta={text,width:n.width,height:n.height,fontFamily:n.fontFamily,fontSize:n.fontSize,fill:n.fill,characterStyle:n.characterStyle,paragraphFormat:p,textRuns:n.textRuns};
   const lines=layout?.(n)??text.split('\n').map((line,i,a)=>{const start=a.slice(0,i).reduce((sum,l)=>sum+l.length+1,0);return {start,end:start+line.length,baseline:(i+1)*(n.fontSize??24)*(p.lineHeight??1.2),left:0};});
   const segments=styledSegments(text,n.textRuns??[]),body=lines.map(l=>{
    const content=segments.filter(s=>s.end>l.start&&s.start<l.end).map(s=>{const c={...n.characterStyle,...s.style};return '<tspan font-family="'+esc(c.fontFamily??n.fontFamily??'Noto Sans')+'" font-size="'+(c.fontSize??n.fontSize??24)+'" fill="'+esc(svgColor(c.color??n.fill))+'" text-decoration="'+([c.underline?'underline':'',c.strike?'line-through':''].filter(Boolean).join(' ')||'none')+'">'+esc(text.slice(Math.max(s.start,l.start),Math.min(s.end,l.end)).replace(/[\r\n]+$/,''))+'</tspan>';}).join('');
    return '<tspan x="'+fmt(l.left)+'" y="'+fmt(l.baseline)+'">'+content+'</tspan>';
   }).join('');
   return '<text'+attrs+clipRect(n)+' data-ex-text="'+esc(JSON.stringify(meta))+'" xml:space="preserve" direction="'+(p.direction==='rtl'?'rtl':'ltr')+'" letter-spacing="'+(p.letterSpacing??0)+'" word-spacing="'+(p.wordSpacing??0)+'">'+body+'</text>';
  }
  return '';
 }
 const body=draw(pageId),xml='<svg xmlns="'+NS+'" width="'+bounds.width+'" height="'+bounds.height+'" viewBox="'+[bounds.x,bounds.y,bounds.width,bounds.height].join(' ')+'"><defs>'+defs.join('')+'</defs>'+body+'</svg>';
 const bytes=new TextEncoder().encode(xml);if(bytes.length>MAX_SVG_BYTES)throw Error('SVG exceeds export limit (16 MiB)');return bytes;
}
