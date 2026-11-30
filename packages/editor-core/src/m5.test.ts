import { describe,expect,it } from 'vitest';
import { Editor } from './index';
import { defaultFrameLayout,defaultLayoutItem,createDocument,migrateDocument,validateDocument,instanceRoot,componentRoot,worldMatrix } from '@design-ex/document-model';
import { encodeDocument,decodeDocument } from '@design-ex/file-format';
function node(e:Editor,id:string){return e.document.nodes[id];}
function child(e:Editor,id:string,name:string){const n=node(e,id).children.map(c=>node(e,c)).find(n=>n.name===name);if(!n)throw Error('Missing '+name);return n;}
function button(e:Editor,name='Button',text='OK',fill='#2244cc'){
 const f=e.create('frame',{name,width:140,height:48,fill,clip:false,transform:[1,0,0,1,20,20]});
 const label=e.create('text',{parentId:f,name:'Label',text,width:110,height:32,fontSize:18,transform:[1,0,0,1,15,8]});
 e.select([f]);e.createComponent();return {f,label};
}
describe('M5 linked component commands',()=>{
 it('creates live instances with stable identities and synchronizes property and topology changes',()=>{
  const e=new Editor(),{f,label}=button(e),a=e.createInstance(f,{at:{x:300,y:200}}),b=e.createInstance(f,{at:{x:500,y:200}}),al=child(e,a,'Label').id,bl=child(e,b,'Label').id;
  const am=worldMatrix(e.document,a);e.update(label,{text:'Confirm',fontSize:24});expect(node(e,al).text).toBe('Confirm');expect(node(e,bl).fontSize).toBe(24);
  e.update(f,{fill:'#11aa44',width:180});expect(node(e,a).fill).toBe('#11aa44');expect(node(e,b).width).toBe(180);expect(worldMatrix(e.document,a)).toEqual(am);
  const badge=e.create('ellipse',{name:'Badge',parentId:f,width:12,height:12});const added=child(e,a,'Badge').id;expect(child(e,b,'Badge').componentLink!.sourceId).toBe(badge);
  e.select([badge]);e.reorderSelection('back');expect(node(e,a).children).toEqual([added,al]);
  e.deleteSelection();expect(node(e,a).children).toEqual([al]);expect(node(e,added)).toBeUndefined();e.undo();expect(node(e,a).children).toEqual([added,al]);validateDocument(e.document);
 });
 it('preserves instance overrides, resets a property or subtree, and keeps root placement independent',()=>{
  const e=new Editor(),{f,label}=button(e),a=e.createInstance(f),b=e.createInstance(f),al=child(e,a,'Label').id,bl=child(e,b,'Label').id;
  e.update(al,{text:'Buy'});e.update(a,{fill:'#ff8800',transform:[1,0,0,1,450,80]});e.update(label,{text:'Pay',fontSize:30});e.update(f,{fill:'#ff00ff',transform:[1,0,0,1,100,100]});
  expect(node(e,al).text).toBe('Buy');expect(node(e,al).fontSize).toBe(30);expect(node(e,bl).text).toBe('Pay');expect(node(e,a).fill).toBe('#ff8800');expect(node(e,b).fill).toBe('#ff00ff');
  expect(node(e,a).componentLink!.overrides).toEqual(['fill']);expect(node(e,al).componentLink!.overrides).toEqual(['content']);expect(node(e,a).transform.slice(4)).toEqual([450,80]);
  e.resetInstanceOverrides(a,'fill');expect(node(e,a).fill).toBe('#ff00ff');expect(node(e,al).text).toBe('Buy');e.resetInstanceOverrides(a);expect(node(e,al).text).toBe('Pay');expect(node(e,a).transform.slice(4)).toEqual([450,80]);
  e.undo();expect(node(e,al).text).toBe('Buy');e.undo();expect(node(e,a).fill).toBe('#ff8800');
 });
 it('switches variants by unique layer name/type paths, preserving compatible overrides and identities',()=>{
  const e=new Editor(),a=button(e,'Primary','Continue','#0044cc'),b=button(e,'Secondary','Cancel','#aaaaaa');
  e.setComponentVariant(a.f,'Buttons','Primary');e.setComponentVariant(b.f,'Buttons','Secondary');
  const i=e.createInstance(a.f),label=child(e,i,'Label').id;e.update(label,{text:'Custom'});e.update(i,{opacity:.5});
  e.create('ellipse',{parentId:b.f,name:'Dot',width:9,height:9});
  const before=e.document;e.switchInstanceVariant(i,b.f);expect(node(e,i).instanceOf).toBe(b.f);expect(node(e,i).fill).toBe('#aaaaaa');expect(node(e,i).opacity).toBe(.5);expect(child(e,i,'Label').id).toBe(label);expect(node(e,label).text).toBe('Custom');expect(child(e,i,'Dot').type).toBe('ellipse');
  e.undo();expect(e.document).toEqual(before);e.redo();expect(node(e,i).instanceOf).toBe(b.f);
  const stable=e.document;expect(()=>e.setComponentVariant(b.f,'Buttons','Primary')).toThrow(/Duplicate component variant/);expect(e.document).toBe(stable);
 });
 it('blocks structural mutation, nested linked components and deletion of used masters atomically',()=>{
  const e=new Editor(),{f,label}=button(e),i=e.createInstance(f),il=child(e,i,'Label').id;
  e.select([il]);let before=e.document;expect(()=>e.deleteSelection()).toThrow(/Detach/);expect(e.document).toBe(before);
  expect(()=>e.create('rectangle',{parentId:i})).toThrow(/Detach/);expect(e.document).toBe(before);
  expect(()=>e.duplicateSelection()).toThrow(/Detach/);expect(e.document).toBe(before);
  expect(()=>e.createInstance(f,{parentId:f})).toThrow(/ordinary editable container/);
  expect(()=>e.createComponent()).toThrow(/Nested/);
  e.select([f]);expect(()=>e.deleteSelection()).toThrow(/Cannot remove a main component/);expect(e.document).toBe(before);
  e.select([i]);e.detachInstance(i);expect(node(e,i).instanceOf).toBeUndefined();expect(node(e,il).componentLink).toBeUndefined();e.update(label,{text:'Other'});expect(node(e,il).text).toBe('OK');
  e.select([f]);e.deleteSelection();expect(node(e,f)).toBeUndefined();expect(node(e,i)).toBeDefined();e.undo();expect(node(e,f).component).toEqual({});
 });
 it('supports layout reflow of linked frames without recording derived overrides',()=>{
  const e=new Editor(),{f,label}=button(e);e.update(f,{layout:defaultFrameLayout('horizontal'),layoutItem:{...defaultLayoutItem(),width:'hug',height:'hug'}});const i=e.createInstance(f),il=child(e,i,'Label').id;
  expect(node(e,i).width).toBe(134);e.update(label,{width:200});expect(node(e,i).width).toBe(224);expect(node(e,il).width).toBe(200);
  expect(node(e,il).componentLink!.overrides).toEqual([]);expect(node(e,i).componentLink!.overrides).toEqual([]);
  e.update(il,{width:250});expect(node(e,i).width).toBe(274);e.update(label,{width:150});expect(node(e,il).width).toBe(250);expect(node(e,i).width).toBe(274);e.resetInstanceOverrides(i);expect(node(e,i).width).toBe(174);
 });
 it('wraps adjacent shapes as a main component without changing their world coordinates',()=>{
  const e=new Editor(),a=e.create('rectangle',{transform:[1,0,0,1,80,90]}),b=e.create('ellipse',{transform:[0,1,-1,0,300,80]});
  const matrices=[worldMatrix(e.document,a),worldMatrix(e.document,b)];e.select([b,a]);const f=e.createComponent();expect(node(e,f).children).toEqual([a,b]);expect(worldMatrix(e.document,a)).toEqual(matrices[0]);expect(worldMatrix(e.document,b)).toEqual(matrices[1]);expect(componentRoot(e.document.nodes,a)?.id).toBe(f);
 });
 it('duplicates linked instances, pastes self-contained detached artwork, and synchronizes across pages',async()=>{
  const e=new Editor(),{f,label}=button(e),p=e.addPage('Screen'),i=e.createInstance(f),il=child(e,i,'Label').id;
  e.update(il,{text:'Custom'});const [copy]=e.duplicateSelection();expect(node(e,copy).instanceOf).toBe(f);expect(child(e,copy,'Label').text).toBe('Custom');
  e.select([i]);const fragment=e.exportSelection()!;expect(Object.values(fragment.document.nodes).every(n=>!n.component&&!n.instanceOf&&!n.componentLink&&!n.bindings)).toBe(true);
  const target=new Editor(),[pasted]=await target.pasteDocument(fragment.document,fragment.assets);expect(node(target,pasted).instanceOf).toBeUndefined();expect(child(target,pasted,'Label').text).toBe('Custom');
  e.setPage(node(e,f).parentId!);e.update(label,{fontSize:25});expect(node(e,il).fontSize).toBe(25);e.setPage(p);expect(instanceRoot(e.document.nodes,il)?.id).toBe(i);validateDocument(e.document);
 });
});
describe('M5 shared variables and styles',()=>{
 it('propagates color variables across main and instance, preserves overrides, and detaches direct paint edits',()=>{
  const e=new Editor(),{f,label}=button(e),v=e.createVariable('Primary','color','#123456');e.bindStyle(f,'fill',v);const i=e.createInstance(f),j=e.createInstance(f);
  expect(node(e,i).bindings?.fill).toBe(v);e.updateVariable(v,{value:'#abcdef'});expect(node(e,f).fill).toBe('#abcdef');expect(node(e,i).fill).toBe('#abcdef');
  e.update(i,{fill:'#ff0000'});expect(node(e,i).bindings?.fill).toBeUndefined();e.updateVariable(v,{value:'#eeeeee'});expect(node(e,i).fill).toBe('#ff0000');expect(node(e,j).fill).toBe('#eeeeee');
  e.resetInstanceOverrides(i,'fill');expect(node(e,i).bindings?.fill).toBe(v);expect(node(e,i).fill).toBe('#eeeeee');e.undo();expect(node(e,i).fill).toBe('#ff0000');
  const before=e.document;expect(()=>e.removeLibraryEntry(v,'variable')).toThrow(/Missing design variable/);expect(e.document).toBe(before);
 });
 it('supports numeric variables with field-specific validation and metadata-only undo',()=>{
  const e=new Editor(),a=e.create('rectangle'),b=e.create('rectangle'),v=e.createVariable('Radius','number',10);e.bindStyle(a,'cornerRadius',v);e.bindStyle(b,'cornerRadius',v);
  e.updateVariable(v,{value:22});expect(node(e,a).cornerRadius).toBe(22);expect(node(e,b).cornerRadius).toBe(22);e.undo();expect(node(e,a).cornerRadius).toBe(10);
  e.bindStyle(a,'cornerRadius',null);e.updateVariable(v,{value:15});expect(node(e,a).cornerRadius).toBe(10);expect(node(e,b).cornerRadius).toBe(15);
  const opacity=e.createVariable('Opacity','number',.6);e.bindStyle(a,'opacity',opacity);const before=e.document;expect(()=>e.updateVariable(opacity,{value:2})).toThrow(/Opacity variable/);expect(e.document).toBe(before);
  e.updateVariable(v,{name:'Roundness'});expect(e.document.designSystem!.variables[v].name).toBe('Roundness');e.undo();expect(e.document.designSystem!.variables[v].name).toBe('Radius');
 });
 it('uses shared typography with independent content/runs and can detach typography without affecting color',()=>{
  const e=new Editor(),t=e.create('text',{text:'Hello',fontSize:36,paragraphFormat:{align:'center'}}),style=e.createTextStyle('Heading',t),t2=e.create('text',{text:'World',fontSize:12});
  e.bindStyle(t2,'textStyle',style);const color=e.createVariable('Text','color','#0000ff');e.bindStyle(t2,'fill',color);e.styleText(t2,0,2,{underline:true});
  e.updateTextStyle(style,{fontSize:48,paragraphFormat:{align:'right',lineHeight:1.5}});expect(node(e,t2).fontSize).toBe(48);expect(node(e,t2).text).toBe('World');expect(node(e,t2).textRuns).toHaveLength(1);expect(node(e,t2).fill).toBe('#0000ff');
  e.update(t2,{fontSize:20});expect(node(e,t2).bindings?.textStyle).toBeUndefined();expect(node(e,t2).bindings?.fill).toBe(color);e.updateTextStyle(style,{fontSize:60});expect(node(e,t2).fontSize).toBe(20);
 });
 it('strictly validates schema-5 data and round-trips catalog, links and overrides',async()=>{
  const old=structuredClone(createDocument()) as any;old.schemaVersion=4;expect(migrateDocument(old).schemaVersion).toBe(10);old.designSystem={variables:{},textStyles:{}};expect(()=>migrateDocument(old)).toThrow(/Unsupported document field/);
  const e=new Editor(),{f}=button(e),v=e.createVariable('Fill','color','#111111');e.bindStyle(f,'fill',v);const i=e.createInstance(f);e.update(child(e,i,'Label').id,{text:'Override'});
  const archive=await encodeDocument(e.document,e.assets),loaded=await decodeDocument(archive);expect(loaded.document).toEqual(e.document);const fresh=new Editor(loaded.document);fresh.updateVariable(v,{value:'#eeeeee'});expect(node(fresh,i).fill).toBe('#eeeeee');
  const invalid=structuredClone(e.document);invalid.nodes[i].instanceOf='missing';expect(()=>validateDocument(invalid)).toThrow();const stale=structuredClone(e.document);stale.nodes[f].fill='#ff0000';expect(()=>validateDocument(stale)).toThrow(/Bound values/);
  expect(Object.isFrozen(e.document.designSystem!.variables[v])).toBe(true);expect(Object.isFrozen(node(e,i).componentLink!.overrides)).toBe(true);
 });
});
it('retains independent root visibility and size with free-frame child constraints on master updates',()=>{
 const e=new Editor(),{f,label}=button(e);e.update(label,{width:40,transform:[1,0,0,1,90,8],constraints:{horizontal:'end',vertical:'start'}});
 const i=e.createInstance(f),il=child(e,i,'Label').id;e.update(i,{width:220});expect(node(e,il).transform[4]).toBe(170);
 e.update(f,{width:160});expect(node(e,i).width).toBe(220);expect(node(e,il).transform[4]).toBe(170);
 e.update(label,{transform:[1,0,0,1,100,8]});expect(node(e,il).transform[4]).toBe(160);
 e.update(f,{visible:false});expect(node(e,i).visible).toBe(true);e.update(f,{visible:true});e.update(i,{visible:false});expect(node(e,f).visible).toBe(true);
});
