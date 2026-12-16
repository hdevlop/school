import {
  EXAM_PAPER_LIMITS, FREE_IMAGE_RATIO, freeImageMaxWidth, freeTextFits, paperPictureCount,
  type ExamPaper, type FreeBlock, type FreeImageBlock, type FreeTextBlock,
} from '@sms/contracts';
import { DEFAULT_IMAGE_WIDTH, newPaperId } from './examPaperModel';
import { insertFreeBlock } from './freeTable';
import { writingAt, writingRequestFits, type FreeSelection } from './paperFreeText';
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

export function editImage<T extends Pick<FreeImageBlock, 'width' | 'ratio' | 'align'>>(image: T, action: Exclude<ImageAction, 'up' | 'down'>): T {
  if (action === 'smaller' || action === 'larger') {
    return { ...image, width: fitImageWidth(image.width + (action === 'larger' ? IMAGE_WIDTH_STEP : -IMAGE_WIDTH_STEP), image.ratio) };
  }
  return { ...image, align: action };
}

export function updateFreeImage(paper: ExamPaper, id: string, next: FreeImageBlock | null) {
  const blocks = paper.freeBlocks ?? [];
  const index = blocks.findIndex((block) => block.id === id && block.kind === 'image');
  if (index < 0) return null;
  return fits({ ...paper, freeBlocks: blocks.toSpliced(index, 1, ...(next ? [next] : [])) });
}

/** The paper's gaps in reading order: before the first part, then before each question and at each part's end. */
export function gaps(paper: ExamPaper) {
  const list: Pick<FreeBlock, 'partId' | 'beforeQuestionId'>[] = [{ partId: null, beforeQuestionId: null }];
  for (const part of paper.parts) {
    for (const question of part.questions) list.push({ partId: part.id, beforeQuestionId: question.id });
    list.push({ partId: part.id, beforeQuestionId: null });
  }
  return list;
}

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
