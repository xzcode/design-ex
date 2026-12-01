import { describe,it,expect } from 'vitest';
import { createDocument,createNode,validateDocument,migrateDocument,defaultGradient,applyCharacterStyle,rebaseTextRuns,styledSegments,hitTest } from './index';
describe('schema 3 typography and gradients',()=>{
 it('migrates schema 2 preserving guides, rejects newly introduced data on old version',()=>{
  const old=structuredClone(createDocument()) as any;old.schemaVersion=2;old.nodes[old.pageIds[0]].guides=[{id:'guide',axis:'x',position:36}];
  const d=migrateDocument(old);expect(d.schemaVersion).toBe(11);expect(d.nodes[d.pageIds[0]].guides).toEqual(old.nodes[old.pageIds[0]].guides);expect(old.schemaVersion).toBe(2);
  old.nodes[old.pageIds[0]].textRuns=[];expect(()=>migrateDocument(old)).toThrow(/Unsupported node field/);
 });
 it('validates sorted stops and finite distinct gradient handles',()=>{
  const d=createDocument(),p=d.nodes[d.pageIds[0]],n=createNode('rectangle',{parentId:p.id,fillGradient:defaultGradient('#ff0000')});d.nodes[n.id]=n;p.children.push(n.id);validateDocument(d);
  n.fillGradient!.stops.reverse();expect(()=>validateDocument(d)).toThrow(/gradient stop/);n.fillGradient!.stops.reverse();
  n.fillGradient!.end={...n.fillGradient!.start};expect(()=>validateDocument(d)).toThrow(/gradient handles/);
 });
 it('supports overlapping style edits and rebases UTF-16 ranges across replacement',()=>{
  const text='A😀BC';let runs=applyCharacterStyle(text,[],1,3,{color:'#ff0000'});runs=applyCharacterStyle(text,runs,3,5,{fontSize:32});
  expect(styledSegments(text,runs).map(s=>s.text)).toEqual(['A','😀','BC']);
  expect(()=>applyCharacterStyle(text,runs,1,2,{underline:true})).toThrow(/valid text range/);
  const after='A😀XYZBC';runs=rebaseTextRuns(text,after,runs);expect(styledSegments(after,runs).map(s=>[s.text,s.style])).toEqual([['A',{}],['😀XYZ',{color:'#ff0000'}],['BC',{fontSize:32}]]);
  expect(rebaseTextRuns(after,'',runs)).toEqual([]);
 });
 it('supports even-odd path hit-testing and validates nested styles',()=>{
  const d=createDocument(),page=d.nodes[d.pageIds[0]],n=createNode('path',{parentId:page.id,width:100,height:100,pathData:'M 0 0 L 100 0 L 100 100 L 0 100 Z M 20 20 L 80 20 L 80 80 L 20 80 Z',fillRule:'evenodd',fillGradient:defaultGradient('#ff0000'),fill:'transparent'});
  d.nodes[n.id]=n;page.children.push(n.id);validateDocument(d);expect(hitTest(d,page.id,{x:5,y:5})).toBe(n.id);expect(hitTest(d,page.id,{x:50,y:50})).toBeNull();
  n.textRuns=[];expect(()=>validateDocument(d)).toThrow(/Text styles/);
 });
});
