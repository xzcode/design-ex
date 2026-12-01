import { describe,it,expect } from 'vitest';
import {applyMatrix,boxSelect,createDocument,createNode,flattenPath,hitTest,invert,migrateDocument,multiply,validateDocument,validateLegacyDocument,worldMatrix} from './index';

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

describe('schema 2 and lossless legacy migration',()=>{
  it('strictly distinguishes genuine M0 from schema2 and upgrades without mutating the source',()=>{
    const legacy=JSON.parse(JSON.stringify(createDocument()));legacy.schemaVersion=1;for(const page of legacy.pageIds)delete legacy.nodes[page].guides;
    validateLegacyDocument(legacy);expect(()=>validateDocument(legacy)).toThrow(/version/);const original=JSON.stringify(legacy),migrated=migrateDocument(legacy);
    expect(migrated.schemaVersion).toBe(11);expect(migrated.nodes[migrated.pageIds[0]].guides).toEqual([]);expect(JSON.stringify(legacy)).toBe(original);expect(()=>validateLegacyDocument(migrated)).toThrow(/version/);
    Object.assign(legacy.nodes[legacy.pageIds[0]],{guides:[]});expect(()=>migrateDocument(legacy)).toThrow(/Unsupported node field/);
  });
  it('rejects misplaced, duplicated, nonfinite and unknown guide data',()=>{
    const d=createDocument(),page=d.nodes[d.pageIds[0]],shape=createNode('rectangle',{parentId:page.id});page.children.push(shape.id);d.nodes[shape.id]=shape;
    page.guides=[{id:'guide-one',axis:'x',position:20}];validateDocument(d);shape.guides=[];expect(()=>validateDocument(d)).toThrow(/only supported/);delete shape.guides;
    page.guides.push({id:'guide-one',axis:'y',position:30});expect(()=>validateDocument(d)).toThrow(/Duplicate guide/);page.guides.pop();page.guides[0].position=Infinity;expect(()=>validateDocument(d)).toThrow(/Invalid guide/);page.guides[0].position=20;
    Object.assign(page.guides[0],{futureColor:'#ff0000'});expect(()=>validateDocument(d)).toThrow(/Invalid guide/);
  });
  it('picks thin nonuniformly scaled paths by real local stroke distance',()=>{
    const d=createDocument(),page=d.nodes[d.pageIds[0]],line=createNode('path',{parentId:page.id,width:400,height:1,pathData:'M 0 50 L 100 50',fill:'transparent',stroke:'#000000',strokeWidth:8});page.children.push(line.id);d.nodes[line.id]=line;
    expect(hitTest(d,page.id,{x:200,y:4},0)).toBe(line.id);expect(hitTest(d,page.id,{x:200,y:8},0)).toBeNull();expect(hitTest(d,page.id,{x:-3,y:0.5},0)).toBe(line.id);expect(hitTest(d,page.id,{x:200,y:40},3)).toBeNull();
  });
});
