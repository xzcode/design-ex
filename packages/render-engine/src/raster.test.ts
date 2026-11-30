import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import CanvasKitInit, { type CanvasKit } from 'canvaskit-wasm/full';
import { createDocument, createNode, type DesignDocument, type SceneNode } from '@design-ex/document-model';
import { Renderer } from './index';

// Only presentation is replaced. Skia/WASM rasterization, paragraph shaping, image
// encoding and decoding run with the shipped binary, fonts and production renderer.
class RasterTarget {
  width=240; height=180; clientWidth=240; clientHeight=180;
  latest:Uint8ClampedArray | null=null;
  addEventListener() {} removeEventListener() {}
  getContext() {return {putImageData:(data:{data:Uint8ClampedArray})=>{this.latest=new Uint8ClampedArray(data.data);}};}
}
let kit:CanvasKit,renderer:Renderer,target:RasterTarget;
function add(doc:DesignDocument,node:SceneNode,parentId=doc.pageIds[0]!) {
  node.parentId=parentId;doc.nodes[node.id]=node;doc.nodes[parentId]!.children.push(node.id);return node;
}
function pixel(png:Uint8Array,x:number,y:number):number[] {
  const image=kit.MakeImageFromEncoded(png)!;
  try {
    return Array.from(image.readPixels(x,y,{width:1,height:1,colorType:kit.ColorType.RGBA_8888,alphaType:kit.AlphaType.Unpremul,colorSpace:kit.ColorSpace.SRGB})!);
  } finally {image.delete();}
}
beforeAll(async()=>{
  vi.stubGlobal('HTMLCanvasElement',RasterTarget);
  vi.stubGlobal('ImageData',class {constructor(public data:Uint8ClampedArray,public width:number,public height:number){}});
  const require=createRequire(import.meta.url);
  const wasm=require.resolve('canvaskit-wasm/bin/full/canvaskit.wasm');
  kit=await CanvasKitInit({locateFile:()=>wasm});
  const fonts=['NotoSans-Regular.ttf','NotoSansCJKsc-Regular.otf','NotoSansArabic-Regular.ttf'].map(name=>{
    const b=readFileSync(new URL(`../../../assets/fonts/${name}`,import.meta.url));
    return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength) as ArrayBuffer;
  });
  target=new RasterTarget();renderer=new Renderer(target as unknown as HTMLCanvasElement,kit,fonts,{backend:'cpu',wasmUrl:wasm});
});
afterAll(()=>{renderer?.dispose();vi.unstubAllGlobals();});

describe('real CanvasKit software raster output',()=>{
  it('uses software surface, composites parent opacity once and exports PNG pixels',()=>{
    const doc=createDocument();
    add(doc,createNode('rectangle',{width:200,height:120,fill:'#ffffff',cornerRadius:0}));
    const group=add(doc,createNode('group',{id:'group',opacity:.5}));
    add(doc,createNode('rectangle',{width:90,height:80,fill:'#ff0000',cornerRadius:0}),group.id);
    add(doc,createNode('rectangle',{width:90,height:80,fill:'#ff0000',cornerRadius:0,transform:[1,0,0,1,45,0]}),group.id);
    renderer.render(doc,new Map(),{x:0,y:0,zoom:1},{pageId:doc.pageIds[0]!,grid:false});
    expect(renderer.backend).toBe('cpu');expect(target.latest?.length).toBe(240*180*4);
    const png=renderer.exportPNG(doc,new Map());
    expect(Array.from(png.slice(0,8))).toEqual([137,80,78,71,13,10,26,10]);
    const single=pixel(png,20,20),overlap=pixel(png,65,20);
    expect(single).toEqual(overlap);
    expect(single[0]).toBe(255);expect(single[1]).toBeGreaterThanOrEqual(126);expect(single[1]).toBeLessThanOrEqual(129);
    expect(pixel(png,180,100)).toEqual([255,255,255,255]);
  });
  it('applies frame clip, nested transform and selection export without ancestor fill',()=>{
    const doc=createDocument();
    const frame=add(doc,createNode('frame',{id:'frame',width:100,height:100,fill:'#ffffff',clip:true,transform:[1,0,0,1,20,30]}));
    add(doc,createNode('ellipse',{id:'circle',width:100,height:100,fill:'#00ff00',transform:[1,0,0,1,50,50]}),frame.id);
    const png=renderer.exportPNG(doc,new Map(),{nodeIds:['circle']});
    expect(pixel(png,0,0)[3]).toBe(0);
    expect(pixel(png,35,35)).toEqual([0,255,0,255]);
    const image=kit.MakeImageFromEncoded(png)!;expect([image.width(),image.height()]).toEqual([50,50]);image.delete();
  });
  it('keeps stretched path strokes constant-width and includes them in exported bounds',()=>{
    const doc=createDocument();
    const node=add(doc,createNode('path',{id:'stretched',width:40,height:200,fill:'transparent',stroke:'#ff0000',strokeWidth:10,pathData:'M 0 0 L 100 0 L 100 100 L 0 100 Z'}));
    const png=renderer.exportPNG(doc,new Map());
    const image=kit.MakeImageFromEncoded(png)!;expect([image.width(),image.height()]).toEqual([50,210]);image.delete();
    // Both top and left stroke extend exactly 5 local units outside the geometry.
    expect(pixel(png,25,1)).toEqual([255,0,0,255]);
    expect(pixel(png,1,100)).toEqual([255,0,0,255]);
    expect(pixel(png,25,100)[3]).toBe(0);
    expect(renderer.containsPath(node,20,100)).toBe(true);
    expect(renderer.containsPath(node,41,100)).toBe(false);
  });
  it('loads offline Unicode fonts, shapes Chinese/Arabic and releases stale caches',()=>{
    expect(renderer.fonts).toEqual(expect.arrayContaining(['Noto Sans','Noto Sans CJK SC','Noto Sans Arabic']));
    const doc=createDocument();
    add(doc,createNode('text',{id:'cn',width:200,height:50,text:'设计工作台',fontSize:24,fill:'#000000'}));
    add(doc,createNode('text',{id:'ar',width:200,height:50,text:'مرحبا',fontSize:24,fill:'#000000',transform:[1,0,0,1,0,60]}));
    renderer.render(doc,new Map(),{x:0,y:0,zoom:1},{pageId:doc.pageIds[0]!,background:'#ffffff',grid:false});
    const png=renderer.exportPNG(doc,new Map());
    const image=kit.MakeImageFromEncoded(png)!;
    const pixels=image.readPixels(0,0,{width:image.width(),height:image.height(),colorType:kit.ColorType.RGBA_8888,alphaType:kit.AlphaType.Unpremul,colorSpace:kit.ColorSpace.SRGB})!;
    image.delete();
    let cnAlpha=0,arAlpha=0;
    for(let i=3;i<pixels.length;i+=4) {if(i/4<200*50) cnAlpha+=pixels[i]!;else arAlpha+=pixels[i]!;}
    expect(cnAlpha).toBeGreaterThan(1000);expect(arAlpha).toBeGreaterThan(1000);
    expect(renderer.diagnostics.cachedParagraphs).toBe(2);
    const empty=createDocument();renderer.render(empty,new Map(),{x:0,y:0,zoom:1},{pageId:empty.pageIds[0]!,grid:false});
    expect(renderer.diagnostics.cachedParagraphs).toBe(0);
  });
});
