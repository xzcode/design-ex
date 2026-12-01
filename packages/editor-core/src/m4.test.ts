import { describe,it,expect } from 'vitest';
import { Editor } from './index';
import { defaultFrameLayout,defaultLayoutItem,defaultConstraints,layoutBox,validateDocument,migrateDocument,createDocument } from '@design-ex/document-model';
import { encodeDocument,decodeDocument } from '@design-ex/file-format';
const at=(x:number,y:number):[number,number,number,number,number,number]=>[1,0,0,1,x,y];
const horizontal=()=>({...defaultFrameLayout('horizontal'),gap:10,padding:{top:8,right:20,bottom:12,left:10}});
const fixed=()=>defaultLayoutItem();
function node(e:Editor,id:string){return e.document.nodes[id];}
function pos(e:Editor,id:string){return node(e,id).transform.slice(4);}
describe('M4 deterministic auto layout',()=>{
 it('places horizontal flow children with asymmetric padding, gaps, alignment and distribution',()=>{
  const e=new Editor(),frame=e.create('frame',{width:300,height:120,layout:horizontal()});
  const a=e.create('rectangle',{parentId:frame,width:50,height:20}),b=e.create('rectangle',{parentId:frame,width:70,height:40});
  expect(pos(e,a)).toEqual([10,8]);expect(pos(e,b)).toEqual([70,8]);
  e.update(frame,{layout:{...horizontal(),align:'center',justify:'space-between'}});
  expect(pos(e,a)).toEqual([10,48]);expect(pos(e,b)).toEqual([210,38]);
  const before=e.document;e.update(frame,{layout:{...horizontal(),direction:'vertical',align:'end',justify:'end'}});
  expect(pos(e,a)).toEqual([230,38]);expect(pos(e,b)).toEqual([210,68]);e.undo();expect(e.document).toEqual(before);
 });
 it('allocates fill with min/max caps and recomputes after resizing/deletion',()=>{
  const e=new Editor(),f=e.create('frame',{width:400,height:100,layout:horizontal()});
  const a=e.create('rectangle',{parentId:f,width:50,height:20});
  const b=e.create('rectangle',{parentId:f,width:20,height:20,layoutItem:{...fixed(),width:'fill',height:'fill',minWidth:40,maxWidth:100}});
  const c=e.create('rectangle',{parentId:f,width:20,height:20,layoutItem:{...fixed(),width:'fill'}});
  expect(node(e,b).width).toBeCloseTo(100);expect(node(e,c).width).toBeCloseTo(200);expect(node(e,b).height).toBeCloseTo(80);
  expect(pos(e,b)).toEqual([70,8]);expect(pos(e,c)).toEqual([180,8]);
  e.update(f,{width:260});expect(node(e,b).width).toBeCloseTo(80);expect(node(e,c).width).toBeCloseTo(80);
  e.select([a]);e.deleteSelection();expect(node(e,b).width).toBeCloseTo(100);expect(node(e,c).width).toBeCloseTo(120);e.undo();expect(node(e,b).width).toBeCloseTo(80);
 });
 it('hugs nested content, includes only visible in-flow children and retains absolute overlays',()=>{
  const e=new Editor(),f=e.create('frame',{width:10,height:10,layout:horizontal(),layoutItem:{...fixed(),width:'hug',height:'hug'}});
  const g=e.create('frame',{parentId:f,layout:defaultFrameLayout('vertical'),layoutItem:{...fixed(),width:'hug',height:'hug'},fill:'transparent'});
  const a=e.create('rectangle',{parentId:g,width:60,height:25}),b=e.create('rectangle',{parentId:g,width:100,height:30});
  const overlay=e.create('rectangle',{parentId:f,transform:at(500,500),width:500,height:500,layoutItem:{...fixed(),position:'absolute'}});
  expect([node(e,g).width,node(e,g).height]).toEqual([124,91]);expect([node(e,f).width,node(e,f).height]).toEqual([154,111]);expect(pos(e,overlay)).toEqual([500,500]);
  e.update(b,{visible:false});expect([node(e,g).width,node(e,g).height]).toEqual([84,49]);expect([node(e,f).width,node(e,f).height]).toEqual([114,69]);
  e.update(a,{width:80});expect(node(e,f).width).toBe(134);
  e.update(f,{width:300});expect(node(e,f).layoutItem?.width).toBe('fixed');expect(node(e,f).width).toBe(300);
 });
 it('handles scaled/mirrored/rotated fixed children and cross-axis fill',()=>{
  const e=new Editor(),f=e.create('frame',{width:300,height:100,layout:{...horizontal(),align:'stretch'}});
  const a=e.create('rectangle',{parentId:f,width:30,height:20,transform:[-2,0,0,2,0,0]});
  const b=e.create('rectangle',{parentId:f,width:30,height:50,transform:[0,1,-1,0,0,0]});
  const boxA=layoutBox(e.document.nodes,a),boxB=layoutBox(e.document.nodes,b);
  expect(boxA.x).toBe(10);expect(boxA.width).toBe(60);expect(boxA.height).toBe(80);
  expect(boxB.x).toBe(80);expect(boxB.width).toBe(50);expect(boxB.height).toBe(30);
  validateDocument(e.document);
 });
 it('wraps selected siblings, preserves order and produces one reversible command',()=>{
  const e=new Editor(),a=e.create('rectangle',{width:50,height:20,transform:at(70,80)}),b=e.create('rectangle',{width:80,height:25,transform:at(200,90)});
  e.select([b,a]);const before=e.document,f=e.wrapAutoLayout('horizontal');expect(node(e,f).children).toEqual([a,b]);expect([node(e,f).width,node(e,f).height]).toEqual([166,49]);expect(pos(e,a)).toEqual([12,12]);expect(pos(e,b)).toEqual([74,12]);
  expect(Object.isFrozen(node(e,f).layout?.padding)).toBe(true);e.undo();expect(e.document).toEqual(before);expect(e.selection).toEqual([b,a]);e.redo();expect(node(e,f).layout?.direction).toBe('horizontal');
 });
 it('reorders only flow slots, excludes hidden and absolute items and supports undo/cancel',()=>{
  const e=new Editor(),f=e.create('frame',{layout:horizontal()}),a=e.create('rectangle',{parentId:f,width:30}),absolute=e.create('rectangle',{parentId:f,layoutItem:{...fixed(),position:'absolute'},transform:at(400,400)}),b=e.create('rectangle',{parentId:f,width:30}),hidden=e.create('rectangle',{parentId:f,visible:false}),c=e.create('rectangle',{parentId:f,width:30});
  const before=e.document;e.beginTransaction('Drag');e.reorderLayoutChild(a,2);expect(node(e,f).children).toEqual([b,absolute,c,hidden,a]);e.cancelTransaction();expect(e.document).toEqual(before);
  e.reorderLayoutChild(a,2);expect(pos(e,a)).toEqual([90,8]);expect(pos(e,absolute)).toEqual([400,400]);e.undo();expect(e.document).toEqual(before);
 });
 it('reflows duplicate, reparent, and removed objects without touching unrelated pages',()=>{
  const e=new Editor(),a=e.create('rectangle',{width:20,height:20}),f=e.create('frame',{width:200,height:100,layout:horizontal()});
  e.select([a]);e.moveSelectionToParent(f);expect(pos(e,a)).toEqual([10,8]);const [copy]=e.duplicateSelection();expect(pos(e,copy)).toEqual([40,8]);e.select([a]);e.moveSelectionToParent(e.pageId);expect(pos(e,copy)).toEqual([10,8]);
  const p=e.addPage();e.create('rectangle',{transform:at(100,100)});expect(pos(e,copy)).toEqual([10,8]);expect(e.pageId).toBe(p);
 });
});
describe('M4 responsive constraints and persistence',()=>{
 it('preserves left/right/top/bottom margins, center offsets, stretch and per-axis scale',()=>{
  const e=new Editor(),f=e.create('frame',{width:200,height:100});
  const right=e.create('rectangle',{parentId:f,width:30,height:20,transform:at(160,70),constraints:{horizontal:'end',vertical:'end'}});
  const center=e.create('rectangle',{parentId:f,width:40,height:20,transform:at(80,40),constraints:{horizontal:'center',vertical:'center'}});
  const stretch=e.create('rectangle',{parentId:f,width:100,height:40,transform:at(20,10),constraints:{horizontal:'stretch',vertical:'stretch'}});
  const scale=e.create('rectangle',{parentId:f,width:40,height:20,transform:at(20,20),constraints:{horizontal:'scale',vertical:'scale'}});
  const fixedNode=e.create('rectangle',{parentId:f,width:20,height:20,transform:at(10,10)});
  const before=e.document;e.update(f,{width:300,height:200});expect(pos(e,right)).toEqual([260,170]);expect(pos(e,center)).toEqual([130,90]);
  expect([node(e,stretch).width,node(e,stretch).height,...pos(e,stretch)]).toEqual([200,140,20,10]);
  expect([node(e,scale).width,node(e,scale).height,...pos(e,scale)]).toEqual([60,40,30,40]);expect(pos(e,fixedNode)).toEqual([10,10]);
  e.undo();expect(e.document).toEqual(before);
 });
 it('propagates size constraints through nested frames; absolute items respond while flow items use layout',()=>{
  const e=new Editor(),f=e.create('frame',{width:300,height:180,layout:horizontal()});
  const g=e.create('frame',{parentId:f,width:50,height:70,layoutItem:{...fixed(),width:'fill'},layout:defaultFrameLayout('vertical')});
  const inner=e.create('rectangle',{parentId:g,width:50,height:10,layoutItem:{...fixed(),width:'fill'}});
  const abs=e.create('rectangle',{parentId:g,width:20,height:20,layoutItem:{...fixed(),position:'absolute'},transform:at(10,10),constraints:{horizontal:'end',vertical:'start'}});
  expect(node(e,g).width).toBe(270);expect(node(e,inner).width).toBe(246);
  e.update(f,{width:400});expect(node(e,g).width).toBe(370);expect(node(e,inner).width).toBe(346);expect(pos(e,abs)).toEqual([110,10]);
 });
 it('strictly migrates schema 3 and saves layout metadata and resolved geometry',async()=>{
  const old=structuredClone(createDocument()) as any;old.schemaVersion=3;expect(migrateDocument(old).schemaVersion).toBe(11);expect(old.schemaVersion).toBe(3);
  old.nodes[old.pageIds[0]].layout=horizontal();expect(()=>migrateDocument(old)).toThrow(/Unsupported node field/);
  const e=new Editor(),f=e.create('frame',{width:300,height:140,layout:horizontal()}),a=e.create('rectangle',{parentId:f,layoutItem:{...fixed(),width:'fill',maxWidth:200}});
  const original=e.document,decoded=await decodeDocument(await encodeDocument(original,e.assets));expect(decoded.document).toEqual(original);const fresh=new Editor(decoded.document);fresh.update(f,{width:180});expect(node(fresh,a).width).toBe(150);
  expect(()=>e.update(f,{layout:{...horizontal(),gap:-1}})).toThrow(/Invalid automatic layout/);
  expect(()=>e.update(a,{layoutItem:{...fixed(),minWidth:200,maxWidth:100}})).toThrow(/Invalid layout size limits/);
  expect(e.document).toBe(original);
 });
 it('layout overflow keeps minima and does not create negative dimensions',()=>{
  const e=new Editor(),f=e.create('frame',{width:45,height:20,layout:horizontal()}),a=e.create('rectangle',{parentId:f,layoutItem:{...fixed(),width:'fill',minWidth:50}}),b=e.create('rectangle',{parentId:f,layoutItem:{...fixed(),width:'fill',minWidth:40}});
  expect(node(e,a).width).toBe(50);expect(node(e,b).width).toBe(40);expect(pos(e,b)[0]).toBe(70);validateDocument(e.document);
 });
});
