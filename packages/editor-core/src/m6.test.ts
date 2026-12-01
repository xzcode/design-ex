import {describe,it,expect} from 'vitest';
import {Editor} from './index';
import {createDocument, migrateDocument, validateDocument, PrototypeSession, prototypeHit, prototypeScene, defaultPrototypeFrame} from '@design-ex/document-model';
import {encodeDocument,decodeDocument} from '@design-ex/file-format';
const navigate=(id:string)=>({action:'navigate' as const,targetId:id,transition:'dissolve' as const,durationMs:200});
const back={action:'back' as const,transition:'instant' as const,durationMs:0};
function scene(){
 const e=new Editor(),a=e.create('frame',{name:'Home',width:320,height:480,clip:true}),child=e.create('rectangle',{name:'Next',parentId:a,width:80,height:30,transform:[1,0,0,1,20,40]}),b=e.create('frame',{name:'Detail',width:320,height:480,transform:[1,0,0,1,400,0]}),last=e.create('rectangle',{parentId:b,width:100,height:40});
 return {e,a,b,child,last};
}
describe('M6 authored prototype and read-only runtime',()=>{
 it('round trips graph, legacy schema 5 migrates strictly, metadata is immutable and undoable',async()=>{
  const {e,a,b,child}=scene();e.markSaved();e.setPrototypeStart(a);const id=e.setPrototypeInteraction(child,'click',navigate(b));const snapshot=e.document;
  expect(Object.isFrozen(snapshot.prototype!.interactions[0])).toBe(true);expect(e.isDirty).toBe(true);expect(snapshot.prototype?.startFrameId).toBe(a);
  e.undo();expect(e.document.prototype?.interactions).toEqual([]);e.undo();expect(e.document.prototype).toBeUndefined();expect(e.isDirty).toBe(false);e.redo();e.redo();expect(e.document).toEqual(snapshot);
  const decoded=await decodeDocument(await encodeDocument(e.document,e.assets));expect(decoded.document).toEqual(snapshot);expect(decoded.document.prototype?.interactions[0].id).toBe(id);
  const legacy={...createDocument(),schemaVersion:5};expect(migrateDocument(legacy).schemaVersion).toBe(11);expect(()=>migrateDocument({...legacy,prototype:snapshot.prototype})).toThrow(/Unsupported document field/);
 });
 it('click and back navigate without altering document, dirty state or selection',()=>{
  const {e,a,b,child,last}=scene();e.setPrototypeStart(a);const link=e.setPrototypeInteraction(child,'click',navigate(b)),returnLink=e.setPrototypeInteraction(last,'click',back);
  e.markSaved();const doc=e.document,selection=[...e.selection],rev=e.documentRevision;const session=new PrototypeSession(doc,a);
  expect(prototypeHit(session,{x:40,y:50},'click')?.id).toBe(link);expect(prototypeHit(session,{x:2,y:2},'click')).toBeUndefined();
  expect(session.dispatch(returnLink)).toBe(false);expect(session.dispatch(link)).toBe(true);expect(session.frameId).toBe(b);expect(session.canBack).toBe(true);expect(session.dispatch(returnLink)).toBe(true);expect(session.frameId).toBe(a);expect(session.canBack).toBe(false);
  expect(e.document).toBe(doc);expect(e.selection).toEqual(selection);expect(e.documentRevision).toBe(rev);expect(e.isDirty).toBe(false);
 });
 it('rejects invalid authoring and unsafe or duplicate persisted interactions',()=>{
  const {e,a,b,child}=scene();const doc=e.document;
  expect(()=>e.setPrototypeInteraction(child,'delay',{...navigate(b),delayMs:500})).toThrow(/Delay/);
  expect(()=>e.setPrototypeInteraction(child,'click',navigate(a))).toThrow(/destination/);
  expect(()=>e.setPrototypeInteraction(child,'click',navigate('absent'))).toThrow(/destination/);expect(e.document).toBe(doc);
  e.setPrototypeInteraction(a,'delay',{...navigate(b),delayMs:400});const copy=structuredClone(e.document);copy.prototype!.interactions.push({...copy.prototype!.interactions[0],id:'duplicate'});
  expect(()=>validateDocument(copy)).toThrow(/Duplicate/);copy.prototype!.interactions.pop();(copy.prototype!.interactions[0] as any).url='https://example.com';expect(()=>validateDocument(copy)).toThrow(/Unsupported interaction/);
 });
 it('deletion and reparenting prune links and restore exact graph on undo',()=>{
  const {e,a,b,child}=scene();e.setPrototypeStart(b);e.setPrototypeInteraction(child,'click',navigate(b));const before=e.document;
  e.select([b]);e.deleteSelection();expect(e.document.prototype).toBeUndefined();validateDocument(e.document);e.undo();expect(e.document).toEqual(before);
  e.reparent(child,e.pageId);expect(e.document.prototype?.interactions).toEqual([]);e.undo();expect(e.document).toEqual(before);
 });
 it('duplicate selection and duplicate page remap internal targets, clipboard detaches prototype',()=>{
  const {e,a,b,child}=scene();e.setPrototypeStart(a);e.setPrototypeInteraction(child,'click',navigate(b));e.select([a,b]);const copy=e.duplicateSelection();
  const copyChild=e.document.nodes[copy[0]].children[0];expect(e.document.prototype?.interactions.find(i=>i.sourceId===copyChild)?.targetId).toBe(copy[1]);expect(e.document.prototype?.startFrameId).toBe(a);
  expect(e.exportSelection()?.document.prototype).toBeUndefined();
  const page=e.duplicatePage();const frames=e.document.nodes[page].children;const copied=e.document.prototype!.interactions.filter(i=>frames.some(f=>e.document.nodes[f].children.includes(i.sourceId)));expect(copied.length).toBe(2);expect(copied.every(i=>frames.includes(i.targetId!))).toBe(true);validateDocument(e.document);
 });
 it('hit testing honors rotated bounds, topmost eligible hotspots, opacity and frame clipping',()=>{
  const {e,a,b,child}=scene();const overlay=e.create('rectangle',{parentId:a,width:30,height:80,transform:[0,1,-1,0,100,40]});const low=e.setPrototypeInteraction(child,'click',navigate(b)),high=e.setPrototypeInteraction(overlay,'click',navigate(b));
  let s=new PrototypeSession(e.document,a);expect(prototypeHit(s,{x:40,y:50},'click')?.id).toBe(high);
  e.update(overlay,{opacity:0});s=new PrototypeSession(e.document,a);expect(prototypeHit(s,{x:40,y:50},'click')?.id).toBe(low);
  const nested=e.create('frame',{parentId:a,width:30,height:30,clip:true,transform:[1,0,0,1,150,150]}),outside=e.create('rectangle',{parentId:nested,width:30,height:30,transform:[1,0,0,1,30,30]});
  e.setPrototypeInteraction(outside,'hover',navigate(b));s=new PrototypeSession(e.document,a);expect(prototypeHit(s,{x:195,y:195},'hover')).toBeUndefined();
 });
 it('cross-page navigation crops screen in local coordinates and skips hidden destinations',()=>{
  const {e,a,child}=scene();const p=e.addPage('Second page'),c=e.create('frame',{width:200,height:400,transform:[0,1,-1,0,700,900]});const link=e.setPrototypeInteraction(child,'hover',navigate(c));e.setPrototypeStart(a);
  const s=new PrototypeSession(e.document,a);expect(s.dispatch(link)).toBe(true);expect(s.frameId).toBe(c);const isolated=prototypeScene(e.document,c);expect(isolated.pageIds).toEqual([p]);expect(isolated.nodes[c].transform).toEqual([1,0,0,1,0,0]);expect(isolated.nodes[c].clip).toBe(true);expect(isolated.nodes[a]).toBeUndefined();
  e.update(c,{visible:false});expect(new PrototypeSession(e.document,a).dispatch(link)).toBe(false);expect(defaultPrototypeFrame(e.document,c)).toBe(a);
 });
});
