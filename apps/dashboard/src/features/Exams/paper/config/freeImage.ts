import {
  EXAM_PAPER_LIMITS, FREE_IMAGE_CROPPED_MIN, FREE_IMAGE_RATIO, FREE_IMAGE_WRAP_MAX, freeImageCroppedMaxWidth, freeImageMaxWidth, freeTextFits, paperPictureCount,
  type ExamPaper, type FreeBlock, type FreeImageBlock, type FreeImageCrop, type FreeTextBlock,
} from '@sms/contracts';
import { DEFAULT_IMAGE_WIDTH, newPaperId } from './examPaperModel';
import { insertFreeBlock } from './freeTable';
import { printedImage, type PageSetup } from './paperPage';
import { gaps, writingAt, writingRequestFits, type FreeSelection } from './paperFreeText';
import { freeValue, joinWriting, sliceWriting } from './writingFormat';

/**
 * Ordinary pictures in the paper's flow: inserted at the caret, sized in steps
 * of the writing width, never taller than a page, moved a paragraph at a time.
 */
export type ImageAction = 'smaller' | 'larger' | 'left' | 'center' | 'right' | 'up' | 'down';
export const IMAGE_WIDTH_STEP = 10;

export const hasPictureRoom = (paper: ExamPaper) => paperPictureCount(paper) < EXAM_PAPER_LIMITS.images;

export const clampRatio = (ratio: number) =>
  Math.min(FREE_IMAGE_RATIO.max, Math.max(FREE_IMAGE_RATIO.min, Number.isFinite(ratio) && ratio > 0 ? ratio : 1));

/** Fit a width to the picture's shape: at least the smallest width, never taller than a page. */
export const fitImageWidth = (width: number, ratio: number) =>
  Math.max(EXAM_PAPER_LIMITS.imageWidthMin, Math.min(freeImageMaxWidth(ratio), Math.round(width)));

const hundredth = (width: number) => Math.round(width * 100) / 100;

export const NO_CROP: FreeImageCrop = { left: 0, top: 0, right: 0, bottom: 0 };
/** The share of the whole picture a crop shows, across and down. */
export const shownShare = (crop: FreeImageCrop = NO_CROP) => ({ across: (100 - crop.left - crop.right) / 100, down: (100 - crop.top - crop.bottom) / 100 });
type Sized = Pick<FreeImageBlock, 'ratio' | 'wrap' | 'crop'>;
/** The widest a picture may be as it stands: no taller than a page, room kept for the text beside it. */
export const imageMaxWidth = (image: Sized) =>
  Math.min(image.wrap ? FREE_IMAGE_WRAP_MAX : 100, image.crop ? freeImageCroppedMaxWidth(image.ratio) : freeImageMaxWidth(image.ratio, image.wrap));
/** The narrowest: a cropped picture's share of the least width a whole one may have, one as tall as the page its only width. */
export const imageMinWidth = (image: Sized) => (image.crop
  ? Math.min(imageMaxWidth(image), Math.max(FREE_IMAGE_CROPPED_MIN, hundredth(EXAM_PAPER_LIMITS.imageWidthMin * shownShare(image.crop).across)))
  : Math.min(EXAM_PAPER_LIMITS.imageWidthMin, imageMaxWidth(image)));
/** A width the picture may have: whole, or to the hundredth when cropped, so the whole picture comes back at the size it had. */
export const sizeImage = (image: Sized, width: number) =>
  Math.max(imageMinWidth(image), Math.min(imageMaxWidth(image), image.crop ? hundredth(width) : Math.round(width)));
/** The picture at the width this page shows it, as one the paper may keep: whole when it is not cropped. */
export function shownImage<T extends Sized & Pick<FreeImageBlock, 'width'>>(image: T, setup: PageSetup): T {
  const { width } = printedImage(image, setup);
  return width === image.width ? image : { ...image, width: Math.max(imageMinWidth(image), image.crop ? width : Math.floor(width)) };
}
/** The whole picture's shape, whatever is cut from it. */
export const fullRatio = ({ ratio, crop }: Pick<FreeImageBlock, 'ratio' | 'crop'>) => (ratio * shownShare(crop).down) / shownShare(crop).across;

/**
 * What the paper shows of a picture: the sides cut, or none. What stays keeps
 * its size on the paper, as in Word, and the whole picture its own when it comes
 * back; never taller than a page. Null when
 * the part left is too thin to print.
 */
export function cropImage<T extends Pick<FreeImageBlock, 'width' | 'ratio' | 'wrap' | 'crop'>>(image: T, crop: FreeImageCrop | null): T | null {
  const before = shownShare(image.crop);
  const after = shownShare(crop ?? NO_CROP);
  const ratio = (fullRatio(image) * after.across) / after.down;
  if (ratio < FREE_IMAGE_RATIO.min * 0.999 || ratio > FREE_IMAGE_RATIO.max * 1.001) return null;
  const { crop: _crop, ...rest } = image;
  const next = { ...rest, ratio: clampRatio(ratio), ...(crop ? { crop } : {}) } as T;
  return { ...next, width: sizeImage(next, (image.width / before.across) * after.across) };
}

/** Whether the text after a picture runs beside it: only text does, and only beside a picture at a side. */
export const wrapsText = (image: FreeBlock | undefined, next: FreeBlock | undefined): image is FreeImageBlock =>
  image?.kind === 'image' && Boolean(image.wrap) && image.align !== 'center' && next?.kind === 'text';

/** The picture without text beside it, at a width one on its own may have. */
function aloneImage<T extends Pick<FreeImageBlock, 'width' | 'ratio' | 'wrap' | 'crop'>>(image: T): T {
  const { wrap: _wrap, ...rest } = image;
  return { ...rest, width: sizeImage(rest, image.width) } as T;
}

