import {
  createDocument, createNode, createRasterData, defaultColorSettings, TILE_SIZE, tileKey,
  validateDocument, topLevelSelection, worldMatrix, effectiveState, type AssetStore, type DesignDocument, type SceneNode,
  type PixelTile, type Bounds, type InputColorProfile, type ColorSource,
} from '@design-ex/document-model';
import { encodeTilePNG, sha256, validateImageBytes } from '@design-ex/file-format';
import { exportBounds, type Renderer } from '@design-ex/render-engine';
import { readPsd, writePsd } from '../../../packages/file-format/src/psd';
import { readOra, writeOra } from '../../../packages/file-format/src/openraster';
import { writeRasterPdf, type RasterPdfPage } from '../../../packages/file-format/src/pdf';
import { encodeRgbaPNG, thumbnailPNG } from '../../../packages/file-format/src/raster-png';
import {
  inspectIccProfile, convertIccToSrgb, convertRgbToSrgb, createSrgbIccProfile,
  extractImageIccProfile, stripImageColorMetadata, profileToBase64,
} from '../../../packages/file-format/src/color-profile';
import { INTERCHANGE_LIMITS, checkExchangeSize, type ExchangeImage, type ExchangeLayer, type ExchangeWarning } from '../../../packages/file-format/src/interchange-types';
import { readPdfPages, type PdfImportOptions } from './pdf-exchange';

export type InterchangeFormat = 'psd' | 'ora' | 'pdf';
export interface ConversionReport { format: InterchangeFormat; direction: 'import'|'export'; name: string; layers: number; pages: number; warnings: ExchangeWarning[] }
export interface InterchangeImportOptions extends PdfImportOptions { untaggedProfile?: InputColorProfile; assumeUnsupportedProfile?: boolean }
export interface ImportedInterchange { document: DesignDocument; assets: AssetStore; report: ConversionReport }

