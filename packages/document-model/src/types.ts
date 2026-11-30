/** Serializable Design EX schema v1. Document coordinates are logical CSS pixels. */
export type Matrix = [number, number, number, number, number, number];
export interface Point { x: number; y: number }
export interface Bounds { x: number; y: number; width: number; height: number }
export type NodeKind = 'page' | 'frame' | 'group' | 'rectangle' | 'ellipse' | 'path' | 'text' | 'image' | 'raster';
export type BlendMode = 'normal' | 'multiply' | 'screen';
export interface SceneNode {
  id: string;
  type: NodeKind;
  name: string;
  parentId: string | null;
  children: string[];
  transform: Matrix;
  width: number;
  height: number;
  visible: boolean;
  locked: boolean;
  opacity: number;
  blendMode: BlendMode;
  fill: string;
  stroke: string;
  strokeWidth: number;
  cornerRadius?: number;
  clip?: boolean;
  text?: string;
  fontSize?: number;
  fontFamily?: string;
  pathData?: string;
  assetId?: string;
}
export interface AssetDescriptor {
  id: string;
  name: string;
  mime: 'image/png' | 'image/jpeg';
  width: number;
  height: number;
  byteLength: number;
  sha256: string;
}
export interface DesignDocument {
  schemaVersion: 1;
  id: string;
  name: string;
  colorSpace: 'srgb';
  pageIds: string[];
  nodes: Record<string, SceneNode>;
  assets: Record<string, AssetDescriptor>;
}
export type AssetStore = Map<string, Uint8Array>;
export interface Viewport { x: number; y: number; zoom: number }
