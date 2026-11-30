import { Inflate, strToU8, zipSync, type Zippable } from 'fflate';
import { blendModes, type BlendMode, type PixelTile } from '@design-ex/document-model';
import { encodeTilePNG } from './tile-png';
import { checkExchangeSize, INTERCHANGE_LIMITS as LIMITS, type ExchangeImage, type ExchangeLayer, type ExchangeResult, type ExchangeWarning } from './interchange-types';

// OpenRaster 0.0.6: https://www.openraster.org/baseline/{file-layout,layer-stack}-spec.html
const MIME = 'image/openraster';
const utf8 = new TextDecoder('utf-8', { fatal: true });
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let value = n;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  crcTable[n] = value >>> 0;
}
function crc32(bytes: Uint8Array): number {
  let value = 0xffffffff;
  for (const byte of bytes) value = crcTable[(value ^ byte) & 255] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}
function assert(value: unknown, message: string): asserts value { if (!value) throw Error(message); }
function safePath(path: string): boolean {
  return path.length > 0 && path.length <= 1024 && !/^[\/]/.test(path) &&
    !/[\\\x00-\x1f\x7f:]/.test(path) && !path.split('/').some((part, index, all) =>
      part === '.' || part === '..' || (!part && index !== all.length - 1));
}
interface ZipEntry { name: string; offset: number; size: number; compressed: number; method: number; crc: number; local: number }
/** Inspect every declared range before allocating or decompressing a single resource. */
function inspectZip(bytes: Uint8Array): Map<string, ZipEntry> {
  assert(bytes.length >= 22 && bytes.length <= LIMITS.fileBytes, 'ORA exceeds the 256 MiB file limit or is not a ZIP archive');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50 && i + 22 + view.getUint16(i + 20, true) === bytes.length) { end = i; break; }
  }
  assert(end >= 0, 'ORA ZIP directory is missing');
  const count = view.getUint16(end + 10, true), centralSize = view.getUint32(end + 12, true), central = view.getUint32(end + 16, true);
  assert(view.getUint16(end + 4, true) === 0 && view.getUint16(end + 6, true) === 0 && view.getUint16(end + 8, true) === count, 'Multi-disk ORA is unsupported');
  assert(count >= 2 && count <= LIMITS.layers * 8 + 32 && central + centralSize === end, 'Invalid ORA ZIP directory bounds');
  const entries = new Map<string, ZipEntry>(), ranges: Array<[number, number]> = [];
  let cursor = central, total = 0;
  for (let index = 0; index < count; index++) {
    assert(cursor + 46 <= end && view.getUint32(cursor, true) === 0x02014b50, 'Invalid ORA ZIP entry');
    const flags = view.getUint16(cursor + 8, true), method = view.getUint16(cursor + 10, true), crc = view.getUint32(cursor + 16, true);
    const compressed = view.getUint32(cursor + 20, true), size = view.getUint32(cursor + 24, true), nameSize = view.getUint16(cursor + 28, true);
    const extraSize = view.getUint16(cursor + 30, true), commentSize = view.getUint16(cursor + 32, true), local = view.getUint32(cursor + 42, true);
    assert(!(flags & 0x2041) && (method === 0 || method === 8), 'Encrypted or unsupported ORA compression');
    assert(view.getUint16(cursor + 34, true) === 0, 'Multi-disk ORA entry is unsupported');
    assert(size <= LIMITS.fileBytes && compressed <= LIMITS.fileBytes && (total += size) <= LIMITS.expandedBytes, 'Expanded ORA exceeds the 512 MiB budget');
    assert(cursor + 46 + nameSize + extraSize + commentSize <= end, 'Truncated ORA ZIP entry');
    const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + nameSize);
    assert((flags & 2048) || nameBytes.every(byte => byte < 128), 'Non-ASCII ORA filenames must use UTF-8');
    const name = utf8.decode(nameBytes);
    assert(safePath(name) && !entries.has(name), 'Unsafe or duplicate ORA path');
    const unixType = (view.getUint32(cursor + 38, true) >>> 16) & 0xf000;
    assert(unixType !== 0xa000, 'ORA symbolic links are unsupported');
    assert(local + 30 <= central && view.getUint32(local, true) === 0x04034b50, 'Invalid ORA local ZIP entry');
    const localName = view.getUint16(local + 26, true), localExtra = view.getUint16(local + 28, true), offset = local + 30 + localName + localExtra;
    assert(offset <= central && offset + compressed <= central, 'ORA ZIP data is outside the archive');
    assert(view.getUint16(local + 6, true) === flags && view.getUint16(local + 8, true) === method && utf8.decode(bytes.subarray(local + 30, local + 30 + localName)) === name, 'Inconsistent ORA ZIP headers');
    let rangeEnd = offset + compressed;
    if (flags & 8) {
      assert(rangeEnd + 12 <= central, 'Missing ORA ZIP descriptor');
      const descriptor = view.getUint32(rangeEnd, true) === 0x08074b50 ? rangeEnd + 4 : rangeEnd;
      assert(descriptor + 12 <= central && view.getUint32(descriptor, true) === crc && view.getUint32(descriptor + 4, true) === compressed && view.getUint32(descriptor + 8, true) === size, 'Inconsistent ORA ZIP descriptor');
      rangeEnd = descriptor + 12;
    } else assert(view.getUint32(local + 14, true) === crc && view.getUint32(local + 18, true) === compressed && view.getUint32(local + 22, true) === size, 'Inconsistent ORA ZIP size or checksum');
    assert(method !== 0 || compressed === size, 'Invalid stored ORA ZIP size');
    assert(!name.endsWith('/') || size === 0, 'Invalid ORA directory entry');
    entries.set(name, { name, offset, size, compressed, method, crc, local });
    ranges.push([local, rangeEnd]);
    cursor += 46 + nameSize + extraSize + commentSize;
  }
  assert(cursor === end, 'ORA ZIP directory length mismatch');
  ranges.sort((a, b) => a[0] - b[0]);
  assert(ranges[0][0] === 0, 'ORA ZIP contains an unsupported executable prefix');
  for (let i = 1; i < ranges.length; i++) assert(ranges[i][0] >= ranges[i - 1][1], 'Overlapping ORA ZIP entries');
  assert(entries.has('mimetype') && entries.has('stack.xml'), 'ORA mimetype or layer stack is missing');
  assert(entries.get('mimetype')!.size === MIME.length && entries.get('stack.xml')!.size <= LIMITS.xmlBytes, 'ORA mimetype or XML exceeds its budget');
  return entries;
}
async function extract(bytes: Uint8Array, entry: ZipEntry): Promise<Uint8Array> {
  let result: Uint8Array;
  if (entry.method === 0) result = bytes.slice(entry.offset, entry.offset + entry.size);
  else {
    result = new Uint8Array(entry.size);
    let written = 0, finished = false;
    const stream = new Inflate((chunk, final) => {
      assert(written + chunk.length <= entry.size, 'Expanded ORA resource exceeds its declared size');
      result.set(chunk, written); written += chunk.length; finished = final;
    });
    // An attacker cannot use a false directory size to produce an unbounded inflate callback.
    for (let at = 0; at < entry.compressed; at += 1024) {
      stream.push(bytes.subarray(entry.offset + at, entry.offset + Math.min(entry.compressed, at + 1024)), at + 1024 >= entry.compressed);
      if (at > 0 && at % (2 * 1024 * 1024) === 0) await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    assert(finished && written === entry.size, 'Truncated ORA compressed resource');
  }
  assert(crc32(result) === entry.crc, 'ORA resource checksum mismatch');
  return result;
}

interface XmlElement { name: string; attrs: Record<string, string>; children: XmlElement[]; text: string }
const xmlChar = (n: number) => n === 9 || n === 10 || n === 13 || n >= 32 && n <= 0xd7ff || n >= 0xe000 && n <= 0xfffd || n >= 0x10000 && n <= 0x10ffff;
function entities(input: string): string {
  return input.replace(/&([^;]*);|&/g, (match, token: string | undefined) => {
    const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
    if (token && Object.hasOwn(named, token)) return named[token];
    assert(token && /^#(?:[0-9]+|x[0-9a-fA-F]+)$/.test(token), 'Unknown ORA XML entity');
    const code = token[1] === 'x' ? Number.parseInt(token.slice(2), 16) : Number(token.slice(1));
    assert(xmlChar(code), 'Invalid ORA XML character');
    return String.fromCodePoint(code);
  });
}
/** Deliberately small, bounded XML grammar. No DOM, DTD, external entities or URL fetching. */
function parseXml(bytes: Uint8Array): XmlElement {
  let xml = utf8.decode(bytes);
  if (xml.charCodeAt(0) === 0xfeff) xml = xml.slice(1);
  for (const char of xml) assert(xmlChar(char.codePointAt(0)!), 'Invalid ORA XML character');
  const stack: XmlElement[] = []; let root: XmlElement | undefined, cursor = 0, count = 0;
  while (cursor < xml.length) {
    if (xml[cursor] !== '<') {
      const next = xml.indexOf('<', cursor), stop = next < 0 ? xml.length : next, text = entities(xml.slice(cursor, stop));
      if (stack.length) stack[stack.length - 1].text += text; else assert(!text.trim(), 'Unexpected ORA XML text');
      cursor = stop; continue;
    }
    if (xml.startsWith('<!--', cursor)) {
      const end = xml.indexOf('-->', cursor + 4);
      assert(end >= 0 && !xml.slice(cursor + 4, end).includes('--'), 'Invalid ORA XML comment');
      cursor = end + 3; continue;
    }
    if (xml.startsWith('<?xml ', cursor)) {
      const end = xml.indexOf('?>', cursor + 6);
      assert(cursor === 0 && end >= 0 && end < 512, 'Invalid ORA XML declaration');
      const declaration = xml.slice(cursor, end);
      const encoding = declaration.match(/encoding\s*=\s*['"]([^'"]+)['"]/i)?.[1];
      assert(!encoding || /^utf-8$/i.test(encoding), 'ORA stack.xml must be UTF-8');
      cursor = end + 2; continue;
    }
    assert(!xml.startsWith('<!', cursor) && !xml.startsWith('<?', cursor), 'ORA XML declarations, entities and processing instructions are unsupported');
    let end = cursor + 1, quote = '';
    for (; end < xml.length; end++) {
      const char = xml[end];
      if (quote) { if (char === quote) quote = ''; }
      else if (char === '"' || char === "'") quote = char;
      else if (char === '>') break;
    }
    assert(end < xml.length && !quote, 'Truncated ORA XML tag');
    const content = xml.slice(cursor + 1, end);
    if (content.startsWith('/')) {
      const close = content.match(/^\/([A-Za-z_][\w:.-]*)\s*$/);
      assert(close && stack.length && stack[stack.length - 1].name === close[1], 'Mismatched ORA XML closing tag');
      stack.pop(); cursor = end + 1; continue;
    }
    const selfClosing = /\/\s*$/.test(content), body = selfClosing ? content.replace(/\/\s*$/, '') : content;
    const name = body.match(/^([A-Za-z_][\w:.-]*)/);
    assert(name && ++count <= LIMITS.layers * 4 + 16 && stack.length <= LIMITS.depth, 'ORA XML exceeds nesting or element limits');
    const attrs: Record<string, string> = Object.create(null); let at = name[0].length, attributeCount = 0;
    const attribute = /\s+([A-Za-z_][\w:.-]*)\s*=\s*("[^"<]*"|'[^'<]*')/y;
    while (at < body.length && body.slice(at).trim()) {
      attribute.lastIndex = at; const match = attribute.exec(body);
      assert(match && ++attributeCount <= 64 && !Object.hasOwn(attrs, match[1]), 'Invalid or duplicate ORA XML attribute');
      attrs[match[1]] = entities(match[2].slice(1, -1)); at = attribute.lastIndex;
    }
    const element: XmlElement = { name: name[1], attrs, children: [], text: '' };
    if (stack.length) stack[stack.length - 1].children.push(element); else { assert(!root, 'Multiple ORA XML roots'); root = element; }
    if (!selfClosing) stack.push(element);
    cursor = end + 1;
  }
  assert(root && stack.length === 0, 'Incomplete ORA XML');
  return root;
}
function integer(value: string | undefined, fallback: number, label: string): number {
  if (value === undefined) return fallback;
  assert(/^[+-]?\d+$/.test(value), 'Invalid ORA ' + label);
  const number = Number(value); assert(Number.isSafeInteger(number) && Math.abs(number) <= 1e8, 'Invalid ORA ' + label); return number;
}
function opacity(value: string | undefined): number {
  if (value === undefined) return 1;
  assert(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value), 'Invalid ORA opacity');
  const number = Number(value); assert(Number.isFinite(number) && number >= 0 && number <= 1, 'Invalid ORA opacity'); return number;
}
interface PngInfo { width: number; height: number; depth: number; interlace: number; animated: boolean }
function pngInfo(bytes: Uint8Array): PngInfo {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  assert(bytes.length >= 57 && signature.every((byte, index) => bytes[index] === byte), 'Invalid ORA PNG signature');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert(view.getUint32(8) === 13 && utf8.decode(bytes.subarray(12, 16)) === 'IHDR', 'Invalid ORA PNG header');
  const width = view.getUint32(16), height = view.getUint32(20), depth = bytes[24], color = bytes[25], interlace = bytes[28];
  checkExchangeSize(width, height);
  const allowedDepths: Record<number, number[]> = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
  assert(allowedDepths[color]?.includes(depth) && bytes[26] === 0 && bytes[27] === 0 && (interlace === 0 || interlace === 1), 'Unsupported ORA PNG pixel encoding');
  let cursor = 8, data = false, ended = false, animated = false;
  while (cursor + 12 <= bytes.length) {
    const length = view.getUint32(cursor), stop = cursor + 8 + length;
    assert(stop + 4 <= bytes.length, 'Truncated ORA PNG chunk');
    const kind = utf8.decode(bytes.subarray(cursor + 4, cursor + 8));
    assert(/^[A-Za-z]{4}$/.test(kind) && crc32(bytes.subarray(cursor + 4, stop)) === view.getUint32(stop), 'ORA PNG checksum mismatch');
    if (kind === 'IHDR') assert(cursor === 8 && length === 13, 'Duplicate ORA PNG header');
    else if (kind === 'IDAT') data = true;
    else if (kind === 'IEND') { assert(length === 0 && data && stop + 4 === bytes.length, 'Invalid ORA PNG ending'); ended = true; }
    else if (kind === 'acTL') animated = true;
    else assert(kind === 'PLTE' || kind[0] === kind[0].toLowerCase(), 'Unsupported critical ORA PNG chunk');
    cursor = stop + 4;
  }
  assert(ended && cursor === bytes.length, 'Incomplete ORA PNG');
  return { width, height, depth, interlace, animated };
}
const blendToOra = (mode: BlendMode) => mode === 'normal' ? 'svg:src-over' : 'svg:' + mode;
const oraToBlend = (mode: string): BlendMode | undefined => mode === 'svg:src-over' ? 'normal' : mode.startsWith('svg:') && blendModes.includes(mode.slice(4) as BlendMode) ? mode.slice(4) as BlendMode : undefined;

export async function readOra(bytes: Uint8Array, name = 'Imported OpenRaster'): Promise<ExchangeResult<ExchangeImage>> {
  const entries = inspectZip(bytes), cache = new Map<string, Uint8Array>(), warnings: ExchangeWarning[] = [];
  const load = async (path: string) => {
    const cached = cache.get(path); if (cached) return cached;
    const entry = entries.get(path); assert(entry && !path.endsWith('/'), 'ORA referenced resource is missing: ' + path);
    const value = await extract(bytes, entry); cache.set(path, value); return value;
  };
  assert(utf8.decode(await load('mimetype')) === MIME, 'Not an OpenRaster archive');
  const mimeEntry = entries.get('mimetype')!;
  if (mimeEntry.method !== 0 || mimeEntry.local !== 0) warnings.push({ code: 'ora-mimetype-order', message: 'The source stores its MIME marker in a nonstandard ZIP position; content was validated.' });
  const root = parseXml(await load('stack.xml'));
  assert(root.name === 'image', 'ORA stack.xml root must be image');
  const width = integer(root.attrs.w, 0, 'width'), height = integer(root.attrs.h, 0, 'height'); checkExchangeSize(width, height);
  const version = root.attrs.version ?? '0.0.0';
  assert(/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(version), 'Invalid OpenRaster specification version');
  const legacyOffsets = /^0\.0\.[0-5](?:$|[-+])/.test(version);
  if (root.attrs.xres || root.attrs.yres) {
    const xres = integer(root.attrs.xres, 72, 'horizontal resolution'), yres = integer(root.attrs.yres, 72, 'vertical resolution');
    assert(xres > 0 && yres > 0, 'Invalid ORA print resolution');
    if (xres !== 72 || yres !== 72) warnings.push({ code: 'ora-print-resolution', message: `Source print resolution ${xres} × ${yres} ppi is not retained; pixel dimensions are preserved.` });
  }
  let compositePng: Uint8Array | undefined;
  if (entries.has('mergedimage.png')) {
    compositePng = await load('mergedimage.png'); const info = pngInfo(compositePng);
    assert(info.width === width && info.height === height, 'ORA merged image dimensions do not match the canvas');
  } else warnings.push({ code: 'ora-missing-merged', message: 'The source has no merged preview; layer rendering will be used.' });
  if (!entries.has('Thumbnails/thumbnail.png')) warnings.push({ code: 'ora-missing-thumbnail', message: 'The source has no thumbnail; editable layers are unaffected.' });
  const warn = (code: string, message: string, layer?: string) => warnings.push({ code, message, ...(layer ? { layer } : {}) });
  let count = 0, pixels = 0, needsFallback = false;
  const pngInfos = new Map<string, PngInfo>();
  async function visit(element: XmlElement, inheritedOpacity = 1, depth = 0): Promise<ExchangeLayer | null> {
    assert((depth < 0 || ++count <= LIMITS.layers) && depth <= LIMITS.depth, 'ORA layer stack exceeds its budget');
    const attrs = element.attrs, layerName = (attrs.name || (element.name === 'stack' ? 'Group' : 'Layer')).slice(0, 1024);
    if (element.name !== 'stack' && element.name !== 'layer') { needsFallback = true; warn('ora-unsupported-element', `The ${element.name} element cannot be retained as an editable layer.`, layerName); return null; }
    if (element.text.trim() || element.name === 'layer' && element.children.length) { needsFallback = true; warn('ora-layer-extension', 'Embedded layer content is rendered from the merged preview when available.', layerName); }
    for (const key of Object.keys(attrs)) if (/^(?:.*:)?(?:mask|filter|transform|effects?)$/i.test(key)) { needsFallback = true; warn('ora-render-extension', `The ${key} rendering extension cannot be retained.`, layerName); }
    const visible = attrs.visibility ?? 'visible'; assert(visible === 'visible' || visible === 'hidden', 'Invalid ORA visibility');
    const ownOpacity = opacity(attrs.opacity), sourceBlend = attrs['composite-op'] ?? 'svg:src-over', blend = oraToBlend(sourceBlend);
    const base: ExchangeLayer = { name: layerName, x: integer(attrs.x, 0, 'layer x'), y: integer(attrs.y, 0, 'layer y'), width, height, visible: visible === 'visible', opacity: ownOpacity * inheritedOpacity, blendMode: blend ?? 'normal' };
    if (element.name === 'stack') {
      const isolation = attrs.isolation ?? 'isolate'; assert(isolation === 'isolate' || isolation === 'auto', 'Invalid ORA group isolation');
      base.isolation = isolation;
      if (!legacyOffsets) { base.x = 0; base.y = 0; }
      if (isolation === 'auto') {
        if (ownOpacity !== 1 || inheritedOpacity !== 1) warn('ora-pass-through-opacity', 'Pass-through group opacity was distributed into its children to preserve appearance.', layerName);
        if (sourceBlend !== 'svg:src-over') warn('ora-pass-through-blend', 'The pass-through group blend mode is ignored according to OpenRaster semantics.', layerName);
        base.opacity = 1; base.blendMode = 'normal';
      } else if (!blend) { needsFallback = true; warn('ora-unsupported-blend', `Blend operation ${sourceBlend} cannot be retained.`, layerName); }
      const children: ExchangeLayer[] = [];
      for (const child of element.children) { const parsed = await visit(child, isolation === 'auto' ? ownOpacity * inheritedOpacity : 1, depth + 1); if (parsed) children.push(parsed); }
      base.children = children.reverse(); return base;
    }
    if (!blend) { needsFallback = true; warn('ora-unsupported-blend', `Blend operation ${sourceBlend} cannot be retained.`, layerName); }
    const path = attrs.src;
    assert(path && safePath(path) && !path.endsWith('/') && !path.startsWith('#') && !path.includes('?') && !path.includes('%'), 'Unsafe ORA layer resource path');
    assert(entries.has(path), 'ORA layer resource is missing: ' + path);
    if (!/\.png$/i.test(path)) { needsFallback = true; warn('ora-non-png-layer', 'Non-PNG layer data is rendered from the merged preview when available.', layerName); return null; }
    const png = await load(path), info = pngInfos.get(path) ?? pngInfo(png); pngInfos.set(path, info);
    pixels += info.width * info.height; assert(pixels <= LIMITS.pixelCount, 'ORA layers exceed the aggregate 64 megapixel decode budget');
    if (info.depth > 8) warn('ora-depth-reduced', `${info.depth}-bit PNG samples are converted to the editor’s 8-bit working pixels.`, layerName);
    if (info.animated) { needsFallback = true; warn('ora-animated-layer', 'Animated PNG layers cannot be retained as animation.', layerName); }
    return { ...base, width: info.width, height: info.height, png };
  }
  const stacks = root.children.filter(child => child.name === 'stack'); assert(stacks.length === 1, 'ORA image must contain exactly one root stack');
  if (root.text.trim() || root.children.some(child => child.name !== 'stack')) { needsFallback = true; warn('ora-image-extension', 'Additional image content cannot be retained as editable layers.'); }
  const parsedRoot = await visit(stacks[0], 1, -1); assert(parsedRoot?.children, 'Invalid ORA root stack');
  let layers = parsedRoot.children;
  if (parsedRoot.opacity !== 1 || !parsedRoot.visible || parsedRoot.blendMode !== 'normal' || parsedRoot.x || parsedRoot.y) {
    layers = [parsedRoot]; warn('ora-root-attributes', 'Nonstandard root-stack appearance was preserved in a group.');
  }
  if (needsFallback && compositePng) {
    layers = [{ name: 'Merged OpenRaster image', x: 0, y: 0, width, height, visible: true, opacity: 1, blendMode: 'normal', png: compositePng }];
    warn('ora-merged-fallback', 'Imported the merged preview to preserve appearance. Original layer structure is not editable in this import.');
  } else if (needsFallback) warn('ora-approximate-layers', 'The source has no merged preview. Supported layers were recovered; unsupported content or blending may differ.');
  return { value: { name: (root.attrs.name || name).slice(0, 1024), width, height, layers, ...(compositePng ? { compositePng } : {}) }, warnings };
}

const escapeXml = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[char]!));
function thumbnail(image: ExchangeImage): Uint8Array {
  if (image.thumbnailPng) {
    const info = pngInfo(image.thumbnailPng);
    assert(info.width <= Math.min(256, image.width) && info.height <= Math.min(256, image.height) && info.depth === 8 && info.interlace === 0 && !info.animated, 'ORA thumbnail must be a noninterlaced 8-bit PNG within 256px without upscaling');
    return image.thumbnailPng;
  }
  if (image.width <= 256 && image.height <= 256 && image.compositePng) {
    const info = pngInfo(image.compositePng);
    if (info.depth === 8 && info.interlace === 0 && !info.animated) return image.compositePng;
  }
  const source = image.composite;
  assert(source && source.width === image.width && source.height === image.height && source.data.length === image.width * image.height * 4, 'ORA export requires a thumbnail PNG or composite pixels');
  const scale = Math.min(1, 256 / Math.max(image.width, image.height)), width = Math.max(1, Math.round(image.width * scale)), height = Math.max(1, Math.round(image.height * scale));
  const result: PixelTile = { width, height, data: new Uint8Array(width * height * 4) };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const from = (Math.min(image.height - 1, Math.floor((y + .5) * image.height / height)) * image.width + Math.min(image.width - 1, Math.floor((x + .5) * image.width / width))) * 4;
    result.data.set(source.data.subarray(from, from + 4), (y * width + x) * 4);
  }
  return encodeTilePNG(result);
}
/** Write portable raster layers; document-specific effects must be rendered by the caller first. */
export function writeOra(image: ExchangeImage): ExchangeResult<Uint8Array> {
  checkExchangeSize(image.width, image.height);
  assert(image.compositePng, 'ORA export requires a merged preview PNG');
  const merged = pngInfo(image.compositePng); assert(merged.width === image.width && merged.height === image.height, 'ORA merged image dimensions do not match');
  const warnings: ExchangeWarning[] = [];
  if (image.iccProfile) warnings.push({ code: 'ora-profile-per-image', message: 'OpenRaster stores profiles in its PNG resources. A separate document profile is not embedded by this writer.' });
  const files: Zippable = { mimetype: [strToU8(MIME), { level: 0 }] };
  let count = 0, pixels = 0, total = image.compositePng.length;
  function layerXml(layer: ExchangeLayer, parentX = 0, parentY = 0, depth = 0): string {
    assert(++count <= LIMITS.layers && depth <= LIMITS.depth, 'ORA layer stack exceeds its budget');
    assert(typeof layer.name === 'string' && layer.name.length <= 1024 && [...layer.name].every(char => xmlChar(char.codePointAt(0)!)), 'Invalid ORA layer name');
    assert(Number.isInteger(layer.x) && Number.isInteger(layer.y) && Math.abs(parentX + layer.x) <= 1e8 && Math.abs(parentY + layer.y) <= 1e8, 'Invalid ORA layer offset');
    assert(typeof layer.visible === 'boolean' && Number.isFinite(layer.opacity) && layer.opacity >= 0 && layer.opacity <= 1 && blendModes.includes(layer.blendMode), 'Invalid ORA layer appearance');
    const x = parentX + layer.x, y = parentY + layer.y;
    const attributes = `name="${escapeXml(layer.name)}" opacity="${layer.opacity}" visibility="${layer.visible ? 'visible' : 'hidden'}" composite-op="${blendToOra(layer.blendMode)}"`;
    if (layer.children) {
      assert(!layer.isolation || layer.isolation === 'auto' || layer.isolation === 'isolate', 'Invalid ORA group isolation');
      return `<stack ${attributes} isolation="${layer.isolation ?? 'isolate'}">${[...layer.children].reverse().map(child => layerXml(child, x, y, depth + 1)).join('')}</stack>`;
    }
    checkExchangeSize(layer.width, layer.height); assert(layer.png, 'ORA export requires rendered PNG data for every raster layer');
    const info = pngInfo(layer.png); assert(info.width === layer.width && info.height === layer.height, 'ORA layer PNG dimensions do not match');
    assert((pixels += layer.width * layer.height) <= LIMITS.pixelCount, 'ORA layers exceed the aggregate 64 megapixel budget');
    assert((total += layer.png.length) <= LIMITS.expandedBytes, 'ORA export exceeds the expanded archive budget');
    const path = `data/layer-${count}.png`; files[path] = [layer.png, { level: 0 }];
    return `<layer ${attributes} x="${x}" y="${y}" src="${path}"/>`;
  }
  const content = [...image.layers].reverse().map(layer => layerXml(layer)).join('');
  assert(typeof image.name === 'string' && image.name.length <= 1024 && [...image.name].every(char => xmlChar(char.codePointAt(0)!)), 'Invalid ORA document name');
  const xml = strToU8(`<?xml version="1.0" encoding="UTF-8"?><image version="0.0.6" w="${image.width}" h="${image.height}" name="${escapeXml(image.name)}"><stack>${content}</stack></image>`);
  assert(xml.length <= LIMITS.xmlBytes, 'ORA XML exceeds the stack budget');
  files['stack.xml'] = [xml, { level: 6 }]; files['mergedimage.png'] = [image.compositePng, { level: 0 }];
  const preview = thumbnail(image); files['Thumbnails/thumbnail.png'] = [preview, { level: 0 }];
  assert(total + xml.length + preview.length + MIME.length <= LIMITS.expandedBytes, 'ORA export exceeds the expanded archive budget');
  const value = zipSync(files, { level: 0 }); assert(value.length <= LIMITS.fileBytes, 'ORA export exceeds the 256 MiB archive budget');
  return { value, warnings };
}
