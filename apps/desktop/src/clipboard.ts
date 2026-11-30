import { decodeDocument, encodeDocument, FILE_LIMITS } from '@design-ex/file-format';
import type { AssetStore, DesignDocument } from '@design-ex/document-model';

/** A text envelope keeps native and browser clipboards interoperable. The
 * payload is the same bounded, checksummed archive used for document files. */
export const CLIPBOARD_PREFIX = 'DESIGN_EX_CLIPBOARD_V1\n';

export async function encodeSelectionClipboard(document:DesignDocument, assets:AssetStore):Promise<string> {
 const bytes=await encodeDocument(document,assets),chunks:string[]=[];
 for(let i=0;i<bytes.length;i+=0x8000)chunks.push(String.fromCharCode(...bytes.subarray(i,i+0x8000)));
 return CLIPBOARD_PREFIX+btoa(chunks.join(''));
}

export async function decodeSelectionClipboard(text:string) {
 if(!text.startsWith(CLIPBOARD_PREFIX))throw new Error('Unsupported Design EX clipboard content');
 const payload=text.slice(CLIPBOARD_PREFIX.length);
 if(payload.length>Math.ceil(FILE_LIMITS.archiveBytes/3)*4)throw new Error('Clipboard exceeds archive memory budget');
 if(!payload.length||payload.length%4!==0)throw new Error('Invalid clipboard encoding');
 // atob validates the alphabet. Reject whitespace as well, before allocating a
 // decoded archive, so an oversized textual envelope cannot bypass its budget.
 if(/\s/.test(payload))throw new Error('Invalid clipboard encoding');
 let binary:string;
 try{binary=atob(payload);}catch{throw new Error('Invalid clipboard encoding');}
 if(binary.length>FILE_LIMITS.archiveBytes)throw new Error('Clipboard exceeds archive memory budget');
 const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
 return decodeDocument(bytes);
}
