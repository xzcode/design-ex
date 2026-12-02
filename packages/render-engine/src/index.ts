import { decodeTilePNG } from '@design-ex/file-format';
import { TILE_SIZE, tileCoordinates, tileDimensions, imageEffectsActive, maskActive, processImageTile, processedTileKeys, processedTileSignature, imageEffectHalo, tileKey, createPhotoPipeline } from '@design-ex/document-model';
import CanvasKitInit, {
  type CanvasKit, type Canvas, type Surface, type GrDirectContext,
  type Image, type Path, type Paragraph, type FontMgr, type Paint, type Shader, type TextStyle,
} from 'canvaskit-wasm/full';
import type { AssetStore, Bounds, DesignDocument, Matrix, SceneNode, Viewport, RasterPreview, PixelTile, RasterData, EffectPreview, BlendMode } from '@design-ex/document-model';
import { combineVectorPaths } from './path-boolean';
import { styledSegments, type BooleanOperation, type CharacterStyle } from '@design-ex/document-model';
import { IDENTITY, exportBounds, intersects, multiply, selectionAncestors, skiaMatrix, transformedBounds } from './geometry';
export { exportBounds } from './geometry';

export type RenderBackend = 'gpu' | 'cpu';
export interface RendererStatus { backend: RenderBackend; state: 'ready' | 'context-lost' | 'error'; message?: string }
export interface RendererOptions {
  wasmUrl: string;
  fontUrls?: string[];
  backend?: 'auto' | RenderBackend;
  onStatus?: (status: RendererStatus) => void;
}
export interface RenderOptions { pageId: string; background?: string; grid?: boolean; gridColor?: string; rasterPreview?:RasterPreview; effectPreview?:EffectPreview }
export interface ExportOptions { pageId?: string; nodeIds?: string[]; bounds?: Bounds; scale?: number }
export interface RendererDiagnostics {
  backend: RenderBackend;
  frameMs: number;
  renderedNodes: number;
  culledNodes: number;
  cachedImages: number;
  decodedImageBytes: number;
  processedTileBytes?:number;
  decodedTileBytes?:number;
  cachedPaths: number;
  cachedParagraphs: number;
  surfaceWidth: number;
  surfaceHeight: number;
  webglRenderer: string | null;
  contextLosses: number;
  wasmHeapBytes: number;
}
interface CacheEntry<T> { key: string; value: T; bytes?: number }
interface FrameInput { document: DesignDocument; assets: AssetStore; viewport: Viewport; options: RenderOptions }
interface DrawContext {
  document: DesignDocument;
  assets: AssetStore;
  visibleBounds: Bounds | null;
  selected: Set<string> | null;
  allowed: Set<string> | null;
  rasterPreview?:RasterPreview;
  effectPreview?:EffectPreview;
}

/** One read-only scene renderer. Call dispose() when its editor view closes. */
export class Renderer {
  private surface: Surface | null = null;
  private grContext: GrDirectContext | null = null;
  private glHandle = 0;
  private softwareOverlay: HTMLCanvasElement | null = null;
  private images = new Map<string, CacheEntry<Image>>();
  private imageBytes = 0;
  private processedImages = new Map<string, CacheEntry<Image>>();
  private processedBytes = 0;
  private decodedTiles = new Map<string,PixelTile>();
  private decodedTileBytes = 0;
  private paths = new Map<string, CacheEntry<Path>>();
  private paragraphs = new Map<string, CacheEntry<Paragraph>>();
  private simplePaint:Paint|undefined;
  private simpleColor:string|undefined;
  private simpleColors=new Map<string,ReturnType<CanvasKit['parseColorString']>>();
  private fontManager: FontMgr;
  private familyNames: string[] = [];
  private disposed = false;
  private contextLost = false;
  private originalHasGL = false;
  private dpr = 1;
  private cssWidth = 1;
  private cssHeight = 1;
  private lastFrame: FrameInput | null = null;
  private stats: RendererDiagnostics = {
    backend:'cpu',frameMs:0,renderedNodes:0,culledNodes:0,cachedImages:0,decodedImageBytes:0,
    cachedPaths:0,cachedParagraphs:0,surfaceWidth:1,surfaceHeight:1,
    webglRenderer:null,contextLosses:0,wasmHeapBytes:0,
  };

  constructor(private canvas: HTMLCanvasElement, private kit: CanvasKit, fontData: ArrayBuffer[], private options: RendererOptions) {
    const fm=kit.FontMgr.FromData(...fontData);
    if (!fm) throw new Error('No usable bundled fonts were loaded.');
    this.fontManager=fm;
    for(let i=0;i<fm.countFamilies();i++) this.familyNames.push(fm.getFamilyName(i));
    this.cssWidth=Math.max(1,canvas.clientWidth || canvas.width || 1);
    this.cssHeight=Math.max(1,canvas.clientHeight || canvas.height || 1);
    this.dpr=Math.min(4,Math.max(1,globalThis.devicePixelRatio || 1));
    this.canvas.addEventListener('webglcontextlost',this.onContextLost);
    this.canvas.addEventListener('webglcontextrestored',this.onContextRestored);
    try { this.rebuildSurface(); }
    catch(error) { this.dispose();throw error; }
  }
  get backend(): RenderBackend { return this.stats.backend; }
  get diagnostics(): RendererDiagnostics {
    return {...this.stats,cachedImages:this.images.size,decodedImageBytes:this.imageBytes,cachedPaths:this.paths.size,cachedParagraphs:this.paragraphs.size,processedTileBytes:this.processedBytes,decodedTileBytes:this.decodedTileBytes,
      wasmHeapBytes:(this.kit as CanvasKit & { HEAPU8?: Uint8Array }).HEAPU8?.byteLength ?? 0};
  }
  get fonts(): readonly string[] { return this.familyNames; }

