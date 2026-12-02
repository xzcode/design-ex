import type { ColorSettings } from './color';
/** Serializable EX Design schema v11. Document coordinates are logical CSS pixels. */
import type { ImageEffects, LayerMask, BlendMode } from './image-processing';
export type { BlendMode } from './image-processing';
import type { RasterData } from './raster';
import type { PhotoObject } from './photo';
import type { PrototypeGraph } from './prototype';
import type { ComponentDefinition, ComponentLink, StyleBindings, DesignSystem } from './design-system';
import type { FrameLayout, LayoutItem, FrameConstraints } from './layout';
import type { FillGradient, CharacterStyle, ParagraphFormat, TextRun } from './styles';
export type Matrix = [number, number, number, number, number, number];
export interface Point { x: number; y: number }
export interface Bounds { x: number; y: number; width: number; height: number }
/** A page-owned guide on a document/world axis, independent of the page transform. */
export interface Guide { id: string; axis: 'x' | 'y'; position: number }
export type NodeKind = 'page' | 'frame' | 'group' | 'rectangle' | 'ellipse' | 'path' | 'text' | 'image' | 'raster';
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
  /** Schema 10 container compositing policy; omitted preserves historical behavior. */
  isolation?: 'isolate' | 'auto';
  text?: string;
  fontSize?: number;
  fontFamily?: string;
  /** Solid fill remains the fallback when no gradient is active. */
  fillGradient?: FillGradient;
  characterStyle?: CharacterStyle;
  paragraphFormat?: ParagraphFormat;
  textRuns?: TextRun[];
  /** M4 layout configuration; resolved geometry is stored in the node. */
  layout?: FrameLayout;
  layoutItem?: LayoutItem;
  constraints?: FrameConstraints;
  component?: ComponentDefinition;
  instanceOf?: string;
  componentLink?: ComponentLink;
  bindings?: StyleBindings;
  fillRule?: 'nonzero' | 'evenodd';
  pathData?: string;
  assetId?: string;
  /** Sparse, editable RGBA pixel grid. Legacy rasters retain assetId until converted. */
  raster?: RasterData;
  imageEffects?: ImageEffects;
  mask?: LayerMask;
  photo?: PhotoObject;
  /** Legal only on page nodes. Omitted means no guides; new pages store an empty array. */
  guides?: Guide[];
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
  schemaVersion: 11;
  id: string;
  name: string;
  colorSpace: 'srgb';
  colorSettings?: ColorSettings;
  game?: import("./game").GameSettings;
  pageIds: string[];
  nodes: Record<string, SceneNode>;
  assets: Record<string, AssetDescriptor>;
  designSystem?: DesignSystem;
  prototype?: PrototypeGraph;
}
/** Read-only migration input. M0 has no guide field, even on a page. */
export type LegacyDesignDocument = Omit<DesignDocument, 'schemaVersion' | 'nodes'> & {
  schemaVersion: 1;
  nodes: Record<string, Omit<SceneNode, 'guides'>>;
};
export type AssetStore = Map<string, Uint8Array>;
export interface Viewport { x: number; y: number; zoom: number }
