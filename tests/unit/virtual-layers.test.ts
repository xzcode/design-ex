import {describe,it,expect} from 'vitest';
import {layerWindow,layerReveal,LAYER_ROW_HEIGHT} from '../../apps/desktop/src/virtual-layers';
describe('large layer viewport',()=>{
 it('keeps small lists intact and limits mounted rows for a 10k document',()=>{
  expect(layerWindow(3,0,30)).toEqual([0,1,2]);
  const window=layerWindow(10000,5000*LAYER_ROW_HEIGHT,660);
  expect(window[0]).toBe(4992);expect(window.at(-1)).toBe(5028);expect(window.length).toBe(37);
 });
 it('pins distant rename/drag rows without rendering intervening rows and reveals selection',()=>{
  const window=layerWindow(10000,0,660,[9000,9000,9999,-1,10000]);
  expect(window.at(-1)).toBe(9999);expect(window).toContain(9000);expect(window.length).toBe(31);
  expect(layerReveal(200,0,660)).toBe(5973);expect(layerReveal(0,100,660)).toBe(0);
  expect(layerWindow(10000,1e9,660).at(-1)).toBe(9999);
 });
});