  resize(cssWidth: number, cssHeight: number, dpr=globalThis.devicePixelRatio || 1): void {
    this.assertAlive();
    if (![cssWidth,cssHeight,dpr].every(Number.isFinite)) throw new Error('Invalid viewport dimensions.');
    const width=Math.max(1,Math.round(cssWidth)),height=Math.max(1,Math.round(cssHeight));
    const ratio=Math.min(4,Math.max(.5,dpr));
    if (width===this.cssWidth && height===this.cssHeight && ratio===this.dpr) return;
    this.cssWidth=width;this.cssHeight=height;this.dpr=ratio;
    this.rebuildSurface();
    if(this.lastFrame) this.render(this.lastFrame.document,this.lastFrame.assets,this.lastFrame.viewport,this.lastFrame.options);
  }

  render(document: DesignDocument, assets: AssetStore, viewport: Viewport, options: RenderOptions): void {
    this.assertAlive();
    if (!document.nodes[options.pageId]) throw new Error('Page not found.');
    if (![viewport.x,viewport.y,viewport.zoom].every(Number.isFinite) || viewport.zoom<=0) throw new Error('Invalid viewport.');
    this.lastFrame={document,assets,viewport:{...viewport},options:{...options}};
    if (!this.surface) return;
    const start=performance.now();
    this.stats.renderedNodes=0;this.stats.culledNodes=0;
    this.pruneCaches(document,assets);
    const canvas=this.surface.getCanvas();
    canvas.clear(this.kit.parseColorString(options.background || '#202328'));
    const count=canvas.save();
    try {
      canvas.scale(this.dpr,this.dpr);
      if(options.grid!==false) this.drawGrid(canvas,viewport,options.gridColor || '#454a53');
      canvas.translate(viewport.x,viewport.y);
      canvas.scale(viewport.zoom,viewport.zoom);
      const visibleBounds={x:-viewport.x/viewport.zoom,y:-viewport.y/viewport.zoom,width:this.cssWidth/viewport.zoom,height:this.cssHeight/viewport.zoom};
      this.drawNode(canvas,options.pageId,IDENTITY,{document,assets,visibleBounds,selected:null,allowed:null,rasterPreview:options.rasterPreview,effectPreview:options.effectPreview},false);
    } finally { canvas.restoreToCount(count); }
    this.surface.flush();
    this.stats.frameMs=performance.now()-start;
  }

  exportPNG(document: DesignDocument, assets: AssetStore, options: ExportOptions={}): Uint8Array {
    return this.exportPixelsOrPNG(document,assets,options,false);
  }
  /** Exact unpremultiplied RGBA for bounded tile rasterization. */
  exportRGBA(document:DesignDocument,assets:AssetStore,options:ExportOptions={}):Uint8Array{
    return this.exportPixelsOrPNG(document,assets,options,true);
  }
  private exportPixelsOrPNG(document:DesignDocument,assets:AssetStore,options:ExportOptions,raw:boolean):Uint8Array {
    this.assertAlive();
    this.pruneCaches(document,assets);
    const previousCounts={renderedNodes:this.stats.renderedNodes,culledNodes:this.stats.culledNodes};
    const pageId=options.pageId || document.pageIds[0];
    if(!pageId || !document.nodes[pageId]) throw new Error('Page not found.');
    const selected=options.nodeIds?.length ? new Set(options.nodeIds) : null;
    const bounds=options.bounds ?? exportBounds(document,pageId,selected ?? undefined);
    const scale=options.scale ?? 1;
    if (![bounds.x,bounds.y,bounds.width,bounds.height,scale].every(Number.isFinite) || bounds.width<=0 || bounds.height<=0 || scale<=0) throw new Error('Invalid export dimensions.');
    const width=Math.ceil(bounds.width*scale),height=Math.ceil(bounds.height*scale);
    if(raw&&(width>256||height>256))throw Error("RGBA export is limited to a single 256px tile");
    if(width>16384 || height>16384 || width*height>64*1024*1024) throw new Error('Export exceeds the current 64 megapixel / 16,384 px memory budget. Reduce the export scale.');
    const surface=this.kit.MakeSurface(width,height);
    if(!surface) throw new Error('Unable to allocate the export surface.');
    let image:Image | null=null;
    try {
      const canvas=surface.getCanvas();
      canvas.clear(this.kit.TRANSPARENT);
      canvas.scale(scale,scale);canvas.translate(-bounds.x,-bounds.y);
      this.drawNode(canvas,pageId,IDENTITY,{document,assets,visibleBounds:bounds,selected,allowed:selected ? selectionAncestors(document,selected) : null},false);
      surface.flush();
      image=surface.makeImageSnapshot();
      const data=raw?image.readPixels(0,0,{width,height,colorType:this.kit.ColorType.RGBA_8888,alphaType:this.kit.AlphaType.Unpremul,colorSpace:this.kit.ColorSpace.SRGB}):image.encodeToBytes(this.kit.ImageFormat.PNG);
      if(!data) throw new Error('PNG encoder returned no data.');
      return new Uint8Array(data);
    } finally { image?.delete();surface.dispose();Object.assign(this.stats,previousCounts); }
  }

