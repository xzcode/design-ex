import { describe, expect, it } from 'vitest';
import { createDocument, createNode } from '@design-ex/document-model';
import { exportBounds, intersects, skiaMatrix, transformedBounds } from './geometry';

function scene() {
  const doc=createDocument();
  const page=doc.nodes[doc.pageIds[0]!]!;
  const frame=createNode('frame',{id:'frame',parentId:page.id,transform:[1,0,0,1,100,80],width:200,height:100,clip:true});
  const shape=createNode('rectangle',{id:'rect',parentId:frame.id,transform:[1,0,0,1,170,70],width:80,height:80,strokeWidth:0});
  doc.nodes.frame=frame;doc.nodes.rect=shape;page.children.push('frame');frame.children.push('rect');
  return doc;
}

describe('renderer scene geometry',()=>{
  it('converts affine storage to Skia row-major without swapping translation or shear',()=>{
    expect(skiaMatrix([1,2,3,4,5,6])).toEqual([1,3,5,2,4,6,0,0,1]);
  });
  it('includes rotated stroke extents in conservative culling bounds',()=>{
    const node=createNode('rectangle',{width:100,height:50,stroke:'#ffffff',strokeWidth:10});
    expect(transformedBounds(node,[0,1,-1,0,200,100])).toEqual({x:145,y:95,width:60,height:110});
    expect(intersects({x:0,y:0,width:10,height:10},{x:10,y:0,width:1,height:1})).toBe(true);
  });
  it('clips export bounds through ancestors without including unselected frame backgrounds',()=>{
    const doc=scene();
    expect(exportBounds(doc,doc.pageIds[0]!,new Set(['rect']))).toEqual({x:270,y:150,width:30,height:30});
  });
  it('exports a selected container with its descendants and hides invisible branches',()=>{
    const doc=scene();
    expect(exportBounds(doc,doc.pageIds[0]!,new Set(['frame']))).toEqual({x:100,y:80,width:200,height:100});
    doc.nodes.frame!.visible=false;
    expect(exportBounds(doc,doc.pageIds[0]!)).toEqual({x:0,y:0,width:1,height:1});
  });
});
