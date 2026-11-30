import { zlibSync } from 'fflate';
import type { PixelTile } from '@design-ex/document-model';
import { checkExchangeSize, INTERCHANGE_LIMITS, type ExchangeResult } from './interchange-types';

export interface RasterPdfPage { pixels: PixelTile; widthPoints: number; heightPoints: number }
const utf8 = (text: string) => new TextEncoder().encode(text);
function join(parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((n, p) => n + p.length, 0);
  if (length > INTERCHANGE_LIMITS.fileBytes) throw Error('PDF exceeds the 256 MiB output budget');
  const bytes = new Uint8Array(length); let at = 0; for (const p of parts) { bytes.set(p, at); at += p.length; } return bytes;
}
/** PDF 1.7 image pages, explicit sRGB ICCBased color and soft alpha. No active content. */
export function writeRasterPdf(pages: RasterPdfPage[], srgbProfile: Uint8Array): ExchangeResult<Uint8Array> {
  if (!pages.length || pages.length > 100) throw Error('PDF export requires 1–100 pages');
  if (srgbProfile.length < 132 || srgbProfile.length > INTERCHANGE_LIMITS.profileBytes || new TextDecoder().decode(srgbProfile.subarray(36,40)) !== 'acsp') throw Error('PDF export requires a valid sRGB ICC profile');
  let pixels = 0;
  for (const page of pages) {
    checkExchangeSize(page.pixels.width, page.pixels.height);
    pixels += page.pixels.width * page.pixels.height;
    if (pixels > INTERCHANGE_LIMITS.pixelCount || page.pixels.data.length !== page.pixels.width * page.pixels.height * 4) throw Error('PDF exceeds the aggregate pixel budget');
    if (![page.widthPoints,page.heightPoints].every(n => Number.isFinite(n) && n > 0 && n <= 14400)) throw Error('Invalid PDF page size');
  }
  const objects: Uint8Array[] = [new Uint8Array(), new Uint8Array()];
  const object = (bytes: Uint8Array) => { objects.push(bytes); return objects.length; };
  const stream = (dictionary: string, data: Uint8Array) => join([utf8(`<< ${dictionary} /Length ${data.length} >>\nstream\n`),data,utf8('\nendstream')]);
  const profile = object(stream('/N 3 /Alternate /DeviceRGB',srgbProfile));
  const pageRefs: number[] = [];
  for (const page of pages) {
    const {width,height,data} = page.pixels, rgb = new Uint8Array(width * height * 3), alpha = new Uint8Array(width * height);
    let opaque = true;
    for (let i = 0, p = 0; i < data.length; i += 4, p++) { rgb[p*3]=data[i];rgb[p*3+1]=data[i+1];rgb[p*3+2]=data[i+2];alpha[p]=data[i+3];opaque &&= data[i+3] === 255; }
    const mask = opaque ? undefined : object(stream(`/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode`,zlibSync(alpha,{level:3})));
    const image = object(stream(`/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace [/ICCBased ${profile} 0 R] /BitsPerComponent 8 /Filter /FlateDecode${mask ? ` /SMask ${mask} 0 R` : ''}`,zlibSync(rgb,{level:3})));
    const w=Number(page.widthPoints.toFixed(6)),h=Number(page.heightPoints.toFixed(6));
    const content=object(stream('',utf8(`q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q\n`)));
    pageRefs.push(object(utf8(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${image} 0 R >> >> /Contents ${content} 0 R >>`)));
  }
  objects[0]=utf8('<< /Type /Catalog /Pages 2 0 R >>');
  objects[1]=utf8(`<< /Type /Pages /Count ${pageRefs.length} /Kids [${pageRefs.map(n=>`${n} 0 R`).join(' ')}] >>`);
  const parts:Uint8Array[]=[utf8('%PDF-1.7\n%\u00e2\u00e3\u00cf\u00d3\n')],offsets=[0];let length=parts[0].length;
  for(let i=0;i<objects.length;i++){offsets.push(length);const part=join([utf8(`${i+1} 0 obj\n`),objects[i],utf8('\nendobj\n')]);parts.push(part);length+=part.length;}
  const xref=length;
  parts.push(utf8(`xref\n0 ${objects.length+1}\n0000000000 65535 f \n${offsets.slice(1).map(n=>`${String(n).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  return {value:join(parts),warnings:[{code:'pdf-rasterized',message:'PDF pages contain rendered sRGB images. Text, vectors, layers, links and effects are not independently editable in the exported PDF.'}]};
}
