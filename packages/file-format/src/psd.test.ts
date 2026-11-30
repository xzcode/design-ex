import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { zlibSync } from 'fflate';
import type { PixelTile } from '@design-ex/document-model';
import type { ExchangeImage, ExchangeLayer } from './interchange-types';
import { readPsd, writePsd } from './psd';

const rgba = (width: number, height: number, data: number[]): PixelTile => ({ width, height, data: Uint8Array.from(data) });
const layer = (name: string, pixels: PixelTile, patch: Partial<ExchangeLayer> = {}): ExchangeLayer => ({ name, x: 0, y: 0, width: pixels.width, height: pixels.height, pixels, visible: true, opacity: 1, blendMode: 'normal', ...patch });
const u16 = (n: number) => [n >>> 8 & 255, n & 255];
const u32 = (n: number) => [n >>> 24 & 255, n >>> 16 & 255, n >>> 8 & 255, n & 255];
const text = (s: string) => Array.from(s, c => c.charCodeAt(0));
const section = (data: number[]) => [...u32(data.length), ...data];
const block = (key: string, data: number[]) => [...text('8BIM' + key), ...u32(data.length), ...data, ...(data.length % 2 ? [0] : [])];

/** Small independent spec fixture, deliberately not produced by the production writer. */
function fixture(options: { compression?: 0 | 1 | 2 | 3; channel?: Uint8Array; blend?: string; tags?: number[]; mask?: boolean; clipping?: boolean; merged?: boolean; alpha?: boolean; noLayers?: boolean; compositeChannels?: number } = {}): Uint8Array {
  const width = 3, height = 2, samples = [10, 20, 30, 40, 50, 60], channels = options.compositeChannels ?? (options.alpha ? 4 : 3);
  const encoded = (data: number[]) => {
    const method = options.compression ?? 0;
    if (method === 0) return [...u16(0), ...data];
    if (method === 1) return [...u16(1), ...u16(4), ...u16(4), 2, ...data.slice(0, 3), 2, ...data.slice(3)];
    const predicted = method === 3 ? data.map((n, i) => i % width ? (n - data[i - 1] + 256) & 255 : n) : data;
    return [...u16(method), ...zlibSync(Uint8Array.from(predicted))];
  };
  const pixelChannels = [0, 1, 2, -1].map((id, i) => ({ id, data: i === 0 && options.channel ? [...options.channel] : encoded(i === 3 ? [255, 128, 255, 255, 255, 255] : samples.map(x => x + i * 20)) }));
  if (options.mask) pixelChannels.push({ id: -2, data: encoded([0, 255, 128, 255, 0, 255]) });
  const maskData = options.mask ? [...u32(0), ...u32(0), ...u32(height), ...u32(width), 255, 0, 0, 0] : [];
  const extra = [...section(maskData), ...u32(0), 1, 76, 0, 0, ...(options.tags ?? [])];
  const record = [...u32(0), ...u32(0), ...u32(height), ...u32(width), ...u16(pixelChannels.length), ...pixelChannels.flatMap(c => [...u16(c.id), ...u32(c.data.length)]), ...text('8BIM' + (options.blend ?? 'norm')), 255, options.clipping ? 1 : 0, 0, 0, ...section(extra)];
  let info = [...u16(options.alpha ? -1 : 1), ...record, ...pixelChannels.flatMap(c => c.data)]; if (info.length % 2) info.push(0);
  const layers = options.noLayers ? [] : [...section(info), ...u32(0)];
  const resources = options.merged === false ? [...text('8BIM'), ...u16(1057), 0, 0, ...u32(5), ...u32(1), 0, 0] : [];
  const composite = [...u16(0), ...Array.from({ length: channels }, (_, c) => new Array(6).fill(c === 3 ? 64 : [130, 140, 150][c] ?? 77)).flat()];
  return Uint8Array.from([...text('8BPS'), ...u16(1), 0, 0, 0, 0, 0, 0, ...u16(channels), ...u32(height), ...u32(width), ...u16(8), ...u16(3), ...u32(0), ...section(resources), ...section(layers), ...composite]);
}

