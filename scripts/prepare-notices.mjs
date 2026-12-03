// Inventory the installed runtime dependency closure and preserve its license
// and notice files. This does not replace a native transitive license review.
import {readFile,readdir,realpath,stat,mkdir,rm,copyFile,writeFile} from 'node:fs/promises';
import {dirname,join,resolve,basename} from 'node:path';
import {createHash} from 'node:crypto';
const root=resolve(import.meta.dirname,'..'),out=join(root,'apps/desktop/public/legal');
const readJSON=async p=>JSON.parse(await readFile(p,'utf8'));
const pkg=await readJSON(join(root,'package.json'));
await rm(out,{recursive:true,force:true});await mkdir(out,{recursive:true});
await copyFile(join(root,'LICENSE'),join(out,'LICENSE'));
await copyFile(join(root,'THIRD_PARTY_NOTICES.md'),join(out,'THIRD_PARTY_NOTICES.md'));
async function locate(name,from){
 let dir=from;
 for(;;){
  const candidate=join(dir,'node_modules',name,'package.json');
  try{if((await stat(candidate)).isFile())return dirname(await realpath(candidate));}catch(e){if(!['ENOENT','ENOTDIR'].includes(e.code))throw e;}
  const parent=dirname(dir);if(parent===dir)return;dir=parent;
 }
}
const seen=new Set(),records=[],pending=Object.keys(pkg.dependencies??{}).map(name=>({name,from:root,optional:false})),missingOptional=[];
while(pending.length){
 const item=pending.shift(),dir=await locate(item.name,item.from);
 if(!dir){if(item.optional){missingOptional.push(item.name);continue;}throw Error('Runtime dependency missing: '+item.name);}
 if(seen.has(dir))continue;seen.add(dir);
 const manifest=await readJSON(join(dir,'package.json'));
 if(!/^[a-zA-Z0-9@_./-]+$/.test(manifest.name)||typeof manifest.version!=='string'||!/^[a-zA-Z0-9.+_-]+$/.test(manifest.version))throw Error('Unsafe package metadata');
 const folder=manifest.name.replace(/^@/,'').replaceAll('/','__')+'-'+manifest.version;
 const target=join(out,'packages',folder);await mkdir(target,{recursive:true});
 const notices=[];
 for(const entry of await readdir(dir,{withFileTypes:true})){
  if(entry.isFile()&&/^(licen[cs]e|copying|notice|third.party.notices)([._-].*)?$/i.test(entry.name)){
   await copyFile(join(dir,entry.name),join(target,entry.name));notices.push('packages/'+folder+'/'+entry.name);
  }
 }
 let noticeProvenance;
 if(manifest.name==='@vue/devtools-api'&&manifest.version==='6.6.4'&&manifest.license==='MIT'&&!notices.length){
  const vendored=join(root,'assets/licenses/vue-devtools-api-6.6.4');
  const source=await readJSON(join(vendored,'source.json')),bytes=await readFile(join(vendored,'LICENSE'));
  if(source.package!==manifest.name||source.version!==manifest.version||source.license!==manifest.license||createHash('sha256').update(bytes).digest('hex')!==source.sha256)throw Error('Pinned upstream license does not match package');
  await copyFile(join(vendored,'LICENSE'),join(target,'LICENSE'));notices.push('packages/'+folder+'/LICENSE');noticeProvenance=source;
 }
 // The optional PDF.js Node adapter is installed for tooling, not a native
 // addon shipped in the desktop/frontend/static Web/service bundles.
 // The release audit independently rejects native-addon files in those outputs.
 const nodeOnly=item.optional&&manifest.name.startsWith('@napi-rs/canvas-')&&manifest.version==='1.2.1'&&manifest.license==='MIT'&&typeof manifest.main==='string'&&manifest.main.endsWith('.node')&&manifest.repository?.url==='git+https://github.com/Brooooooklyn/canvas.git';
 records.push({name:manifest.name,version:manifest.version,license:manifest.license??null,notices:notices.sort(),...(noticeProvenance?{noticeProvenance}:{}),...(nodeOnly?{distribution:'optional-node-native-addon-not-shipped',main:manifest.main}:{})});
 const optional=manifest.optionalDependencies??{};
 for(const name of Object.keys(manifest.dependencies??{}))if(!Object.hasOwn(optional,name))pending.push({name,from:dir,optional:false});
 for(const name of Object.keys(optional))pending.push({name,from:dir,optional:true});
}
records.sort((a,b)=>a.name.localeCompare(b.name)||a.version.localeCompare(b.version));
const gaps=records.filter(r=>!r.license||!r.notices.length);
const review=gaps.filter(r=>r.distribution!=='optional-node-native-addon-not-shipped').map(r=>r.name+'@'+r.version);
await writeFile(join(out,'runtime-dependencies.json'),JSON.stringify({scope:'Installed JavaScript runtime dependency closure, including optional installed packages; not a bundle SBOM',packages:records,missingOptional:[...new Set(missingOptional)].sort(),installedNoticeGaps:gaps.map(r=>r.name+'@'+r.version),manualReview:review},null,2)+'\n');
console.log('Runtime dependency inventory: '+records.length+' packages; '+review.length+' require notice review');
