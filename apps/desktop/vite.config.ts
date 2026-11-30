import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath } from 'node:url';
const packagePath = (name: string) => fileURLToPath(new URL(`../../packages/${name}/src/index.ts`, import.meta.url));
export default defineConfig({
 plugins:[vue()],
 resolve: { alias: Object.fromEntries(['document-model','editor-core','file-format','render-engine'].map(n=>[`@design-ex/${n}`,packagePath(n)])) },
 clearScreen:false,
 server:{port:1420,strictPort:true,host:'127.0.0.1'},
 envPrefix:['VITE_','TAURI_ENV_*'],
 build:{target:'es2022', sourcemap:true, chunkSizeWarningLimit:1800}
});
