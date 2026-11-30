import { describe,it,expect } from 'vitest';
import {applyMatrix,boxSelect,createDocument,createNode,flattenPath,hitTest,invert,multiply,validateDocument,worldMatrix} from './index';

describe('scene graph and coordinates',()=>{
  it('rejects orphan/cyclic structures and unknown schema instead of dropping information',()=>{
    const d=createDocument();const page=d.nodes[d.pageIds[0]],g=createNode('group',{parentId:page.id});d.nodes[g.id]=g;page.children.push(g.id);validateDocument(d);
    g.children.push(page.id);expect(()=>validateDocument(d)).toThrow();g.children=[];g.parentId=g.id;expect(()=>validateDocument(d)).toThrow();
    const extra={...createDocument(),futureFeature:{}};expect(()=>validateDocument(extra)).toThrow(/Unsupported document field/);
  });
  it('composes and reverses nested affine transforms without losing coordinates',()=>{
    const a:[number,number,number,number,number,number]=[0,2,-3,0,123,-99],b:[number,number,number,number,number,number]=[1,0,0,1,20,30],p={x:35,y:-9};
    const m=multiply(a,b),result=applyMatrix(invert(m),applyMatrix(m,p));expect(result.x).toBeCloseTo(p.x);expect(result.y).toBeCloseTo(p.y);
  });
  it('picks actual normalized triangle/ellipse geometry and respects clipped/locked ancestors',()=>{
    const d=createDocument(),page=d.nodes[d.pageIds[0]],f=createNode('frame',{parentId:page.id,width:200,height:200,transform:[1,0,0,1,100,100]}),p=createNode('path',{parentId:f.id,width:100,height:100});d.nodes[f.id]=f;d.nodes[p.id]=p;page.children.push(f.id);f.children.push(p.id);
    expect(hitTest(d,page.id,{x:150,y:150})).toBe(p.id);expect(hitTest(d,page.id,{x:101,y:101},0)).toBe(f.id);
    p.type='ellipse';expect(hitTest(d,page.id,{x:101,y:101},0)).toBe(f.id);expect(hitTest(d,page.id,{x:150,y:150})).toBe(p.id);
    f.locked=true;expect(hitTest(d,page.id,{x:150,y:150})).toBeNull();expect(boxSelect(d,page.id,{x:0,y:0,width:500,height:500})).toEqual([]);
    f.locked=false;p.transform=[1,0,0,1,250,0];expect(hitTest(d,page.id,{x:400,y:150})).toBeNull();expect(applyMatrix(worldMatrix(d,p.id),{x:0,y:0})).toEqual({x:350,y:100});
  });
  it('handles curves/arcs for picking and rejects nonfinite or malformed paths',()=>{
    const result=flattenPath('M 0 0 C 0 100 100 100 100 0 Q 50 50 0 0 Z M 10 10 A 40 40 0 0 1 90 10');expect(result).toHaveLength(2);expect(result[0].closed).toBe(true);expect(result[0].points.length).toBeGreaterThan(20);
    expect(()=>flattenPath('M 0 nope')).toThrow();expect(()=>flattenPath('M 0 1e999')).toThrow();expect(()=>flattenPath('M 0 0 @')).toThrow();
  });
});
