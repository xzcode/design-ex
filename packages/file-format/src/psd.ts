import { Unzlib } from 'fflate';
import { blendModes, type BlendMode, type PixelTile } from '@design-ex/document-model';
import { checkExchangeSize, INTERCHANGE_LIMITS, type ExchangeImage, type ExchangeLayer, type ExchangeResult, type ExchangeWarning } from './interchange-types';

/** Bounded PSD v1, 8-bit RGB exchange. No descriptor execution, fonts, links or canvas. */
const blendKeys: Record<BlendMode, string> = {
  normal: 'norm', multiply: 'mul ', screen: 'scrn', overlay: 'over', darken: 'dark', lighten: 'lite',
  'color-dodge': 'div ', 'color-burn': 'idiv', 'hard-light': 'hLit', 'soft-light': 'sLit',
  difference: 'diff', exclusion: 'smud', hue: 'hue ', saturation: 'sat ', color: 'colr', luminosity: 'lum ',
};
const modes = new Map(Object.entries(blendKeys).map(([name, key]) => [key, name as BlendMode]));
const ascii = (bytes: Uint8Array) => String.fromCharCode(...bytes);
const fail = (message: string): never => { throw Error(`PSD: ${message}`); };
function check(value: unknown, message: string): asserts value { if (!value) fail(message); }
function coordinate(value: number) { check(Number.isInteger(value) && Math.abs(value) <= 1_000_000, 'invalid layer position'); return value; }

class Reader {
  at = 0;
  readonly view: DataView;
  constructor(readonly bytes: Uint8Array) { this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); }
  get left() { return this.bytes.length - this.at; }
  need(n: number) { check(Number.isSafeInteger(n) && n >= 0 && n <= this.left, 'truncated or invalid section length'); }
  u8() { this.need(1); return this.bytes[this.at++]; }
  u16() { this.need(2); const n = this.view.getUint16(this.at); this.at += 2; return n; }
  i16() { this.need(2); const n = this.view.getInt16(this.at); this.at += 2; return n; }
  u32() { this.need(4); const n = this.view.getUint32(this.at); this.at += 4; return n; }
  i32() { this.need(4); const n = this.view.getInt32(this.at); this.at += 4; return n; }
  f64() { this.need(8); const n = this.view.getFloat64(this.at); this.at += 8; return n; }
  take(n: number) { this.need(n); const part = this.bytes.subarray(this.at, this.at + n); this.at += n; return part; }
  skip(n: number) { this.take(n); }
  text(n: number) { return ascii(this.take(n)); }
  section() { return new Reader(this.take(this.u32())); }
}
interface Channel { id: number; length: number; bytes?: Uint8Array }
interface Mask { x: number; y: number; width: number; height: number; defaultColor: number; flags: number; density: number }
interface RecordLayer {
  layer: ExchangeLayer;
  channels: Channel[];
  divider: number;
  blend: string;
  mask?: Mask;
  rasterized: boolean;
}
const safeTags = new Set(['lyid', 'lspf', 'lclr', 'lyvr', 'lnsr', 'fxrp', 'shmd', 'sn2P', 'clbl', 'infx', 'lmgm', 'vmgm', 'LrAD', 'GenI', 'CAI ']);
const cachedTags = new Set(['TySh', 'tySh', 'SoLd', 'SoLE', 'PlLd', 'plLd', 'PlcL']);
const appearanceTags = new Set(['SoCo', 'GdFl', 'PtFl', 'lrFX', 'lfx2', 'lmfx', 'vmsk', 'vsms', 'vstk', 'vscg', 'levl', 'curv', 'brit', 'blnc', 'hue ', 'hue2', 'selc', 'thrs', 'nvrt', 'post', 'mixr', 'grdm', 'phfl', 'expA', 'vibA', 'clrL', 'blwh', 'artb', 'artd', 'artp']);

