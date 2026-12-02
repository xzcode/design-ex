/** Fixed-height window calculation. Pinned rows retain their real indices
 * so active text edits or native drag sources are not destroyed by scrolling. */
export const LAYER_ROW_HEIGHT=33;
export const LAYER_VIRTUAL_THRESHOLD=200;
export function layerWindow(count:number,scrollTop:number,height:number,pinned:readonly number[]=[],overscan=8):number[]{
 if(!Number.isSafeInteger(count)||count<0||!Number.isFinite(scrollTop)||!Number.isFinite(height))throw Error('Invalid layer list viewport');
 if(count<=LAYER_VIRTUAL_THRESHOLD)return Array.from({length:count},(_,i)=>i);
 const visible=Math.max(1,Math.ceil(Math.max(0,height)/LAYER_ROW_HEIGHT));
 const first=Math.min(count-1,Math.max(0,Math.floor(scrollTop/LAYER_ROW_HEIGHT))),start=Math.max(0,first-overscan),end=Math.min(count,first+visible+overscan+1);
 const indices=new Set<number>();for(let i=start;i<end;i++)indices.add(i);
 for(const i of pinned)if(Number.isSafeInteger(i)&&i>=0&&i<count)indices.add(i);
 return [...indices].sort((a,b)=>a-b);
}
export function layerReveal(index:number,scrollTop:number,height:number):number{
 if(index<0)return scrollTop;const top=index*LAYER_ROW_HEIGHT,bottom=top+LAYER_ROW_HEIGHT;
 return top<scrollTop?top:bottom>scrollTop+height?Math.max(0,bottom-height):scrollTop;
}
