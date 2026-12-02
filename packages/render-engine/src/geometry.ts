import type { Bounds, DesignDocument, Matrix, Point, SceneNode } from '@design-ex/document-model';

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
export function multiply(a: Matrix, b: Matrix): Matrix {
  return [a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
}
export function transformPoint(m: Matrix, p: Point): Point {
  return { x:m[0]*p.x+m[2]*p.y+m[4], y:m[1]*p.x+m[3]*p.y+m[5] };
}
export function transformedBounds(node: SceneNode, world: Matrix): Bounds {
  const pad = node.strokeWidth > 0 && node.stroke !== 'transparent' ? node.strokeWidth/2 : 0;
  // Four exact affine corners without temporary point/array allocations.
  const left=-pad,top=-pad,right=node.width+pad,bottom=node.height+pad;
  const [a,b,c,d,e,f]=world;
  const x0=a*left+c*top+e,x1=a*right+c*top+e,x2=a*left+c*bottom+e,x3=a*right+c*bottom+e;
  const y0=b*left+d*top+f,y1=b*right+d*top+f,y2=b*left+d*bottom+f,y3=b*right+d*bottom+f;
  const x=Math.min(x0,x1,x2,x3),y=Math.min(y0,y1,y2,y3);
  return {x,y,width:Math.max(x0,x1,x2,x3)-x,height:Math.max(y0,y1,y2,y3)-y};
}
export function unionBounds(a: Bounds | null, b: Bounds): Bounds {
  if (!a) return {...b};
  const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y);
  return {x,y,width:Math.max(a.x+a.width,b.x+b.width)-x,height:Math.max(a.y+a.height,b.y+b.height)-y};
}
export function intersects(a: Bounds, b: Bounds): boolean {
  return a.x <= b.x+b.width && a.x+a.width >= b.x && a.y <= b.y+b.height && a.y+a.height >= b.y;
}
export function intersectBounds(a: Bounds,b: Bounds): Bounds | null {
  const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y);
  const r=Math.min(a.x+a.width,b.x+b.width),d=Math.min(a.y+a.height,b.y+b.height);
  return r < x || d < y ? null : {x,y,width:r-x,height:d-y};
}
/** Used by both preview culling and export. Rotated clipping AABBs are conservative. */
export function exportBounds(doc: DesignDocument, pageId: string, selected?: Set<string>): Bounds {
  let result: Bounds | null=null;
  function visit(id: string, parent: Matrix, inheritedSelection: boolean, clip: Bounds | null): void {
    const node=doc.nodes[id];
    if (!node?.visible || node.opacity===0) return;
    const world=multiply(parent,node.transform);
    const included=!selected || inheritedSelection || selected.has(id);
    const bounds=transformedBounds(node,world);
    if (included && node.type!=='page' && node.type!=='group') {
      const b=clip ? intersectBounds(bounds,clip) : bounds;
      if (b) result=unionBounds(result,b);
    }
    let nextClip=clip;
    if (node.type==='frame' && node.clip) nextClip=clip ? intersectBounds(bounds,clip) : bounds;
    if (node.type==='frame' && node.clip && !nextClip) return;
    for (const child of node.children) visit(child,world,included,nextClip);
  }
  visit(pageId,IDENTITY,false,null);
  const b:Bounds=result ?? {x:0,y:0,width:1,height:1};
  const x=Math.floor(b.x),y=Math.floor(b.y);
  return {x,y,width:Math.max(1,Math.ceil(b.x+b.width)-x),height:Math.max(1,Math.ceil(b.y+b.height)-y)};
}
/** CanvasKit accepts row-major 3x3 matrices, the document stores CSS/SVG affine order. */
export function skiaMatrix(m: Matrix): number[] {
  return [m[0],m[2],m[4],m[1],m[3],m[5],0,0,1];
}
export function selectionAncestors(doc: DesignDocument, ids: Set<string>): Set<string> {
  const allowed=new Set(ids);
  for (const id of ids) {
    let parent=doc.nodes[id]?.parentId;
    while (parent && !allowed.has(parent)) { allowed.add(parent);parent=doc.nodes[parent]?.parentId; }
  }
  return allowed;
}