/** Validate declared channel lengths and section bounds before any pixel allocation. */
export function readPsd(bytes: Uint8Array, name = 'Imported PSD'): ExchangeResult<ExchangeImage> {
  check(bytes.byteLength > 0 && bytes.byteLength <= INTERCHANGE_LIMITS.fileBytes, 'file exceeds the 256 MiB import limit');
  const r = new Reader(bytes), warnings: ExchangeWarning[] = [];
  const report = (code: string, message: string, layer?: string) => {
    if (!warnings.some(w => w.code === code && w.layer === layer)) warnings.push({ code, message, ...(layer ? { layer } : {}) });
  };
  check(r.text(4) === '8BPS', 'not a Photoshop document');
  check(r.u16() === 1, 'PSB is not supported; save an 8-bit RGB PSD');
  check(r.take(6).every(v => v === 0), 'invalid reserved header bytes');
  const channels = r.u16(), height = r.u32(), width = r.u32(), depth = r.u16(), colorMode = r.u16();
  check(channels >= 3 && channels <= 56, 'invalid RGB channel count');
  checkExchangeSize(width, height);
  check(depth === 8 && colorMode === 3, 'only 8-bit RGB PSD is supported; convert the source color mode and bit depth first');
  r.section(); // RGB has no color-mode table; bounded, retained by neither editor nor writer.
  const resources = r.section();
  let iccProfile: Uint8Array | undefined, mergedAvailable = true;
  let resourceCount = 0;
  while (resources.left) {
    check(++resourceCount <= 4096, 'too many image resources');
    check(resources.text(4) === '8BIM', 'invalid image resource signature');
    const id = resources.u16(), nameLength = resources.u8();
    resources.skip(nameLength + ((nameLength + 1) % 2));
    const size = resources.u32(), data = resources.take(size); if (size % 2) resources.skip(1);
    if (id === 1039) {
      check(!iccProfile && size >= 128 && size <= INTERCHANGE_LIMITS.profileBytes, 'invalid or duplicate ICC profile resource');
      iccProfile = data.slice();
    }
    // Version info records whether a real merged preview was saved.
    if (id === 1057 && data.length >= 5) mergedAvailable = data[4] !== 0;
    if (id === 1041 && data[0]) report('psd-untagged', 'The source marks its colors as untagged.');
  }
  const layerSection = r.section(), records: RecordLayer[] = [];
  let globalAlpha = false, fallback = false, totalPixels = 0, maskPixels = 0;
  const appearance = (message: string, layer?: string) => { fallback = true; report('psd-composite-required', message, layer); };
  if (layerSection.left) {
    const info = layerSection.section();
    if (info.left) {
      const count = info.i16(); globalAlpha = count < 0;
      check(Math.abs(count) <= INTERCHANGE_LIMITS.layers * 2, 'too many layer records');
      for (let i = 0; i < Math.abs(count); i++) {
        const top = coordinate(info.i32()), left = coordinate(info.i32()), bottom = coordinate(info.i32()), right = coordinate(info.i32());
        const w = right - left, h = bottom - top;
        check(w >= 0 && h >= 0 && w <= INTERCHANGE_LIMITS.dimension && h <= INTERCHANGE_LIMITS.dimension && w * h <= INTERCHANGE_LIMITS.pixelCount, 'layer exceeds pixel dimensions');
        totalPixels += w * h;
        check(totalPixels * 5 <= INTERCHANGE_LIMITS.expandedBytes, 'decoded layers exceed the 512 MiB memory limit');
        const n = info.u16(), channelRecords: Channel[] = [];
        check(n <= 56, 'too many layer channels');
        const ids = new Set<number>();
        for (let j = 0; j < n; j++) {
          const id = info.i16(), length = info.u32();
          check(id >= -3 && id <= 55 && !ids.has(id) && length >= 2, 'invalid or duplicate layer channel');
          ids.add(id); channelRecords.push({ id, length });
        }
        check(info.text(4) === '8BIM', 'invalid layer blend signature');
        const blend = info.text(4), opacity = info.u8() / 255, clipping = info.u8(), flags = info.u8(); info.skip(1);
        const extra = info.section();
        const layer: ExchangeLayer = { name: `Layer ${i + 1}`, x: left, y: top, width: w, height: h, visible: !(flags & 2), opacity, blendMode: modes.get(blend) ?? 'normal' };
        const record: RecordLayer = { layer, channels: channelRecords, divider: 0, blend, rasterized: false };
        const mask = extra.section();
        if (mask.left) {
          check(mask.left >= 18, 'truncated layer mask');
          const mt = coordinate(mask.i32()), ml = coordinate(mask.i32()), mb = coordinate(mask.i32()), mr = coordinate(mask.i32()), defaultColor = mask.u8(), maskFlags = mask.u8();
          check((defaultColor === 0 || defaultColor === 255) && mr >= ml && mb >= mt, 'invalid layer mask');
          check(mr - ml <= INTERCHANGE_LIMITS.dimension && mb - mt <= INTERCHANGE_LIMITS.dimension && (mr - ml) * (mb - mt) <= INTERCHANGE_LIMITS.pixelCount, 'mask exceeds pixel dimensions');
          let density = 1;
          if (maskFlags & 16) {
            const params = mask.u8(); check(!(params & ~15), 'invalid mask parameters');
            if (params & 1) density = mask.u8() / 255;
            if (params & 2) { const feather = mask.f64(); check(Number.isFinite(feather) && feather >= 0, 'invalid mask feather'); if (feather) appearance('Feathered Photoshop masks use the saved merged image.'); }
            if (params & 4) mask.skip(1);
            if (params & 8) mask.skip(8);
          }
          record.mask = { x: ml + ((maskFlags & 1) ? left : 0), y: mt + ((maskFlags & 1) ? top : 0), width: mr - ml, height: mb - mt, defaultColor, flags: maskFlags, density };
          maskPixels += (mr - ml) * (mb - mt);
          check((totalPixels * 5 + maskPixels) <= INTERCHANGE_LIMITS.expandedBytes, 'decoded masks exceed memory limit');
        }
        const ranges = extra.section();
        // The normal Blend If record repeats [0,0,255,255] for source/destination.
        check(ranges.left <= 56 * 8 + 8, 'oversized blend ranges');
        if (ranges.left && ranges.bytes.some((v, j) => v !== (j % 4 < 2 ? 0 : 255))) appearance('Photoshop Blend If ranges use the saved merged image.');
        const nameSize = extra.u8();
        // Pascal name is legacy single-byte text; Unicode `luni` takes precedence.
        layer.name = new TextDecoder('macintosh').decode(extra.take(nameSize)).replace(/\0/g, '').slice(0, 1024) || layer.name;
        extra.skip((4 - ((nameSize + 1) % 4)) % 4);
        let blocks = 0;
        while (extra.left) {
          // Adobe writers can leave up to three zero padding bytes between tags.
          let padding = 0; while (extra.left && extra.bytes[extra.at] === 0 && padding < 3) { extra.skip(1); padding++; }
          if (!extra.left) break;
          check(++blocks <= 512, 'too many additional layer blocks');
          check(extra.text(4) === '8BIM', 'unsupported additional layer signature');
          const key = extra.text(4), block = extra.section();
          if (block.bytes.length % 2) extra.skip(1);
          if (key === 'luni') {
            const units = block.u32(); check(units <= 1024 && units * 2 <= block.left, 'layer name exceeds length limit');
            let value = ''; for (let k = 0; k < units; k++) value += String.fromCharCode(block.u16());
            layer.name = value.replace(/\0/g, '') || layer.name;
          } else if (key === 'lsct' || key === 'lsdk') {
            check(record.divider === 0, 'duplicate section divider'); record.divider = block.u32();
            check(record.divider <= 3, 'invalid group divider');
            if (block.left >= 8) { check(block.text(4) === '8BIM', 'invalid group blend signature'); record.blend = block.text(4); }
          } else if (cachedTags.has(key)) {
            record.rasterized = true;
          } else if (key === 'iOpa') {
            if (block.u8() !== 255) appearance('Photoshop fill opacity uses the saved merged image.', layer.name);
          } else if (key === 'tsly') {
            if (block.u8() !== 1) appearance('Photoshop transparency-shape blending uses the saved merged image.', layer.name);
          } else if (key === 'knko') {
            if (block.bytes.some(v => v !== 0)) appearance('Photoshop knockout blending uses the saved merged image.', layer.name);
          } else if (appearanceTags.has(key)) {
            appearance('Photoshop adjustments, effects or vector masks use the saved merged image.', layer.name);
          } else if (!safeTags.has(key)) {
            appearance(`Unmapped Photoshop layer feature (${key}) uses the saved merged image.`, layer.name);
          }
        }
        if (clipping) appearance('Photoshop clipping layers use the saved merged image.', layer.name);
        if ((flags & 24) === 24 && !record.divider && !record.rasterized) appearance('A Photoshop layer has generated appearance without a supported editable representation.', layer.name);
        if (record.blend === 'pass' && !((record.divider === 1 || record.divider === 2) && opacity === 1) && record.divider !== 3) appearance('Fractional-opacity pass-through Photoshop groups use the saved merged image.', layer.name);
        else if (record.blend === 'pass') { /* Full-opacity pass-through groups map to non-isolated containers. */ }
        else if (!modes.has(record.blend)) appearance(`Unsupported Photoshop blend mode (${record.blend}) uses the saved merged image.`, layer.name);
        layer.blendMode = modes.get(record.blend) ?? 'normal';
        if ((record.divider === 1 || record.divider === 2) && record.mask && !(record.mask.flags & 2)) appearance('A Photoshop group mask uses the saved merged image.', layer.name);
        if (!record.divider && w && h && ![0, 1, 2].every(id => channelRecords.some(c => c.id === id))) appearance('A Photoshop layer has no usable RGB preview.', layer.name);
        if (!record.divider && record.rasterized && (!w || !h)) appearance('A generated Photoshop layer has no saved raster preview.', layer.name);
        if (channelRecords.some(c => c.id === -3)) appearance('Combined vector and raster masks use the saved merged image.', layer.name);
        if (channelRecords.some(c => c.id > 2)) report('psd-extra-channels', 'Extra spot/alpha channels are not imported as editable channels.', layer.name);
        records.push(record);
      }
      // Channel slices remain views into the input. Decompression happens only after all budgets pass.
      for (const record of records) for (const channel of record.channels) channel.bytes = info.take(channel.length);
      check(info.left <= 3 && info.take(info.left).every(v => v === 0), 'unexpected trailing layer data');
    }
    if (layerSection.left) {
      const globalMask = layerSection.section();
      if (globalMask.left) {
        check(globalMask.left >= 13, 'invalid global mask information');
        if (globalMask.bytes[12] !== 128) appearance('A legacy global Photoshop mask uses the saved merged image.');
        else report('psd-document-metadata', 'Photoshop auxiliary metadata and mask-overlay display settings are not retained.');
      }
      // Global tagged blocks can contain alternate layer representations; never interpret them as ordinary layers.
      let blocks = 0;
      while (layerSection.left) {
        let padding = 0; while (layerSection.left && layerSection.bytes[layerSection.at] === 0 && padding < 3) { layerSection.skip(1); padding++; }
        if (!layerSection.left) break;
        check(++blocks <= 512 && layerSection.text(4) === '8BIM', 'invalid global additional information');
        const key = layerSection.text(4), data = layerSection.section(); if (data.bytes.length % 2) layerSection.skip(1);
        if (!['Patt', 'Pat2', 'Pat3', 'lnkD', 'lnk2', 'lnk3', 'lnkE', 'shmd', 'FMsk', 'Anno', 'cinf'].includes(key)) appearance(`Global Photoshop feature (${key}) uses the saved merged image.`);
        else report('psd-document-metadata', 'Photoshop auxiliary metadata and linked source data are not retained.');
      }
    }
  }
  if (channels > (globalAlpha ? 4 : 3)) report('psd-extra-channels', 'Extra spot/alpha channels are not imported as editable channels.');
  check((totalPixels * 5 + maskPixels) <= INTERCHANGE_LIMITS.expandedBytes, 'decoded pixels exceed memory limit');
  let layers: ExchangeLayer[] = [];
  if (!fallback && records.length) {
    // Records are bottom-to-top. Folder header follows its children; its closing divider precedes them.
    const stack: ExchangeLayer[][] = [layers];
    for (let i = records.length - 1; i >= 0; i--) {
      const record = records[i], layer = record.layer;
      if (record.divider === 1 || record.divider === 2) {
        check(stack.length <= INTERCHANGE_LIMITS.depth, 'group nesting exceeds limit');
        layer.children = []; layer.x = 0; layer.y = 0; layer.width = 0; layer.height = 0; layer.isolation = record.blend === 'pass' ? 'auto' : 'isolate';
        stack[stack.length - 1].unshift(layer); stack.push(layer.children);
      } else if (record.divider === 3) {
        check(stack.length > 1, 'unmatched group divider'); stack.pop();
      } else {
        if (layer.width && layer.height) {
          const pixels = decodeLayer(record);
          if (!pixels) { appearance('A Photoshop layer has no usable RGB preview.', layer.name); break; }
          layer.pixels = pixels;
          if (record.mask && !(record.mask.flags & 2)) {
            applyMask(record, pixels);
            report('psd-mask-baked', 'The Photoshop raster mask was applied to the editable layer pixels.', layer.name);
          }
        } else { layer.width = 1; layer.height = 1; layer.pixels = { width: 1, height: 1, data: new Uint8Array(4) }; }
        if (record.rasterized) report('psd-layer-rasterized', 'Text or smart-object source is represented by its saved editable raster preview.', layer.name);
        stack[stack.length - 1].unshift(layer);
      }
    }
    if (!fallback) check(stack.length === 1, 'unclosed Photoshop group');
  }
  let composite: PixelTile | undefined;
  if (fallback || !records.length) {
    check(mergedAvailable && r.left >= 2, 'this document needs a merged preview; enable Maximize Compatibility in Photoshop and save again');
    composite = decodeComposite(r.take(r.left), width, height, channels, globalAlpha);
    layers = [{ name: name.replace(/\.psd$/i, '') || 'Merged PSD', x: 0, y: 0, width, height, visible: true, opacity: 1, blendMode: 'normal', pixels: composite }];
    report('psd-merged-image', fallback ? 'Imported the saved merged appearance as one editable pixel layer; Photoshop layer semantics were flattened.' : 'The PSD contains a merged image without editable layer records.');
  }
  const layerCount = (items: ExchangeLayer[]): number => items.reduce((n, item) => n + 1 + (item.children ? layerCount(item.children) : 0), 0);
  check(layerCount(layers) <= INTERCHANGE_LIMITS.layers, 'too many editable layers');
  return { value: { name: name.replace(/\.psd$/i, '').slice(0, 1024), width, height, layers, ...(composite ? { composite } : {}), ...(iccProfile ? { iccProfile } : {}) }, warnings };
}

