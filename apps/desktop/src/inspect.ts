import { nodeBounds, type DesignDocument, type SceneNode } from '@design-ex/document-model';
const number=(n:number)=>+n.toFixed(3);
export function inspectNode(doc:DesignDocument,n:SceneNode){
 const b=nodeBounds(doc,n.id);
 const properties={name:n.name,type:n.type,parent:n.parentId?doc.nodes[n.parentId].name:null,width:n.width,height:n.height,transform:n.transform,worldBounds:b,fill:n.fill,fillGradient:n.fillGradient,stroke:n.stroke,strokeWidth:n.strokeWidth,opacity:n.opacity,cornerRadius:n.cornerRadius,blendMode:n.blendMode,clip:n.clip,layout:n.layout,layoutItem:n.layoutItem,constraints:n.constraints,text:n.text,fontSize:n.fontSize,fontFamily:n.fontFamily,characterStyle:n.characterStyle,paragraphFormat:n.paragraphFormat,textRuns:n.textRuns,asset:n.assetId?doc.assets[n.assetId]:undefined,raster:n.raster?{pixelWidth:n.raster.pixelWidth,pixelHeight:n.raster.pixelHeight,tileCount:Object.keys(n.raster.tiles).length}:undefined,imageEffects:n.imageEffects,mask:n.mask?{enabled:n.mask.enabled,inverted:n.mask.inverted,density:n.mask.density,tileCount:Object.keys(n.mask.data.tiles).length}:undefined,bindings:n.bindings,component:n.component,instanceOf:n.instanceOf,interactions:doc.prototype?.interactions.filter(e=>e.sourceId===n.id)};
 const lines=['position: absolute;','left: 0;','top: 0;', 'box-sizing: border-box;', 'transform-origin: 0 0;', 'transform: matrix('+n.transform.map(number).join(', ')+');','width: '+number(n.width)+'px;','height: '+number(n.height)+'px;','opacity: '+number(n.opacity)+';'];
 if(n.type==='text'){
  lines.push('font-size: '+number(n.fontSize??16)+'px;','color: '+n.fill+';','white-space: pre-wrap;');
 }else if(n.type!=='group'&&n.type!=='image'&&n.type!=='raster'&&n.type!=='path'){
  if(!n.fillGradient)lines.push('background-color: '+n.fill+';');
  if(n.strokeWidth>0&&n.stroke!=='transparent')lines.push('border: '+number(n.strokeWidth)+'px solid '+n.stroke+';');
  if(n.type==='ellipse')lines.push('border-radius: 50%;');else if(n.cornerRadius)lines.push('border-radius: '+number(n.cornerRadius)+'px;');
 }
 if(n.clip)lines.push('overflow: hidden;');if(n.blendMode!=='normal')lines.push('mix-blend-mode: '+n.blendMode+';');
 return {properties,css:lines.join('\n'),json:JSON.stringify(properties,null,2)};
}
