import { invoke, isTauri } from '@tauri-apps/api/core';
export const native = isTauri();
let clipboardFallback:string|null=null;
let useClipboardFallback=false;
let clipboardWriteRevision=0;

/** A resolved native write always reached the OS clipboard; failures reject. */
export async function writeClipboardText(text:string):Promise<{system:boolean}>{
 if(native){const {writeText}=await import('@tauri-apps/plugin-clipboard-manager');await writeText(text);return {system:true};}
 const revision=++clipboardWriteRevision;clipboardFallback=text;
 try{
  if(typeof navigator.clipboard?.writeText!=='function')throw new Error('System clipboard unavailable');
  await navigator.clipboard.writeText(text);
  if(revision===clipboardWriteRevision)useClipboardFallback=false;
  return {system:true};
 }catch{
  // A browser Copy that could not reach the OS must not paste stale OS text.
  if(revision===clipboardWriteRevision)useClipboardFallback=true;
  return {system:false};
 }
}

/** Call only for an explicit Paste action. Native failures are surfaced. */
export async function readClipboardText():Promise<string|null>{
 if(native){const {readText}=await import('@tauri-apps/plugin-clipboard-manager');return (await readText())||null;}
 if(useClipboardFallback)return clipboardFallback||null;
 try{
  if(typeof navigator.clipboard?.readText==='function')return (await navigator.clipboard.readText())||null;
 }catch{/* Browser permission failure permits the explicit app-memory fallback. */}
 return clipboardFallback||null;
}

