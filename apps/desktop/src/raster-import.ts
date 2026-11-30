import { TILE_SIZE, tileKey, tileDimensions, type RasterData, type PixelTile } from '@design-ex/document-model';
/** Decode an original image once; read only 256px regions. The original encoded
 * asset is retained by undo until history releases it. */
export async function* imageTiles(bytes:Uint8Array,mime:string,data:RasterData,resize=false):AsyncGenerator<[string,PixelTile]>{
 const blob=new Blob([new Uint8Array(bytes)],{type:mime});
 let bitmap:ImageBitmap|undefined,img:HTMLImageElement|undefined,url:string|undefined;
 try{
  if(typeof createImageBitmap==='function'){try{bitmap=await createImageBitmap(blob);}catch{/* WebView fallback below */}}
  if(!bitmap){url=URL.createObjectURL(blob);img=new Image();img.src=url;await new Promise<void>((resolve,reject)=>{if(img!.complete&&img!.naturalWidth)resolve();else{img!.onload=()=>resolve();img!.onerror=()=>reject(Error('Image decoder failed'));}});}
  const source=bitmap??img!,width=bitmap?.width??img!.naturalWidth,height=bitmap?.height??img!.naturalHeight;
  if(!resize&&(width!==data.pixelWidth||height!==data.pixelHeight))throw Error('Decoded image dimensions changed');
  const canvas=document.createElement('canvas');canvas.width=TILE_SIZE;canvas.height=TILE_SIZE;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('Pixel decoder unavailable');
  for(let y=0;y<Math.ceil(data.pixelHeight/TILE_SIZE);y++)for(let x=0;x<Math.ceil(data.pixelWidth/TILE_SIZE);x++){
   const key=tileKey(x,y),d=tileDimensions(data,key);
   ctx.clearRect(0,0,TILE_SIZE,TILE_SIZE);if(resize)ctx.drawImage(source,-x*TILE_SIZE,-y*TILE_SIZE,data.pixelWidth,data.pixelHeight);else ctx.drawImage(source,x*TILE_SIZE,y*TILE_SIZE,d.width,d.height,0,0,d.width,d.height);
   const pixels=ctx.getImageData(0,0,d.width,d.height).data;
   yield [key,{...d,data:new Uint8Array(pixels.buffer,pixels.byteOffset,pixels.byteLength)}];
  }
  canvas.width=1;canvas.height=1;
 }finally{bitmap?.close();if(url)URL.revokeObjectURL(url);}
}
