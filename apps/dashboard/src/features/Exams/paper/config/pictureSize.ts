/** The first bytes of a picture's file hold its size: as many as are read of it. */
const HEAD = 64 * 1024;
/** The room of one whose file does not say its size: as a photo. */
export const UNREAD_SHAPE = 4 / 3;
const known = new Map<string, number>();

function read(bytes: Uint8Array): [number, number] | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const says = (at: number, word: string) => at + word.length <= bytes.length && Array.from(word).every((letter, index) => bytes[at + index] === letter.charCodeAt(0));
  if (says(1, 'PNG') && bytes.length >= 24) return [view.getUint32(16), view.getUint32(20)];
  if (says(0, 'RIFF') && says(8, 'WEBP') && bytes.length >= 30) {
    if (says(12, 'VP8X')) return [1 + (view.getUint32(24, true) & 0xffffff), 1 + ((view.getUint32(26, true) >>> 8) & 0xffffff)];
    if (says(12, 'VP8L')) { const bits = view.getUint32(21, true); return [1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff)]; }
    if (says(12, 'VP8 ')) return [view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff];
    return null;
  }
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  // A JPEG: its parts one after the other, to the one that says its frame.
  for (let at = 2; at + 9 < bytes.length && bytes[at] === 0xff;) {
    const kind = bytes[at + 1];
    if (kind === 0xff) { at += 1; continue; }
    if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind)) return [view.getUint16(at + 7), view.getUint16(at + 5)];
    at += 2 + view.getUint16(at + 2);
  }
  return null;
}

/**
 * The width over the height of a picture kept in the paper (a data: URL),
 * from its first bytes, at once: the sheet leaves it its room before it is
 * drawn. Null when they do not say.
 */
export function pictureShape(src: string): number | null {
  const had = known.get(src);
  if (had !== undefined) return had || null;
  let ratio = 0;
  try {
    const data = src.slice(src.indexOf(',') + 1, src.indexOf(',') + 1 + Math.ceil(HEAD / 3) * 4);
    const size = read(Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0)));
    if (size?.[0] && size[1]) ratio = Math.round((size[0] / size[1]) * 10_000) / 10_000;
  } catch { /* Not a picture that can be read. */ }
  if (known.size > 200) known.clear();
  known.set(src, ratio);
  return ratio || null;
}