export function interchangeFormat(name: string): InterchangeFormat | undefined {
  const extension = name.toLowerCase().split('.').pop(); return extension === 'psd' || extension === 'ora' || extension === 'pdf' ? extension : undefined;
}
function addNode(doc: DesignDocument, parent: SceneNode, node: SceneNode): SceneNode {
  node.parentId=parent.id;doc.nodes[node.id]=node;parent.children.push(node.id);return node;
}
async function addPixels(doc: DesignDocument, assets: AssetStore, parent: SceneNode, pixels: PixelTile, name: string, geometry: Partial<SceneNode>={}): Promise<SceneNode> {
  checkExchangeSize(pixels.width,pixels.height);
  if(pixels.data.length!==pixels.width*pixels.height*4)throw Error('Invalid imported pixel buffer');
  const raster=createRasterData(pixels.width,pixels.height);
  for(let y=0;y<pixels.height;y+=TILE_SIZE)for(let x=0;x<pixels.width;x+=TILE_SIZE){
    const width=Math.min(TILE_SIZE,pixels.width-x),height=Math.min(TILE_SIZE,pixels.height-y),data=new Uint8Array(width*height*4);let nonempty=false;
    for(let row=0;row<height;row++){const slice=pixels.data.subarray(((y+row)*pixels.width+x)*4,((y+row)*pixels.width+x+width)*4);data.set(slice,row*width*4);for(let a=3;a<slice.length;a+=4)if(slice[a])nonempty=true;}
    if(!nonempty)continue;
    const encoded=encodeTilePNG({width,height,data}),digest=await sha256(encoded),id='tile-'+digest;
    if(!assets.has(id)){assets.set(id,encoded);doc.assets[id]={id,name:name.slice(0,1024),mime:'image/png',width,height,byteLength:encoded.length,sha256:digest};}
    raster.tiles[tileKey(x/TILE_SIZE,y/TILE_SIZE)]=id;
  }
  return addNode(doc,parent,createNode('raster',{name:name.slice(0,1024)||'Layer',width:pixels.width,height:pixels.height,fill:'transparent',raster,...geometry}));
}
function pngTags(bytes: Uint8Array): Set<string> {
  const names=new Set<string>(),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let at=8;
  while(at+12<=bytes.length){const size=view.getUint32(at);if(at+size+12>bytes.length)break;names.add(String.fromCharCode(...bytes.subarray(at+4,at+8)));at+=size+12;}return names;
}
async function decodePngPixels(bytes: Uint8Array): Promise<PixelTile> {
  const {width,height}=validateImageBytes(bytes,'image/png',{maxBytes:INTERCHANGE_LIMITS.fileBytes});checkExchangeSize(width,height);
  const raw=stripImageColorMetadata(bytes,'image/png'),blob=new Blob([new Uint8Array(raw)],{type:'image/png'});
  let bitmap:ImageBitmap|undefined,img:HTMLImageElement|undefined,url:string|undefined;
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  try{
    if(typeof createImageBitmap==='function')try{bitmap=await createImageBitmap(blob,{colorSpaceConversion:'none',premultiplyAlpha:'none'});}catch{/* WebKit fallback */}
    if(!bitmap){url=URL.createObjectURL(blob);img=new Image();img.src=url;await img.decode();}
    const ctx=canvas.getContext('2d',{willReadFrequently:true,colorSpace:'srgb'});if(!ctx)throw Error('Image decoder unavailable');ctx.drawImage(bitmap??img!,0,0);
    const image=ctx.getImageData(0,0,width,height);return {width,height,data:new Uint8Array(image.data.buffer)};
  }finally{bitmap?.close();if(url)URL.revokeObjectURL(url);canvas.width=canvas.height=1;}
}
function profileConversion(profile: Uint8Array|undefined, fallback: InputColorProfile, assumeUnsupported: boolean, warnings: ExchangeWarning[], layer?:string): {convert:(pixels:PixelTile)=>PixelTile;source:ColorSource} {
  if(profile){
    const info=inspectIccProfile(profile),iccBase64=profileToBase64(profile);
    if(!info.supported){
      if(!assumeUnsupported)throw Error(`Unsupported color profile “${info.name}”: ${info.reason}. Enable the explicit sRGB assumption in import options to continue.`);
      warnings.push({code:'profile-assumed',layer,message:`Pixel values tagged with the unsupported profile “${info.name}” were explicitly assumed to be sRGB. Appearance may differ.`});
      return {convert:p=>p,source:{name:info.name,treatment:'assumed-srgb',iccBase64}};
    }
    warnings.push({code:'profile-converted',layer,message:`Converted “${info.name}” to sRGB using relative colorimetric RGB matrix/TRC conversion; colors outside sRGB are clipped.`});
    return {convert:p=>convertIccToSrgb(p,profile),source:{name:info.name,treatment:'converted',iccBase64}};
  }
  if(fallback!=='srgb')warnings.push({code:'untagged-converted',layer,message:`Untagged RGB pixels were assigned ${fallback} and converted to sRGB.`});
  return {convert:p=>fallback==='srgb'?p:convertRgbToSrgb(p,fallback),source:{name:fallback,treatment:fallback==='srgb'?'assumed-srgb':'converted'}};
}
export async function importInterchange(bytes: Uint8Array, name: string, options: InterchangeImportOptions={}): Promise<ImportedInterchange> {
  const format=interchangeFormat(name);if(!format)throw Error('Choose a PSD, ORA or PDF document');
  if(!bytes.length||bytes.length>INTERCHANGE_LIMITS.fileBytes)throw Error('Import exceeds the 256 MiB file limit');
  const doc=createDocument(name.replace(/\.(psd|ora|pdf)$/i,'').slice(0,1024)),assets:AssetStore=new Map(),fallback=options.untaggedProfile??'srgb';
  doc.colorSettings={...defaultColorSettings(),untaggedProfile:fallback};
  let layerCount=0;const warnings:ExchangeWarning[]=[];
  if(format==='pdf'){
    const result=await readPdfPages(bytes,options);warnings.push(...result.warnings);
    for(let i=0;i<result.pages.length;i++){
      const item=result.pages[i],page=i===0?doc.nodes[doc.pageIds[0]]:createNode('page',{name:item.name,width:0,height:0});
      if(i){doc.nodes[page.id]=page;doc.pageIds.push(page.id);}page.name=item.name;
      const frame=addNode(doc,page,createNode('frame',{name:item.name,width:item.width,height:item.height,fill:'transparent',clip:true}));
      await addPixels(doc,assets,frame,item.pixels,item.name,{width:item.width,height:item.height});layerCount++;
    }
    doc.colorSettings.source={name:'PDF color spaces (PDF.js)',treatment:'converted'};
  }else{
    const result=format==='psd'?readPsd(bytes,name):await readOra(bytes,name),image=result.value;
    warnings.push(...result.warnings);checkExchangeSize(image.width,image.height);
    const conversion=profileConversion(image.iccProfile,fallback,!!options.assumeUnsupportedProfile,warnings);
    doc.colorSettings.source=conversion.source;
    const page=doc.nodes[doc.pageIds[0]],frame=addNode(doc,page,createNode('frame',{name:doc.name,width:image.width,height:image.height,fill:'transparent',clip:true}));
    let totalPixels=0;const pngSources=new Map<string,ColorSource>();
    async function visit(layer: ExchangeLayer,parent:SceneNode,depth:number):Promise<void>{
      if(++layerCount>INTERCHANGE_LIMITS.layers||depth>INTERCHANGE_LIMITS.depth)throw Error('Interchange layer or group limit exceeded');
      if(!Number.isFinite(layer.x)||!Number.isFinite(layer.y)||Math.abs(layer.x)>1e7||Math.abs(layer.y)>1e7)throw Error('Invalid imported layer position');
      const common:Partial<SceneNode>={name:layer.name.slice(0,1024)||'Layer',transform:[1,0,0,1,layer.x,layer.y],opacity:layer.opacity,visible:layer.visible,blendMode:layer.blendMode};
      if(layer.children){const group=addNode(doc,parent,createNode('group',{...common,width:0,height:0,isolation:layer.isolation??'isolate'}));for(const child of layer.children)await visit(child,group,depth+1);return;}
      const dimensions=layer.pixels??(layer.png?validateImageBytes(layer.png,'image/png',{maxBytes:INTERCHANGE_LIMITS.fileBytes}):undefined);
      if(!dimensions)throw Error('Imported layer has no pixel resource');
      checkExchangeSize(dimensions.width,dimensions.height);totalPixels+=dimensions.width*dimensions.height;
      if(totalPixels>INTERCHANGE_LIMITS.pixelCount)throw Error('Imported layers exceed 64 megapixels in total');
      let pixels=layer.pixels??await decodePngPixels(layer.png!);
      if(layer.png){
        const profile=extractImageIccProfile(layer.png,'image/png'),tags=pngTags(layer.png);
        const assigned=tags.has('sRGB')?'srgb':fallback;
        if(!profile&&!tags.has('sRGB')&&(tags.has('gAMA')||tags.has('cHRM')))warnings.push({code:'png-legacy-color',layer:layer.name,message:'PNG gamma/chromaticity metadata without an ICC profile was interpreted using the selected untagged RGB profile.'});
        const own=profileConversion(profile??image.iccProfile,assigned,!!options.assumeUnsupportedProfile,warnings,layer.name);pixels=own.convert(pixels);
        pngSources.set(own.source.iccBase64??own.source.name,own.source);
      }else pixels=conversion.convert(pixels);
      await addPixels(doc,assets,parent,pixels,layer.name,common);
    }
    for(const layer of image.layers)await visit(layer,frame,0);
    if(format==='ora'&&pngSources.size===1)doc.colorSettings.source=[...pngSources.values()][0];
    else if(format==='ora'&&pngSources.size>1){doc.colorSettings.source={name:'OpenRaster mixed layer profiles',treatment:[...pngSources.values()].some(s=>s.treatment==='assumed-srgb')?'assumed-srgb':'converted'};warnings.push({code:'mixed-profile-provenance',message:'This OpenRaster file uses multiple source profiles. Converted sRGB pixels are preserved; the original per-layer profile bytes remain in the source ORA file.'});}
  }
  validateDocument(doc);
  return {document:doc,assets,report:{format,direction:'import',name,layers:layerCount,pages:doc.pageIds.length,warnings:deduplicateWarnings(warnings)}};
}
function deduplicateWarnings(warnings:ExchangeWarning[]):ExchangeWarning[]{
  const seen=new Set<string>();return warnings.filter(w=>{const key=w.code+'\0'+(w.layer??'')+'\0'+w.message;if(seen.has(key))return false;seen.add(key);return true;});
}

