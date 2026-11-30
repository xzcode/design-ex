import { defineConfig } from '@playwright/test';
export default defineConfig({
 testDir:'./tests',testMatch:'production.spec.ts',workers:1,timeout:60000,
 outputDir:'test-results/production',
 reporter:'list',
 use:{baseURL:'http://127.0.0.1:1422',viewport:{width:1360,height:900},
 launchOptions:{executablePath:process.env.DESIGN_EX_CHROMIUM_PATH,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']},screenshot:'only-on-failure'},
 webServer:{command:'node scripts/serve-preview.mjs',url:'http://127.0.0.1:1422',timeout:15000,reuseExistingServer:!process.env.CI},
});
