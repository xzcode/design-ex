import { describe, expect, it } from 'vitest';
import { createDocument, nodeBounds, unionBounds, validateDocument, worldMatrix } from '@design-ex/document-model';
import type { Matrix } from '@design-ex/document-model';
import { Editor } from './index';

const pixel=Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6xQAAAABJRU5ErkJggg==','base64'));
function closeMatrix(actual:Matrix,expected:Matrix){actual.forEach((value,index)=>expect(value).toBeCloseTo(expected[index],8));}

describe('world selection commands',()=>{
  it('uses original local snapshots for a multi-parent gesture and restores selection with one undo',()=>{
    const e=new Editor(),frame=e.create('frame',{transform:[0,2,-3,0,100,200]}),a=e.create('rectangle',{parentId:frame,transform:[1,0,0,1,20,30]}),b=e.create('ellipse',{transform:[1,0,0,1,400,100]});
    e.select([b,a]);e.markSaved();const initialTransforms={ [a]:e.document.nodes[a].transform,[b]:e.document.nodes[b].transform };
    e.beginTransaction('Move both');for(let i=1;i<=20;i++)e.transformSelection([1,0,0,1,i*3,i*2],{initialTransforms});e.commitTransaction();
    closeMatrix(worldMatrix(e.document,a),[0,2,-3,0,70,280]);closeMatrix(worldMatrix(e.document,b),[1,0,0,1,460,140]);
    e.select([]);e.undo();closeMatrix(worldMatrix(e.document,a),[0,2,-3,0,10,240]);expect(e.selection).toEqual([b,a]);expect(e.isDirty).toBe(false);
    e.redo();closeMatrix(worldMatrix(e.document,a),[0,2,-3,0,70,280]);expect(e.selection).toEqual([b,a]);
    e.beginTransaction('Return to origin');e.transformSelection([1,0,0,1,5,7]);e.cancelTransaction();closeMatrix(worldMatrix(e.document,a),[0,2,-3,0,70,280]);
  });
  it('aligns world bounds, centers a single object in its frame, and reflects complete selections',()=>{
    const e=new Editor(),frame=e.create('frame',{transform:[0,1,-1,0,500,50],width:300,height:200}),a=e.create('rectangle',{parentId:frame,width:40,height:20,transform:[1,0,0,1,10,30]}),b=e.create('ellipse',{width:30,height:40,transform:[1,0,0,1,600,220]});
    e.select([a,b]);e.alignSelection('top');expect(nodeBounds(e.document,a).y).toBeCloseTo(60);expect(nodeBounds(e.document,b).y).toBeCloseTo(60);
    e.select([a]);e.alignSelection('center');e.alignSelection('middle');const box=nodeBounds(e.document,a),outer=nodeBounds(e.document,frame);
    expect(box.x+box.width/2).toBeCloseTo(outer.x+outer.width/2);expect(box.y+box.height/2).toBeCloseTo(outer.y+outer.height/2);
    e.select([a,b]);const before=unionBounds([nodeBounds(e.document,a),nodeBounds(e.document,b)]),aBefore=nodeBounds(e.document,a);e.flipSelection('horizontal');const after=nodeBounds(e.document,a);
    expect(after.x).toBeCloseTo(2*before.x+before.width-aBefore.x-aBefore.width);expect(after.width).toBeCloseTo(aBefore.width);expect(after.height).toBeCloseTo(aBefore.height);validateDocument(e.document);
  });
  it('distributes unequal sizes with equal gaps and leaves anchored objects fixed',()=>{
    const e=new Editor(),a=e.create('rectangle',{width:20,height:10}),b=e.create('rectangle',{width:40,height:10,transform:[1,0,0,1,40,0]}),c=e.create('rectangle',{width:60,height:10,transform:[1,0,0,1,240,0]});
    e.select([c,a,b]);e.distributeSelection('horizontal');expect(nodeBounds(e.document,a).x).toBe(0);expect(nodeBounds(e.document,b).x).toBe(110);expect(nodeBounds(e.document,c).x).toBe(240);
    e.undo();expect(nodeBounds(e.document,b).x).toBe(40);expect(e.selection).toEqual([c,a,b]);
  });
  it('reorders disconnected layer selections as a stable batch and adjusts original insertion slots',()=>{
    const e=new Editor(),a=e.create('rectangle'),b=e.create('rectangle'),c=e.create('rectangle'),d=e.create('rectangle'),page=e.pageId;
    e.select([c,a]);e.reorderSelection('forward');expect(e.document.nodes[page].children).toEqual([b,a,d,c]);expect(e.selection).toEqual([c,a]);
    e.undo();e.reorderSelection('front');expect(e.document.nodes[page].children).toEqual([b,d,a,c]);e.undo();
    e.moveSelectionToParent(page,4);expect(e.document.nodes[page].children).toEqual([b,d,a,c]);expect(e.selection).toEqual([c,a]);e.undo();expect(e.document.nodes[page].children).toEqual([a,b,c,d]);
    e.moveSelectionToParent(page,1);expect(e.document.nodes[page].children).toEqual([a,c,b,d]);e.undo();e.reorderSelection('back');expect(e.document.nodes[page].children).toEqual([a,c,b,d]);
  });
  it('reparents into transformed containers and across pages without moving world geometry',()=>{
    const e=new Editor(),first=e.pageId,f=e.create('frame',{transform:[0,2,-2,0,300,100]}),a=e.create('rectangle',{parentId:f,transform:[1,0,0,1,20,40]}),b=e.create('ellipse',{transform:[1,0,0,1,600,300]});const aw=worldMatrix(e.document,a),bw=worldMatrix(e.document,b);
    const second=e.addPage('Second');e.update(second,{transform:[2,0,0,2,-50,-70]});const target=e.create('group',{transform:[1,0.2,0.3,1,20,60]});e.setPage(first);e.select([b,a]);e.moveSelectionToParent(target);
    expect(e.pageId).toBe(second);expect(e.selection).toEqual([b,a]);expect(e.document.nodes[target].children).toEqual([a,b]);closeMatrix(worldMatrix(e.document,a),aw);closeMatrix(worldMatrix(e.document,b),bw);validateDocument(e.document);
    e.undo();expect(e.pageId).toBe(first);expect(e.selection).toEqual([b,a]);expect(e.document.nodes[a].parentId).toBe(f);e.redo();expect(e.pageId).toBe(second);closeMatrix(worldMatrix(e.document,a),aw);
  });
  it('rejects locks, singular transforms and cycles before any mutation, even within a gesture',()=>{
    const e=new Editor(),group=e.create('group'),child=e.create('rectangle',{parentId:group}),locked=e.create('rectangle',{locked:true});
    e.select([group]);const original=e.document;expect(()=>e.moveSelectionToParent(child)).toThrow();expect(e.document).toBe(original);
    e.beginTransaction('Preserved edit');e.update(child,{fill:'#ff0000'});const edited=e.document;e.selection=[group,locked];expect(()=>e.transformSelection([1,0,0,1,30,40])).toThrow(/locked/);expect(e.document).toBe(edited);expect(e.inTransaction).toBe(true);
    e.select([child]);expect(()=>e.transformSelection([0,0,0,0,0,0])).toThrow(/Singular/);e.cancelTransaction();expect(e.document).toBe(original);
    e.update(group,{locked:true});e.selection=[child];expect(()=>e.moveSelectionToParent(e.pageId)).toThrow(/locked/);
  });
  it('duplicates with a world-space offset and joins Alt-drag into one reversible command',()=>{
    const e=new Editor(),f=e.create('frame',{transform:[0,2,-2,0,300,100]}),a=e.create('rectangle',{parentId:f,transform:[1,0,0,1,20,40]});e.select([a]);const initial=worldMatrix(e.document,a);e.markSaved();
    e.beginTransaction('Alt drag');const [copy]=e.duplicateSelection({x:0,y:0});closeMatrix(worldMatrix(e.document,copy),initial);e.transformSelection([1,0,0,1,35,-10]);e.commitTransaction();
    closeMatrix(worldMatrix(e.document,copy),[...initial.slice(0,4),initial[4]+35,initial[5]-10] as Matrix);e.undo();expect(e.document.nodes[copy]).toBeUndefined();expect(e.selection).toEqual([a]);expect(e.isDirty).toBe(false);e.redo();expect(e.selection).toEqual([copy]);
    e.select([a]);const [offsetCopy]=e.duplicateSelection();expect(worldMatrix(e.document,offsetCopy)[4]).toBeCloseTo(initial[4]+20);expect(worldMatrix(e.document,offsetCopy)[5]).toBeCloseTo(initial[5]+20);
  });
});

