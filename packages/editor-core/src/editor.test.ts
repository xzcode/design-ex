import {describe,it,expect} from 'vitest';
import {createDocument,validateDocument,worldMatrix} from '@design-ex/document-model';
import {Editor} from './index';
const pixel=Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6xQAAAABJRU5ErkJggg==','base64'));

describe('editor operations and durable undo semantics',()=>{
  it('coalesces a drag to one undo and cancels a gesture exactly',()=>{
    const e=new Editor(),id=e.create('rectangle');e.markSaved();const initial=e.document.nodes[id].transform;
    e.beginTransaction('Drag');for(let x=1;x<=100;x++)e.update(id,{transform:[1,0,0,1,x,20]});e.commitTransaction();expect(e.isDirty).toBe(true);e.undo();expect(e.document.nodes[id].transform).toEqual(initial);expect(e.isDirty).toBe(false);
    e.redo();expect(e.document.nodes[id].transform[4]).toBe(100);e.beginTransaction('Drag');e.update(id,{transform:[1,0,0,1,800,400]});e.cancelTransaction();expect(e.document.nodes[id].transform[4]).toBe(100);
  });
  it('does not clear dirty state after an asynchronous save of an older revision',()=>{
    const e=new Editor(),id=e.create('rectangle'),revision=e.documentRevision;e.update(id,{fill:'#ff0000'});expect(e.markSavedRevision(revision)).toBe(false);expect(e.isDirty).toBe(true);e.markSavedRevision(e.documentRevision);expect(e.isDirty).toBe(false);e.undo();expect(e.isDirty).toBe(true);e.redo();expect(e.isDirty).toBe(false);
  });
  it('groups and ungroups rotated objects without changing world coordinates',()=>{
    const e=new Editor(),a=e.create('rectangle',{transform:[0,1,-1,0,200,50]}),b=e.create('ellipse',{transform:[1,0,0,1,300,100]});const aw=worldMatrix(e.document,a),bw=worldMatrix(e.document,b);e.select([a,b]);const g=e.groupSelection()!;expect(g).toBeTruthy();expect(worldMatrix(e.document,a)).toEqual(aw);expect(worldMatrix(e.document,b)).toEqual(bw);validateDocument(e.document);
    e.ungroupSelection();expect(worldMatrix(e.document,a)).toEqual(aw);expect(worldMatrix(e.document,b)).toEqual(bw);e.undo();expect(e.document.nodes[g]).toBeDefined();e.redo();expect(e.document.nodes[g]).toBeUndefined();validateDocument(e.document);
  });
  it('duplicates whole subtrees with unique references and removes/restores them atomically',()=>{
    const e=new Editor(),f=e.create('frame'),a=e.create('rectangle',{parentId:f});e.select([f,a]);const copies=e.duplicateSelection();expect(copies).toHaveLength(1);const copy=e.document.nodes[copies[0]];expect(copy.children).toHaveLength(1);expect(copy.children[0]).not.toBe(a);expect(e.document.nodes[copy.children[0]].parentId).toBe(copy.id);e.deleteSelection();expect(e.document.nodes[copy.id]).toBeUndefined();e.undo();expect(e.document.nodes[copy.children[0]]).toBeDefined();validateDocument(e.document);
  });
  it('keeps selection separate from document revision and enforces inherited locks',()=>{
    const e=new Editor(),f=e.create('frame'),a=e.create('rectangle',{parentId:f}),revision=e.documentRevision;e.select([a]);expect(e.documentRevision).toBe(revision);e.update(f,{locked:true});expect(()=>e.update(a,{fill:'#ff0000'})).toThrow(/locked/);e.select([a]);expect(e.selection).toEqual([]);e.update(f,{locked:false});e.update(a,{fill:'#00ff00'});expect(()=>e.reparent(f,a)).toThrow();
  });
  it('maintains multiple pages and evicts history to its byte budget',()=>{
    const e=new Editor(createDocument(),{historyBudgetBytes:2000});const original=e.pageId,p=e.addPage('Details');expect(e.pageId).toBe(p);e.undo();expect(e.document.pageIds).toEqual([original]);expect(e.pageId).toBe(original);e.redo();e.setPage(p);for(let i=0;i<30;i++)e.create('rectangle');expect(e.historyBytes).toBeLessThanOrEqual(2000);validateDocument(e.document);
  });
  it('does not register a net-zero gesture as an unsaved change',()=>{
    const e=new Editor(),id=e.create('rectangle');e.markSaved();e.beginTransaction('Drag');e.update(id,{transform:[1,0,0,1,20,30]});e.update(id,{transform:[1,0,0,1,0,0]});e.commitTransaction();expect(e.isDirty).toBe(false);e.undo();expect(e.document.nodes[id]).toBeUndefined();
  });
});

