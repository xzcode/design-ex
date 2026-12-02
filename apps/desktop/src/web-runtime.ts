import {ref} from 'vue';
import {native} from './platform';
/** Separate product build, so desktop/browser preview save contracts stay intact. */
export const webProduct=import.meta.env.MODE==='web'&&!native;
export const networkOnline=ref(typeof navigator!=='undefined'?navigator.onLine:true);
export const offlineCache=ref<'loading'|'ready'|'unavailable'|'failed'>('loading');
export const updateWaiting=ref(false);
export const webInstallAvailable=ref(false);
interface InstallPrompt extends Event {prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>}
let prompt:InstallPrompt|undefined;
let initialized=false;
export function initWebRuntime(){
 if(!webProduct||initialized)return;initialized=true;
 window.addEventListener('online',()=>networkOnline.value=true);window.addEventListener('offline',()=>networkOnline.value=false);
 window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();prompt=event as InstallPrompt;webInstallAvailable.value=true;});
 window.addEventListener('appinstalled',()=>{prompt=undefined;webInstallAvailable.value=false;});
 if(!('serviceWorker' in navigator)||!window.isSecureContext){offlineCache.value='unavailable';return;}
 const syncController=()=>{if(navigator.serviceWorker.controller)offlineCache.value='ready';};
 navigator.serviceWorker.addEventListener('controllerchange',syncController);
 syncController();
 void navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).then(reg=>{
  const monitor=()=>{
   updateWaiting.value=!!reg.waiting&&!!navigator.serviceWorker.controller;
   const installing=reg.installing;
   installing?.addEventListener('statechange',()=>{
    if(installing.state==='redundant'&&!navigator.serviceWorker.controller)offlineCache.value='failed';
    updateWaiting.value=!!reg.waiting&&!!navigator.serviceWorker.controller;
   });
  };
  reg.addEventListener('updatefound',monitor);monitor();
  void navigator.serviceWorker.ready.then(()=>syncController());
 }).catch(()=>{if(!navigator.serviceWorker.controller)offlineCache.value='failed';});
}
export async function installWebApp(){const current=prompt;if(!current)return;prompt=undefined;webInstallAvailable.value=false;await current.prompt();await current.userChoice;}
export async function browserStorageInfo(){
 if(!navigator.storage)return {usage:null,quota:null,persisted:false,supported:false};
 const [estimate,persisted]=await Promise.all([navigator.storage.estimate?.().catch(()=>({usage:undefined,quota:undefined})),navigator.storage.persisted?.().catch(()=>false)]);
 return {usage:estimate?.usage??null,quota:estimate?.quota??null,persisted:!!persisted,supported:typeof navigator.storage.persist==='function'};
}
export async function requestPersistentStorage(){return !!(await navigator.storage?.persist?.());}