export interface OpenedFile {path:string;bytes:Uint8Array;name:string}
export async function openNativeDocument():Promise<OpenedFile|null>{
 const result=await invoke<{path:string;bytes:number[]}|null>('native_open_document');
 return result?{...result,name:result.path.split(/[\\/]/).pop()!,bytes:new Uint8Array(result.bytes)}:null;
}
export async function importNativeImage():Promise<OpenedFile|null>{
 const result=await invoke<{path:string;name:string;bytes:number[]}|null>('native_import_image');
 return result?{...result,bytes:new Uint8Array(result.bytes)}:null;
}
export async function importNativeSvg():Promise<OpenedFile|null>{
 const result=await invoke<{path:string;name:string;bytes:number[]}|null>('native_import_svg');
 return result?{...result,bytes:new Uint8Array(result.bytes)}:null;
}
export async function importNativeInterchange():Promise<OpenedFile|null>{
 const result=await invoke<{path:string;name:string;bytes:number[]}|null>('native_import_interchange');
 return result?{...result,bytes:new Uint8Array(result.bytes)}:null;
}
export async function exportInterchangeFile(bytes:Uint8Array,name:string,format:'psd'|'ora'|'pdf'){
 const suggestedName=(name.replace(/[\\/:*?"<>|]/g,'_')||'Design')+'.'+format;
 if(native)return invoke<string|null>('native_export_interchange',{bytes:Array.from(bytes),format,suggestedName});
 downloadBytes(bytes,suggestedName,format==='pdf'?'application/pdf':format==='ora'?'image/openraster':'image/vnd.adobe.photoshop');return suggestedName;
}
export async function exportGameFile(bytes:Uint8Array,name:string){
 const suggestedName=(name.replace(/[\\/:*?"<>|]/g,'_')||'Design')+'-game-assets.zip';
 if(native)return invoke<string|null>('native_export_game_bundle',{bytes:Array.from(bytes),suggestedName});
 downloadBytes(bytes,suggestedName,'application/zip');return suggestedName;
}
export async function exportSvgFile(bytes:Uint8Array,name:string){
 const suggestedName=name.replace(/[\\/:*?"<>|]/g,'_')+'.svg';
 if(native)return invoke<string|null>('native_export_svg',{bytes:Array.from(bytes),suggestedName});
 downloadBytes(bytes,suggestedName,'image/svg+xml');return suggestedName;
}
export function downloadBytes(bytes:Uint8Array,name:string,type:string){
 const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type}));
 const link=document.createElement('a');link.href=url;link.download=name;link.click();
 setTimeout(()=>URL.revokeObjectURL(url),15000);
}
export async function saveDocument(bytes:Uint8Array,name:string,path:string|null):Promise<string|null>{
 if(native)return invoke<string|null>('native_save_document',{path,bytes:Array.from(bytes),suggestedName:`${name.replace(/[\\/:*?"<>|]/g,'_')||'Untitled'}.exdesign`});
 downloadBytes(bytes,`${name.replace(/[\\/:*?"<>|]/g,'_')||'Untitled'}.exdesign`,'application/octet-stream');
 return name;
}
export async function exportImage(bytes:Uint8Array,name:string){
 if(native)return invoke<string|null>('native_export_png',{bytes:Array.from(bytes),suggestedName:`${name.replace(/[\\/:*?"<>|]/g,'_')||'Untitled'}.png`});
 downloadBytes(bytes,`${name.replace(/[\\/:*?"<>|]/g,'_')||'Untitled'}.png`,'image/png');return name;
}
let db:Promise<IDBDatabase>|undefined;
function recoveryDb(){
 if(db)return db;
 let pending:Promise<IDBDatabase>;
 pending=new Promise((resolve,reject)=>{
  const request=indexedDB.open('design-ex-recovery',1);let settled=false;
  const fail=(error:unknown)=>{if(!settled){settled=true;reject(error);}};
  request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('documents'))request.result.createObjectStore('documents');};
  request.onblocked=()=>fail(Error('Recovery storage is blocked by another tab'));
  request.onerror=()=>fail(request.error??Error('Recovery storage is unavailable'));
  request.onsuccess=()=>{const result=request.result;if(settled){result.close();return;}settled=true;result.onversionchange=()=>{result.close();if(db===pending)db=undefined;};resolve(result);};
 });
 db=pending;void pending.catch(()=>{if(db===pending)db=undefined;});return pending;
}
async function browserRecovery(mode:'read'|'write'|'delete',bytes?:Uint8Array):Promise<Uint8Array|null>{
 const database=await recoveryDb();
 return new Promise((resolve,reject)=>{
  const transaction=database.transaction('documents',mode==='read'?'readonly':'readwrite');
  const store=transaction.objectStore('documents');
  const req=mode==='read'?store.get('latest'):mode==='write'?store.put(new Uint8Array(bytes!),'latest'):store.delete('latest');
  let result:Uint8Array|null=null;req.onsuccess=()=>{if(mode==='read'&&req.result)result=new Uint8Array(req.result);};
  transaction.oncomplete=()=>resolve(result);transaction.onerror=()=>reject(transaction.error);transaction.onabort=()=>reject(transaction.error??new Error('Recovery aborted'));
 });
}
export async function loadRecovery():Promise<Uint8Array|null>{
 if(native){const bytes=await invoke<number[]|null>('recovery_load');return bytes?new Uint8Array(bytes):null;}
 return browserRecovery('read');
}
export async function writeRecovery(bytes:Uint8Array){
 if(native)await invoke('recovery_save',{bytes:Array.from(bytes)});else await browserRecovery('write',bytes);
}
export async function clearRecovery(){if(native)await invoke('recovery_clear');else await browserRecovery('delete');}
export function readPreference(key:string,fallback:string){try{return localStorage.getItem(`design-ex.${key}`)??fallback;}catch{return fallback;}}
export function writePreference(key:string,value:string){try{localStorage.setItem(`design-ex.${key}`,value);}catch{/* Preferences are optional; document recovery reports separately. */}}
export async function imageDimensions(bytes:Uint8Array,mime:string):Promise<{width:number;height:number}>{
 const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:mime}));
 try{return await new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve({width:image.naturalWidth,height:image.naturalHeight});image.onerror=()=>reject(new Error('Invalid image'));image.src=url;});}
 finally{URL.revokeObjectURL(url);}
}