function unpackRle(bytes: Uint8Array, width: number, rows: number): Uint8Array {
  const r = new Reader(bytes), lengths: number[] = [];
  for (let y = 0; y < rows; y++) lengths.push(r.u16());
  check(lengths.reduce((sum, n) => sum + n, 0) === r.left, 'RLE row lengths do not match channel data');
  const out = new Uint8Array(width * rows);
  for (let y = 0; y < rows; y++) {
    const row = new Reader(r.take(lengths[y])); let x = 0;
    while (row.left) {
      const code = row.u8();
      if (code === 128) continue;
      if (code < 128) { const n = code + 1; check(x + n <= width, 'RLE literal exceeds row width'); out.set(row.take(n), y * width + x); x += n; }
      else { const n = 257 - code; check(x + n <= width, 'RLE run exceeds row width'); out.fill(row.u8(), y * width + x, y * width + x + n); x += n; }
    }
    check(x === width, 'RLE row has too few pixels');
  }
  return out;
}
function inflateBounded(bytes: Uint8Array, expected: number): Uint8Array {
  const out = new Uint8Array(expected); let at = 0, ended = false;
  const stream = new Unzlib((chunk, final) => {
    check(at + chunk.length <= expected, 'ZIP expansion exceeds declared pixels'); out.set(chunk, at); at += chunk.length; if (final) ended = true;
  });
  for (let i = 0; i < bytes.length; i += 256) stream.push(bytes.subarray(i, i + 256), i + 256 >= bytes.length);
  check(ended && at === expected, 'ZIP pixel length mismatch'); return out;
}
function plane(bytes: Uint8Array, width: number, height: number, channels = 1): Uint8Array {
  const r = new Reader(bytes), compression = r.u16(), size = width * height * channels;
  check(size <= INTERCHANGE_LIMITS.expandedBytes, 'channel pixel budget exceeded');
  if (compression === 0) { check(r.left === size, 'raw channel length mismatch'); return r.take(size); }
  if (compression === 1) return unpackRle(r.take(r.left), width, height * channels);
  check(compression === 2 || compression === 3, 'unsupported channel compression');
  const output = inflateBounded(r.take(r.left), size);
  if (compression === 3) for (let y = 0; y < height * channels; y++) for (let x = 1; x < width; x++) output[y * width + x] = (output[y * width + x] + output[y * width + x - 1]) & 255;
  return output;
}
function decodeLayer(record: RecordLayer): PixelTile | undefined {
  const { width, height } = record.layer, count = width * height;
  if (![0, 1, 2].every(id => record.channels.some(c => c.id === id))) return undefined;
  const data = new Uint8Array(count * 4); for (let i = 3; i < data.length; i += 4) data[i] = 255;
  for (const channel of record.channels) {
    if (channel.id < -1 || channel.id > 2) continue;
    const decoded = plane(channel.bytes!, width, height), offset = channel.id === -1 ? 3 : channel.id;
    for (let i = 0; i < count; i++) data[i * 4 + offset] = decoded[i];
  }
  return { width, height, data };
}
function applyMask(record: RecordLayer, pixels: PixelTile) {
  const mask = record.mask!, channel = record.channels.find(c => c.id === -2), layer = record.layer;
  const samples = channel && mask.width && mask.height ? plane(channel.bytes!, mask.width, mask.height) : undefined;
  check(channel || !mask.width || !mask.height, 'layer mask pixels are missing');
  for (let y = 0; y < pixels.height; y++) for (let x = 0; x < pixels.width; x++) {
    const mx = layer.x + x - mask.x, my = layer.y + y - mask.y;
    let coverage = samples && mx >= 0 && my >= 0 && mx < mask.width && my < mask.height ? samples[my * mask.width + mx] : mask.defaultColor;
    if (mask.flags & 4) coverage = 255 - coverage;
    coverage = 255 - (255 - coverage) * mask.density;
    const p = (y * pixels.width + x) * 4 + 3; pixels.data[p] = Math.round(pixels.data[p] * coverage / 255);
  }
}
function decodeComposite(bytes: Uint8Array, width: number, height: number, channels: number, alpha: boolean): PixelTile {
  const count = width * height;
  check(count * (channels + 4) <= INTERCHANGE_LIMITS.expandedBytes, 'merged image exceeds decoded memory limit');
  check(!alpha || channels >= 4, 'merged transparency channel is missing');
  const decoded = plane(bytes, width, height, channels), data = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) {
    const a = alpha ? decoded[3 * count + i] : 255; data[4 * i + 3] = a;
    for (let c = 0; c < 3; c++) {
      const sample = decoded[c * count + i];
      data[4 * i + c] = a > 0 && a < 255 ? Math.max(0, Math.min(255, Math.round((sample - (255 - a)) * 255 / a))) : sample;
    }
  }
  return { width, height, data };
}

