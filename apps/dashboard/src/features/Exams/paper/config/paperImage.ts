import { EXAM_PAPER_IMAGE_PATTERN, EXAM_PAPER_LIMITS, questionItemPictures, type ExamPaperQuestion } from '@sms/contracts';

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
export async function paperImageData(file: Blob, limit: number = EXAM_PAPER_LIMITS.image, sides: readonly number[] = IMAGE_SIDES): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    for (const side of sides) {
      const size = fitImage(bitmap.width, bitmap.height, side);
      const canvas = document.createElement('canvas');
      canvas.width = size.width;
      canvas.height = size.height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('No canvas');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, size.width, size.height);
      context.drawImage(bitmap, 0, 0, size.width, size.height);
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

/** How many questions of the paper hold a picture. */
export const paperImageCount = (paper: { parts: { questions: { image?: unknown }[] }[] }) =>
  paper.parts.reduce((total, part) => total + part.questions.filter((question) => question.image).length, 0);

/** An answer choice's or a matching row's picture as the paper keeps it: small, as it prints. */
export const itemPictureData = (file: Blob) => paperImageData(file, EXAM_PAPER_LIMITS.itemPicture, ITEM_PICTURE_SIDES);

/** How many small pictures the paper's choices and matching rows hold. */
export const paperItemPictureCount = (paper: { parts: { questions: Pick<ExamPaperQuestion, 'choices' | 'pairs' | 'linePictures'>[] }[] }) =>
  paper.parts.reduce((total, part) => total + part.questions.reduce((sum, question) => sum + questionItemPictures(question).length, 0), 0);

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