describe('page guides and page history',()=>{
  it('stores immutable world-axis guides with transactional drag and duplicate protection',()=>{
    const e=new Editor(),page=e.pageId;e.update(page,{transform:[2,0,0,3,100,200]});const id=e.addGuide('x',42);expect(e.document.nodes[page].guides).toEqual([{id,axis:'x',position:42}]);
    expect(Object.isFrozen(e.document.nodes[page].guides)).toBe(true);expect(Object.isFrozen(e.document.nodes[page].guides![0])).toBe(true);e.markSaved();e.beginTransaction('Guide drag');for(let i=0;i<25;i++)e.updateGuide(id,60+i);e.commitTransaction();e.undo();expect(e.document.nodes[page].guides![0].position).toBe(42);expect(e.isDirty).toBe(false);e.redo();expect(e.document.nodes[page].guides![0].position).toBe(84);
    const second=e.addPage();const before=e.document;expect(()=>e.update(second,{guides:[{id,axis:'y',position:8}]})).toThrow(/Duplicate guide/);expect(e.document).toBe(before);expect(()=>e.addGuide('x',Infinity)).toThrow(/guide/);
    e.clearGuides(page);expect(e.document.nodes[page].guides).toEqual([]);e.undo();expect(e.document.nodes[page].guides![0].position).toBe(84);e.removeGuide(id,page);expect(e.document.nodes[page].guides).toEqual([]);e.undo();validateDocument(e.document);
  });
  it('duplicates pages including descendants/guides/assets and restores the active page and selected nodes',async()=>{
    const e=new Editor(),original=e.pageId,image=await e.importImage(pixel,'original.png','image/png',1,1),guide=e.addGuide('y',175);e.renamePage(original,'Illustration');e.select([image]);const copied=e.duplicatePage(),copyNode=e.document.nodes[copied].children[0];
    expect(e.document.pageIds).toEqual([original,copied]);expect(copyNode).not.toBe(image);expect(e.selection).toEqual([copyNode]);expect(e.document.nodes[copied].guides![0].id).not.toBe(guide);expect(e.document.nodes[copied].guides![0].position).toBe(175);expect(e.assets.size).toBe(1);
    e.undo();expect(e.pageId).toBe(original);expect(e.selection).toEqual([image]);expect(e.document.nodes[copied]).toBeUndefined();e.redo();expect(e.pageId).toBe(copied);expect(e.selection).toEqual([copyNode]);
    e.deletePage(copied);expect(e.pageId).toBe(original);e.undo();expect(e.pageId).toBe(copied);expect(e.selection).toEqual([copyNode]);e.reorderPage(copied,0);expect(e.document.pageIds).toEqual([copied,original]);e.undo();expect(e.document.pageIds).toEqual([original,copied]);
    e.deletePage(copied);expect(()=>e.deletePage(original)).toThrow(/final page/);validateDocument(e.document);
  });
});