  /** Accurate filled-path hit testing after the model has transformed the pointer to local space. */
  combinePaths(nodes:SceneNode[],operation:BooleanOperation){return combineVectorPaths(this.kit,nodes,operation);}
  containsPath(node: SceneNode, x: number, y: number): boolean {
    if (node.type!=='path' || !node.pathData || node.width<=0 || node.height<=0) return false;
    return this.getPath(node)?.contains(x,y) ?? false;
  }

  dispose(): void {
    if(this.disposed) return;
    this.disposed=true;
    this.canvas.removeEventListener('webglcontextlost',this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored',this.onContextRestored);
    this.surface?.dispose();this.surface=null;
    this.clearCaches();
    this.simplePaint?.delete();this.simplePaint=undefined;this.simpleColors.clear();this.simpleColor=undefined;
    this.releaseGL();
    this.softwareOverlay?.remove();this.softwareOverlay=null;
    this.fontManager.delete();this.lastFrame=null;
  }
  private assertAlive(): void { if(this.disposed) throw new Error('Renderer has been disposed.'); }
  private status(state:RendererStatus['state'],message?:string): void { this.options.onStatus?.({backend:this.backend,state,message}); }

  private onContextLost=(event:Event):void => {
    event.preventDefault();
    if(this.disposed) return;
    this.contextLost=true;this.stats.contextLosses++;
    this.surface?.dispose();this.surface=null;
    this.clearCaches();this.releaseGL();
    this.createSoftwareSurface(true);
    this.status('context-lost','WebGL context lost; continuing with software rendering.');
    if(this.lastFrame) this.render(this.lastFrame.document,this.lastFrame.assets,this.lastFrame.viewport,this.lastFrame.options);
  };
  private onContextRestored=():void => {
    if(this.disposed) return;
    this.contextLost=false;
    this.rebuildSurface();
    if(this.lastFrame) this.render(this.lastFrame.document,this.lastFrame.assets,this.lastFrame.viewport,this.lastFrame.options);
  };

  private rebuildSurface():void {
    this.surface?.dispose();this.surface=null;
    const width=Math.max(1,Math.round(this.cssWidth*this.dpr));
    const height=Math.max(1,Math.round(this.cssHeight*this.dpr));
    this.canvas.width=width;this.canvas.height=height;
    this.stats.surfaceWidth=width;this.stats.surfaceHeight=height;
    if(this.options.backend==='cpu' || this.contextLost) { this.createSoftwareSurface(this.originalHasGL);this.status('ready');return; }
    try {
      if(!this.grContext) {
        this.glHandle=this.kit.GetWebGLContext(this.canvas,{alpha:1,antialias:0,premultipliedAlpha:1,majorVersion:2});
        if(this.glHandle<=0) {
          this.glHandle=this.kit.GetWebGLContext(this.canvas,{alpha:1,antialias:0,premultipliedAlpha:1,majorVersion:1});
        }
        if(this.glHandle<=0) throw new Error('WebGL is unavailable.');
        this.originalHasGL=true;
        this.grContext=this.kit.MakeWebGLContext(this.glHandle);
        if(!this.grContext) throw new Error('Skia could not initialize the WebGL context.');
        this.grContext.setResourceCacheLimitBytes(128*1024*1024);
      }
      this.surface=this.kit.MakeOnScreenGLSurface(this.grContext,width,height,this.kit.ColorSpace.SRGB);
      if(!this.surface) throw new Error('Skia could not allocate a GPU surface.');
      this.stats.backend=this.surface.reportBackendTypeIsGPU() ? 'gpu' : 'cpu';
      this.softwareOverlay?.remove();this.softwareOverlay=null;
      this.inspectGL();this.status('ready');
    } catch(error) {
      this.surface?.dispose();this.surface=null;this.releaseGL();
      if(this.options.backend==='gpu') { this.status('error',String(error));throw error; }
      this.createSoftwareSurface(this.originalHasGL);
      this.status('ready',`Software fallback: ${String(error)}`);
    }
  }
  private createSoftwareSurface(overlay:boolean):void {
    let target=this.canvas;
    if(overlay) {
      if(!this.softwareOverlay) {
        const fallback=this.canvas.ownerDocument.createElement('canvas');
        fallback.setAttribute('aria-hidden','true');
        fallback.dataset.rendererFallback='software';
        fallback.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';
        this.canvas.insertAdjacentElement('afterend',fallback);
        this.softwareOverlay=fallback;
      }
      target=this.softwareOverlay;
      target.width=this.canvas.width;target.height=this.canvas.height;
    }
    this.surface=this.kit.MakeSWCanvasSurface(target);
    if(!this.surface) throw new Error('Unable to allocate a software rendering surface.');
    this.stats.backend='cpu';
  }
  private releaseGL():void {
    if(this.grContext) {
      try {this.grContext.releaseResourcesAndAbandonContext();} catch { /* A lost driver context may already be detached. */ }
      this.grContext.delete();this.grContext=null;
    }
    if(this.glHandle>0) {this.kit.deleteContext(this.glHandle);this.glHandle=0;}
  }
  private inspectGL():void {
    const gl=this.canvas.getContext('webgl2') || this.canvas.getContext('webgl');
    if(!gl) return;
    const ext=gl.getExtension('WEBGL_debug_renderer_info');
    this.stats.webglRenderer=String(gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER));
  }
  private clearCaches():void {
    for(const entry of this.images.values()) entry.value.delete();this.images.clear();this.imageBytes=0;
    for(const entry of this.processedImages.values())entry.value.delete();this.processedImages.clear();this.processedBytes=0;this.decodedTiles.clear();this.decodedTileBytes=0;
    for(const entry of this.paths.values()) entry.value.delete();this.paths.clear();
    for(const entry of this.paragraphs.values()) entry.value.delete();this.paragraphs.clear();
  }
  private pruneCaches(doc:DesignDocument,assets:AssetStore):void {
    for(const [id,entry] of this.images) if(!doc.assets[id] || !assets.has(id)) {entry.value.delete();this.images.delete(id);this.imageBytes-=entry.bytes ?? 0;}
    for(const [id,entry] of this.processedImages)if(!doc.nodes[id.split(':',1)[0]]?.raster){entry.value.delete();this.processedImages.delete(id);this.processedBytes-=entry.bytes??0;}
    for(const [id,entry] of this.paths) if(doc.nodes[id]?.type!=='path') {entry.value.delete();this.paths.delete(id);}
    for(const [id,entry] of this.paragraphs) if(doc.nodes[id]?.type!=='text') {entry.value.delete();this.paragraphs.delete(id);}
  }

