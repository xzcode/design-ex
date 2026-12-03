import assert from 'node:assert/strict';
export const webIconSources=['assets/ex-brand/icon.png','apps/desktop/src-tauri/icons/icon.png'];
export function pngSize(bytes){
 const b=Buffer.from(bytes);
 assert(b.length>=33&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&b.readUInt32BE(8)===13&&b.toString('ascii',12,16)==='IHDR','Invalid PNG icon header');
 const width=b.readUInt32BE(16),height=b.readUInt32BE(20);
 assert(width>0&&height>0&&width<=4096&&height<=4096,'Invalid PNG icon size');
 return {width,height};
}
export function webIcon(bytes){
 const {width,height}=pngSize(bytes);
 assert(width===height&&width>=192,'PWA icon must be square and at least 192 pixels');
 return {src:'/app-icon-'+width+'.png',sizes:width+'x'+height,type:'image/png',purpose:'any'};
}
