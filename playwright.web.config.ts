import {defineConfig} from '@playwright/test';
const browserName=(process.env.DESIGN_EX_WEB_BROWSER??'chromium') as 'chromium'|'firefox'|'webkit';
if(!['chromium','firefox','webkit'].includes(browserName))throw Error('Unsupported web test browser');
export default defineConfig({
 testDir:'./tests',testMatch:'m14-web-product.spec.ts',workers:1,timeout:120000,
 expect:{timeout:15000},outputDir:'test-results/web',reporter:'list',
 use:{browserName,baseURL:'http://127.0.0.1:1424',viewport:{width:1440,height:960},locale:'en-US',
 launchOptions:browserName==='chromium'?{executablePath:process.env.DESIGN_EX_CHROMIUM_PATH,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']}:{},screenshot:'only-on-failure',trace:'retain-on-failure'},
 webServer:{command:'pnpm web:serve',url:'http://127.0.0.1:1424',timeout:20000,reuseExistingServer:!process.env.CI}
});