  private drawGrid(canvas:Canvas,viewport:Viewport,color:string):void {
    let step=20*viewport.zoom;
    while(step<16) step*=5;
    while(step>100) step/=5;
    const paint=new this.kit.Paint();
    try {
      paint.setColor(this.kit.parseColorString(color));paint.setAntiAlias(true);
      const startX=((viewport.x%step)+step)%step, startY=((viewport.y%step)+step)%step;
      for(let x=startX;x<this.cssWidth;x+=step) for(let y=startY;y<this.cssHeight;y+=step) canvas.drawCircle(x,y,.7,paint);
    } finally {paint.delete();}
  }
  private blendMode(mode:BlendMode){
    const b=this.kit.BlendMode;
    const modes={normal:b.SrcOver,multiply:b.Multiply,screen:b.Screen,overlay:b.Overlay,darken:b.Darken,lighten:b.Lighten,'color-dodge':b.ColorDodge,'color-burn':b.ColorBurn,'hard-light':b.HardLight,'soft-light':b.SoftLight,difference:b.Difference,exclusion:b.Exclusion,hue:b.Hue,saturation:b.Saturation,color:b.Color,luminosity:b.Luminosity};
    return modes[mode];
  }
  private drawNode(canvas:Canvas,id:string,parentWorld:Matrix,context:DrawContext,inheritedSelection:boolean):void {
    const node=context.document.nodes[id];
    if(!node || !node.visible || node.opacity<=0) return;
    const selected=!context.selected || inheritedSelection || context.selected.has(id);
    if(!selected && context.allowed && !context.allowed.has(id)) return;
    const world=multiply(parentWorld,node.transform);
    if(context.visibleBounds && node.type!=='page' && node.type!=='group' && (!node.children.length || node.clip)) {
      if(!intersects(transformedBounds(node,world),context.visibleBounds)) {this.stats.culledNodes++;return;}
    }
    // A translation-only, solid leaf can be drawn in parent coordinates.
    // Keep the existing canvas state for parent transforms, clipping and layers.
    // All nontrivial paint/compositing cases use the original path.
    if(selected&&this.drawSimpleLeaf(canvas,node)){this.stats.renderedNodes++;return;}
    const count=canvas.save();
    let layerPaint:Paint | undefined;
    try {
      canvas.concat(skiaMatrix(node.transform));
      if(node.opacity<1 || node.blendMode!=='normal' || node.isolation==='isolate') {
        layerPaint=new this.kit.Paint();
        layerPaint.setAlphaf(node.opacity);
        layerPaint.setBlendMode(this.blendMode(node.blendMode));
        canvas.saveLayer(layerPaint);
      }
      if(selected && node.type!=='page' && node.type!=='group') {this.drawShape(canvas,node,context,world);this.stats.renderedNodes++;}
      if(node.type==='frame' && node.clip) canvas.clipRect(this.kit.XYWHRect(0,0,node.width,node.height),this.kit.ClipOp.Intersect,true);
      for(const child of node.children) this.drawNode(canvas,child,world,context,selected);
    } finally {canvas.restoreToCount(count);layerPaint?.delete();}
  }
  private drawSimpleLeaf(canvas:Canvas,node:SceneNode):boolean{
    if((node.type!=='rectangle'&&node.type!=='ellipse')||node.children.length||node.opacity!==1||node.blendMode!=='normal'||node.isolation==='isolate'||node.fillGradient||(node.strokeWidth>0&&node.stroke!=='transparent'))return false;
    const m=node.transform;if(m[0]!==1||m[1]!==0||m[2]!==0||m[3]!==1)return false;
    // At large coordinates, local transforms preserve subpixel geometry better
    // than baking translation into a Float32 rectangle. Keep the general path.
    if(Math.abs(m[4])+node.width>65536||Math.abs(m[5])+node.height>65536)return false;
    if(node.fill==='transparent')return true;
    // This paint is never shared with stroke, gradient, image or blend work.
    const kit=this.kit;
    if(!this.simplePaint){this.simplePaint=new kit.Paint();this.simplePaint.setAntiAlias(true);this.simplePaint.setStyle(kit.PaintStyle.Fill);}
    const paint=this.simplePaint;
    if(this.simpleColor!==node.fill){
      let color=this.simpleColors.get(node.fill);
      if(!color){color=kit.parseColorString(node.fill);if(this.simpleColors.size>=128)this.simpleColors.delete(this.simpleColors.keys().next().value!);this.simpleColors.set(node.fill,color);}
      paint.setColor(color);this.simpleColor=node.fill;
    }
    const rect=kit.XYWHRect(m[4],m[5],node.width,node.height);
    if(node.type==='ellipse')canvas.drawOval(rect,paint);
    else if(node.cornerRadius&&node.cornerRadius>0)canvas.drawRRect(kit.RRectXY(rect,Math.min(node.cornerRadius,node.width/2),Math.min(node.cornerRadius,node.height/2)),paint);
    else canvas.drawRect(rect,paint);
    return true;
  }
  private drawShape(canvas:Canvas,node:SceneNode,context:DrawContext,world:Matrix):void {
    const kit=this.kit,paint=new kit.Paint();let shader:Shader|undefined;
    paint.setAntiAlias(true);
    try {
      const rect=kit.XYWHRect(0,0,node.width,node.height);
      if(node.type==='text') {
        const paragraph=this.getParagraph(node);
        canvas.save();canvas.clipRect(rect,kit.ClipOp.Intersect,true);canvas.drawParagraph(paragraph,0,0);canvas.restore();return;
      }
      if(node.type==='raster'&&node.raster){this.drawTiles(canvas,node,context,world,paint);return;}
      if(node.type==='image' || node.type==='raster') {
        const image=this.getImage(node,context);
        if(image) canvas.drawImageRectOptions(image,kit.XYWHRect(0,0,image.width(),image.height()),rect,kit.FilterMode.Linear,kit.MipmapMode.None,paint);
        return;
      }
      const draw=():void => {
        if(node.type==='ellipse') canvas.drawOval(rect,paint);
        else if(node.type==='path') {
          const path=this.getPath(node);if(!path) return;
          canvas.drawPath(path,paint);
        } else if(node.cornerRadius && node.cornerRadius>0) canvas.drawRRect(kit.RRectXY(rect,Math.min(node.cornerRadius,node.width/2),Math.min(node.cornerRadius,node.height/2)),paint);
        else canvas.drawRect(rect,paint);
      };
      if(node.fillGradient&&node.width>0&&node.height>0){
        const g=node.fillGradient,colors=g.stops.map(stop=>kit.parseColorString(stop.color)),positions=g.stops.map(stop=>stop.offset),matrix=[node.width,0,0,0,node.height,0,0,0,1];
        shader=g.kind==='linear'?kit.Shader.MakeLinearGradient([g.start.x,g.start.y],[g.end.x,g.end.y],colors,positions,kit.TileMode.Clamp,matrix):
          kit.Shader.MakeRadialGradient([g.start.x,g.start.y],Math.hypot(g.end.x-g.start.x,g.end.y-g.start.y),colors,positions,kit.TileMode.Clamp,matrix);
        paint.setShader(shader);paint.setStyle(kit.PaintStyle.Fill);draw();paint.setShader(null);
      }else if(node.fill && node.fill!=='transparent') {paint.setColor(kit.parseColorString(node.fill));paint.setStyle(kit.PaintStyle.Fill);draw();}
      if(node.strokeWidth>0 && node.stroke && node.stroke!=='transparent') {
        paint.setColor(kit.parseColorString(node.stroke));paint.setStyle(kit.PaintStyle.Stroke);
        paint.setStrokeWidth(node.strokeWidth);
        paint.setStrokeJoin(kit.StrokeJoin.Round);paint.setStrokeCap(kit.StrokeCap.Round);
        draw();
      }
    } finally {paint.delete();shader?.delete();}
  }
  private readPixelTile(data:RasterData,key:string,context:DrawContext):PixelTile|undefined{
    const id=data.tiles[key];if(!id)return;
    const desc=context.document.assets[id],bytes=context.assets.get(id);if(!desc||!bytes)throw Error('Missing image processing tile');
    const cacheKey=desc.sha256+':'+desc.width+':'+desc.height,old=this.decodedTiles.get(cacheKey);
    if(old){this.decodedTiles.delete(cacheKey);this.decodedTiles.set(cacheKey,old);return old;}
    const tile=decodeTilePNG(bytes,desc.width,desc.height);
    while(this.decodedTileBytes+tile.data.byteLength>24*1024*1024&&this.decodedTiles.size){const first=this.decodedTiles.keys().next().value!;this.decodedTileBytes-=this.decodedTiles.get(first)!.data.byteLength;this.decodedTiles.delete(first);}
    this.decodedTiles.set(cacheKey,tile);this.decodedTileBytes+=tile.data.byteLength;return tile;
  }
  private makeTileImage(tile:PixelTile):Image{
    const kit=this.kit,image=kit.MakeImage({width:tile.width,height:tile.height,colorType:kit.ColorType.RGBA_8888,alphaType:kit.AlphaType.Unpremul,colorSpace:kit.ColorSpace.SRGB},tile.data,tile.width*4);
    if(!image)throw Error('Unable to allocate preview tile');return image;
  }
  private photoVersions=new WeakMap<SceneNode,number>();
  private photoVersion=0;
  private drawPhotoTiles(canvas:Canvas,node:SceneNode,context:DrawContext,world:Matrix,paint:Paint):void{
    const data=node.raster!,preview=context.rasterPreview?.nodeId===node.id?context.rasterPreview:undefined;
    const effect=context.effectPreview?.nodeId===node.id?context.effectPreview:undefined;
    const pipeline=createPhotoPipeline(node,(grid,key)=>this.readPixelTile(grid,key,context),preview,effect);
    const sx=node.width/data.pixelWidth,sy=node.height/data.pixelHeight,kit=this.kit;
    let version=this.photoVersions.get(node);if(version===undefined){version=++this.photoVersion;this.photoVersions.set(node,version);}
    const transient=!!preview||!!effect;paint.setAntiAlias(false);
    for(const key of pipeline.keys){
      const [tx,ty]=tileCoordinates(key),d=tileDimensions(data,key),x=tx*TILE_SIZE*sx,y=ty*TILE_SIZE*sy,w=d.width*sx,h=d.height*sy;
      if(context.visibleBounds&&!intersects(transformedBounds({...node,width:w,height:h,strokeWidth:0},multiply(world,[1,0,0,1,x,y])),context.visibleBounds))continue;
      const cacheId=node.id+':'+key,signature='photo:'+version,old=this.processedImages.get(cacheId);
      let image:Image|undefined;
      try{
        if(!transient&&old?.key===signature){this.processedImages.delete(cacheId);this.processedImages.set(cacheId,old);image=old.value;}
        else{
          if(!transient&&old){old.value.delete();this.processedBytes-=old.bytes??0;this.processedImages.delete(cacheId);}
          const tile=pipeline.read(key);if(!tile)continue;
          image=this.makeTileImage(tile);
          if(!transient){
            const size=tile.data.byteLength;
            while(this.processedBytes+size>48*1024*1024&&this.processedImages.size){const first=this.processedImages.keys().next().value!,entry=this.processedImages.get(first)!;entry.value.delete();this.processedImages.delete(first);this.processedBytes-=entry.bytes??0;}
            this.processedImages.set(cacheId,{key:signature,value:image,bytes:size});this.processedBytes+=size;
          }
        }
        canvas.drawImageRectOptions(image,kit.XYWHRect(0,0,image.width(),image.height()),kit.XYWHRect(x,y,w,h),kit.FilterMode.Nearest,kit.MipmapMode.None,paint);
      }finally{if(transient)image?.delete();}
    }
  }
  private drawTiles(canvas:Canvas,node:SceneNode,context:DrawContext,world:Matrix,paint:Paint):void{
    if(node.photo){this.drawPhotoTiles(canvas,node,context,world,paint);return;}
    const data=node.raster!,preview=context.rasterPreview?.nodeId===node.id?context.rasterPreview:undefined,
      pixelPreview=preview?.target!=='mask'?preview?.changed:undefined,maskPreview=preview?.target==='mask'?preview.changed:undefined,
      effects=context.effectPreview?.nodeId===node.id?context.effectPreview.effects:node.imageEffects,
      process=imageEffectsActive(effects)||maskActive(node.mask);
    const keys=processedTileKeys(data,effects,pixelPreview),sx=node.width/data.pixelWidth,sy=node.height/data.pixelHeight,kit=this.kit;
    paint.setAntiAlias(false);
    const read=(key:string)=>pixelPreview?.get(key)??this.readPixelTile(data,key,context);
    const readMask=(key:string)=>maskPreview?.get(key)??(node.mask?this.readPixelTile(node.mask.data,key,context):undefined);
    for(const key of keys){
      const [tx,ty]=tileCoordinates(key),d=tileDimensions(data,key),x=tx*TILE_SIZE*sx,y=ty*TILE_SIZE*sy,w=d.width*sx,h=d.height*sy;
      if(context.visibleBounds&&!intersects(transformedBounds({...node,width:w,height:h,strokeWidth:0},multiply(world,[1,0,0,1,x,y])),context.visibleBounds))continue;
      const changed=pixelPreview?.get(key);let image:Image|null=null,temporary=false;
      try{
        if(process){
          const cacheId=node.id+':'+key,signature=processedTileSignature(node,key,effects,id=>context.document.assets[id]?.sha256??id);
          const old=this.processedImages.get(cacheId),reach=Math.ceil(imageEffectHalo(effects)/TILE_SIZE);
          let transient=!!maskPreview?.has(key);
          if(pixelPreview)for(let yy=ty-reach;yy<=ty+reach&&!transient;yy++)for(let xx=tx-reach;xx<=tx+reach;xx++)if(pixelPreview.has(tileKey(xx,yy))){transient=true;break;}
          if(!transient&&old?.key===signature){this.processedImages.delete(cacheId);this.processedImages.set(cacheId,old);image=old.value;}
          else{
            if(!transient&&old){old.value.delete();this.processedBytes-=old.bytes??0;this.processedImages.delete(cacheId);}
            const tile=processImageTile(data,key,read,effects,node.mask,readMask);image=this.makeTileImage(tile);temporary=transient;
            if(!temporary){
              const size=tile.data.byteLength;
              while(this.processedBytes+size>48*1024*1024&&this.processedImages.size){const first=this.processedImages.keys().next().value!,entry=this.processedImages.get(first)!;entry.value.delete();this.processedImages.delete(first);this.processedBytes-=entry.bytes??0;}
              this.processedImages.set(cacheId,{key:signature,value:image,bytes:size});this.processedBytes+=size;
            }
          }
        }else if(changed){image=this.makeTileImage(changed);temporary=true;}
        else if(data.tiles[key])image=this.getImageById(data.tiles[key],context);
        if(image)canvas.drawImageRectOptions(image,kit.XYWHRect(0,0,image.width(),image.height()),kit.XYWHRect(x,y,w,h),kit.FilterMode.Nearest,kit.MipmapMode.None,paint);
      }finally{if(temporary)image?.delete();}
    }
  }
  private getPath(node:SceneNode):Path | null {
    const key=JSON.stringify([node.pathData,node.width,node.height,node.fillRule]);
    const old=this.paths.get(node.id);
    if(old?.key===key) return old.value;
    old?.value.delete();this.paths.delete(node.id);
    const normalized=this.kit.Path.MakeFromSVGString(node.pathData || '');
    if(!normalized) return null;
    if(node.fillRule==='evenodd')normalized.setFillType(this.kit.FillType.EvenOdd);
    const builder=new this.kit.PathBuilder(normalized);
    let path:Path;
    try {builder.transform([node.width/100,0,0,0,node.height/100,0,0,0,1]);path=builder.snapshot();}
    finally {builder.delete();normalized.delete();}
    if(path) {
      this.paths.set(node.id,{key,value:path});
      if(this.paths.size>2048) {const first=this.paths.keys().next().value!;this.paths.get(first)!.value.delete();this.paths.delete(first);}
    }
    return path;
  }
  private getImage(node:SceneNode,context:DrawContext):Image | null {
    return node.assetId?this.getImageById(node.assetId,context):null;
  }
  private getImageById(id:string,context:DrawContext):Image|null {
    const descriptor=context.document.assets[id],bytes=context.assets.get(id);
    if(!descriptor || !bytes) return null;
    if(descriptor.width*descriptor.height>64*1024*1024 || descriptor.width<=0 || descriptor.height<=0 || bytes.byteLength!==descriptor.byteLength) throw new Error(`Image asset exceeds the rendering budget or metadata does not match: ${descriptor.name}`);
    const key=descriptor.sha256;
    const old=this.images.get(id);
    if(old?.key===key) {this.images.delete(id);this.images.set(id,old);return old.value;}
    if(old) {old.value.delete();this.imageBytes-=old.bytes ?? 0;this.images.delete(id);}
    const expectedBytes=descriptor.width*descriptor.height*4;
    while(this.imageBytes+expectedBytes>256*1024*1024 && this.images.size) {
      const first=this.images.keys().next().value!,entry=this.images.get(first)!;
      this.images.delete(first);this.imageBytes-=entry.bytes ?? 0;entry.value.delete();
    }
    const image=this.kit.MakeImageFromEncoded(bytes);
    if(!image) throw new Error(`Cannot decode image asset: ${descriptor.name}`);
    if(image.width()!==descriptor.width || image.height()!==descriptor.height) {image.delete();throw new Error(`Image dimensions do not match document metadata: ${descriptor.name}`);}
    const decodedBytes=image.width()*image.height()*4;
    this.images.set(id,{key,value:image,bytes:decodedBytes});this.imageBytes+=decodedBytes;
    while(this.imageBytes>256*1024*1024 && this.images.size>1) {
      const first=this.images.keys().next().value!,entry=this.images.get(first)!;
      this.images.delete(first);this.imageBytes-=entry.bytes ?? 0;entry.value.delete();
    }
    return image;
  }
  /** CanvasKit line breaks/baselines for editable SVG text. The SVG viewer still owns font shaping. */
  svgTextLines(node:SceneNode):{start:number;end:number;baseline:number;left:number}[]{
    return this.getParagraph(node).getLineMetrics().map(line=>({start:line.startIndex,end:line.endExcludingWhitespaces,baseline:line.baseline,left:line.left}));
  }
  private getParagraph(node:SceneNode):Paragraph {
    const key=JSON.stringify([node.text,node.fontSize,node.fontFamily,node.fill,node.width,node.characterStyle,node.paragraphFormat,node.textRuns]);
    const old=this.paragraphs.get(node.id);
    if(old?.key===key)return old.value;
    old?.value.delete();this.paragraphs.delete(node.id);
    const kit=this.kit,p=node.paragraphFormat??{};
    const textStyle=(override:CharacterStyle={}):TextStyle=>{
      const c={...node.characterStyle,...override};
      return {color:kit.parseColorString(c.color??node.fill??'#000000'),fontFamilies:[...new Set([c.fontFamily??node.fontFamily??'Noto Sans',...this.familyNames])],fontSize:c.fontSize??node.fontSize??24,
       ...(p.lineHeight!==undefined?{heightMultiplier:p.lineHeight,halfLeading:true}:{}),...(p.letterSpacing!==undefined?{letterSpacing:p.letterSpacing}:{}),...(p.wordSpacing!==undefined?{wordSpacing:p.wordSpacing}:{}),
       decoration:(c.underline?1:0)|(c.strike?4:0)};
    };
    const aligns={left:kit.TextAlign.Left,center:kit.TextAlign.Center,right:kit.TextAlign.Right,justify:kit.TextAlign.Justify};
    const rtl=p.direction==='rtl'||(p.direction!=='ltr'&&/^[\s\d\p{P}]*[\u0600-\u06ff]/u.test(node.text||''));
    const builder=kit.ParagraphBuilder.Make(new kit.ParagraphStyle({textStyle:textStyle(),textAlign:aligns[p.align??'left'],textDirection:rtl?kit.TextDirection.RTL:kit.TextDirection.LTR}),this.fontManager);
    try {
      if(node.textRuns?.length)for(const segment of styledSegments(node.text??'',node.textRuns)){builder.pushStyle(new kit.TextStyle(textStyle(segment.style)));builder.addText(segment.text);builder.pop();}
      else builder.addText(node.text||'');
      const paragraph=builder.build();paragraph.layout(Math.max(1,node.width));
      this.paragraphs.set(node.id,{key,value:paragraph});
      if(this.paragraphs.size>1024){const first=this.paragraphs.keys().next().value!;this.paragraphs.get(first)!.value.delete();this.paragraphs.delete(first);}
      return paragraph;
    }finally{builder.delete();}
  }

}

