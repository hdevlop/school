import sharp from 'sharp';
import { PHOTO_MAX_EDGE, type PhotoKind } from '@sms/contracts';

// What sharp may decode. HEIC is here because Safari converts it in the
// browser first; a server build without the decoder refuses it as unsupported.
const PHOTO_FORMATS = new Set(['jpeg', 'png', 'webp', 'heif', 'avif', 'gif', 'tiff']);
// A 40-megapixel ceiling refuses a decompression bomb before it is decoded.
const MAX_INPUT_PIXELS = 40_000_000;
const WEBP_QUALITY = 78;

/** Where a photo is stored: always WebP, whatever was uploaded. */
export const photoFileName = (ownerId: string, suffix: 'photo' | 'avatar') => `${ownerId}_${suffix}.webp`;
/** The name photos were stored under before they were shrunk: the bytes as uploaded, called .png. */
export const legacyPhotoFileName = (ownerId: string, suffix: 'photo' | 'avatar') => `${ownerId}_${suffix}.png`;

/**
 * Photo bytes as they are stored: turned upright, fitted inside the kind's
 * longest edge and re-encoded as WebP. sharp writes no metadata unless asked,
 * so a phone photo's GPS position, camera and time go too. Null for bytes
 * that are no image sharp reads (a renamed file, a truncated upload):
 * PhotoService refuses those.
 */
export async function shrinkPhotoBytes(source: Buffer, kind: PhotoKind): Promise<Buffer | null> {
  try {
    const { format } = await sharp(source, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
    if (!format || !PHOTO_FORMATS.has(format)) return null;
    const edge = PHOTO_MAX_EDGE[kind];
    return await sharp(source, { limitInputPixels: MAX_INPUT_PIXELS })
      .rotate()
      .resize({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer();
  } catch {
    return null;
  }
}