function renderPixels(renderer:Renderer,doc:DesignDocument,assets:AssetStore,pageId:string,bounds:Bounds,nodeIds?:string[],scale=1):PixelTile{
  const width=Math.ceil(bounds.width*scale),height=Math.ceil(bounds.height*scale);checkExchangeSize(width,height);
  const data=new Uint8Array(width*height*4);
  for(let y=0;y<height;y+=TILE_SIZE)for(let x=0;x<width;x+=TILE_SIZE){
    const w=Math.min(TILE_SIZE,width-x),h=Math.min(TILE_SIZE,height-y);
    const pixels=renderer.exportRGBA(doc,assets,{pageId,nodeIds,bounds:{x:bounds.x+x/scale,y:bounds.y+y/scale,width:w/scale,height:h/scale},scale});
    for(let row=0;row<h;row++)data.set(pixels.subarray(row*w*4,(row+1)*w*4),((y+row)*width+x)*4);
  }
  return {width,height,data};
}
interface ExportLayerSource { id:string; background?:boolean }
function exportSources(doc:DesignDocument,pageId:string,selection?:string[]):ExportLayerSource[]{
  const roots=selection?.length?topLevelSelection(doc,selection):doc.nodes[pageId].children;
  if(roots.length===1){
    const frame=doc.nodes[roots[0]];
    if(frame.type==='frame'&&frame.visible&&frame.opacity===1&&frame.blendMode==='normal'&&!frame.imageEffects&&!frame.mask){
      return [...(frame.fill!=='transparent'||frame.fillGradient||frame.stroke!=='transparent'?[{id:frame.id,background:true}]:[]),...frame.children.map(id=>({id}))];
    }
  }
  return roots.map(id=>({id}));
}
function visibleSnapshot(doc:DesignDocument,id:string,background=false):DesignDocument{
  const nodes={...doc.nodes};let next: string|null=id;
  while(next){const n:SceneNode=nodes[next];nodes[next]={...n,visible:true,...(next!==id&&n.type==='frame'?{clip:false}:{})};next=n.parentId;}
  const n=nodes[id];nodes[id]={...n,opacity:1,blendMode:'normal',...((n.type==='group'||n.type==='frame')&&(n.opacity<1||n.blendMode!=='normal')?{isolation:'isolate' as const}:{}),...(background?{children:[]}: {})};
  return {...doc,nodes};
}
/** Removing an ancestor clip is safe only when the export canvas is wholly
 * inside that same axis-aligned clip. Its off-canvas pixels can then remain in
 * an editable interchange layer without becoming newly visible on the canvas. */
