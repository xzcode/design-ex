import { mkdir, copyFile, readdir } from 'node:fs/promises';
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
console.log('Prepared offline CanvasKit and licensed fonts.');
