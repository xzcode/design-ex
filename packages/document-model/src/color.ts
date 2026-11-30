/** Canonical document colors and editable pixels remain encoded sRGB. */
export type InputColorProfile = 'srgb' | 'display-p3' | 'adobe-rgb';
export interface ColorSource {
  name: string;
  treatment: 'converted' | 'assumed-srgb';
  /** Original source ICC; provenance only, never a profile for the working pixels. */
  iccBase64?: string;
}
export interface ColorSettings {
  workingSpace: 'srgb';
  renderingIntent: 'relative-colorimetric';
  /** The profile assigned to untagged external RGB pixels before conversion. */
  untaggedProfile: InputColorProfile;
  source?: ColorSource;
}
export const MAX_ICC_BYTES = 4 * 1024 * 1024;
export function defaultColorSettings(): ColorSettings {
  return { workingSpace: 'srgb', renderingIntent: 'relative-colorimetric', untaggedProfile: 'srgb' };
}
function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
export function validateColorSettings(value: unknown): asserts value is ColorSettings {
  if (!object(value) || Object.keys(value).some(key => !['workingSpace','renderingIntent','untaggedProfile','source'].includes(key)) ||
      value.workingSpace !== 'srgb' || value.renderingIntent !== 'relative-colorimetric' ||
      !['srgb','display-p3','adobe-rgb'].includes(value.untaggedProfile as string)) throw Error('Invalid color settings');
  if (value.source !== undefined) {
    const source = value.source;
    if (!object(source) || Object.keys(source).some(key => !['name','treatment','iccBase64'].includes(key)) ||
        typeof source.name !== 'string' || source.name.length < 1 || source.name.length > 1024 ||
        !['converted','assumed-srgb'].includes(source.treatment as string)) throw Error('Invalid source color profile');
    if (source.iccBase64 !== undefined) {
      const encoded = source.iccBase64;
      if (typeof encoded !== 'string' || !encoded.length || encoded.length % 4 !== 0 || encoded.length > Math.ceil(MAX_ICC_BYTES / 3) * 4 ||
          !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) throw Error('Invalid embedded source ICC profile');
      const length = encoded.length / 4 * 3 - (encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0);
      if (length < 132 || length > MAX_ICC_BYTES) throw Error('Embedded source ICC profile exceeds limits');
      const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/',header=new Uint8Array(40);
      for(let i=0;i<40;i++){const position=Math.floor(i/3)*4,n=(alphabet.indexOf(encoded[position])<<18)|(alphabet.indexOf(encoded[position+1])<<12)|(alphabet.indexOf(encoded[position+2])<<6)|alphabet.indexOf(encoded[position+3]);header[i]=(n>>((2-i%3)*8))&255;}
      const declared=new DataView(header.buffer).getUint32(0);
      if(declared<132||declared>length||length-declared>3||header[36]!==97||header[37]!==99||header[38]!==115||header[39]!==112)throw Error('Invalid embedded source ICC profile header');
    }
  }
}
export function freezeColorSettings(value: ColorSettings): void {
  if (value.source) Object.freeze(value.source);
  Object.freeze(value);
}
