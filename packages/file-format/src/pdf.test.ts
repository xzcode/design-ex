import { describe, expect, it } from 'vitest';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createSrgbIccProfile } from './color-profile';
import { writeRasterPdf } from './pdf';

describe('raster PDF output', () => {
  it('opens through the independent PDF.js parser with exact page boxes, pixel channels and soft alpha', async () => {
    const pages = [
      { pixels: { width: 2, height: 1, data: Uint8Array.of(200, 30, 10, 255, 20, 80, 180, 128) }, widthPoints: 144, heightPoints: 72 },
      { pixels: { width: 1, height: 2, data: Uint8Array.of(10, 40, 200, 255, 90, 180, 20, 255) }, widthPoints: 72, heightPoints: 144 },
    ];
    const result = writeRasterPdf(pages, createSrgbIccProfile());
    expect(result.warnings.map(w => w.code)).toEqual(['pdf-rasterized']);
    const task = getDocument({ data: result.value, useWasm: false, isOffscreenCanvasSupported: false });
    try {
      const pdf = await task.promise;
      expect(pdf.numPages).toBe(2); expect(await pdf.getJSActions()).toBeNull(); expect(await pdf.getAttachments()).toBeNull();
      for (let i = 0; i < pages.length; i++) {
        const page = await pdf.getPage(i + 1), viewport = page.getViewport({ scale: 1 }), expected = pages[i];
        expect([viewport.width, viewport.height]).toEqual([expected.widthPoints, expected.heightPoints]);
        const operations = await page.getOperatorList();
        const imageIndex = operations.fnArray.indexOf(OPS.paintImageXObject);
        expect(imageIndex).toBeGreaterThanOrEqual(0);
        const image = page.objs.get(operations.argsArray[imageIndex][0]) as { width: number; height: number; data: Uint8Array; kind: number };
        expect([image.width, image.height]).toEqual([expected.pixels.width, expected.pixels.height]);
        if (i === 0) expect([...image.data]).toEqual([...expected.pixels.data]);
        else expect([...image.data]).toEqual([10, 40, 200, 90, 180, 20]);
        expect(await page.getAnnotations()).toEqual([]);
      }
    } finally { await task.destroy(); }
  });

  it('rejects invalid surfaces, page sizes and profiles before serialization', () => {
    const profile = createSrgbIccProfile(), page = { pixels: { width: 1, height: 1, data: Uint8Array.of(1, 2, 3, 255) }, widthPoints: 72, heightPoints: 72 };
    expect(() => writeRasterPdf([], profile)).toThrow(/1–100/);
    expect(() => writeRasterPdf(Array.from({ length: 101 }, () => page), profile)).toThrow(/1–100/);
    expect(() => writeRasterPdf([{ ...page, widthPoints: Infinity }], profile)).toThrow(/page size/);
    expect(() => writeRasterPdf([{ ...page, pixels: { ...page.pixels, width: 32768 } }], profile)).toThrow(/limit/);
    expect(() => writeRasterPdf([{ ...page, pixels: { ...page.pixels, data: new Uint8Array(3) } }], profile)).toThrow(/pixel budget/);
    expect(() => writeRasterPdf([page], new Uint8Array(132))).toThrow(/ICC profile/);
  });
});