/** Text beside the picture, or the picture on its own; one in the middle goes to `side` first. */
export function wrapImage<T extends Pick<FreeImageBlock, 'width' | 'ratio' | 'align' | 'wrap' | 'crop'>>(image: T, side: 'left' | 'right'): T {
  if (image.wrap) return aloneImage(image);
  const next: T = { ...image, wrap: true, align: image.align === 'center' ? side : image.align };
  return { ...next, width: Math.min(image.width, imageMaxWidth(next)) };
}

/** A new picture at the usual width; `reduced` when the page is too short for it, which the teacher is told first. */
export function newFreeImage(src: string, ratio: number) {
  const shape = clampRatio(ratio);
  const width = fitImageWidth(DEFAULT_IMAGE_WIDTH, shape);
  const image: Omit<FreeImageBlock, 'partId' | 'beforeQuestionId'> = { id: newPaperId(), kind: 'image', src, width, ratio: shape, align: 'center' };
  return { image, reduced: width < DEFAULT_IMAGE_WIDTH };
}

const fits = (paper: ExamPaper) => (freeTextFits(paper.freeBlocks ?? []) && writingRequestFits(paper) ? paper : null);

export function insertFreeImage(paper: ExamPaper, at: FreeSelection, image: Omit<FreeImageBlock, 'partId' | 'beforeQuestionId'>) {
  if (!hasPictureRoom(paper)) return null;
  const next = insertFreeBlock(paper, at, image);
  return next && fits(next);
}

export function editImage<T extends Pick<FreeImageBlock, 'width' | 'ratio' | 'align' | 'wrap' | 'crop'>>(image: T, action: Exclude<ImageAction, 'up' | 'down'>): T {
  if (action === 'smaller' || action === 'larger') {
    // A cropped picture grows as the whole one would, by the share it shows.
    const step = IMAGE_WIDTH_STEP * shownShare(image.crop).across;
    return { ...image, width: sizeImage(image, image.width + (action === 'larger' ? step : -step)) };
  }
  // Text runs beside a picture at a side, never around one in the middle.
  return { ...(action === 'center' && image.wrap ? aloneImage(image) : image), align: action };
}

export function updateFreeImage(paper: ExamPaper, id: string, next: FreeImageBlock | null) {
  const blocks = paper.freeBlocks ?? [];
  const index = blocks.findIndex((block) => block.id === id && block.kind === 'image');
  if (index < 0) return null;
  return fits({ ...paper, freeBlocks: blocks.toSpliced(index, 1, ...(next ? [next] : [])) });
}

/** The paper's gaps in reading order: before the first part, then before each question and at each part's end. */
/** Text blocks left side by side by a move become one, so the caret moves through them as one text. */
export function mergeText(blocks: FreeBlock[]) {
  const merged: FreeBlock[] = [];
  for (const block of blocks) {
    const last = merged.at(-1);
    if (last?.kind === 'text' && block.kind === 'text') merged[merged.length - 1] = joinWriting(last, block);
    else merged.push(block);
  }
  return merged;
}

/** A text block cut before its last paragraph (`up`) or after its first (`down`); null when it has one paragraph. */
function cutParagraph(block: FreeTextBlock, up: boolean): [FreeTextBlock, FreeTextBlock] | null {
  if (block.paragraphs.length < 2) return null;
  const value = freeValue(block);
  const at = up ? value.lastIndexOf('\n') : value.indexOf('\n');
  return [sliceWriting(block, 0, at), { ...sliceWriting(block, at + 1, value.length), id: newPaperId() }];
}

/**
 * The picture a paragraph up or down. Past the first or last paragraph of its
 * gap, it goes over the question beside it into the next gap. Null when it is
 * already first or last on the paper.
 */
export function moveFreeImage(paper: ExamPaper, id: string, direction: 'up' | 'down') {
  const image = paper.freeBlocks?.find((block) => block.id === id);
  if (image?.kind !== 'image') return null;
  const up = direction === 'up';
  const siblings = writingAt(paper, image.partId, image.beforeQuestionId);
  const index = siblings.indexOf(image);
  const neighbour = siblings[index + (up ? -1 : 1)];
  const others = (paper.freeBlocks ?? []).filter((block) => !siblings.includes(block));
  let here: FreeBlock[];
  let moved: FreeBlock[] = [];
  if (neighbour) {
    const rest = siblings.filter((block) => block !== image && block !== neighbour);
    const cut = neighbour.kind === 'text' ? cutParagraph(neighbour, up) : null;
    const around = cut ? [cut[0], image, cut[1]] : up ? [image, neighbour] : [neighbour, image];
    const at = Math.min(index, siblings.indexOf(neighbour));
    here = mergeText([...rest.slice(0, at), ...around, ...rest.slice(at)]);
  } else {
    const order = gaps(paper);
    const place = order.findIndex((gap) => gap.partId === image.partId && gap.beforeQuestionId === image.beforeQuestionId);
    const target = order[place + (up ? -1 : 1)];
    if (!target) return null;
    here = mergeText(siblings.filter((block) => block !== image));
    const there = writingAt(paper, target.partId, target.beforeQuestionId);
    const placed = { ...image, ...target };
    moved = mergeText(up ? [...there, placed] : [placed, ...there]);
    return fits({ ...paper, freeBlocks: [...here, ...moved, ...others.filter((block) => !there.includes(block))] });
  }
  return fits({ ...paper, freeBlocks: [...here, ...moved, ...others] });
}

/** A picture as the paper keeps it, its width over its height read from the data. */
export function pictureRatio(src: string) {
  return new Promise<number>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(clampRatio(image.naturalWidth / Math.max(1, image.naturalHeight)));
    image.onerror = () => reject(new Error('Unreadable picture'));
    image.src = src;
  });
}
