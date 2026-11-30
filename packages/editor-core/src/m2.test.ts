import { expect,it } from 'vitest';
import { Editor } from './index';
import { editableContours, moveAnchor, pathPatch, parseEditablePath, validateDocument, worldMatrix, applyMatrix } from '@design-ex/document-model';
import { encodeDocument,decodeDocument } from '@design-ex/file-format';
it('keeps identity and paint during conversion, then undoes an entire affine node drag',async()=>{
 const e=new Editor(),f=e.create('frame',{transform:[0,2,-2,0,100,100]}),id=e.create('rectangle',{parentId:f,fill:'#ffaa00',width:100,height:50,cornerRadius:0,transform:[1,0,0,1,20,30]});
 e.convertToPath(id);expect(e.document.nodes[id].type).toBe('path');expect(e.document.nodes[id].fill).toBe('#ffaa00');const before=e.document,old=e.document.nodes[id],cs=editableContours(old),fixed=applyMatrix(worldMatrix(before,id),cs[0].anchors[1].point);
 e.beginTransaction('Drag');moveAnchor(cs[0].anchors[0],{x:-20,y:-20});e.editPath(id,cs,old.transform);moveAnchor(cs[0].anchors[0],{x:-40,y:-40});e.editPath(id,cs,old.transform);e.commitTransaction();
 const moved=e.document.nodes[id],fixed2=applyMatrix(worldMatrix(e.document,id),editableContours(moved)[0].anchors[1].point);expect(fixed2.x).toBeCloseTo(fixed.x);expect(fixed2.y).toBeCloseTo(fixed.y);
 const round=await decodeDocument(await encodeDocument(e.document,e.assets));expect(round.document).toEqual(e.document);
 e.undo();expect(e.document.nodes[id]).toEqual(before.nodes[id]);e.undo();expect(e.document.nodes[id].type).toBe('rectangle');
});
it('replaces adjacent siblings as one atomic command, using upper paint and restoring both IDs',()=>{
 const e=new Editor(),a=e.create('rectangle'),b=e.create('ellipse',{fill:'#aabbcc'}),other=e.create('text');e.select([b,a]);const before=e.document;
 const result=e.replaceVectorSelection(parseEditablePath('M 0 0 L 100 0 L 100 100 Z'),'Union');
 expect(e.document.nodes[e.pageId].children).toEqual([result,other]);expect(e.document.nodes[result].fill).toBe('#aabbcc');expect(e.selection).toEqual([result]);validateDocument(e.document);
 e.undo();expect(e.document).toEqual(before);expect(e.selection).toEqual([b,a]);e.redo();expect(e.selection).toEqual([result]);
});
it('rejects invalid mixed-parent/nonadjacent/locked edits without touching document',()=>{
 const e=new Editor(),a=e.create('rectangle'),middle=e.create('rectangle'),b=e.create('ellipse'),shape=parseEditablePath('M 0 0 L 100 0 L 100 100 Z');
 e.select([a,b]);const before=e.document;expect(()=>e.replaceVectorSelection(shape,'Union')).toThrow(/adjacent/);expect(e.document).toBe(before);
 e.update(a,{locked:true});const locked=e.document;expect(()=>e.convertToPath(a)).toThrow(/locked/);expect(e.document).toBe(locked);
 e.select([middle,b]);expect(()=>e.replaceVectorSelection([],'Empty')).toThrow(/empty/);
});
