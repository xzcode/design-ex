import type { CanvasKit, Path } from 'canvaskit-wasm/full';
import { skiaMatrix } from './geometry';
import { editableContours,  parseEditablePath, type BooleanOperation, type SceneNode, type Contour } from '@design-ex/document-model';
/** Closed vector regions in their common parent's coordinates. No rasterization. */
export function combineVectorPaths(kit:CanvasKit,nodes:SceneNode[],operation:BooleanOperation):Contour[]{
 if(nodes.length<2)throw Error('Select at least two vector shapes');
 if(!['union','subtract','intersect','exclude'].includes(operation))throw Error('Unknown boolean operation');
 let result:Path|null=null;
 const op={union:kit.PathOp.Union,subtract:kit.PathOp.Difference,intersect:kit.PathOp.Intersect,exclude:kit.PathOp.XOR}[operation];
 try{
  for(const node of nodes){
   const contours=editableContours(node);
   if(!contours.length||contours.some(c=>!c.closed||c.anchors.length<2))throw Error('Boolean operations require closed paths');
   // Operate on Skia's original shape geometry, including exact conic ellipses.
   let source:Path|null=null;
   const builder=new kit.PathBuilder();
   let operand:Path;
   try{
    if(node.type==='path'){
     source=kit.Path.MakeFromSVGString(node.pathData??'');if(!source)throw Error('Invalid boolean operand');
     builder.addPath(source);if(node.fillRule==='evenodd')builder.setFillType(kit.FillType.EvenOdd);builder.transform([node.width/100,0,0,0,node.height/100,0,0,0,1]);
    }else{
     const rect=kit.XYWHRect(0,0,node.width,node.height);
     if(node.type==='ellipse')builder.addOval(rect);
     else if(node.cornerRadius)builder.addRRect(kit.RRectXY(rect,Math.min(node.cornerRadius,node.width/2),Math.min(node.cornerRadius,node.height/2)));
     else builder.addRect(rect);
    }
    builder.transform(skiaMatrix(node.transform));operand=builder.snapshot();
   }finally{source?.delete();builder.delete();}
   if(!result){result=operand;continue;}
   try{const combined=kit.Path.MakeFromOp(result,operand,op);if(!combined)throw Error('Boolean geometry failed');result.delete();result=combined;}finally{operand.delete();}
  }
  if(!result||result.isEmpty())throw Error('Boolean result is empty; originals retained');
  const winding=result.makeAsWinding();if(!winding)throw Error('Cannot preserve boolean winding');
  try{const contours=parseEditablePath(winding.toSVGString());if(!contours.length)throw Error('Boolean result is empty; originals retained');return contours;}finally{winding.delete();}
 }finally{result?.delete();}
}
