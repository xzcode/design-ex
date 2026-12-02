import type { DesignDocument, SceneNode } from './types';
import { validateDocument, effectiveState, hasDesignSystem } from './index';
export const COLLAB_LIMITS=Object.freeze({archiveBytes:32*1024*1024,expandedBytes:96*1024*1024,jsonBytes:12*1024*1024,nodes:10000,rooms:16,members:32,revisions:128,totalBytes:1024*1024*1024});
export type CollaborationRole='owner'|'editor'|'viewer';
export interface SharedMember {id:string;name:string;role:CollaborationRole;revoked:boolean}
export interface SharedRevision {revision:number;parent:number|null;actorId:string;actorName:string;createdAt:string;sha256:string;bytes:number;operationId:string;summary:ChangeSummary}
export interface SharedRoom {id:string;name:string;documentId:string;head:number;member:SharedMember;history:SharedRevision[]}
export interface ChangeSummary {created:number;updated:number;deleted:number;assetsChanged:number;metadataChanged:string[];nodeIds:string[];truncated:boolean}
export interface SharedConflict {path:string;reason:'concurrent-change'|'structural-change'|'invalid-merge'}
export type MergeResult={ok:true;document:DesignDocument;summary:ChangeSummary}|{ok:false;conflicts:SharedConflict[]};
/** Stable structural comparison, not JSON object insertion order. */
export function collaborationEqual(a:unknown,b:unknown):boolean{
 if(a===b)return true;
 if(a===null||b===null||typeof a!=='object'||typeof b!=='object')return false;
 if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>collaborationEqual(v,b[i]));
 const x=a as Record<string,unknown>,y=b as Record<string,unknown>,keys=Object.keys(x).filter(k=>x[k]!==undefined),other=Object.keys(y).filter(k=>y[k]!==undefined);
 return keys.length===other.length&&keys.every(k=>Object.hasOwn(y,k)&&collaborationEqual(x[k],y[k]));
}
const allKeys=(...maps:Record<string,unknown>[])=>[...new Set(maps.flatMap(m=>Object.keys(m)))].sort();
const metadata=['name','pageIds','designSystem','prototype','colorSettings','game'] as const;
export function summarizeCollaboration(base:DesignDocument|null,next:DesignDocument):ChangeSummary{
 const before=base?.nodes??{},after=next.nodes,ids=allKeys(before,after),changed=ids.filter(id=>!collaborationEqual(before[id],after[id]));
 return {created:changed.filter(id=>!Object.hasOwn(before,id)).length,updated:changed.filter(id=>Object.hasOwn(before,id)&&Object.hasOwn(after,id)).length,deleted:changed.filter(id=>!Object.hasOwn(after,id)).length,assetsChanged:allKeys(base?.assets??{},next.assets).filter(id=>!collaborationEqual(base?.assets[id],next.assets[id])).length,metadataChanged:metadata.filter(k=>!collaborationEqual(base?.[k],next[k])),nodeIds:changed.slice(0,128),truncated:changed.length>128};
}
function validateShared(doc:DesignDocument){
 validateDocument(doc);if(Object.keys(doc.nodes).length>COLLAB_LIMITS.nodes)throw Error('Shared document exceeds 10,000 nodes');
}
export function validateSharedDocument(doc:DesignDocument){validateShared(doc);}
/** Three-way merge is intentionally conservative. Whole node records are
 * atomic. Only independent edits to ordinary leaf nodes (no automatic
 * layout, component propagation, or simultaneous structure/asset changes)
 * are auto-merged. Identical changes and one-sided changes fast-forward.
 * This prevents apparently valid but semantically inconsistent graphs. */
export function mergeCollaboration(base:DesignDocument,local:DesignDocument,remote:DesignDocument):MergeResult{
 validateShared(base);validateShared(local);validateShared(remote);
 const fail=(path:string,reason:SharedConflict['reason']):MergeResult=>({ok:false,conflicts:[{path,reason}]});
 if(base.id!==local.id||base.id!==remote.id)return fail('document.id','structural-change');
 const success=(document:DesignDocument):MergeResult=>({ok:true,document:structuredClone(document),summary:summarizeCollaboration(remote,document)});
 if(collaborationEqual(local,remote)||collaborationEqual(base,local))return success(remote);
 if(collaborationEqual(base,remote))return success(local);
 const conflicts:SharedConflict[]=[];
 const conflict=(path:string,reason:SharedConflict['reason'])=>{if(conflicts.length<128)conflicts.push({path,reason});};
 // Shared layout and component graphs may make distinct node edits dependent.
 if([base,local,remote].some(d=>hasDesignSystem(d)||Object.values(d.nodes).some(n=>n.layout||n.layoutItem||n.constraints)))return fail('document.layout/designSystem','structural-change');
 const b=base.nodes,l=local.nodes,r=remote.nodes;
 const structural=(n:SceneNode|undefined,other:SceneNode|undefined)=>!n||!other||n.type!==other.type||n.parentId!==other.parentId||!collaborationEqual(n.children,other.children);
 for(const k of ['pageIds','assets','prototype','game','colorSettings','designSystem'] as const)
  if(!collaborationEqual(base[k],local[k])||!collaborationEqual(base[k],remote[k]))conflict('document.'+k,'structural-change');
 const next=structuredClone(remote);
 for(const id of allKeys(b,l,r)){
  const x=b[id],y=l[id],z=r[id],lc=!collaborationEqual(x,y),rc=!collaborationEqual(x,z);
  if(!lc&&!rc)continue;
  if(structural(x,y)||structural(x,z)||x.children.length||x.type==='page'||x.type==='frame'||x.type==='group'||x.raster||x.assetId||!effectiveState(base,id).visible||effectiveState(base,id).locked){conflict('nodes.'+id,'structural-change');continue;}
  if(lc&&rc&&!collaborationEqual(y,z)){conflict('nodes.'+id,'concurrent-change');continue;}
  if(lc&&!rc)next.nodes[id]=structuredClone(y);
 }
 const localName=base.name!==local.name,remoteName=base.name!==remote.name;
 if(localName&&remoteName&&local.name!==remote.name)conflict('document.name','concurrent-change');
 else if(localName)next.name=local.name;
 if(conflicts.length)return {ok:false,conflicts};
 try{validateShared(next);return success(next);}catch{return fail('document','invalid-merge');}
}
