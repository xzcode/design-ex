import { defineConfig } from '@playwright/test';
export default defineConfig({
 testDir:'./tests', testMatch:'**/*.spec.ts', testIgnore:['**/production.spec.ts','**/m14-web-product.spec.ts'], timeout:60000, expect:{timeout:10000},
 outputDir:'test-results/browser',
 fullyParallel:false,workers:1,retries:process.env.CI?1:0,
 reporter:[['list'],['html',{open:'never'}]],
 use:{baseURL:'http://127.0.0.1:1420',viewport:{width:1440,height:960},locale:'en-US',
  launchOptions:{executablePath:process.env.DESIGN_EX_CHROMIUM_PATH,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']},
  screenshot:'only-on-failure',trace:'retain-on-failure'},
 webServer:{command:'pnpm dev',url:'http://127.0.0.1:1420',reuseExistingServer:!process.env.CI,timeout:120000,env:{VITE_DESIGN_EX_TEST:'1'}}
});
