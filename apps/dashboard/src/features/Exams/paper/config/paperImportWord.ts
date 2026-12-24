import {
  EXAM_PAPER_IMPORT_LIMITS,
  EXAM_PAPER_LIMITS,
  type ExamPaperImport,
  type ExamPaperImportPictureMedia,
  type ImportedQuestion,
} from '@sms/contracts';
import type { ConvertWriting } from './paperConvert';
import { itemPictureData, paperImageData } from './paperImage';
import type { CutQuestion } from './paperImportPictures';

/**
 * The writing's pictures when the AI turns it into questions. The model is
 * shown each one small, after the text that marks where it stands, and
 * answers the mark with the item it goes with; the paper's own picture is
 * then put there, as sharp as the paper holds it. Runs in the browser only: the pictures are
 * drawn on a canvas.
 */

/** A picture of the writing, whole, and its width on the paper in millimetres. */
export interface WordPicture {
  blob: Blob;
  width: number | null;
}

/** The paper's writing as the AI is sent it: its text, the pictures it marks (the first is « [picture 1] »), and each as the model sees it. */
export interface WordPaper {
  text: string;
  pictures: WordPicture[];
  seen: { mediaType: ExamPaperImportPictureMedia; data: string }[];
}

/** The longest side of a picture as the model sees it: enough to tell what it shows, a few hundred tokens each. */
const SEEN_SIDES = [512, 384, 256] as const;
/** The width of a paper's writing, in millimetres: an A4 page's, less its margins (paperImportPictures' WRITING_WIDTH). */
const WRITING_MM = 180;
const DATA_URL = /^data:([^;]+);base64,(.*)$/u;
const blobOf = (src: string) => {
  const [, type, data] = DATA_URL.exec(src) ?? [];
  if (!data) throw new Error('Not a picture kept on the paper');
  return new Blob([Uint8Array.from(atob(data), (char) => char.charCodeAt(0))], { type });
};

/** The writing's pictures ready to send, each cut as the paper shows it and numbered as its text marks it. */
export async function writingPaper({ text, pictures }: Pick<ConvertWriting, 'text' | 'pictures'>): Promise<WordPaper> {
  const ready = await Promise.all(pictures.map(async ({ src, crop, width }) => {
    const whole = blobOf(src);
    const blob = crop ? blobOf(await paperImageData(whole, undefined, undefined, crop)) : whole;
    const [, mediaType, data] = DATA_URL.exec(await paperImageData(blob, EXAM_PAPER_IMPORT_LIMITS.picture, SEEN_SIDES))!;
    return { picture: { blob, width }, seen: { mediaType: mediaType as ExamPaperImportPictureMedia, data } };
  }));
  return { text, pictures: ready.map(({ picture }) => picture), seen: ready.map(({ seen }) => seen) };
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
 * The paper as read, each question given the writing's pictures it names:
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
