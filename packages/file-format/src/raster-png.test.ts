import { beforeAll, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import CanvasKitInit, { type CanvasKit } from 'canvaskit-wasm/full';
import { encodeRgbaPNG, thumbnailPNG } from './raster-png';

let kit: CanvasKit;
beforeAll(async () => { const require = createRequire(import.meta.url); kit = await CanvasKitInit({ locateFile: () => require.resolve('canvaskit-wasm/bin/full/canvaskit.wasm') }); });
describe('interchange PNG surfaces', () => {
  it('decodes larger-than-tile PNGs and bounded thumbnails through the shipped Skia decoder', () => {
    const width = 513, height = 257, data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([x % 256, y % 256, 200, x < 256 ? 255 : 128], (y * width + x) * 4);
    const surface = { width, height, data }, image = kit.MakeImageFromEncoded(encodeRgbaPNG(surface));
    expect(image).not.toBeNull();
    try {
      expect([image!.width(), image!.height()]).toEqual([width, height]);
      const pixel = image!.readPixels(80, 200, { width: 1, height: 1, colorType: kit.ColorType.RGBA_8888, alphaType: kit.AlphaType.Unpremul, colorSpace: kit.ColorSpace.SRGB });
      expect([...pixel!]).toEqual([80, 200, 200, 255]);
      const alpha = image!.readPixels(400, 200, { width: 1, height: 1, colorType: kit.ColorType.RGBA_8888, alphaType: kit.AlphaType.Unpremul, colorSpace: kit.ColorSpace.SRGB });
      expect(alpha![3]).toBe(128);
    } finally { image?.delete(); }
    const thumbnail = kit.MakeImageFromEncoded(thumbnailPNG(surface));
    try { expect([thumbnail!.width(), thumbnail!.height()]).toEqual([256, 128]); } finally { thumbnail?.delete(); }
    const tiny = kit.MakeImageFromEncoded(thumbnailPNG({ width: 2, height: 1, data: Uint8Array.of(200, 0, 0, 255, 0, 100, 0, 255) }));
    try { expect([tiny!.width(), tiny!.height()]).toEqual([2, 1]); } finally { tiny?.delete(); }
  });
  it('rejects invalid source surfaces instead of encoding partial data', () => {
    expect(() => encodeRgbaPNG({ width: 2, height: 2, data: new Uint8Array(3) })).toThrow(/length/);
    expect(() => encodeRgbaPNG({ width: 16385, height: 1, data: new Uint8Array(4) })).toThrow(/limit/);
    expect(() => thumbnailPNG({ width: 0, height: 1, data: new Uint8Array() })).toThrow();
  });
});