class Writer {
  parts: Uint8Array[] = []; length = 0;
  add(bytes: Uint8Array) { this.length += bytes.length; check(this.length <= INTERCHANGE_LIMITS.fileBytes, 'export exceeds the 256 MiB limit'); this.parts.push(bytes); }
  u8(n: number) { this.add(Uint8Array.of(n)); }
  u16(n: number) { const bytes = new Uint8Array(2); new DataView(bytes.buffer).setUint16(0, n); this.add(bytes); }
  i16(n: number) { const bytes = new Uint8Array(2); new DataView(bytes.buffer).setInt16(0, n); this.add(bytes); }
  u32(n: number) { const bytes = new Uint8Array(4); new DataView(bytes.buffer).setUint32(0, n); this.add(bytes); }
  i32(n: number) { const bytes = new Uint8Array(4); new DataView(bytes.buffer).setInt32(0, n); this.add(bytes); }
  text(s: string) { this.add(Uint8Array.from(s, c => c.charCodeAt(0))); }
  section(body: Writer, align = 1) { const padding = (align - body.length % align) % align; this.u32(body.length + padding); this.append(body); if (padding) this.add(new Uint8Array(padding)); }
  append(body: Writer) { for (const part of body.parts) this.add(part); }
  finish() { const out = new Uint8Array(this.length); let at = 0; for (const part of this.parts) { out.set(part, at); at += part.length; } return out; }
}
function tag(extra: Writer, key: string, data: Writer) { extra.text('8BIM'); extra.text(key); extra.section(data, 2); }
function encodeRleRow(row: Uint8Array): Uint8Array {
  const out = new Uint8Array(row.length + Math.ceil(row.length / 128)); let p = 0, at = 0;
  while (p < row.length) {
    let run = 1; while (run < 128 && p + run < row.length && row[p + run] === row[p]) run++;
    if (run >= 3) { out[at++] = 257 - run; out[at++] = row[p]; p += run; continue; }
    const start = p; p += run;
    while (p - start < 128 && p < row.length) {
      run = 1; while (run < 3 && p + run < row.length && row[p + run] === row[p]) run++;
      if (run >= 3) break;
      p += Math.min(run, 128 - (p - start));
    }
    out[at++] = p - start - 1; out.set(row.subarray(start, p), at); at += p - start;
  }
  return out.slice(0, at);
}
function encodedChannel(pixels: PixelTile, component: number, matte = false): Writer {
  const body = new Writer(), rows: Uint8Array[] = [], row = new Uint8Array(pixels.width);
  for (let y = 0; y < pixels.height; y++) {
    for (let x = 0; x < pixels.width; x++) {
      const i = (y * pixels.width + x) * 4, a = pixels.data[i + 3], sample = pixels.data[i + component];
      row[x] = matte && component < 3 && a > 0 && a < 255 ? Math.round(sample * a / 255 + 255 - a) : sample;
    }
    const encoded = encodeRleRow(row); check(encoded.length <= 65535, 'RLE row is too large'); body.u16(encoded.length); rows.push(encoded);
  }
  for (const row of rows) body.add(row); return body;
}
function validPixels(pixels: PixelTile, width: number, height: number) {
  check(pixels.width === width && pixels.height === height && pixels.data instanceof Uint8Array && pixels.data.length === width * height * 4, 'invalid straight RGBA pixels');
}