describe('asset lifetime and import races',()=>{
  it('retains bytes for redo, removes unused assets from saved document, and collects discarded history',async()=>{
    const e=new Editor(),id=await e.importImage(pixel,'pixel.png','image/png',1,1),asset=e.document.nodes[id].assetId!;
    e.deleteSelection();expect(e.document.assets[asset]).toBeUndefined();expect(e.assets.has(asset)).toBe(true);e.undo();expect(e.document.nodes[id]).toBeDefined();e.undo();expect(e.document.nodes[id]).toBeUndefined();expect(e.assets.has(asset)).toBe(true);
    e.create('rectangle');expect(e.assets.has(asset)).toBe(false);
  });
  it('aborts an asynchronous import when its document is replaced',async()=>{
    const e=new Editor();const pending=e.importImage(pixel,'pixel.png','image/png',1,1);e.replaceDocument(createDocument('Other'));await expect(pending).rejects.toThrow(/Document changed/);expect(e.assets.size).toBe(0);expect(e.document.nodes[e.pageId].children).toEqual([]);
  });
  it('counts redo bytes toward history memory and exposes recovered unsaved state',()=>{
    const e=new Editor();e.create('rectangle');const before=e.historyBytes;e.undo();expect(e.historyBytes).toBe(before);e.redo();expect(e.historyBytes).toBe(before);e.markSaved();e.markUnsaved();expect(e.isDirty).toBe(true);
  });
  it('refuses group operations that would silently change stacking or compositing',()=>{
    const e=new Editor(),a=e.create('rectangle'),b=e.create('ellipse'),c=e.create('rectangle');e.select([a,c]);expect(()=>e.groupSelection()).toThrow(/stacking/);e.select([a,b]);const g=e.groupSelection()!;e.update(g,{opacity:0.5});expect(()=>e.ungroupSelection()).toThrow(/appearance/);expect(e.document.nodes[g]).toBeDefined();
  });
});

it('composes async imports into an existing user transaction and cancels cleanly',async()=>{
  const e=new Editor();e.beginTransaction('Import and position');const id=await e.importImage(pixel,'pixel.png','image/png',1,1);e.update(id,{transform:[1,0,0,1,50,60]});e.commitTransaction();e.undo();expect(e.document.nodes[id]).toBeUndefined();e.redo();expect(e.document.nodes[id].transform[4]).toBe(50);
  e.beginTransaction('Cancelled import');const pending=e.importImage(pixel,'pixel.png','image/png',1,1);e.cancelTransaction();await expect(pending).rejects.toThrow(/Edit changed/);
});

describe('atomic raster replacement',()=>{
  it('preserves sibling order and scene transforms and undo restores editable objects',async()=>{
    const e=new Editor(),a=e.create('rectangle'),b=e.create('ellipse',{transform:[0,1,-1,0,100,20],opacity:0.4}),c=e.create('text');e.select([b]);
    const raster=await e.replaceSelectionWithRaster(pixel,1,1,{x:-20,y:20,width:120,height:160},'Flattened');
    expect(e.document.nodes[e.pageId].children).toEqual([a,raster,c]);expect(e.document.nodes[raster].transform).toEqual([1,0,0,1,-20,20]);expect(e.document.nodes[raster].width).toBe(120);expect(e.document.nodes[b]).toBeUndefined();validateDocument(e.document);
    e.undo();expect(e.document.nodes[e.pageId].children).toEqual([a,b,c]);expect(e.document.nodes[b].opacity).toBe(0.4);expect(e.document.nodes[raster]).toBeUndefined();e.redo();expect(e.document.nodes[e.pageId].children).toEqual([a,raster,c]);
  });
  it('rejects unsupported compositing or nested selection without changing the document',async()=>{
    const e=new Editor(),f=e.create('frame'),child=e.create('rectangle',{parentId:f});e.select([child]);const before=e.document;
    await expect(e.replaceSelectionWithRaster(pixel,1,1,{x:0,y:0,width:1,height:1})).rejects.toThrow(/directly on a page/);expect(e.document).toBe(before);e.select([f]);e.update(child,{blendMode:'multiply'});expect(e.canRasterizeSelection).toBe(false);
    await expect(e.replaceSelectionWithRaster(pixel,1,1,{x:0,y:0,width:1,height:1})).rejects.toThrow(/non-normal/);expect(e.document.nodes[child]).toBeDefined();
  });
});
