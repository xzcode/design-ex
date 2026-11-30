import { test,expect } from '@playwright/test';
test('shipped bundle boots offline resources under the native CSP without test hooks',async({page})=>{
 const errors:string[]=[],external:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 page.on('request',request=>{if(!request.url().startsWith('http://127.0.0.1:1422')&&!request.url().startsWith('blob:')&&!request.url().startsWith('data:'))external.push(request.url());});
 await page.addInitScript(()=>{Object.assign(window,{__cspViolations:[]});document.addEventListener('securitypolicyviolation',event=>(window as any).__cspViolations.push(event.violatedDirective+': '+event.blockedURI));});
 await page.goto('/');await expect(page.locator('.canvas-loading')).toBeHidden({timeout:30000});await expect(page.locator('.canvas-error')).toHaveCount(0);
 await page.getByTestId('file-menu').click();await page.getByTestId('open-example').click();await expect(page.getByTestId('layer-frame')).toHaveCount(1);
 await page.getByTestId('layer-rectangle').click();await page.getByTestId('property-width').fill('280');await page.getByTestId('property-width').press('Tab');
 const download=page.waitForEvent('download');await page.getByTestId('save').click();expect((await download).suggestedFilename()).toMatch(/\.exdesign$/);
 expect(await page.evaluate(()=>(window as any).__DESIGN_EX__)).toBeUndefined();
 expect(await page.evaluate(()=>(window as any).__cspViolations)).toEqual([]);expect(errors).toEqual([]);expect(external).toEqual([]);
});
