import {describe,it,expect} from 'vitest';
import {Editor} from './index';
import {createDocument,emptyGame,migrateDocument,validateDocument,uniqueGameName} from '@design-ex/document-model';
import {encodeDocument,decodeDocument} from '@design-ex/file-format';
import {nineSlicePreview} from '../../file-format/src/game-atlas';
describe('M11 editable game resource catalog',()=>{
 it('migrates schema 10, persists metadata with the artwork, prunes deleted sources and restores all references on undo',async()=>{
  const old={...createDocument(),schemaVersion:10};expect(migrateDocument(old).schemaVersion).toBe(11);
  const e=new Editor(),a=e.create('rectangle',{name:'a'}),b=e.create('rectangle',{name:'b'}),g=emptyGame();
  g.sprites=[{id:'a',nodeId:a,name:'hero',category:'actors'},{id:'b',nodeId:b,name:'hero_2',category:'actors',region:{x:0,y:0,width:16,height:16},nineSlice:{left:2,top:2,right:2,bottom:2}}];g.animations=[{id:'walk',name:'walk',fps:12,loop:true,frames:['a','b','a']}];
  const before=e.document;e.setGameSettings(g);expect(e.document.game).toEqual(g);expect(Object.isFrozen(e.document.game!.animations[0].frames)).toBe(true);
  const after=e.document;e.undo();expect(e.document).toEqual(before);e.redo();expect(e.document).toEqual(after);
  const loaded=await decodeDocument(await encodeDocument(e.document,e.assets));expect(loaded.document).toEqual(after);
  e.select([a]);e.deleteSelection();expect(e.document.game!.sprites.map(s=>s.id)).toEqual(['b']);expect(e.document.game!.animations[0].frames).toEqual(['b']);
  e.undo();expect(e.document).toEqual(after);
  expect(()=>migrateDocument({...structuredClone(after),schemaVersion:10})).toThrow(/Unsupported document field/);
  const bad=structuredClone(after);bad.game!.animations[0].frames.push('missing');expect(()=>validateDocument(bad)).toThrow(/animation/);
  const invalid=structuredClone(g);invalid.sprites[0].name='../../evil';expect(()=>e.setGameSettings(invalid)).toThrow();expect(e.document).toEqual(after);
  expect(uniqueGameName('角色',[])).toBe('sprite');expect(uniqueGameName('Hero',['hero'])).toBe('Hero_2');
 });
 it('nine-slice preview preserves all four corners and stretches the center',()=>{
  const source={width:3,height:3,data:Uint8Array.from({length:36},(_,i)=>i%4===3?255:Math.floor(i/4)*20)};
  const p=nineSlicePreview(source,{left:1,top:1,right:1,bottom:1},7,5),read=(x:number,y:number)=>p.data[(y*p.width+x)*4];
  expect([read(0,0),read(6,0),read(0,4),read(6,4),read(3,2)]).toEqual([0,40,120,160,80]);
  expect(()=>nineSlicePreview(source,{left:2,right:1,top:0,bottom:0},8,8)).toThrow();
 });
});
