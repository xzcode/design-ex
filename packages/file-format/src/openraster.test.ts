import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { readOra, writeOra } from './openraster';
import { decodeTilePNG, encodeTilePNG } from './tile-png';
import type { ExchangeImage, ExchangeLayer } from './interchange-types';

const png = (r = 60, g = 100, b = 180, a = 255) => encodeTilePNG({ width: 2, height: 2, data: new Uint8Array(Array.from({ length: 4 }, () => [r, g, b, a]).flat()) });
const raster = (name: string, extra: Partial<ExchangeLayer> = {}): ExchangeLayer => ({ name, x: 0, y: 0, width: 2, height: 2, visible: true, opacity: 1, blendMode: 'normal', png: png(), ...extra });
const image = (layers: ExchangeLayer[]): ExchangeImage => ({ name: '画布 & "A"', width: 2, height: 2, layers, compositePng: png(), thumbnailPng: png() });
const archive = (stack: string, extra: Zippable = {}, imageAttrs = '') => zipSync({
  mimetype: [strToU8('image/openraster'), { level: 0 }],
  'stack.xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?><image version="0.0.6" w="2" h="2" ${imageAttrs}>${stack}</image>`),
  'data/pixels.png': png(), 'mergedimage.png': png(1, 2, 3), 'Thumbnails/thumbnail.png': png(), ...extra,
}, { level: 6 });
const simpleStack = '<stack><layer name="Pixels" src="data/pixels.png"/></stack>';

