/** Focus scope for the editor's actual visible modal, including nested review
 * and unsaved-work dialogs. No synthetic keyboard events or modal stacking. */
function visible(el:HTMLElement){return el.isConnected&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden'&&!el.closest('[inert]');}
function candidates(root:HTMLElement){
 return Array.from(root.querySelectorAll<HTMLElement>('button,input,select,textarea,a[href],[tabindex],[contenteditable=true]')).filter(el=>!el.matches(':disabled')&&el.tabIndex>=0&&visible(el));
}
export function installModalFocus(){
 let current:HTMLElement|undefined;const openers=new Map<HTMLElement,HTMLElement>();
 function top(){
  const modals=Array.from(document.querySelectorAll<HTMLElement>('.modal-backdrop > .modal')).filter(visible);
  return modals.at(-1);
 }
 function refresh(){
  const next=top();if(next===current)return;
  const previous=current,active=document.activeElement;
  if(previous&&!visible(previous)){
   const restore=openers.get(previous);openers.delete(previous);
   if(!next&&restore&&visible(restore))restore.focus({preventScroll:true});
  }
  current=next;
  if(!next)return;
  if(!openers.has(next)&&active instanceof HTMLElement&&!next.contains(active))openers.set(next,active);
  if(!next.hasAttribute('role'))next.setAttribute('role','dialog');
  next.setAttribute('aria-modal','true');
  if(!next.hasAttribute('aria-label')&&!next.hasAttribute('aria-labelledby')){
   const title=next.querySelector('h2,h3')?.textContent?.trim();
   if(title)next.setAttribute('aria-label',title);
  }
  next.tabIndex=-1;
  if(!next.contains(document.activeElement))next.focus({preventScroll:true});
 }
 function key(event:KeyboardEvent){
  if(event.key!=='Tab'||event.defaultPrevented)return;
  refresh();if(!current)return;
  const items=candidates(current),active=document.activeElement,first=items[0],last=items.at(-1);
  if(!first){event.preventDefault();current.focus({preventScroll:true});return;}
  if(!items.includes(active as HTMLElement)||(event.shiftKey?active===first:active===last)){
   event.preventDefault();(event.shiftKey?last!:first).focus({preventScroll:true});
  }
 }
 document.addEventListener('keydown',key,true);
 return {refresh,dispose(){document.removeEventListener('keydown',key,true);openers.clear();current=undefined;}};
}
