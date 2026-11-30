import type { PixelTile } from '@design-ex/document-model';
import { INTERCHANGE_LIMITS, checkExchangeSize, type ExchangeWarning } from '../../../packages/file-format/src/interchange-types';

export interface ImportedPdfPage { name: string; pixels: PixelTile; width: number; height: number }
export interface PdfImportOptions { dpi?: number; pages?: string; password?: string }
export function parsePageRange(value: string, count: number): number[] {
  if (!Number.isInteger(count) || count < 1) throw Error('PDF has no pages');
  if (!value.trim()) {
    if (count > 100) throw Error('Choose a range of at most 100 PDF pages');
    return Array.from({ length: count }, (_, i) => i + 1);
  }
  const result = new Set<number>();
  if (value.length > 1024) throw Error('PDF page range is too long');
  for (const entry of value.split(',')) {
    const match = entry.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) throw Error('Use PDF page ranges such as 1, 3-5');
    const start = Number(match[1]), end = Number(match[2] ?? match[1]);
    if (start < 1 || end < start || end > count || end - start >= 100) throw Error('PDF page range is outside the document or exceeds 100 pages');
    for (let i = start; i <= end; i++) result.add(i);
    if (result.size > 100) throw Error('Choose at most 100 PDF pages');
  }
  return [...result].sort((a,b)=>a-b);
}

/** Use only the PDF.js rendering layer. Scripts, attachments and link actions have no host. */
export async function readPdfPages(bytes: Uint8Array, options: PdfImportOptions = {}): Promise<{ pages: ImportedPdfPage[]; warnings: ExchangeWarning[] }> {
  if (!bytes.length || bytes.length > INTERCHANGE_LIMITS.fileBytes || !new TextDecoder('latin1').decode(bytes.subarray(0,1024)).includes('%PDF-')) throw Error('Invalid PDF or file exceeds 256 MiB');
  const dpi = options.dpi ?? 144;
  if (![72,96,144,192,300].includes(dpi)) throw Error('Unsupported PDF import resolution');
  const pdfjs = await import('pdfjs-dist');
  const local = (path: string) => new URL(`/pdfjs/${path}`,window.location.href).href;
  pdfjs.GlobalWorkerOptions.workerSrc = local('pdf.worker.min.mjs');
  const task = pdfjs.getDocument({
    data: bytes.slice(), password: options.password || undefined,
    cMapUrl: local('cmaps/'), cMapPacked: true, standardFontDataUrl: local('standard_fonts/'),
    wasmUrl: local('wasm/'), iccUrl: local('iccs/'), useSystemFonts: false, disableFontFace: true,
    useWorkerFetch: true, enableXfa: false, stopAtErrors: true, disableAutoFetch: true,
    disableStream: true, disableRange: true, maxImageSize: INTERCHANGE_LIMITS.pixelCount,
    canvasMaxAreaInBytes: INTERCHANGE_LIMITS.pixelCount * 4,
    // Transfer decoded pixel buffers, not GPU-backed ImageBitmaps: this path
    // immediately reads the rendered page back into editable document tiles.
    isOffscreenCanvasSupported: false, isImageDecoderSupported: false,
  });
  const warnings: ExchangeWarning[] = [{code:'pdf-page-images',message:'Selected PDF pages are rendered into editable sRGB pixel layers. PDF text, vectors, layers, links, scripts and forms are not preserved as editable PDF objects.'}];
  const pages: ImportedPdfPage[] = []; let total = 0;
  const timeout = setTimeout(()=>void task.destroy(),120000);
  try {
    const pdf = await task.promise;
    if (pdf.isPureXfa) throw Error('This PDF contains only XFA forms and has no static page appearance');
    const selected = parsePageRange(options.pages ?? '',pdf.numPages);
    // Validate all requested surface sizes before allocating/rendering any page.
    for (const index of selected) {
      const page = await pdf.getPage(index), view = page.getViewport({scale:dpi/72});
      checkExchangeSize(Math.ceil(view.width),Math.ceil(view.height));
      total += Math.ceil(view.width) * Math.ceil(view.height);
      if (total > INTERCHANGE_LIMITS.pixelCount) throw Error('PDF selection exceeds 64 megapixels; lower the resolution or select fewer pages');
    }
    for (const index of selected) {
      const page = await pdf.getPage(index), view = page.getViewport({scale:dpi/72}), logical = page.getViewport({scale:96/72});
      const canvas = document.createElement('canvas');canvas.width=Math.ceil(view.width);canvas.height=Math.ceil(view.height);
      try {
        // Import always reads back pixels. Choose the CPU-readable context
        // before PDF.js can create an offscreen/GPU presentation surface.
        const context = canvas.getContext('2d',{willReadFrequently:true,colorSpace:'srgb'});if(!context)throw Error('PDF pixel surface unavailable');
        await page.render({canvas:null,canvasContext:context,viewport:view,background:'#ffffff',annotationMode:pdfjs.AnnotationMode.ENABLE,intent:'display'}).promise;
        const pixels = context.getImageData(0,0,canvas.width,canvas.height);
        pages.push({name:`Page ${index}`,width:logical.width,height:logical.height,pixels:{width:canvas.width,height:canvas.height,data:new Uint8Array(pixels.data.buffer)}});
      } finally { canvas.width=canvas.height=1;page.cleanup(); }
      // Each display render already yields through PDF.js's frame scheduler.
    }
    return {pages,warnings};
  } finally { clearTimeout(timeout);await task.destroy(); }
}
