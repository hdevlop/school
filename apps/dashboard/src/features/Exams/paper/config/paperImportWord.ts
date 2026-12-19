import {
  EXAM_PAPER_IMPORT_LIMITS,
  EXAM_PAPER_LIMITS,
  type ExamPaperImport,
  type ExamPaperImportPictureMedia,
  type ImportedQuestion,
} from '@sms/contracts';
import { docxPaper, renumberPictures } from './docxText';
import { readDocxWriting, type DocxGap } from './docxWriting';
import { pictureRatio } from './freeImage';
import { cellPictureData, itemPictureData, paperImageData } from './paperImage';
import type { CutQuestion } from './paperImportPictures';
import { fillDocxGaps, resolveDocxPictures, withoutWordHeader, type WordItem } from './paperWordImport';

/**
 * A Word file's pictures in the AI import. The model is shown each one small,
 * after the text that marks where it stands, and answers the mark with the
 * item it goes with; the builder then puts the file's own picture there, as
 * sharp as the file holds it. Runs in the browser only: the pictures are
 * drawn on a canvas.
 */

/** A Word file's picture the browser can draw, and its width as placed in the file, in millimetres. */
export interface WordPicture {
  blob: Blob;
  width: number | null;
  /** As the file stores it: how the same picture is found again in the file read word for word. */
  bytes: Uint8Array;
}

/** A Word file as the import sends it: its text, the pictures it marks (the first is « [picture 1] »), and each as the model sees it. */
export interface WordPaper {
  text: string;
  pictures: WordPicture[];
  seen: { mediaType: ExamPaperImportPictureMedia; data: string }[];
}

/** The longest side of a picture as the model sees it: enough to tell what it shows, a few hundred tokens each. */
const SEEN_SIDES = [512, 384, 256] as const;
/** The width of a paper's writing, in millimetres: an A4 page's, less its margins (paperImportPictures' WRITING_WIDTH). */
const WRITING_MM = 180;

/**
 * The Word file read: its text and pictures, each picture the browser cannot
 * draw (or past the import's limit) left as a mark without a number, and the
 * others numbered from 1 again, as they are sent.
 */
export async function wordPaper(bytes: Uint8Array): Promise<WordPaper> {
  const { text, pictures: found } = docxPaper(bytes);
  const pictures: WordPicture[] = [];
  const seen: WordPaper['seen'] = [];
  const numbers = new Map<number, number>();
  for (const [index, picture] of found.entries()) {
    if (pictures.length >= EXAM_PAPER_IMPORT_LIMITS.pictures) break;
    const blob = new Blob([picture.bytes as BlobPart], { type: picture.mediaType });
    try {
      const url = await paperImageData(blob, EXAM_PAPER_IMPORT_LIMITS.picture, SEEN_SIDES);
      const [, mediaType, data] = /^data:([^;]+);base64,(.*)$/u.exec(url) ?? [];
      if (!data) continue;
      seen.push({ mediaType: mediaType as ExamPaperImportPictureMedia, data });
      pictures.push({ blob, width: picture.width, bytes: picture.bytes });
      numbers.set(index + 1, pictures.length);
    } catch {
      // A picture the browser cannot draw: its mark stays, without a number.
    }
  }
  return { text: renumberPictures(text, numbers), pictures, seen };
}

/** The pictures a question names for its items and lines (not its own). */
const itemRefs = (question: ImportedQuestion) => [
  ...question.choices.map((choice) => choice.picture),
  ...question.pairs.flatMap((pair) => [pair.leftPicture, pair.rightPicture]),
  ...(question.linePictures ?? []),
].filter((ref): ref is number => Boolean(ref));

/** A question's own picture as wide on the paper as in the file, within the paper's limits; 60% when the file gives no size. */
export const wordPictureWidth = (width: number | null) =>
  Math.round(Math.min(EXAM_PAPER_LIMITS.imageWidthMax, Math.max(EXAM_PAPER_LIMITS.imageWidthMin, width ? (width / WRITING_MM) * 100 : 60)));

/**
 * The paper as read, each question given the Word file's pictures it names:
 * its items' and lines' made small (paperImage), its own as its picture. A
 * picture that cannot be made one, or a second picture of its own, which the
 * paper has no place for, leaves the question to check.
 */
export async function withWordPictures(read: ExamPaperImport, word: WordPaper): Promise<ExamPaperImport> {
  const small = new Map<number, Promise<string | null>>();
  const smallOf = (ref: number) => {
    if (!small.has(ref)) {
      const picture = word.pictures[ref - 1];
      small.set(ref, picture ? itemPictureData(picture.blob).catch(() => null) : Promise.resolve(null));
    }
    return small.get(ref)!;
  };
  const parts = [];
  for (const part of read.parts) {
    const questions: CutQuestion[] = [];
    for (const question of part.questions) {
      const itemPictures: Record<number, string> = {};
      let missing = false;
      for (const ref of new Set(itemRefs(question))) {
        const data = await smallOf(ref);
        if (data) itemPictures[ref] = data;
        else missing = true;
      }
      const [ownRef, ...more] = question.pictures ?? [];
      const own = ownRef ? word.pictures[ownRef - 1] : undefined;
      const src = own ? await paperImageData(own.blob).catch(() => null) : null;
      if ((ownRef && !src) || more.length) missing = true;
      questions.push({
        ...question,
        ...(Object.keys(itemPictures).length ? { itemPictures } : {}),
        ...(src && own ? { image: { src, width: wordPictureWidth(own.width) } } : {}),
        review: question.review ?? (missing ? 'picture' : null),
      });
    }
    parts.push({ ...part, questions });
  }
  return { ...read, parts };
}

/** The pictures the reading placed: its items' and lines', and each question's own (a second of its own has no place). */
function placedRefs(read: ExamPaperImport) {
  const refs = new Set<number>();
  for (const question of read.parts.flatMap((part) => part.questions)) {
    for (const ref of itemRefs(question)) refs.add(ref);
    if (question.pictures?.[0]) refs.add(question.pictures[0]);
  }
  return refs;
}

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((value, index) => value === b[index]);

/**
 * The Word file read here word for word, as the free Word import reads it,
 * for what the AI's reading left out to be put back (withWordLeftovers):
 * without the school's header, what cannot be drawn marked with `labels`,
 * and without the pictures the reading already placed. Null when the file
 * cannot be read that way: the AI's reading is then added alone.
 */
export async function wordLeftovers(bytes: Uint8Array, read: ExamPaperImport, word: WordPaper, labels: Record<DocxGap, string>): Promise<WordItem[] | null> {
  let local: ReturnType<typeof readDocxWriting>;
  try {
    local = readDocxWriting(bytes);
  } catch {
    return null;
  }
  const placed = [...placedRefs(read)].map((ref) => word.pictures[ref - 1]?.bytes).filter((found): found is Uint8Array => Boolean(found));
  const { items } = await resolveDocxPictures(local, async (picture, cell) => {
    if (placed.some((found) => sameBytes(found, picture.bytes))) throw new Error('placed');
    const file = new Blob([picture.bytes.slice().buffer], { type: picture.mediaType });
    const src = await (cell ? cellPictureData(file, cell.width, cell.crop) : paperImageData(file));
    return { src, ratio: await pictureRatio(src) };
  });
  const filled = fillDocxGaps(items, labels);
  return withoutWordHeader(filled)?.items ?? filled;
}
