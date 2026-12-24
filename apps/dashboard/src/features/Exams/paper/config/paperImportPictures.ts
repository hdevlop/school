import { EXAM_PAPER_LIMITS, type ExamPaperImage, type ExamPaperImport, type ImportedPicture, type ImportedQuestion } from '@sms/contracts';
import { paperImageData } from './paperImage';

/**
 * The pictures the AI import found on a paper's pages (a figure with its
 * measures, a solid, a photo), cut out of the pages the teacher gave: a PDF's
 * pages drawn by pdf.js, or the photos themselves. Runs in the browser only;
 * the server never holds the pages.
 */

/**
 * An imported question with the picture cut out for it, and the small
 * pictures of its items and lines by the number the Word file gave them
 * (paperImportWord).
 */
export type CutQuestion = ImportedQuestion & { image?: ExamPaperImage; itemPictures?: Record<number, string> };

/** Room left around the box the model gave, in per cent of the page: its boxes land a few per cent off. */
const MARGIN = 2.5;
/** A PDF page drawn this many times its size in points: about 1500 pixels across an A4 page. */
const PDF_SCALE = 2.5;
/** The part of an A4 page's width a paper writes across, for the picture's width on the paper. */
const WRITING_WIDTH = 86;
/** A pixel this light or lighter is paper, not ink. */
const PAPER = 235;

type Page = { canvas: HTMLCanvasElement | OffscreenCanvas | ImageBitmap; width: number; height: number };
/** A picture's edges on its page, in per cent of the page's width and height. */
export type Box = Omit<ImportedPicture, 'page'>;
/** The pages of a paper as the browser draws them, one at a time. */
export type ImportPages = { count: number; page: (number: number) => Promise<Page>; close: () => Promise<void> };

/** A PDF opened by pdf.js on the page itself (the worker module runs in the main thread). */
export async function openPdf(file: Blob) {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.mjs')]);
  const holder = globalThis as { pdfjsWorker?: unknown };
  holder.pdfjsWorker ??= worker;
  const loading = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  return { document: await loading.promise, close: (): Promise<void> => loading.destroy().catch(() => {}) };
}

/** A PDF's pages as pdf.js draws them. */
async function pdfPages(file: Blob): Promise<ImportPages> {
  const { document, close } = await openPdf(file);
  return {
    count: document.numPages,
    async page(number: number): Promise<Page> {
      const page = await document.getPage(number);
      const viewport = page.getViewport({ scale: PDF_SCALE });
      const canvas = window.document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport, background: '#fff' }).promise;
      page.cleanup();
      return { canvas, width: canvas.width, height: canvas.height };
    },
    close,
  };
}

/** The photos as pages: the first file is page 1. */
function photoPages(files: readonly Blob[]): ImportPages {
  const opened: ImageBitmap[] = [];
  return {
    count: files.length,
    async page(number: number): Promise<Page> {
      const bitmap = await createImageBitmap(files[number - 1]);
      opened.push(bitmap);
      return { canvas: bitmap, width: bitmap.width, height: bitmap.height };
    },
    close: async () => { opened.forEach((bitmap) => bitmap.close()); },
  };
}

/** Whether a row or a column of pixels holds ink, as a share of its pixels. */
const inked = (data: Uint8ClampedArray, offsets: Iterable<number>) => {
  let ink = 0;
  let count = 0;
  for (const at of offsets) {
    count += 1;
    if (Math.min(data[at], data[at + 1], data[at + 2]) < PAPER) ink += 1;
  }
  return count > 0 && ink / count > 0.002;
};

/**
 * The box, with its margin, cut out of the page and its blank edges trimmed:
 * the margin catches a measure the model's box left out, the trimming takes
 * back the paper around it. A box the teacher drew is cut as drawn.
 */
