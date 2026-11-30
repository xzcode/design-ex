import { zlibSync } from 'fflate';
import type { PixelTile } from '@design-ex/document-model';
import { checkExchangeSize, INTERCHANGE_LIMITS } from './interchange-types';

const table = new Uint32Array(256);
for (let n = 0; n < 256; n++) { let c = n; for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; }
function chunk(name: string, bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(bytes.length + 12), view = new DataView(out.buffer);
  view.setUint32(0, bytes.length); out.set(new TextEncoder().encode(name), 4); out.set(bytes, 8);
  let c = 0xffffffff; for (const b of out.subarray(4, out.length - 4)) c = table[(c ^ b) & 255] ^ (c >>> 8);
  view.setUint32(out.length - 4, (c ^ 0xffffffff) >>> 0); return out;
}
/** Bounded RGBA encoder for interchange surfaces; editable tiles keep their stricter codec. */
export function encodeRgbaPNG(image: PixelTile): Uint8Array {
  const { width, height, data } = image; checkExchangeSize(width, height);
  if (data.length !== width * height * 4) throw Error('Invalid RGBA image length');
  const ihdr = new Uint8Array(13), view = new DataView(ihdr.buffer);
  view.setUint32(0, width); view.setUint32(4, height); ihdr[8] = 8; ihdr[9] = 6;
  const scan = new Uint8Array((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) scan.set(data.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  const parts = [Uint8Array.of(137,80,78,71,13,10,26,10), chunk('IHDR', ihdr), chunk('sRGB', Uint8Array.of(1)), chunk('IDAT', zlibSync(scan, { level: 3 })), chunk('IEND', new Uint8Array())];
  const size = parts.reduce((n, p) => n + p.length, 0);
  if (size > INTERCHANGE_LIMITS.fileBytes) throw Error('PNG exceeds interchange output budget');
  const out = new Uint8Array(size); let at = 0; for (const part of parts) { out.set(part, at); at += part.length; } return out;
}

export function thumbnailPNG(image: PixelTile): Uint8Array {
  checkExchangeSize(image.width, image.height);
  if (image.data.length !== image.width * image.height * 4) throw Error('Invalid RGBA image length');
  const scale = Math.min(1, 256 / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale)), height = Math.max(1, Math.round(image.height * scale));
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const sx = Math.min(image.width - 1, Math.floor((x + .5) / scale)), sy = Math.min(image.height - 1, Math.floor((y + .5) / scale));
    data.set(image.data.subarray((sy * image.width + sx) * 4, (sy * image.width + sx) * 4 + 4), (y * width + x) * 4);
  }
  return encodeRgbaPNG({ width, height, data });
}
