import { mkdir, copyFile, readdir, cp } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
const require=createRequire(import.meta.url);
const root=resolve(import.meta.dirname,'..');
const output=join(root,'apps/desktop/public');
await mkdir(join(output,'wasm'),{recursive:true});
const kit=dirname(require.resolve('canvaskit-wasm/package.json'));
await copyFile(join(kit,'bin/full/canvaskit.wasm'),join(output,'wasm/canvaskit.wasm'));
await mkdir(join(output,'fonts'),{recursive:true});
for(const file of await readdir(join(root,'assets/fonts'))) {
  if(/\.(ttf|otf|txt)$/i.test(file)) await copyFile(join(root,'assets/fonts',file),join(output,'fonts',file));
}
const pdf=dirname(require.resolve('pdfjs-dist/package.json'));
await mkdir(join(output,'pdfjs'),{recursive:true});
await copyFile(join(pdf,'build/pdf.worker.min.mjs'),join(output,'pdfjs/pdf.worker.min.mjs'));
for(const dir of ['cmaps','standard_fonts','wasm','iccs'])await cp(join(pdf,dir),join(output,'pdfjs',dir),{recursive:true});
await copyFile(join(pdf,'LICENSE'),join(output,'pdfjs/LICENSE'));
await import('./prepare-notices.mjs');
console.log('Prepared offline CanvasKit, fonts, PDF.js and legal assets.');
