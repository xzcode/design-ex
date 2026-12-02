import { describe,expect,it } from 'vitest';
import { createDocument,createNode,defaultColorSettings,migrateDocument,validateDocument } from '@design-ex/document-model';
import { decodeDocument,encodeDocument } from '@design-ex/file-format';
import { createSrgbIccProfile,profileToBase64 } from '../../file-format/src/color-profile';
import { Editor } from './index';

describe('schema 10 color semantics',()=>{
  it('retains original source profiles in archives and restores metadata through history without modifying artwork',async()=>{
    const doc=createDocument(),page=doc.nodes[doc.pageIds[0]],group=createNode('group',{parentId:page.id,isolation:'isolate'}),node=createNode('rectangle',{parentId:group.id});page.children.push(group.id);doc.nodes[group.id]=group;group.children.push(node.id);doc.nodes[node.id]=node;
    const editor=new Editor(doc),initial=editor.document,color={...defaultColorSettings(),untaggedProfile:'display-p3' as const,source:{name:'EX Design sRGB',treatment:'converted' as const,iccBase64:profileToBase64(createSrgbIccProfile())}};
    editor.setColorSettings(color);expect(editor.document.nodes).toBe(initial.nodes);expect(Object.isFrozen(editor.document.colorSettings?.source)).toBe(true);expect(editor.isDirty).toBe(true);
    const loaded=await decodeDocument(await encodeDocument(editor.document,editor.assets));expect(loaded.document).toEqual(editor.document);
    editor.undo();expect(editor.document.colorSettings).toBeUndefined();expect(editor.document.nodes[node.id]).toBe(initial.nodes[node.id]);editor.redo();expect(editor.document.colorSettings).toEqual(color);
    editor.setColorSettings(undefined);editor.undo();expect(editor.document.colorSettings).toEqual(color);editor.redo();expect(editor.document.colorSettings).toBeUndefined();
  });
  it('migrates schema 9 exactly and rejects color/isolation fields on older documents or wrong node kinds',()=>{
    const old={...createDocument(),schemaVersion:9},before=JSON.stringify(old),next=migrateDocument(old);expect(next.schemaVersion).toBe(11);expect(next).toEqual({...old,schemaVersion:11});expect(JSON.stringify(old)).toBe(before);
    expect(()=>migrateDocument({...old,colorSettings:defaultColorSettings()})).toThrow(/Unsupported document field/);
    const page=old.nodes[old.pageIds[0]],group=createNode('group',{parentId:page.id,isolation:'isolate'});page.children.push(group.id);old.nodes[group.id]=group;expect(()=>migrateDocument(old)).toThrow(/Unsupported node field/);
    const current={...old,schemaVersion:11};validateDocument(current);group.type='rectangle';expect(()=>validateDocument(current)).toThrow(/Isolation/);
    const invalid=createDocument();Object.assign(invalid,{colorSettings:{...defaultColorSettings(),workingSpace:'display-p3'}});expect(()=>validateDocument(invalid)).toThrow(/color settings/);
  });
  it('preserves backdrop-dependent isolation when ungrouping and allows safe source-over or nested isolated content',()=>{
    const editor=new Editor(),group=editor.create('group',{isolation:'isolate'}),child=editor.create('rectangle',{parentId:group,blendMode:'multiply'});
    editor.select([group]);const before=editor.document;expect(()=>editor.ungroupSelection()).toThrow(/isolated group/);expect(editor.document).toBe(before);
    editor.update(child,{blendMode:'normal'});editor.select([group]);editor.ungroupSelection();expect(editor.document.nodes[group]).toBeUndefined();editor.undo();expect(editor.document.nodes[group].isolation).toBe('isolate');expect(Object.isFrozen(editor.document.nodes[group])).toBe(true);
    const nested=editor.create('group',{parentId:group,isolation:'isolate'});editor.create('ellipse',{parentId:nested,blendMode:'screen'});editor.select([group]);editor.ungroupSelection();expect(editor.document.nodes[nested].isolation).toBe('isolate');editor.undo();expect(editor.document.nodes[group].isolation).toBe('isolate');
  });
  it('propagates container isolation through components while retaining and undoing explicit blend overrides',()=>{
    const editor=new Editor(),frame=editor.create('frame',{isolation:'isolate'}),group=editor.create('group',{parentId:frame,isolation:'isolate'});editor.create('rectangle',{parentId:group,blendMode:'multiply'});editor.select([frame]);editor.createComponent();const instance=editor.createInstance(frame),local=editor.document.nodes[instance].children[0];
    editor.update(group,{isolation:'auto'});expect(editor.document.nodes[local].isolation).toBe('auto');editor.update(local,{isolation:'isolate'});expect(editor.document.nodes[local].componentLink?.overrides).toContain('blend');
    editor.update(group,{isolation:undefined});expect(editor.document.nodes[local].isolation).toBe('isolate');editor.resetInstanceOverrides(local,'blend');expect(editor.document.nodes[local].isolation).toBeUndefined();editor.undo();expect(editor.document.nodes[local].isolation).toBe('isolate');
    editor.update(frame,{isolation:'auto'});expect(editor.document.nodes[instance].isolation).toBe('auto');validateDocument(editor.document);
  });
});