describe('self-contained clipboard fragments',()=>{
  it('exports only selected subtrees in paint order and pastes into a transformed parent with exact image bytes',async()=>{
    const source=new Editor(),frame=source.create('frame',{transform:[0,2,-2,0,300,100]}),shape=source.create('rectangle',{parentId:frame,transform:[1,0,0,1,20,30]}),image=await source.importImage(pixel,'pixel.png','image/png',1,1);source.select([image,shape]);const exported=source.exportSelection()!,page=exported.document.nodes[exported.document.pageIds[0]];
    expect(page.children).toEqual([shape,image]);expect(exported.document.nodes[frame]).toBeUndefined();expect(page.guides).toEqual([]);closeMatrix(exported.document.nodes[shape].transform,worldMatrix(source.document,shape));
    const destination=new Editor(),target=destination.create('frame',{transform:[1,0.5,0.25,2,80,40]});destination.markSaved();const ids=await destination.pasteDocument(exported.document,exported.assets,{parentId:target,offset:{x:0,y:0}});
    expect(ids).toHaveLength(2);expect(ids.some(id=>[shape,image].includes(id))).toBe(false);expect(destination.document.nodes[target].children).toEqual(ids);ids.forEach((id,index)=>closeMatrix(worldMatrix(destination.document,id),worldMatrix(source.document,[shape,image][index])));
    const asset=destination.document.nodes[ids[1]].assetId!;expect(destination.assets.get(asset)).toEqual(pixel);exported.assets.values().next().value![40]^=1;expect(destination.assets.get(asset)).toEqual(pixel);
    destination.undo();expect(ids.every(id=>!destination.document.nodes[id])).toBe(true);expect(destination.selection).toEqual([target]);expect(destination.isDirty).toBe(false);destination.redo();expect(destination.selection).toEqual(ids);expect(destination.assets.get(asset)).toEqual(pixel);validateDocument(destination.document);
  });
  it('remaps complete nested graphs, deduplicates identical resources, and centers at a world point',async()=>{
    const e=new Editor(),image=await e.importImage(pixel,'pixel.png','image/png',1,1),frame=e.create('frame',{transform:[1,0,0,1,100,80]}),child=e.create('ellipse',{parentId:frame});e.select([frame,image]);const exported=e.exportSelection()!;const originalIds=new Set(Object.keys(e.document.nodes));
    const pasted=await e.pasteDocument(exported.document,exported.assets,{at:{x:900,y:500}});const bounds=unionBounds(pasted.map(id=>nodeBounds(e.document,id)));expect(bounds.x+bounds.width/2).toBeCloseTo(900);expect(bounds.y+bounds.height/2).toBeCloseTo(500);expect(e.assets.size).toBe(1);
    const copiedFrame=pasted.find(id=>e.document.nodes[id].type==='frame')!,copiedChild=e.document.nodes[copiedFrame].children[0];expect(originalIds.has(copiedChild)).toBe(false);expect(copiedChild).not.toBe(child);expect(e.document.nodes[copiedChild].parentId).toBe(copiedFrame);validateDocument(e.document);
  });
  it('rejects malformed resources and late paste races without registering assets or partial nodes',async()=>{
    const source=new Editor();await source.importImage(pixel,'pixel.png','image/png',1,1);const fragment=source.exportSelection()!,destination=new Editor(),before=destination.document;
    const bad=new Map([...fragment.assets].map(([id,bytes])=>[id,bytes.slice()]));bad.values().next().value![40]^=1;await expect(destination.pasteDocument(fragment.document,bad)).rejects.toThrow(/checksum/);expect(destination.document).toBe(before);expect(destination.assets.size).toBe(0);
    const pending=destination.pasteDocument(fragment.document,fragment.assets);const rectangle=destination.create('rectangle');await expect(pending).rejects.toThrow(/Edit changed/);expect(destination.document.nodes[destination.pageId].children).toEqual([rectangle]);expect(destination.assets.size).toBe(0);
    const replaced=destination.pasteDocument(fragment.document,fragment.assets);destination.replaceDocument(createDocument('Other'));await expect(replaced).rejects.toThrow(/Document changed/);expect(destination.assets.size).toBe(0);
    destination.beginTransaction('Paste and position');const ids=await destination.pasteDocument(fragment.document,fragment.assets,{offset:{x:0,y:0}});destination.transformSelection([1,0,0,1,10,15]);destination.commitTransaction();destination.undo();expect(ids.every(id=>!destination.document.nodes[id])).toBe(true);destination.redo();expect(destination.selection).toEqual(ids);
  });
});