function clipContainsCanvas(doc:DesignDocument,frame:SceneNode,bounds:Bounds):boolean{
  const m=worldMatrix(doc,frame.id),epsilon=1e-8;
  const aligned=Math.abs(m[1])<=epsilon&&Math.abs(m[2])<=epsilon||Math.abs(m[0])<=epsilon&&Math.abs(m[3])<=epsilon;
  if(!aligned)return false;
  const xs=[m[4],m[0]*frame.width+m[4],m[2]*frame.height+m[4],m[0]*frame.width+m[2]*frame.height+m[4]];
  const ys=[m[5],m[1]*frame.width+m[5],m[3]*frame.height+m[5],m[1]*frame.width+m[3]*frame.height+m[5]];
  return Math.min(...xs)<=bounds.x+epsilon&&Math.min(...ys)<=bounds.y+epsilon&&
    Math.max(...xs)>=bounds.x+bounds.width-epsilon&&Math.max(...ys)>=bounds.y+bounds.height-epsilon;
}
function requiresComposite(doc:DesignDocument,sources:ExportLayerSource[],bounds:Bounds):boolean{
  const isolated=(n:SceneNode)=>n.isolation==='isolate'||n.opacity<1||n.blendMode!=='normal';
  function descendantBlend(n:SceneNode):boolean{
    for(const id of n.children){const child=doc.nodes[id];if(!child.visible||child.opacity===0)continue;if(child.blendMode!=='normal')return true;if(!isolated(child)&&descendantBlend(child))return true;}return false;
  }
  return sources.some(({id,background})=>{
    const n=doc.nodes[id];if(!background&&n.children.length&&!isolated(n)&&descendantBlend(n))return true;
    let parent=n.parentId;while(parent){const p=doc.nodes[parent];if(p.type!=='page'&&isolated(p))return true;if(p.type==='frame'&&p.clip&&!clipContainsCanvas(doc,p,bounds))return true;parent=p.parentId;}return false;
  });
}
export async function exportInterchange(renderer:Renderer,doc:DesignDocument,assets:AssetStore,format:InterchangeFormat,options:{pageId:string;nodeIds?:string[];allPages?:boolean;scale?:number}):Promise<{bytes:Uint8Array;report:ConversionReport}>{
  const warnings:ExchangeWarning[]=[],scale=options.scale??1;
  if(![1,2,3].includes(scale))throw Error('Unsupported export scale');
  if(format==='pdf'){
    const pages:RasterPdfPage[]=[];let total=0;
    const ids=options.allPages?doc.pageIds:[options.pageId];if(ids.length>100)throw Error('PDF export supports at most 100 pages');
    for(const id of ids){
      const selection=options.allPages?undefined:options.nodeIds,bounds=exportBounds(doc,id,selection?new Set(selection):undefined);
      total+=Math.ceil(bounds.width*scale)*Math.ceil(bounds.height*scale);if(total>INTERCHANGE_LIMITS.pixelCount)throw Error('PDF export exceeds the aggregate 64 megapixel budget');
      pages.push({pixels:renderPixels(renderer,doc,assets,id,bounds,selection,scale),widthPoints:bounds.width*.75,heightPoints:bounds.height*.75});
      await new Promise<void>(resolve=>setTimeout(resolve,0));
    }
    const output=writeRasterPdf(pages,createSrgbIccProfile());return {bytes:output.value,report:{format,direction:'export',name:doc.name,layers:pages.length,pages:pages.length,warnings:output.warnings}};
  }
  const bounds=exportBounds(doc,options.pageId,options.nodeIds?new Set(options.nodeIds):undefined),sources=exportSources(doc,options.pageId,options.nodeIds);
  checkExchangeSize(bounds.width,bounds.height);if(sources.length>INTERCHANGE_LIMITS.layers)throw Error('Export exceeds 512 layers');
  const layers:ExchangeLayer[]=[];let total=0;
  const flatten=requiresComposite(doc,sources,bounds);
  for(const source of flatten?[]:sources){
    const n=doc.nodes[source.id],snapshot=visibleSnapshot(doc,n.id,source.background),region=exportBounds(snapshot,options.pageId,new Set([n.id]));
    total+=region.width*region.height;if(total>INTERCHANGE_LIMITS.pixelCount)throw Error('Export layers exceed 64 megapixels in total');
    const pixels=renderPixels(renderer,snapshot,assets,options.pageId,region,[n.id]);
    layers.push({name:n.name+(source.background?' (background)':''),x:region.x-bounds.x,y:region.y-bounds.y,width:pixels.width,height:pixels.height,visible:effectiveState(doc,n.id).visible,opacity:n.opacity,blendMode:n.blendMode,pixels,png:format==='ora'?encodeRgbaPNG(pixels):undefined});
    if(n.type!=='raster'||n.photo||n.imageEffects||n.mask||n.children.length)warnings.push({code:'layer-rasterized',layer:n.name,message:'The layer appearance was rendered to pixels. Vector/text structure, nested children, masks and adjustment parameters are not independently editable in this interchange layer.'});
    await new Promise<void>(resolve=>setTimeout(resolve,0));
  }
  const composite=renderPixels(renderer,doc,assets,options.pageId,bounds,options.nodeIds);
  if(flatten){layers.push({name:doc.name,x:0,y:0,width:composite.width,height:composite.height,visible:true,opacity:1,blendMode:'normal',pixels:composite,png:format==='ora'?encodeRgbaPNG(composite):undefined});warnings.push({code:'backdrop-flattened',message:'The selected artwork contains groups, ancestor effects or clipping that require the combined rendered appearance. The export uses one merged pixel layer to preserve its appearance; individual layers remain in the EXDESIGN original.'});}
  const image:ExchangeImage={name:doc.name,width:bounds.width,height:bounds.height,layers,composite,iccProfile:createSrgbIccProfile()};
  if(format==='ora'){image.compositePng=encodeRgbaPNG(composite);image.thumbnailPng=thumbnailPNG(composite);}
  const output=format==='psd'?writePsd(image):writeOra(image);warnings.push(...output.warnings);
  warnings.push({code:'interchange-scope',message:'This export contains the selected page or selection in sRGB. EX Design components, constraints, prototypes, editing history and embedded photo sources remain available in the EXDESIGN original.'});
  return {bytes:output.value,report:{format,direction:'export',name:doc.name,layers:layers.length,pages:1,warnings:deduplicateWarnings(warnings)}};
}
