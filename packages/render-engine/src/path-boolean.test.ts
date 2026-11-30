import { beforeAll,expect,it } from 'vitest';
import { createRequire } from 'node:module';
import CanvasKitInit,{type CanvasKit} from 'canvaskit-wasm/full';
import { createNode,createDocument,hitTest,pathPatch,serializePath,type BooleanOperation } from '@design-ex/document-model';
import { combineVectorPaths } from './path-boolean';
let kit:CanvasKit;
beforeAll(async()=>{const require=createRequire(import.meta.url);kit=await CanvasKitInit({locateFile:()=>require.resolve('canvaskit-wasm/bin/full/canvaskit.wasm')});});
const rect=(x:number,y=0,w=100,h=100)=>createNode('rectangle',{width:w,height:h,cornerRadius:0,transform:[1,0,0,1,x,y]});
function check(operation:BooleanOperation,points:number[][],expected:boolean[]){
 const contours=combineVectorPaths(kit,[rect(0),rect(50)],operation),path=kit.Path.MakeFromSVGString(serializePath(contours))!;
 try{expect(points.map(([x,y])=>path.contains(x,y))).toEqual(expected);}finally{path.delete();}
}
it('runs all four operations with real CanvasKit and correct overlap semantics',()=>{
 const p=[[25,50],[75,50],[125,50],[160,50]];
 check('union',p,[true,true,true,false]);check('subtract',p,[true,false,false,false]);check('intersect',p,[false,true,false,false]);check('exclude',p,[true,false,true,false]);
});
it('preserves subtractive holes in serialized winding and picking',()=>{
 const result=combineVectorPaths(kit,[rect(0),rect(30,30,40,40)],'subtract'),d=createDocument(),n=createNode('path',{...pathPatch(result),parentId:d.pageIds[0]});d.nodes[n.id]=n;d.nodes[d.pageIds[0]].children.push(n.id);
 expect(result).toHaveLength(2);expect(hitTest(d,d.pageIds[0],{x:10,y:10})).toBe(n.id);expect(hitTest(d,d.pageIds[0],{x:50,y:50})).toBeNull();
});
it('handles transformed curved operands and rejects empty or open results',()=>{
 const ellipse=createNode('ellipse',{width:100,height:100,transform:[1,0,.2,1,20,0]});
 const c=combineVectorPaths(kit,[rect(0),ellipse],'union');expect(c.length).toBeGreaterThan(0);expect(c.some(x=>x.anchors.some(a=>a.incoming||a.outgoing))).toBe(true);
 expect(()=>combineVectorPaths(kit,[rect(0),rect(200)],'intersect')).toThrow(/empty/i);
 expect(()=>combineVectorPaths(kit,[rect(0),createNode('path',{pathData:'M 0 0 L 100 100'})],'union')).toThrow(/closed/i);
});
