// Optional independent integration check. The engine is supplied by the tester,
// not bundled in EX Design. Run after the M11 browser test writes its ZIP:
// node scripts/check-phaser.mjs /path/to/phaser.min.js test-results/m11-phaser-bundle.zip
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';
import assert from 'node:assert/strict';
const [engine,archive]=process.argv.slice(2);
if(!engine||!archive)throw Error('Provide Phaser 3.90.0 distribution JS and the M11 test ZIP');
const files=unzipSync(new Uint8Array(await readFile(archive)));
const browser=await chromium.launch({executablePath:process.env.DESIGN_EX_CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']});
try{
 const page=await browser.newPage({viewport:{width:320,height:240}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('http://design-ex.test/**',async route=>{
  const path=new URL(route.request().url()).pathname.slice(1);
  if(path==='')return route.fulfill({contentType:'text/html',body:'<!doctype html><html><body><div id="game"></div></body></html>'});
  const bytes=files[path];if(!bytes)return route.fulfill({status:404,body:'Not found'});
  return route.fulfill({contentType:path.endsWith('.png')?'image/png':'application/json',body:Buffer.from(bytes)});
 });
 await page.goto('http://design-ex.test/');
 await page.addScriptTag({path:engine});
 const result=await page.evaluate(()=>new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('Phaser load timeout')),20000);
  const key='design-ex-1x';
  const game=new Phaser.Game({type:Phaser.CANVAS,parent:'game',width:64,height:64,audio:{noAudio:true},banner:false,scene:{
   preload(){
    this.load.on('loaderror',f=>reject(Error('Phaser load failed: '+f.key)));
    this.load.atlas(key,'1x/atlas.png','1x/atlas.json');
    this.load.animation('design-ex-anims','1x/animations.json');
   },
   create(){
    try{
     const texture=this.textures.get(key),frames=['sheet_01','sheet_02'].map(name=>{
      const f=texture.get(name);return {name:f.name,w:f.realWidth,h:f.realHeight,cutWidth:f.cutWidth,cutHeight:f.cutHeight};
     });
     const anim=this.anims.get('animation');if(!anim)throw Error('Animation data not loaded');
     const sprite=this.add.sprite(32,32,key,'sheet_01');sprite.play('animation');
     sprite.once('animationupdate',(_,frame)=>{clearTimeout(timer);resolve({version:Phaser.VERSION,frames,frameRate:anim.frameRate,repeat:anim.repeat,order:anim.frames.map(f=>f.textureFrame),firstUpdate:frame.textureFrame});});
    }catch(e){clearTimeout(timer);reject(e);}
   }
  }});
 }));
 assert.equal(result.version,'3.90.0');assert.deepEqual(result.frames,[{name:'sheet_01',w:16,h:16,cutWidth:16,cutHeight:16},{name:'sheet_02',w:16,h:16,cutWidth:16,cutHeight:16}]);assert.equal(result.frameRate,12);assert.equal(result.repeat,-1);assert.deepEqual(result.order,['sheet_01','sheet_02']);assert.equal(result.firstUpdate,'sheet_02');assert.deepEqual(errors,[]);
 console.log(JSON.stringify(result,null,2));
}finally{await browser.close();}
