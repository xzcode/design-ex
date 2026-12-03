import {createHash} from 'node:crypto';
import {readFile,readdir,mkdir,writeFile,stat} from 'node:fs/promises';
import {resolve,join,relative,dirname,sep,extname} from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {webIconSources,webIcon} from './web-icons.mjs';
const root=resolve(import.meta.dirname,'..');
const readJSON=async p=>JSON.parse(await readFile(p,'utf8'));
const digest=(b,encoding='hex')=>createHash('sha256').update(b).digest(encoding);
const pkg=await readJSON(join(root,'package.json')),version=pkg.version;
const [major,minor,patch,iteration]=version.match(/^(\d+)\.(\d+)\.(\d+)-rc\.(\d+)$/)?.slice(1)??[];
assert(iteration,'Expected an explicit release candidate version');
const config=await readJSON(join(root,'apps/desktop/src-tauri/tauri.conf.json'));
assert.equal(config.version,version);
assert.equal(pkg.name,'ex-design');assert.equal(config.productName,'EX Design');assert.equal(config.app.windows[0].title,'EX Design');assert.equal(config.identifier,'com.ex-zone.design-ex');

assert.equal((await readJSON(join(root,'apps/desktop/package.json'))).version,version);
const msiVersion=version==='0.16.0-rc.3'?'0.16.1':null;
assert(msiVersion,'Explicitly review and advance MSI ProductVersion for the next release');
assert.equal(config.bundle.windows.wix.version,msiVersion);
assert.equal(config.bundle.windows.wix.upgradeCode,'5b450980-90f9-5c61-aa76-9f1aecd63b46');
assert.equal(config.bundle.windows.allowDowngrades,false);
for(const key of ['conflicts','replaces','provides'])assert(config.bundle.linux.deb[key].includes('design-ex'));
const cargo=await readFile(join(root,'Cargo.toml'),'utf8');assert(cargo.includes('version = "'+version+'"'));assert(cargo.includes('repository = "https://github.com/xzcode/ex-design"'));
const lock=await readFile(join(root,'Cargo.lock'),'utf8');
const nativePackages=lock.split('[[package]]').slice(1).map(s=>({name:s.match(/^name = "([^"]+)"$/m)?.[1],version:s.match(/^version = "([^"]+)"$/m)?.[1],source:s.match(/^source = "([^"]+)"$/m)?.[1]??null,checksum:s.match(/^checksum = "([^"]+)"$/m)?.[1]??null}));
for(const name of ['design-ex-desktop','design-ex-native-services'])assert.equal(nativePackages.find(p=>p.name===name)?.version,version);
const source=await readJSON(join(root,'assets/ex-brand/source.json'));
for(const [name,file] of Object.entries(source.files))assert.equal(digest(await readFile(join(root,name))),file.sha256,'Brand asset changed: '+name);
async function walk(dir){
 const result=[];for(const entry of await readdir(dir,{withFileTypes:true})){
  const path=join(dir,entry.name);
  if(entry.isDirectory())result.push(...await walk(path));
  else if(entry.isFile())result.push(path);
 }return result.sort();
}
async function inventory(dir,paths){
 const files=[];for(const path of paths){const data=await readFile(path);files.push({path:relative(dir,path).split(sep).join('/'),bytes:data.length,sha256:digest(data)});}return files;
}
async function write(path,data){await mkdir(dirname(path),{recursive:true});await writeFile(path,JSON.stringify(data,null,2)+'\n');}
const commit=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const args=process.argv.slice(2);
if(args[0]==='--bundle'){
 const target=args[1],dir=resolve(args[2]??''),out=resolve(args[3]??'');
 const expected=target?.includes('windows')?['.exe','.msi']:target?.includes('apple')?['.dmg']:target?.includes('linux')?['.deb','.AppImage']:[];
 assert(expected.length&&args.length===4,'Usage: --bundle TARGET DIRECTORY OUTPUT');
 const paths=(await walk(dir)).filter(p=>expected.includes(extname(p)));
 for(const ext of expected)assert(paths.some(p=>extname(p)===ext),'Missing installer: '+ext);
 const files=await inventory(dir,paths);await write(out,{version,msiVersion,commit,target,files,signing:'not assessed by checksum generation'});
 console.log('Installer checksums: '+target+' ('+files.length+' files)');process.exit(0);
}
assert.equal(args.length,0);
const desktop=join(root,'apps/desktop/dist'),web=join(root,'apps/web/dist');
const required=['index.html','ex-brand.png','wasm/canvaskit.wasm','fonts/NotoSans-Regular.ttf','fonts/NotoSansArabic-Regular.ttf','fonts/NotoSansCJKsc-Regular.otf','pdfjs/pdf.worker.min.mjs','pdfjs/LICENSE','legal/LICENSE','legal/THIRD_PARTY_NOTICES.md','legal/runtime-dependencies.json'];
for(const dir of [desktop,web]){
 for(const path of required)assert((await stat(join(dir,path))).size>0,'Missing build asset '+path);
 assert.equal(digest(await readFile(join(dir,'ex-brand.png'))),source.files['apps/desktop/public/ex-brand.png'].sha256);
}
const info=await readJSON(join(web,'web-build.json')),sw=await readFile(join(web,'sw.js'),'utf8');
const assets=JSON.parse(sw.match(/^const ASSETS=(\[.*\]),KNOWN=/m)?.[1]??'null');
assert(Array.isArray(assets)&&assets.length===info.assets);
assert.equal(digest(JSON.stringify(assets)).slice(0,24),info.version);
const actual=(await walk(web)).filter(p=>!['sw.js','web-build.json'].includes(relative(web,p)));
assert.equal(actual.length,assets.length);
assert.equal(new Set(assets.map(a=>a.url)).size,assets.length);
let bytes=0;
for(const a of assets){
 const path=resolve(web,'.'+decodeURIComponent(a.url));assert(path.startsWith(web+sep)&&actual.includes(path)&&!path.endsWith('.map'));
 const data=await readFile(path);bytes+=data.length;assert.equal('sha256-'+digest(data,'base64'),a.integrity,'Offline integrity mismatch '+a.url);
}
assert.equal(bytes,info.bytes);
const manifest=await readJSON(join(web,'manifest.webmanifest'));assert.equal(manifest.name,'EX Design');assert.equal(manifest.short_name,'EX Design');assert.equal(manifest.scope,'/');
const expectedIcons=[];
for(const name of webIconSources){
 const original=await readFile(join(root,name)),icon=webIcon(original),bytes=await readFile(join(web,icon.src.slice(1)));
 assert.equal(digest(bytes),source.files[name].sha256);
 assert.deepEqual(webIcon(bytes),icon);expectedIcons.push(icon);
}
assert.deepEqual(manifest.icons,expectedIcons);
const js=await readJSON(join(desktop,'legal/runtime-dependencies.json'));
assert(Array.isArray(js.packages)&&js.packages.length>0);
assert.equal(await readFile(join(web,'legal/runtime-dependencies.json'),'utf8'),await readFile(join(desktop,'legal/runtime-dependencies.json'),'utf8'));
for(const p of js.packages)for(const notice of p.notices)for(const dir of [desktop,web])assert((await stat(join(dir,'legal',notice))).size>0);
const service=join(root,'apps/collaboration/dist/server.mjs');const serviceBytes=await readFile(service);assert(serviceBytes.length>0);
const addonExclusions=js.packages.filter(p=>p.distribution==='optional-node-native-addon-not-shipped').map(p=>p.name+'@'+p.version);
for(const dir of [desktop,web,join(root,'apps/collaboration/dist')]){
 for(const file of await walk(dir))assert(!/\.(node|dll|dylib|so)(\.[0-9]+)*$/i.test(file),'Unexpected native addon in portable output: '+file);
}
assert.equal(js.manualReview.length,0,'Unresolved installed JS package notice gaps (excluding verified absent optional Node addons)');

await write(join(root,'test-results/release/release-audit.json'),{version,commit,brandCommit:source.commit,webBuild:info,webFiles:await inventory(web,await walk(web)),desktopFiles:await inventory(desktop,await walk(desktop)),collaboration:{bytes:serviceBytes.length,sha256:digest(serviceBytes)},jsRuntimeDependencies:js,optionalNativeAddonsExcluded:addonExclusions,nativeLockInventory:nativePackages,manualReview:['Native transitive license review','Code signing/notarization','Target-device clean installation','Physical GPU performance','Public HTTPS deployment']});
console.log('Release audit passed: version, branding, '+assets.length+' offline assets, license inventory and product checksums. '+js.manualReview.length+' JS notice review item(s).');