function cut(page: Page, box: Box, margin = MARGIN): HTMLCanvasElement | null {
  const left = Math.max(0, Math.floor(((box.left - margin) / 100) * page.width));
  const top = Math.max(0, Math.floor(((box.top - margin) / 100) * page.height));
  const right = Math.min(page.width, Math.ceil(((box.right + margin) / 100) * page.width));
  const bottom = Math.min(page.height, Math.ceil(((box.bottom + margin) / 100) * page.height));
  const width = right - left;
  const height = bottom - top;
  if (width < 8 || height < 8) return null;
  const whole = window.document.createElement('canvas');
  whole.width = width;
  whole.height = height;
  const context = whole.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.drawImage(page.canvas, left, top, width, height, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  const row = (y: number) => ({ *[Symbol.iterator]() { for (let x = 0; x < width; x++) yield (y * width + x) * 4; } });
  const column = (x: number) => ({ *[Symbol.iterator]() { for (let y = 0; y < height; y++) yield (y * width + x) * 4; } });
  let first = 0, last = height - 1, start = 0, end = width - 1;
  while (first < last && !inked(data, row(first))) first += 1;
  while (last > first && !inked(data, row(last))) last -= 1;
  while (start < end && !inked(data, column(start))) start += 1;
  while (end > start && !inked(data, column(end))) end -= 1;
  // A few pixels of paper around the ink, so a line on the edge prints whole.
  const pad = Math.round(Math.min(width, height) * 0.02);
  first = Math.max(0, first - pad); last = Math.min(height - 1, last + pad);
  start = Math.max(0, start - pad); end = Math.min(width - 1, end + pad);
  if (last - first < 8 || end - start < 8) return null;
  const trimmed = window.document.createElement('canvas');
  trimmed.width = end - start + 1;
  trimmed.height = last - first + 1;
  trimmed.getContext('2d')?.drawImage(whole, start, first, trimmed.width, trimmed.height, 0, 0, trimmed.width, trimmed.height);
  return trimmed;
}

/** The picture's width on the paper: as wide as it was on the page, within the paper's limits. */
export function printedWidth(box: Pick<Box, 'left' | 'right'>, margin = MARGIN) {
  const width = ((box.right - box.left + 2 * margin) / WRITING_WIDTH) * 100;
  return Math.round(Math.min(EXAM_PAPER_LIMITS.imageWidthMax, Math.max(EXAM_PAPER_LIMITS.imageWidthMin, width)));
}

const blobOf = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No picture'))), 'image/png'));

/**
 * The paper as read, each question whose picture the model placed given that
 * picture, cut out of its page and made small enough to keep (paperImage),
 * and marked for the teacher to check. A picture that cannot be cut (a page
 * the files lack, a PDF the browser cannot draw) leaves its question as read,
 * with the model's own reason to check it.
 */
export async function withCutPictures(read: ExamPaperImport, files: readonly File[]): Promise<ExamPaperImport> {
  const wanted = read.parts.flatMap((part) => part.questions).filter((question) => question.picture);
  if (!wanted.length || !pagesOf(files)) return read;
  let pages: ImportPages;
  try {
    pages = await openPages(files);
  } catch {
    return read;
  }
  const drawn = new Map<number, Promise<Page>>();
  const pageOf = (number: number) => {
    if (!drawn.has(number)) drawn.set(number, pages.page(number));
    return drawn.get(number)!;
  };
  const cutFor = new Map<ImportedQuestion, ExamPaperImage>();
  try {
    for (const question of wanted) {
      const box = question.picture!;
      if (box.page > pages.count) continue;
      try {
        const canvas = cut(await pageOf(box.page), box);
        if (!canvas) continue;
        const image = { src: await paperImageData(await blobOf(canvas)), width: printedWidth(box) };
        cutFor.set(question, image);
        boxes.set(image.src, box);
      } catch {
        // This one stays without its picture; the others go on.
      }
    }
  } finally {
    await pages.close().catch(() => {});
  }
  if (!cutFor.size) return read;
  return {
    ...read,
    parts: read.parts.map((part) => ({
      ...part,
      questions: part.questions.map((question): CutQuestion => {
        const image = cutFor.get(question);
        return image ? { ...question, image, review: 'cropped' } : question;
      }),
    })),
  };
}

/** Whether files are a paper's pages: one PDF, or photos. */
const pagesOf = (files: readonly File[]) => (files.length === 1 && files[0].type === 'application/pdf') || (files.length > 0 && files.every((file) => file.type.startsWith('image/')));

const openPages = (files: readonly File[]) => (files.length === 1 && files[0].type === 'application/pdf' ? pdfPages(files[0]) : Promise.resolve(photoPages(files)));

/**
 * The pages of the paper imported last, kept in this tab (never sent, never
 * saved) while the teacher checks it: a picture the model missed or cut badly
 * is cut again from them. The boxes are those of the pictures cut, by their
 * picture, for the cut to open where it was.
 */
let kept: readonly File[] | null = null;
const boxes = new Map<string, ImportedPicture>();
const listeners = new Set<() => void>();

/** Keeps a paper's pages, or forgets the last ones when the files are not pages (a Word file, pasted text). */
export function keepImportPages(files: readonly File[] | null) {
  kept = files && pagesOf(files) ? [...files] : null;
  boxes.clear();
  listeners.forEach((listener) => listener());
}

export const forgetImportPages = () => keepImportPages(null);
export const hasImportPages = () => kept !== null;
export function onImportPages(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
/** Where a picture was cut from, when it was cut from the pages kept. */
export const cutPlace = (src: string | undefined) => (src ? boxes.get(src) : undefined);

/** The pages kept, opened; null when there are none. */
export const openImportPages = () => (kept ? openPages(kept) : Promise.resolve(null));

/** A page as a picture to show: a blob URL, for the caller to revoke. */
export async function pageView(page: Page): Promise<string> {
  const canvas = window.document.createElement('canvas');
  canvas.width = page.width;
  canvas.height = page.height;
  canvas.getContext('2d')?.drawImage(page.canvas, 0, 0);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((made) => (made ? resolve(made) : reject(new Error('No page'))), 'image/jpeg', 0.85));
  return URL.createObjectURL(blob);
}

/** The box the teacher drew, cut out of its page as drawn (its blank edges trimmed): null when it holds no ink. */
export async function cutDrawn(page: Page, place: ImportedPicture): Promise<ExamPaperImage | null> {
  const canvas = cut(page, place, 0);
  if (!canvas) return null;
  const image = { src: await paperImageData(await blobOf(canvas)), width: printedWidth(place, 0) };
  boxes.set(image.src, place);
  return image;
}
