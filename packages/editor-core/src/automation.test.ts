import {describe,it,expect} from 'vitest';
import {Editor} from './index';
import {applyAutomation,previewAutomation} from './automation';
import {exampleAutomation,parseAutomationJSON,validateAutomationPlan,validateAutomationPlugin,requiredPermissions,emptyGame,type AutomationPlan,type AutomationPlugin} from '@design-ex/document-model';
const plan=(...commands:AutomationPlan['commands']):AutomationPlan=>({version:1,name:'Test automation',commands});
describe('M12 reviewed automation',()=>{
 it('previews exact editable content without live changes, requires permission, and publishes one undoable transaction',()=>{
  const e=new Editor(),before=e.document,revision=e.documentRevision;let notifications=0;const unsubscribe=e.subscribe(()=>notifications++);
  const input=exampleAutomation(),review=previewAutomation(e,input);
  expect(e.document).toBe(before);expect(e.documentRevision).toBe(revision);expect(e.canUndo).toBe(false);expect(notifications).toBe(0);
  expect(review.receipt.created).toBe(5);expect(review.receipt.permissions).toEqual(['document.create']);
  expect(review.receipt.changes.length).toBe(6);expect(Object.isFrozen(review.plan.commands)).toBe(true);
  expect(()=>applyAutomation(e,review,[])).toThrow(/permission/);expect(e.document).toBe(before);
  input.commands[0]={op:'renameDocument',name:'tampered'};expect(review.plan.commands[0].op).toBe('create');
  applyAutomation(e,review,['document.create']);expect(e.document).toEqual(review.document);expect(e.canUndo).toBe(true);expect(notifications).toBe(1);
  expect(()=>applyAutomation(e,review,['document.create'])).toThrow(/preview again/);
  e.undo();expect(e.document).toEqual(before);expect(e.canUndo).toBe(false);e.redo();expect(e.document).toEqual(review.document);unsubscribe();
 });
 it('rejects a forged review, another editor, stale selection and stale revision without changes',()=>{
  const e=new Editor(),first=e.create('rectangle'),second=e.create('ellipse');e.select([first]);
  const p=plan({op:'update',target:'@selection',props:{fill:'#ff0000'}});
  const r=previewAutomation(e,p),before=e.document;
  expect(()=>applyAutomation(e,{...r},['document.update'])).toThrow(/preview again/);
  const other=new Editor(e.document);expect(()=>applyAutomation(other,r,['document.update'])).toThrow(/preview again/);
  e.select([second]);expect(()=>applyAutomation(e,r,['document.update'])).toThrow(/preview again/);expect(e.document).toBe(before);
  const next=previewAutomation(e,p);e.update(first,{name:'Intervening edit'});const changed=e.document;
  expect(()=>applyAutomation(e,next,['document.update'])).toThrow(/preview again/);expect(e.document).toBe(changed);
 });
 it('rejects cross-page and locked targets, including indirect ancestor edits and mixed-operation failures',()=>{
  const e=new Editor(),frame=e.create('frame',{name:'Frame'}),child=e.create('rectangle',{parentId:frame,locked:true});const oldPage=e.pageId;
  e.addPage('Another page');const remote=e.create('ellipse');e.setPage(oldPage);e.select([frame]);const before=e.document;
  for(const p of [
   plan({op:'update',target:remote,props:{fill:'#000000'}}),
   plan({op:'update',target:child,props:{fill:'#000000'}}),
   plan({op:'update',target:frame,props:{x:100}}),
   plan({op:'delete',target:frame}),
   plan({op:'create',kind:'rectangle',as:'first',props:{}},{op:'update',target:remote,props:{name:'Bad'}}),
  ]){expect(()=>previewAutomation(e,p)).toThrow();expect(e.document).toBe(before);expect(e.selection).toEqual([frame]);}
 });
 it('prunes game dependencies on deletion, discloses them, and restores exact metadata on undo',()=>{
  const e=new Editor(),a=e.create('rectangle',{name:'Sprite'}),g=emptyGame();
  g.sprites=[{id:'s',nodeId:a,name:'sprite',category:''}];g.animations=[{id:'clip',name:'idle',fps:12,loop:true,frames:['s','s']}];e.setGameSettings(g);
  const before=e.document;const r=previewAutomation(e,plan({op:'delete',target:a}));
  expect(r.receipt.deleted).toBe(1);expect(r.receipt.removedSprites).toBe(1);expect(r.receipt.removedAnimations).toBe(1);expect(r.receipt.removedAnimationFrames).toBe(2);
  expect(()=>applyAutomation(e,r,['document.update'])).toThrow(/permission/);expect(e.document).toBe(before);
  applyAutomation(e,r,['document.delete']);expect(e.document.game?.sprites).toEqual([]);expect(e.document.game?.animations).toEqual([]);e.undo();expect(e.document).toEqual(before);
 });
 it('preserves undo budget and refuses an active editor transaction',()=>{
  const e=new Editor(undefined,{historyBudgetBytes:128});const before=e.document;
  expect(()=>previewAutomation(e,exampleAutomation())).toThrow(/undo history budget/);expect(e.document).toBe(before);
  e.beginTransaction('gesture');expect(()=>previewAutomation(e,exampleAutomation())).toThrow(/active edit/);e.cancelTransaction();
 });
 it('validates strict plans and plugin permission declarations, aliases, payload limits and executable fields',()=>{
  const p=exampleAutomation(),plugin:AutomationPlugin={version:1,id:'cards',name:'Cards',description:'Reusable cards',permissions:['document.create'],actions:[p]};
  expect(parseAutomationJSON(JSON.stringify(plugin))).toEqual(plugin);validateAutomationPlugin(plugin);
  expect(requiredPermissions(p)).toEqual(['document.create']);expect(()=>validateAutomationPlugin({...plugin,permissions:[]})).toThrow(/declared permissions/);
  expect(()=>validateAutomationPlugin({...plugin,actions:[p,p]})).toThrow(/Duplicate/);
  for(const bad of [
   {version:1,name:'bad',commands:[{op:'exec',command:'echo hi'}]},
   {version:1,name:'bad',commands:[{op:'create',kind:'rectangle',as:'n',parent:'$future',props:{}}]},
   {version:1,name:'bad',commands:[{op:'create',kind:'rectangle',as:'n',props:{assetId:'hidden'}}]},
   {version:1,name:'bad',commands:[{op:'update',target:'@selection',props:{fill:'url(https://example.com)'}}]},
   {version:1,name:'bad',commands:[{op:'update',target:'@selection',props:{width:Infinity}}]},
   {version:1,name:'bad',commands:Array.from({length:129},()=>({op:'renameDocument',name:'a'}))},
   JSON.parse('{"version":1,"name":"bad","commands":[{"op":"update","target":"@selection","props":{"__proto__":{"evil":1}}}]}')
  ])expect(()=>validateAutomationPlan(bad)).toThrow();
  expect(()=>parseAutomationJSON(' '.repeat(256*1024+1))).toThrow(/byte budget/);
 });
});
