import { test, expect } from '@playwright/test';

for(const size of [4096,8192]) {
 test(`${size} px raster + vector composite decodes lazily and exports a thumbnail`,async({page})=>{
  await page.goto('/');
  const result=await page.evaluate(async({root,size})=>{
    const {initRenderer}=await import(`/@fs/${root}/packages/render-engine/src/index.ts`);
    const {createDocument,createNode}=await import(`/@fs/${root}/packages/document-model/src/index.ts`);
    const source=document.createElement('canvas');source.width=size;source.height=size;
    const context=source.getContext('2d')!;context.fillStyle='#33aacc';context.fillRect(0,0,size,size);
    const blob=await new Promise<Blob>(resolve=>source.toBlob(value=>resolve(value!),'image/png'));
    const bytes=new Uint8Array(await blob.arrayBuffer());source.width=1;source.height=1;
    const doc=createDocument(),parent=doc.nodes[doc.pageIds[0]],assets=new Map([['large-raster',bytes]]);
    doc.assets['large-raster']={id:'large-raster',name:'Generated large raster',mime:'image/png',width:size,height:size,byteLength:bytes.length,sha256:`generated-${size}`};
    for(const node of [
      createNode('raster',{id:'raster',parentId:parent.id,width:size,height:size,assetId:'large-raster'}),
      createNode('rectangle',{id:'vector',parentId:parent.id,width:size/4,height:size/4,cornerRadius:0,fill:'#ee5533',transform:[1,0,0,1,size/2,size/2]}),
    ]) {doc.nodes[node.id]=node;parent.children.push(node.id);}
    const results=[];
    for(const backend of ['cpu','gpu']) {
      const host=document.createElement('div');host.style.cssText='position:relative;width:512px;height:512px';document.body.append(host);
      const canvas=document.createElement('canvas');canvas.style.cssText='width:100%;height:100%';host.append(canvas);
      const renderer=await initRenderer(canvas,{wasmUrl:'/wasm/canvaskit.wasm',backend});renderer.resize(512,512,1);
      renderer.render(doc,assets,{x:-size*2,y:-size*2,zoom:.1},{pageId:parent.id,grid:false});
      const hiddenCache=renderer.diagnostics.cachedImages;
      const started=performance.now();renderer.render(doc,assets,{x:0,y:0,zoom:512/size},{pageId:parent.id,grid:false});
      const firstPreviewMs=performance.now()-started;
      const png=renderer.exportPNG(doc,assets,{scale:512/size});
      const bitmap=await createImageBitmap(new Blob([png],{type:'image/png'}));
      const out=document.createElement('canvas');out.width=512;out.height=512;
      const outContext=out.getContext('2d')!;outContext.drawImage(bitmap,0,0);bitmap.close();
      results.push({backend,hiddenCache,firstPreviewMs,diagnostics:renderer.diagnostics,backgroundPixel:Array.from(outContext.getImageData(100,100,1,1).data),vectorPixel:Array.from(outContext.getImageData(300,300,1,1).data)});
      renderer.dispose();host.remove();
    }
    return {size,sourceBytes:bytes.length,results};
  },{root:process.cwd(),size});
  await test.info().attach(`${size}-raster-diagnostics`,{body:JSON.stringify(result,null,2),contentType:'application/json'});
  for(const item of result.results) {
    expect(item.hiddenCache).toBe(0);
    expect(item.diagnostics.decodedImageBytes).toBe(size*size*4);
    expect(item.backgroundPixel).toEqual([51,170,204,255]);
    expect(item.vectorPixel).toEqual([238,85,51,255]);
  }
 });
}