describe('OpenRaster interchange', () => {
  it('reads an independently exported GIMP 3.0.4 document with layer metadata intact', async () => {
    const fixture = await readFile(new URL('../../../tests/fixtures/m10-gimp-openraster.ora', import.meta.url));
    const result = await readOra(new Uint8Array(fixture));
    expect(result.warnings).toEqual([]);
    expect(result.value).toMatchObject({ width: 8, height: 8, layers: [
      { name: 'Bottom blue', x: 0, y: 0, width: 8, height: 8, visible: true, opacity: 1, blendMode: 'normal' },
      { name: 'Hidden red', x: 2, y: -1, width: 8, height: 8, visible: false, opacity: .5, blendMode: 'multiply' },
    ] });
    expect(result.value.layers.every(layer => layer.png?.length)).toBe(true);
  });

  it('round-trips editable PNG pixels, bottom-to-top order, Unicode names, isolated groups and layer appearance', async () => {
    const group: ExchangeLayer = { name: '組 & <shapes>', x: 0, y: 0, width: 2, height: 2, opacity: .75, visible: true, blendMode: 'normal', isolation: 'isolate', children: [raster('inside bottom'), raster('inside top', { x: -1, y: 4, blendMode: 'screen', opacity: .5 })] };
    const input = image([raster('Bottom'), group, raster('Hidden top', { visible: false, png: png(255, 0, 0, 128) })]);
    const before = structuredClone(input), saved = writeOra(input), files = unzipSync(saved.value), reopened = await readOra(saved.value);
    expect(saved.warnings).toEqual([]); expect(reopened.warnings).toEqual([]);
    expect(new TextDecoder().decode(files.mimetype)).toBe('image/openraster');
    expect(new DataView(saved.value.buffer).getUint16(8, true)).toBe(0);
    expect(new TextDecoder().decode(saved.value.subarray(30, 38))).toBe('mimetype');
    expect(reopened.value.name).toBe(input.name);
    expect(reopened.value.layers.map(layer => layer.name)).toEqual(['Bottom', '組 & <shapes>', 'Hidden top']);
    expect(reopened.value.layers[1]).toMatchObject({ opacity: .75, isolation: 'isolate', children: [{ name: 'inside bottom' }, { name: 'inside top', x: -1, y: 4, opacity: .5, blendMode: 'screen' }] });
    expect(reopened.value.layers[2].visible).toBe(false);
    expect(decodeTilePNG(reopened.value.layers[2].png!, 2, 2).data).toEqual(decodeTilePNG(png(255, 0, 0, 128), 2, 2).data);
    expect(input).toEqual(before);
  });

  it('normalizes pass-through opacity without turning overlapping children into one isolated opacity layer', async () => {
    const bytes = archive('<stack><stack name="Pass through" isolation="auto" opacity="0.5" composite-op="svg:multiply"><layer src="data/pixels.png" opacity="0.5"/><stack isolation="auto" opacity="0.5"><layer name="deep" src="data/pixels.png" opacity="0.5"/></stack></stack></stack>');
    const result = await readOra(bytes), group = result.value.layers[0];
    expect(group).toMatchObject({ isolation: 'auto', opacity: 1, blendMode: 'normal' });
    expect(group.children![1].opacity).toBe(.25);
    expect(group.children![0]).toMatchObject({ opacity: 1, isolation: 'auto', children: [{ name: 'deep', opacity: .125 }] });
    expect(result.warnings.map(warning => warning.code)).toContain('ora-pass-through-opacity');
    expect(result.warnings.map(warning => warning.code)).toContain('ora-pass-through-blend');
  });

  it('keeps unsupported appearances through the merged preview and reports lost layer editability', async () => {
    const result = await readOra(archive('<stack><layer name="Special" src="data/pixels.png" composite-op="svg:dst-out"/></stack>'));
    expect(result.value.layers).toHaveLength(1);
    expect(result.value.layers[0].name).toBe('Merged OpenRaster image');
    expect(result.value.layers[0].png).toEqual(result.value.compositePng);
    expect(result.warnings.map(warning => warning.code)).toEqual(['ora-unsupported-blend', 'ora-merged-fallback']);
    const extension = await readOra(archive('<stack><filter name="Application effect"><layer src="data/pixels.png"/></filter></stack>'));
    expect(extension.warnings.map(warning => warning.code)).toContain('ora-merged-fallback');
  });

  it('accepts safe optional files, resolves XML character references, and translates legacy group offsets when writing 0.0.6', async () => {
    const result = await readOra(archive('<stack><!-- producer metadata --><layer name="&#x4E2D;&#25991; &amp; &#34;A&#34;" src="data/pixels.png"/></stack>', {
      'data/': new Uint8Array(), 'data/作者-metadata.txt': strToU8('harmless'), 'application/settings.json': strToU8('{}'),
    }));
    expect(result.value.layers[0].name).toBe('中文 & "A"');
    const translated: ExchangeLayer = { ...raster('offset group'), png: undefined, x: 5, y: -7, children: [raster('child', { x: 2, y: 1 })] };
    const again = await readOra(writeOra(image([translated])).value);
    expect(again.value.layers[0]).toMatchObject({ x: 0, y: 0, children: [{ x: 7, y: -6 }] });
  });

  it('rejects traversal, external references, DTDs, duplicate attributes and corrupted PNGs before import', async () => {
    await expect(readOra(archive(simpleStack, { '../secret': strToU8('x') }))).rejects.toThrow(/Unsafe.*path/);
    await expect(readOra(archive('<stack><layer src="https://example.com/image.png"/></stack>'))).rejects.toThrow(/Unsafe.*path/);
    await expect(readOra(archive('<!DOCTYPE image [<!ENTITY x SYSTEM "file:///etc/passwd">]><stack/>'))).rejects.toThrow(/declarations.*entities/);
    await expect(readOra(archive('<stack><layer src="data/pixels.png" name="a" name="b"/></stack>'))).rejects.toThrow(/duplicate.*attribute/);
    await expect(readOra(archive('<stack><layer src="data/pixels.png" name="&unknown;"/></stack>'))).rejects.toThrow(/entity/);
    const broken = png(); broken[40] ^= 1;
    await expect(readOra(archive(simpleStack, { 'data/pixels.png': broken }))).rejects.toThrow(/PNG checksum/);
  });

  it('rejects oversized metadata and lying ZIP expansion sizes without allocating the inflated payload', async () => {
    await expect(readOra(archive(simpleStack, {}, 'w="16385"'))).rejects.toThrow(/duplicate.*attribute/);
    const oversized = archive(simpleStack);
    // Mutate only the declared PNG dimensions; header CRC is checked after the dimension budget.
    const files = unzipSync(oversized), large = png(); new DataView(large.buffer).setUint32(16, 16385); files['data/pixels.png'] = new Uint8Array(large);
    await expect(readOra(zipSync(files))).rejects.toThrow(/64 megapixel/);
    const bomb = archive(simpleStack), view = new DataView(bomb.buffer);
    for (let at = 0; at + 46 < bomb.length; at++) if (view.getUint32(at, true) === 0x02014b50) {
      const nameLength = view.getUint16(at + 28, true), name = new TextDecoder().decode(bomb.subarray(at + 46, at + 46 + nameLength));
      if (name === 'data/pixels.png') {
        const local = view.getUint32(at + 42, true); view.setUint32(at + 24, 1, true); view.setUint32(local + 22, 1, true); break;
      }
    }
    await expect(readOra(bomb)).rejects.toThrow(/declared size/);
  });

  it('uses a real bounded thumbnail and keeps composite/header requirements explicit', async () => {
    const small = image([raster('Layer')]); delete small.thumbnailPng;
    const result = writeOra(small), files = unzipSync(result.value);
    expect(files['Thumbnails/thumbnail.png']).toEqual(small.compositePng);
    expect(() => writeOra({ ...small, compositePng: undefined })).toThrow(/merged preview/);
    expect(() => writeOra(image([raster('Missing pixels', { png: undefined })]))).toThrow(/PNG data/);
    const bigPng = encodeTilePNG({ width: 256, height: 256, data: new Uint8Array(256 * 256 * 4) });
    expect(() => writeOra({ ...small, thumbnailPng: bigPng })).toThrow(/without upscaling/);
  });
});
