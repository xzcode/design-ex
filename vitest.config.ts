import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
const resolve = (name:string) => fileURLToPath(new URL(`./packages/${name}/src/index.ts`, import.meta.url));
export default defineConfig({
  resolve: { alias: Object.fromEntries(['document-model','editor-core','file-format','render-engine'].map(n=>[`@design-ex/${n}`,resolve(n)])) },
  test: { include: ['packages/**/*.test.ts','tests/unit/**/*.test.ts'], environment:'node', testTimeout:15000 }
});
