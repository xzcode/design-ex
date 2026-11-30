import type { BlendMode, PixelTile } from '@design-ex/document-model';

/** Format adapters exchange pixels, never live editor state. Arrays are bottom to top. */
export interface ExchangeLayer {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
  opacity: number;
  blendMode: BlendMode;
  children?: ExchangeLayer[];
  isolation?: 'isolate' | 'auto';
  pixels?: PixelTile;
  png?: Uint8Array;
}
export interface ExchangeImage {
  name: string;
  width: number;
  height: number;
  layers: ExchangeLayer[];
  composite?: PixelTile;
  compositePng?: Uint8Array;
  thumbnailPng?: Uint8Array;
  /** Original profile bytes. Importers explicitly decide whether to convert or assume sRGB. */
  iccProfile?: Uint8Array;
}
export interface ExchangeWarning {
  code: string;
  message: string;
  layer?: string;
}
export interface ExchangeResult<T> { value: T; warnings: ExchangeWarning[] }
export const INTERCHANGE_LIMITS = Object.freeze({
  fileBytes: 256 * 1024 * 1024,
  expandedBytes: 512 * 1024 * 1024,
  pixelCount: 64 * 1024 * 1024,
  dimension: 16384,
  layers: 512,
  depth: 64,
  xmlBytes: 2 * 1024 * 1024,
  profileBytes: 4 * 1024 * 1024,
});
export function checkExchangeSize(width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0 ||
      width > INTERCHANGE_LIMITS.dimension || height > INTERCHANGE_LIMITS.dimension ||
      width * height > INTERCHANGE_LIMITS.pixelCount) throw Error('Interchange image exceeds the 64 megapixel / 16,384 px limit');
}
