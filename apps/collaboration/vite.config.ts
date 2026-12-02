import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
const packagePath=(name:string)=>fileURLToPath(new URL('../../packages/'+name+'/src/index.ts',import.meta.url));
export default defineConfig({
 resolve:{alias:Object.fromEntries(['document-model','file-format'].map(n=>['@design-ex/'+n,packagePath(n)]))},
 ssr:{noExternal:true},
 build:{ssr:fileURLToPath(new URL('./src/main.ts',import.meta.url)),outDir:'dist',emptyOutDir:true,target:'node24',rollupOptions:{output:{entryFileNames:'server.mjs'}}}
});
