import { EXAM_PAPER_IMAGE_PATTERN, EXAM_PAPER_LIMITS, paperItemPictureCount, paperPictureCount, questionItemPictures, type ExamPaperQuestion, type FreeImageCrop } from '@sms/contracts';

/**
 * A « label » question's picture as the paper keeps it: a data: URL inside the
 * paper, so it prints, publishes and is backed up with it. The browser makes
 * it small enough first: a sheet needs no more than about 200 dots to the
 * inch, and the server takes a picture of `EXAM_PAPER_LIMITS.image` at most.
 */

/** The longest side tried, in pixels, then smaller ones until the picture fits. */
export const IMAGE_SIDES = [1600, 1200, 900, 700, 500] as const;
/** An answer's or a matching row's picture prints about 3 cm wide: 400 pixels is sharp at that size. */
export const ITEM_PICTURE_SIDES = [400, 300, 200] as const;

/** A picture's size once its longest side is at most `side`: never made larger. */
export function fitImage(width: number, height: number, side: number) {
  const scale = Math.min(1, side / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Whether a file is a picture the paper can take (an SVG may carry script, and is drawn first like any other). */
export const isPictureFile = (file: Blob) => file.type.startsWith('image/');

/**
 * The picture as the paper keeps it: drawn on white (a transparent PNG prints
 * as on paper), as PNG or JPEG, whichever is smaller (a diagram is smaller as
 * PNG, a photograph as JPEG), at the largest size that fits the limit.
 * Throws when the browser cannot read the file, or nothing fits.
 */
export async function paperImageData(file: Blob, limit: number = EXAM_PAPER_LIMITS.image, sides: readonly number[] | ((ratio: number) => readonly number[]) = IMAGE_SIDES, crop?: FreeImageCrop): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    // The part of it shown, when it is cut for good.
    const cut = crop ?? { left: 0, top: 0, right: 0, bottom: 0 };
    const part = {
      x: (bitmap.width * cut.left) / 100, y: (bitmap.height * cut.top) / 100,
      width: (bitmap.width * (100 - cut.left - cut.right)) / 100, height: (bitmap.height * (100 - cut.top - cut.bottom)) / 100,
    };
    for (const side of typeof sides === 'function' ? sides(part.width / part.height) : sides) {
      const size = fitImage(part.width, part.height, side);
      const canvas = document.createElement('canvas');
      canvas.width = size.width;
      canvas.height = size.height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('No canvas');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, size.width, size.height);
      context.drawImage(bitmap, part.x, part.y, part.width, part.height, 0, 0, size.width, size.height);
      const png = canvas.toDataURL('image/png');
      const jpeg = canvas.toDataURL('image/jpeg', 0.85);
      const best = png.length <= jpeg.length ? png : jpeg;
      if (best.length <= limit && EXAM_PAPER_IMAGE_PATTERN.test(best)) return best;
    }
  } finally {
    bitmap.close();
  }
  throw new Error('Picture too large');
}

/** How many pictures the paper holds: its questions' and its ordinary ones, one budget. */
export const paperImageCount = paperPictureCount;

/** An answer choice's or a matching row's picture as the paper keeps it: small, as it prints. */
export const itemPictureData = (file: Blob) => paperImageData(file, EXAM_PAPER_LIMITS.itemPicture, ITEM_PICTURE_SIDES);

/** Pixels to the millimetre for a picture as sharp as a school's printer draws it: 300 dots to the inch. */
const PRINT_DOTS = 300 / 25.4;
/** How long the longer side of a picture prints when it is `width` wide: a tall one's is its height. */
const longerSide = (width: number, ratio: number) => width / Math.min(1, ratio);

/** The longest sides tried for a picture in a table's cell, which may be as wide as the page. */
const CELL_PICTURE_SIDES = [1600, 1200, 900, 700, 500, 400, 300, 200] as const;
/** Those to try for a picture printed `width` millimetres wide: from the first as sharp as it prints, then smaller ones. */
export const cellPictureSides = (width: number, ratio: number) =>
  CELL_PICTURE_SIDES.filter((_, index, all) => index === all.length - 1 || all[index + 1] < longerSide(width, ratio) * PRINT_DOTS);
/** A picture for a table's cell, `width` millimetres wide: as sharp as it prints there, as light as an answer's, what `crop` cuts left out for good. */
export const cellPictureData = (file: Blob, width: number, crop?: FreeImageCrop) =>
  paperImageData(file, EXAM_PAPER_LIMITS.itemPicture, (ratio) => cellPictureSides(width, ratio), crop);

/**
 * The width to ask najm-editor's `redrawPicture` for, in millimetres. It gives
 * a picture's longer side 200 dots to the inch of the width asked: a tall
 * picture asked for by its own width came out a third as sharp as it prints.
 * `size`: the whole picture's, in pixels.
 */
export const redrawnWidth = (width: number, size: { width: number; height: number }, crop?: FreeImageCrop) => {
  const cut = crop ?? { left: 0, top: 0, right: 0, bottom: 0 };
  return longerSide(width, (size.width * (100 - cut.left - cut.right)) / (size.height * (100 - cut.top - cut.bottom))) * (PRINT_DOTS / (200 / 25.4));
};

/** How many small pictures the paper holds: its choices', matching rows' and tables'. */
export { paperItemPictureCount };

/** The question without its choices', rows' and lines' pictures. */
export function withoutItemPictures<T extends Pick<ExamPaperQuestion, 'choices' | 'pairs' | 'linePictures'>>(question: T): T {
  if (!questionItemPictures(question).length) return question;
  const { linePictures: _lines, ...rest } = question;
  return {
    ...rest,
    choices: question.choices.map(({ picture: _picture, ...choice }) => choice),
    pairs: question.pairs.map(({ leftPicture: _left, rightPicture: _right, ...pair }) => pair),
  } as T;
}
