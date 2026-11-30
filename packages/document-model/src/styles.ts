import type { Point } from './types';
export const FONT_FAMILIES=['Noto Sans','Noto Sans CJK SC','Noto Sans Arabic'] as const;
export type GradientKind='linear'|'radial';
export interface GradientStop { offset:number;color:string }
export interface FillGradient { kind:GradientKind;start:Point;end:Point;stops:GradientStop[] }
export interface CharacterStyle { fontFamily?:string;fontSize?:number;color?:string;underline?:boolean;strike?:boolean }
export interface TextRun {start:number;end:number;style:CharacterStyle}
export interface ParagraphFormat {
 align?:'left'|'center'|'right'|'justify';direction?:'auto'|'ltr'|'rtl';
 lineHeight?:number;letterSpacing?:number;wordSpacing?:number;
}
export const characterKeys=['fontFamily','fontSize','color','underline','strike'] as const;
const record=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const finite=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
export const validColor=(x:unknown)=>typeof x==='string'&&(x==='transparent'||/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(x));
export function validateGradient(value:unknown):asserts value is FillGradient{
 if(!record(value)||!Object.keys(value).every(k=>['kind','start','end','stops'].includes(k))||!['linear','radial'].includes(String(value.kind)))throw Error('Invalid gradient');
 const point=(p:unknown):p is Point=>record(p)&&Object.keys(p).every(k=>k==='x'||k==='y')&&finite(p.x,-10,10)&&finite(p.y,-10,10);
 if(!point(value.start)||!point(value.end)||Math.hypot(value.end.x-value.start.x,value.end.y-value.start.y)<1e-6)throw Error('Invalid gradient handles');
 if(!Array.isArray(value.stops)||value.stops.length<2||value.stops.length>32)throw Error('Gradient requires 2–32 stops');
 let prev=-1;for(const s of value.stops){if(!record(s)||!Object.keys(s).every(k=>k==='offset'||k==='color')||!finite(s.offset,0,1)||s.offset<prev||!validColor(s.color))throw Error('Invalid gradient stop');prev=s.offset;}
}
export function defaultGradient(fill:string,kind:GradientKind='linear'):FillGradient{
 return {kind,start:kind==='linear'?{x:0,y:.5}:{x:.5,y:.5},end:kind==='linear'?{x:1,y:.5}:{x:1,y:.5},stops:[{offset:0,color:fill==='transparent'?'#6485e8':fill},{offset:1,color:'#ffffff'}]};
}
export function validateCharacterStyle(s:unknown):asserts s is CharacterStyle{
 if(!record(s)||!Object.keys(s).every(k=>(characterKeys as readonly string[]).includes(k))||
 (s.fontFamily!==undefined&&(typeof s.fontFamily!=='string'||s.fontFamily.length>256||!s.fontFamily.trim()))||
 (s.fontSize!==undefined&&!finite(s.fontSize,.1,10000))||(s.color!==undefined&&!validColor(s.color))||
 (s.underline!==undefined&&typeof s.underline!=='boolean')||(s.strike!==undefined&&typeof s.strike!=='boolean'))throw Error('Invalid character style');
}
export function validateParagraphFormat(p:unknown):asserts p is ParagraphFormat{
 if(!record(p)||!Object.keys(p).every(k=>['align','direction','lineHeight','letterSpacing','wordSpacing'].includes(k))||
 (p.align!==undefined&&!['left','center','right','justify'].includes(String(p.align)))||
 (p.direction!==undefined&&!['auto','ltr','rtl'].includes(String(p.direction)))||
 (p.lineHeight!==undefined&&!finite(p.lineHeight,.5,5))||
 (p.letterSpacing!==undefined&&!finite(p.letterSpacing,-100,1000))||
 (p.wordSpacing!==undefined&&!finite(p.wordSpacing,-100,1000)))throw Error('Invalid paragraph format');
}
export const isBoundary=(text:string,i:number)=>i===0||i===text.length||!(text.charCodeAt(i)>=0xDC00&&text.charCodeAt(i)<=0xDFFF&&text.charCodeAt(i-1)>=0xD800&&text.charCodeAt(i-1)<=0xDBFF);
export function validateTextRuns(text:string,runs:unknown):asserts runs is TextRun[]{
 if(!Array.isArray(runs)||runs.length>10000)throw Error('Invalid text runs');let end=0;
 for(const r of runs){if(!record(r)||!Object.keys(r).every(k=>['start','end','style'].includes(k))||!Number.isInteger(r.start)||!Number.isInteger(r.end)||!finite(r.start,end,text.length)||!finite(r.end,r.start+1,text.length)||!isBoundary(text,r.start)||!isBoundary(text,r.end))throw Error('Invalid text range');validateCharacterStyle(r.style);end=r.end;}
}
export function styledSegments(text:string,runs:TextRun[]=[]):{text:string;style:CharacterStyle;start:number;end:number}[]{
 const out:{text:string;style:CharacterStyle;start:number;end:number}[]=[];let cursor=0;
 function add(start:number,end:number,style:CharacterStyle){if(end>start)out.push({text:text.slice(start,end),style,start,end});}
 for(const r of runs){add(cursor,r.start,{});add(r.start,r.end,r.style);cursor=r.end;}add(cursor,text.length,{});return out;
}
function mergeRuns(runs:TextRun[]):TextRun[]{
 const out:TextRun[]=[];for(const r of runs){if(r.end<=r.start||!Object.keys(r.style).length)continue;const last=out.at(-1);
 if(last&&last.end===r.start&&JSON.stringify(last.style)===JSON.stringify(r.style))last.end=r.end;else out.push({start:r.start,end:r.end,style:{...r.style}});}return out;
}
export function applyCharacterStyle(text:string,runs:TextRun[],start:number,end:number,patch:CharacterStyle):TextRun[]{
 validateTextRuns(text,runs);validateCharacterStyle(patch);
 if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>text.length||end<=start||!isBoundary(text,start)||!isBoundary(text,end))throw Error('Select a valid text range');
 const out:TextRun[]=[];for(const segment of styledSegments(text,runs)){
  const a=segment.start,b=segment.end;if(b<=start||a>=end){out.push({start:a,end:b,style:segment.style});continue;}
  if(a<start)out.push({start:a,end:start,style:segment.style});
  out.push({start:Math.max(a,start),end:Math.min(b,end),style:{...segment.style,...patch}});
  if(b>end)out.push({start:end,end:b,style:segment.style});
 }
 const merged=mergeRuns(out);validateTextRuns(text,merged);return merged;
}
/** Single contiguous replacement inferred from common prefix/suffix. Retain
 * unaffected ranges; inserted text inherits the style immediately before it. */
export function rebaseTextRuns(before:string,after:string,runs:TextRun[]):TextRun[]{
 if(before===after)return runs.map(r=>({...r,style:{...r.style}}));if(!runs.length||!after.length)return [];
 let start=0;while(start<before.length&&start<after.length&&before[start]===after[start])start++;
 while(start>0&&(!isBoundary(before,start)||!isBoundary(after,start)))start--;
 let a=before.length,b=after.length;while(a>start&&b>start&&before[a-1]===after[b-1]){a--;b--;}
 while(a<before.length&&b<after.length&&(!isBoundary(before,a)||!isBoundary(after,b))){a++;b++;}
 const delta=b-a,out:TextRun[]=[];let inherited:CharacterStyle={};
 for(const r of runs){if(r.start<start&&r.end>=start)inherited=r.style;else if(start===0&&r.start===0)inherited=r.style;
  if(r.start<start)out.push({start:r.start,end:Math.min(r.end,start),style:r.style});}
 if(b>start)out.push({start,end:b,style:inherited});
 for(const r of runs)if(r.end>a)out.push({start:Math.max(r.start,a)+delta,end:r.end+delta,style:r.style});
 const result=mergeRuns(out);validateTextRuns(after,result);return result;
}