describe('bounded PSD interchange', () => {
  it('reads an independently generated GIMP PSD with an isolated group and hidden offset layer', () => {
    const bytes = new Uint8Array(readFileSync(new URL('../../../tests/fixtures/m10-gimp-photoshop.psd', import.meta.url)));
    const result = readPsd(bytes, 'GIMP fixture.psd');
    expect(result.value).toMatchObject({ width: 8, height: 8, layers: [
      { name: 'Bottom blue', x: 0, y: 0, visible: true, opacity: 1, blendMode: 'normal' },
      { name: 'Normal group', isolation: 'isolate', children: [{ name: 'Hidden red', x: 2, y: -1, visible: false, blendMode: 'multiply' }] },
    ] });
    const bottom = result.value.layers[0], top = result.value.layers[1].children![0];
    expect([...bottom.pixels!.data.slice(0, 4)]).toEqual([30, 80, 200, 255]);
    expect([...top.pixels!.data.slice(0, 4)]).toEqual([200, 30, 60, 128]);
    expect(top.opacity).toBeCloseTo(128 / 255);
    expect(result.warnings.some(w => w.code === 'psd-merged-image')).toBe(false);
  });

  it('round trips independent raster pixels, hierarchy, Unicode, offsets and layer appearance', () => {
    const bottom = rgba(2, 1, [255, 0, 25, 255, 10, 30, 50, 0]), top = rgba(1, 2, [13, 45, 200, 128, 12, 34, 56, 255]);
    const composite = rgba(2, 2, [255, 0, 25, 255, 0, 0, 0, 0, 13, 45, 200, 128, 12, 34, 56, 255]);
    const profile = new Uint8Array(128); profile.set(text('acsp'), 36);
    const image: ExchangeImage = { name: 'Layered', width: 2, height: 2, composite, iccProfile: profile, layers: [layer('底层', bottom, { x: -2, y: 3 }), { name: '组 📷', x: 4, y: -1, width: 0, height: 0, visible: true, opacity: .6, blendMode: 'multiply', isolation: 'isolate', children: [layer('Repair', top, { x: 1, y: 2, visible: false, opacity: .4, blendMode: 'screen' })] }] };
    const saved = writePsd(image), loaded = readPsd(saved.value, 'Layered.psd');
    expect(saved.warnings).toEqual([]); expect(loaded.warnings).toEqual([]);
    expect(loaded.value.iccProfile).toEqual(profile);
    expect(loaded.value.layers.map(x => x.name)).toEqual(['底层', '组 📷']);
    expect(loaded.value.layers[0].pixels).toEqual(bottom);
    expect(loaded.value.layers[0]).toMatchObject({ x: -2, y: 3 });
    const group = loaded.value.layers[1]; expect(group).toMatchObject({ x: 0, y: 0, blendMode: 'multiply', opacity: .6, isolation: 'isolate' });
    expect(group.children![0]).toMatchObject({ x: 5, y: 1, opacity: .4, visible: false, blendMode: 'screen', pixels: top });
  });

  it.each([0, 1, 2, 3] as const)('decodes independently constructed compression %s channels without changing straight alpha', compression => {
    const result = readPsd(fixture({ compression }));
    expect(result.warnings).toEqual([]);
    expect(result.value.layers[0].pixels!.data).toEqual(Uint8Array.of(10, 30, 50, 255, 20, 40, 60, 128, 30, 50, 70, 255, 40, 60, 80, 255, 50, 70, 90, 255, 60, 80, 100, 255));
  });

  it('bakes ordinary raster-mask coverage and reports the lost independent mask', () => {
    const result = readPsd(fixture({ mask: true }));
    expect(result.value.layers[0].pixels!.data.filter((_, i) => i % 4 === 3)).toEqual(Uint8Array.of(0, 128, 128, 255, 0, 255));
    expect(result.warnings.map(w => w.code)).toEqual(['psd-mask-baked']);
  });

  it('retains cached text/source pixels as editable raster and reports conversion', () => {
    const result = readPsd(fixture({ tags: block('TySh', []) }));
    expect(result.value.layers).toHaveLength(1);
    expect(result.value.layers[0].pixels!.data[0]).toBe(10);
    expect(result.warnings.map(w => w.code)).toContain('psd-layer-rasterized');
    const missingPreview = fixture({ tags: block('TySh', []) }), view = new DataView(missingPreview.buffer);
    view.setUint32(52, 0); view.setUint32(56, 0);
    expect(readPsd(missingPreview).warnings.map(w => w.code)).toContain('psd-merged-image');
    // Fill adjustments may store placeholder channels rather than the actual generated fill.
    expect(readPsd(fixture({ tags: block('SoCo', []) })).warnings.map(w => w.code)).toContain('psd-merged-image');
  });

  it.each([{ blend: 'diss' }, { clipping: true }, { tags: block('lfx2', []) }, { tags: block('ZZZZ', []) }])('uses the real merged image for unsupported appearance %j', options => {
    const result = readPsd(fixture(options));
    expect(result.value.layers).toHaveLength(1); expect(result.value.layers[0].pixels!.data.slice(0, 4)).toEqual(Uint8Array.of(130, 140, 150, 255));
    expect(result.warnings.map(w => w.code)).toContain('psd-merged-image');
    expect(() => readPsd(fixture({ ...options, merged: false }))).toThrow(/Maximize Compatibility/);
  });

  it('does not confuse positive-count extra/spot channels with composite transparency', () => {
    const result = readPsd(fixture({ noLayers: true, compositeChannels: 4 }));
    expect(result.value.composite!.data.slice(0, 4)).toEqual(Uint8Array.of(130, 140, 150, 255));
    expect(result.warnings.map(w => w.code)).toContain('psd-extra-channels');
  });

  it('writes negative layer count and removes Photoshop white matte only for merged transparency', () => {
    const pixels = rgba(2, 1, [60, 120, 180, 128, 100, 50, 20, 255]);
    const bytes = writePsd({ name: 'Alpha', width: 2, height: 1, layers: [layer('Pixels', pixels)], composite: pixels }).value;
    // Force composite fallback without changing image bytes.
    const signature = text('8BIMnorm'); let blendAt = -1;
    for (let i = 0; i <= bytes.length - signature.length; i++) if (signature.every((n, j) => bytes[i + j] === n)) { blendAt = i; break; }
    expect(blendAt).toBeGreaterThan(0); bytes.set(text('diss'), blendAt + 4);
    const result = readPsd(bytes).value.composite!;
    expect(result.data[3]).toBe(128); expect(result.data[7]).toBe(255);
    for (let i = 0; i < pixels.data.length; i++) expect(Math.abs(result.data[i] - pixels.data[i])).toBeLessThanOrEqual(1);
  });

  it('rejects dimension bombs, unsupported mode/depth, oversized records and truncated data before acceptance', () => {
    const oversized = fixture(); new DataView(oversized.buffer).setUint32(18, 100000); expect(() => readPsd(oversized)).toThrow(/limit/);
    const highDepth = fixture(); new DataView(highDepth.buffer).setUint16(22, 16); expect(() => readPsd(highDepth)).toThrow(/8-bit RGB/);
    const cmyk = fixture(); new DataView(cmyk.buffer).setUint16(24, 4); expect(() => readPsd(cmyk)).toThrow(/8-bit RGB/);
    const psb = fixture(); new DataView(psb.buffer).setUint16(4, 2); expect(() => readPsd(psb)).toThrow(/PSB/);
    const count = fixture(); new DataView(count.buffer).setInt16(42, 2000); expect(() => readPsd(count)).toThrow(/layer records/);
    expect(() => readPsd(fixture().slice(0, 80))).toThrow(/truncated/);
  });

  it('rejects PackBits row overrun and ZIP expansion beyond declared channel pixels', () => {
    const rle = Uint8Array.from([...u16(1), ...u16(2), ...u16(2), 253, 77, 253, 77]);
    expect(() => readPsd(fixture({ channel: rle }))).toThrow(/RLE run exceeds/);
    const inflated = Uint8Array.from([...u16(2), ...zlibSync(new Uint8Array(100000))]);
    expect(() => readPsd(fixture({ channel: inflated }))).toThrow(/ZIP expansion/);
    const short = Uint8Array.from([...u16(0), 10]); expect(() => readPsd(fixture({ channel: short }))).toThrow(/raw channel length/);
  });

  it('requires an actual merged export preview and refuses silent pass-through conversion', () => {
    const pixels = rgba(1, 1, [0, 0, 0, 255]);
    expect(() => writePsd({ name: 'Empty', width: 1, height: 1, layers: [] })).toThrow(/merged preview/);
    expect(() => writePsd({ name: 'Group', width: 1, height: 1, composite: pixels, layers: [{ name: 'Group', x: 0, y: 0, width: 0, height: 0, visible: true, opacity: .5, blendMode: 'normal', isolation: 'auto', children: [layer('Child', pixels)] }] })).toThrow(/pass-through/);
    const passthrough: ExchangeImage = { name: 'Group', width: 1, height: 1, composite: pixels, layers: [{ name: 'Group', x: 0, y: 0, width: 0, height: 0, visible: true, opacity: 1, blendMode: 'normal', isolation: 'auto', children: [layer('Child', pixels, { blendMode: 'multiply' })] }] };
    const loaded = readPsd(writePsd(passthrough).value);
    expect(loaded.warnings).toEqual([]); expect(loaded.value.layers[0]).toMatchObject({ isolation: 'auto', children: [{ blendMode: 'multiply', pixels }] });
  });
});