const DEFAULT_FONTS=['/fonts/NotoSans-Regular.ttf','/fonts/NotoSansCJKsc-Regular.otf','/fonts/NotoSansArabic-Regular.ttf'];
const moduleCache=new Map<string,Promise<CanvasKit>>();
const fontCache=new Map<string,Promise<ArrayBuffer>>();
function loadModule(wasmUrl:string):Promise<CanvasKit> {
  let promise=moduleCache.get(wasmUrl);
  if(!promise) {
    promise=CanvasKitInit({locateFile:file=>file.endsWith('.wasm') ? wasmUrl : file}).catch(error=>{moduleCache.delete(wasmUrl);throw error;});
    moduleCache.set(wasmUrl,promise);
  }
  return promise;
}
function loadFont(url:string):Promise<ArrayBuffer> {
  let promise=fontCache.get(url);
  if(!promise) {
    promise=fetch(url).then(response=>{
      if(!response.ok) throw new Error(`Cannot load bundled font ${url}: ${response.status}`);
      return response.arrayBuffer();
    }).catch(error=>{fontCache.delete(url);throw error;});
    fontCache.set(url,promise);
  }
  return promise;
}
/** No network font discovery: all URLs should be bundled app-local assets. */
export async function initRenderer(canvas:HTMLCanvasElement,options:RendererOptions):Promise<Renderer> {
  const [kit,fontData]=await Promise.all([
    loadModule(options.wasmUrl),
    Promise.all((options.fontUrls || DEFAULT_FONTS).map(loadFont)),
  ]);
  return new Renderer(canvas,kit,fontData,options);
}
