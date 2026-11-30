import { expect,it } from 'vitest';
import { Editor } from './index';
import { defaultGradient } from '@design-ex/document-model';
import { encodeDocument,decodeDocument } from '@design-ex/file-format';
it('keeps immutable rich ranges, paragraph settings and gradient edits undoable and serializable',async()=>{
 const e=new Editor(),t=e.create('text',{text:'hello world'});e.styleText(t,0,5,{color:'#ff0000',fontSize:40,underline:true});e.update(t,{paragraphFormat:{align:'center',lineHeight:1.6}});
 expect(Object.isFrozen(e.document.nodes[t].textRuns![0].style)).toBe(true);const original=e.document;e.update(t,{text:'hello! world'});expect(e.document.nodes[t].textRuns![0].end).toBe(6);e.undo();expect(e.document).toEqual(original);
 const shape=e.create('rectangle',{fillGradient:defaultGradient('#ff0000','radial')});const before=e.document;e.beginTransaction('Move gradient');const g=e.document.nodes[shape].fillGradient!;e.update(shape,{fillGradient:{...g,end:{x:.8,y:.9}}});e.commitTransaction();e.undo();expect(e.document).toEqual(before);e.redo();expect(e.document.nodes[shape].fillGradient!.end).toEqual({x:.8,y:.9});
 const decoded=await decodeDocument(await encodeDocument(e.document,e.assets));expect(decoded.document).toEqual(e.document);
});