/** Write raster layers and isolated groups, plus a real merged compatibility preview. */
export function writePsd(image: ExchangeImage): ExchangeResult<Uint8Array> {
  checkExchangeSize(image.width, image.height);
  check(image.composite, 'export requires a rendered merged preview'); validPixels(image.composite, image.width, image.height);
  check(!image.iccProfile || image.iccProfile.length >= 128 && image.iccProfile.length <= INTERCHANGE_LIMITS.profileBytes, 'invalid export ICC profile');
  const warnings: ExchangeWarning[] = [], flat: { layer: ExchangeLayer; divider: number; x: number; y: number }[] = [];
  let nodes = 0, pixels = image.width * image.height;
  const visit = (layers: ExchangeLayer[], dx: number, dy: number, depth: number) => {
    check(depth <= INTERCHANGE_LIMITS.depth, 'group nesting exceeds limit');
    for (const layer of layers) {
      check(++nodes <= INTERCHANGE_LIMITS.layers, 'too many layers');
      const x = coordinate(dx + layer.x), y = coordinate(dy + layer.y);
      check(typeof layer.name === 'string' && layer.name.length <= 1024 && Number.isFinite(layer.opacity) && layer.opacity >= 0 && layer.opacity <= 1 && blendModes.includes(layer.blendMode), 'invalid layer metadata');
      if (layer.children) {
        check(layer.isolation !== 'auto' || layer.opacity === 1 && layer.blendMode === 'normal', 'fractional-opacity pass-through groups must be rendered before PSD export');
        flat.push({ layer, divider: 3, x: 0, y: 0 }); visit(layer.children, x, y, depth + 1); flat.push({ layer, divider: 1, x: 0, y: 0 });
      } else {
        checkExchangeSize(layer.width, layer.height); check(layer.pixels, 'export requires raster pixels for every layer'); validPixels(layer.pixels, layer.width, layer.height);
        pixels += layer.width * layer.height; check(pixels * 4 <= INTERCHANGE_LIMITS.expandedBytes, 'export pixels exceed memory limit');
        flat.push({ layer, divider: 0, x, y });
      }
    }
  };
  visit(image.layers, 0, 0, 0);
  // A merged-only image needs a real layer to carry Photoshop's negative-count alpha marker.
  if (!flat.length) flat.push({ layer: { name: image.name || 'Merged image', x: 0, y: 0, width: image.width, height: image.height, visible: true, opacity: 1, blendMode: 'normal', pixels: image.composite }, divider: 0, x: 0, y: 0 });
  let globalAlpha = false; for (let i = 3; i < image.composite.data.length; i += 4) if (image.composite.data[i] !== 255) { globalAlpha = true; break; }
  const header = new Writer(); header.text('8BPS'); header.u16(1); header.add(new Uint8Array(6)); header.u16(globalAlpha ? 4 : 3); header.u32(image.height); header.u32(image.width); header.u16(8); header.u16(3); header.u32(0);
  const resources = new Writer();
  if (image.iccProfile) { resources.text('8BIM'); resources.u16(1039); resources.u16(0); resources.u32(image.iccProfile.length); resources.add(image.iccProfile); if (image.iccProfile.length % 2) resources.u8(0); }
  header.section(resources);
  const info = new Writer(), channelData = new Writer(); info.i16(globalAlpha ? -flat.length : flat.length);
  for (const item of flat) {
    const { layer, divider, x, y } = item, group = divider !== 0;
    info.i32(group ? 0 : y); info.i32(group ? 0 : x); info.i32(group ? 0 : y + layer.height); info.i32(group ? 0 : x + layer.width);
    const parts: { id: number; data: Writer }[] = [];
    if (!group) for (const id of [0, 1, 2, -1]) {
      const channel = new Writer(); channel.u16(1); channel.append(encodedChannel(layer.pixels!, id < 0 ? 3 : id)); parts.push({ id, data: channel });
    }
    info.u16(parts.length); for (const part of parts) { info.i16(part.id); info.u32(part.data.length); channelData.append(part.data); }
    const blend = group && layer.isolation === 'auto' ? 'pass' : blendKeys[layer.blendMode];
    info.text('8BIM'); info.text(blend); info.u8(Math.round(layer.opacity * 255)); info.u8(0); info.u8(layer.visible ? 0 : 2); info.u8(0);
    const extra = new Writer(); extra.u32(0); extra.u32(0);
    const name = divider === 3 ? '</Layer group>' : layer.name, legacy = name.slice(0, 255).replace(/[^\x20-\x7e]/g, '?');
    extra.u8(legacy.length); extra.text(legacy); extra.add(new Uint8Array((4 - (legacy.length + 1) % 4) % 4));
    const unicode = new Writer(); unicode.u32(name.length); for (let i = 0; i < name.length; i++) unicode.u16(name.charCodeAt(i)); tag(extra, 'luni', unicode);
    if (divider) { const section = new Writer(); section.u32(divider); section.text('8BIM'); section.text(blend); tag(extra, 'lsct', section); }
    info.section(extra);
  }
  info.append(channelData);
  const layerSection = new Writer(); layerSection.section(info, 2); layerSection.u32(0); header.section(layerSection, 2);
  // Composite RLE has one row-length table for all planar channels, then all rows.
  header.u16(1); const composites: Writer[] = [];
  for (let c = 0; c < (globalAlpha ? 4 : 3); c++) composites.push(encodedChannel(image.composite, c, globalAlpha));
  for (const c of composites) for (let y = 0; y < image.height; y++) header.add(c.parts[y]);
  for (const c of composites) for (let y = image.height; y < c.parts.length; y++) header.add(c.parts[y]);
  return { value: header.finish(), warnings };
}
