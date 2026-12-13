import { InputError } from './payment-core.mjs';

// Product photos are a deliberately small raster-only surface. Parse container
// boundaries before storage and remove metadata that can contain GPS or names.
// This is structural validation, not a full image-codec decoder.
const fail = () => { throw new InputError('Use a complete, non-animated JPEG, PNG or WebP photo.'); };
const text = bytes => String.fromCharCode(...bytes);
function dimensions(width, height) {
  if (!width || !height || width > 16000 || height > 16000 || width * height > 24000000)
    throw new InputError('Photos must be at most 24 megapixels and 16,000 pixels per side.');
}
function join(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) { out.set(p, offset); offset += p.length; }
  return out;
}
let crcTable;
function crc32(bytes) {
  crcTable ||= Uint32Array.from({length:256}, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1;
    return n >>> 0;
  });
  let crc = 0xffffffff;
  for (const b of bytes) crc = crcTable[(crc ^ b) & 255] ^ crc >>> 8;
  return (crc ^ 0xffffffff) >>> 0;
}
function png(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const parts = [bytes.slice(0, 8)];
  let pos = 8, header = false, pixels = false, ended = false, width, height;
  const keep = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'sRGB', 'gAMA', 'cHRM']);
  while (pos + 12 <= bytes.length) {
    const size = view.getUint32(pos), type = text(bytes.slice(pos + 4, pos + 8));
    if (size > bytes.length - pos - 12 || !/^[A-Za-z]{4}$/.test(type)) fail();
    const end = pos + size + 12;
    if (crc32(bytes.subarray(pos + 4, end - 4)) !== view.getUint32(end - 4)) fail();
    if (!header && type !== 'IHDR' || type === 'acTL' || type === 'fcTL' || type === 'fdAT') fail();
    if (type === 'IHDR') {
      if (header || size !== 13) fail();
      width = view.getUint32(pos + 8); height = view.getUint32(pos + 12);
      dimensions(width, height); header = true;
      const depth = bytes[pos + 16], color = bytes[pos + 17];
      const depths = {0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]};
      if (!depths[color]?.includes(depth) || bytes[pos + 18] || bytes[pos + 19] || bytes[pos + 20] > 1) fail();
    }
    if (type === 'IDAT') { if (!size) fail(); pixels = true; }
    if (type === 'IEND') { if (size || !pixels) fail(); ended = true; }
    if (!keep.has(type) && type[0] === type[0].toUpperCase()) fail();
    if (keep.has(type)) parts.push(bytes.slice(pos, end));
    pos = end;
    if (ended) break;
  }
  if (!ended || pos !== bytes.length) fail();
  return {bytes:join(parts), width, height, ext:'png', type:'image/png'};
}
function jpeg(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), parts = [bytes.slice(0, 2)];
  let pos = 2, width, height, scanned = false, ended = false;
  while (pos < bytes.length) {
    const start = pos;
    if (bytes[pos++] !== 255) fail();
    while (bytes[pos] === 255) pos++;
    const marker = bytes[pos++];
    if (marker === 0xd9) { parts.push(new Uint8Array([255, 217])); ended = true; break; }
    if (marker === 0xd8 || marker === 0 || marker >= 0xd0 && marker <= 0xd7 || pos + 2 > bytes.length) fail();
    const size = view.getUint16(pos), end = pos + size;
    if (size < 2 || end > bytes.length) fail();
    if (marker === 0xc0 || marker === 0xc2) {
      if (width || size < 11 || bytes[pos + 2] !== 8) fail();
      height = view.getUint16(pos + 3); width = view.getUint16(pos + 5); dimensions(width, height);
      const components = bytes[pos + 7];
      if (![1,3,4].includes(components) || size !== 8 + components * 3) fail();
    } else if (marker >= 0xc0 && marker <= 0xcf && ![0xc4,0xc8,0xcc].includes(marker)) fail();
    // Remove EXIF, XMP, IPTC, ICC profiles and comments. Keep JFIF / Adobe
    // headers so ordinary colour interpretation is retained.
    if (!(marker >= 0xe1 && marker <= 0xed || marker === 0xef || marker === 0xfe)) parts.push(bytes.slice(start, end));
    pos = end;
    if (marker === 0xda) {
      if (!width || size < 6) fail();
      scanned = true;
      const entropy = pos;
      while (pos + 1 < bytes.length) {
        if (bytes[pos] !== 255) { pos++; continue; }
        let next = pos + 1; while (bytes[next] === 255) next++;
        if (bytes[next] === 0 || bytes[next] >= 0xd0 && bytes[next] <= 0xd7) { pos = next + 1; continue; }
        break;
      }
      if (pos === entropy) fail();
      parts.push(bytes.slice(entropy, pos));
    }
  }
  if (!ended || !scanned || pos !== bytes.length) fail();
  return {bytes:join(parts), width, height, ext:'jpg', type:'image/jpeg'};
}
function webp(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(4, true) + 8 !== bytes.length) fail();
  let pos = 12, width, height, image = false, extended = false;
  const parts = [bytes.slice(0, 12)];
  while (pos + 8 <= bytes.length) {
    const type = text(bytes.slice(pos, pos + 4)), size = view.getUint32(pos + 4, true), end = pos + 8 + size + (size & 1);
    if (end > bytes.length) fail();
    const data = pos + 8;
    if (type === 'VP8X') {
      if (extended || image || size !== 10 || bytes[data] & 0xc3) fail();
      extended = true;
      width = 1 + bytes[data + 4] + (bytes[data + 5] << 8) + (bytes[data + 6] << 16);
      height = 1 + bytes[data + 7] + (bytes[data + 8] << 8) + (bytes[data + 9] << 16);
      dimensions(width, height);
      const cleaned = bytes.slice(pos, end); cleaned[8] &= ~0x2c; parts.push(cleaned);
    } else if (type === 'VP8 ' || type === 'VP8L') {
      if (image) fail(); image = true;
      let w, h;
      if (type === 'VP8 ') {
        if (size < 10 || bytes[data] & 1 || text(bytes.slice(data + 3, data + 6)) !== '\x9d\x01\x2a') fail();
        w = view.getUint16(data + 6, true) & 0x3fff; h = view.getUint16(data + 8, true) & 0x3fff;
      } else {
        if (size < 5 || bytes[data] !== 0x2f) fail();
        const bits = view.getUint32(data + 1, true);
        if (bits >>> 29) fail(); w = (bits & 0x3fff) + 1; h = (bits >>> 14 & 0x3fff) + 1;
      }
      dimensions(w, h); if (width && (width !== w || height !== h)) fail(); width = w; height = h;
      parts.push(bytes.slice(pos, end));
    } else if (type === 'ALPH') {
      if (!extended || image || !size) fail(); parts.push(bytes.slice(pos, end));
    } else if (!['EXIF','XMP ','ICCP'].includes(type)) fail();
    pos = end;
  }
  if (pos !== bytes.length || !image) fail();
  const clean = join(parts); new DataView(clean.buffer).setUint32(4, clean.length - 8, true);
  return {bytes:clean, width, height, ext:'webp', type:'image/webp'};
}
export function sanitizeImage(bytes, declaredType) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 32 || bytes.length > 5242880) fail();
  let result;
  if (text(bytes.slice(0, 8)) === '\x89PNG\r\n\x1a\n') result = png(bytes);
  else if (bytes[0] === 255 && bytes[1] === 216) result = jpeg(bytes);
  else if (text(bytes.slice(0, 4)) === 'RIFF' && text(bytes.slice(8, 12)) === 'WEBP') result = webp(bytes);
  else fail();
  if (declaredType?.split(';')[0].trim().toLowerCase() !== result.type) throw new InputError('The photo format does not match its content type.');
  return result;
}
export function validateUploadMagicBytes(bytes, { allowPdf = false, maxBytes = 5242880 } = {}) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 12 || bytes.length > maxBytes) {
    throw new InputError('Upload is empty or exceeds the maximum allowed size.', 400);
  }
  const headText = text(bytes.slice(0, 12));
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { type: 'image/jpeg', ext: 'jpg' };
  if (headText.startsWith('\x89PNG\r\n\x1a\n')) return { type: 'image/png', ext: 'png' };
  if (headText.slice(0, 4) === 'RIFF' && headText.slice(8, 12) === 'WEBP') return { type: 'image/webp', ext: 'webp' };
  if (allowPdf && headText.startsWith('%PDF-')) return { type: 'application/pdf', ext: 'pdf' };
  throw new InputError('Unsupported file format. Only valid JPEG, PNG, WebP' + (allowPdf ? ', or PDF' : '') + ' files are allowed.', 400);
}
