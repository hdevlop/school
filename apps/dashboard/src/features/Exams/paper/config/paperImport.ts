import {
  EXAM_PAPER_IMPORT_LIMITS,
  EXAM_PAPER_LIMITS,
  type ExamPaper,
  type ExamPaperImport,
  type ExamPaperImportFile,
  type ExamPaperImportMedia,
  type ExamPaperQuestion,
} from '@sms/contracts';
import { createPart, createQuestion, DEFAULT_LINES, LINED_TYPES, newPaperId, paperPoints, questionCount, roundHalf, spreadPoints, subQuestionsOf } from './examPaperModel';
import { withExercisesNamed } from './exerciseNames';
import { paperImageCount, paperImageData, paperItemPictureCount } from './paperImage';
import { takesPerLine } from './paperLayout';
import type { CutQuestion } from './paperImportPictures';

/**
 * A paper read by the AI import, added to the builder's paper: each question
 * given its ids and the fields its type starts with, its parts after the
 * paper's own (or in their place while the paper has no question yet).
 */

/**
 * An imported question as the builder keeps it, with the picture cut out for
 * it (paperImportPictures) and its items' and lines' pictures (paperImportWord).
 * A head is a title over its sub-questions, which are what is answered.
 */
export function importedQuestion(question: CutQuestion, head = false): ExamPaperQuestion {
  const pictureOf = (ref: number | undefined) => (ref ? question.itemPictures?.[ref] : undefined);
  const choices = question.choices.map((choice) => ({ id: newPaperId(), text: choice.text, correct: choice.correct, picture: pictureOf(choice.picture) }));
  const linePictures = (question.linePictures ?? []).map((ref) => pictureOf(ref) ?? '');
  while (linePictures.length && !linePictures[linePictures.length - 1]) linePictures.pop();
  const created = createQuestion(question.type, {
    prompt: question.prompt,
    points: question.points,
    choices: choices.map(({ id, text, picture }) => ({ id, text, ...(picture ? { picture } : {}) })),
    // One answer marked on the paper; several, or none, are the teacher's to choose.
    correctChoiceId: choices.filter((choice) => choice.correct).length === 1 ? choices.find((choice) => choice.correct)!.id : null,
    expected: question.expected,
    // A lined answer the paper printed no lines for gets the type's usual room; a head gets none.
    lines: question.lines || (!head && LINED_TYPES.includes(question.type) ? DEFAULT_LINES[question.type] : 0),
    sentences: question.sentences,
    pairs: question.pairs.map((pair) => {
      const left = pictureOf(pair.leftPicture);
      const right = pictureOf(pair.rightPicture);
      return { id: newPaperId(), left: pair.left, right: pair.right, ...(left ? { leftPicture: left } : {}), ...(right ? { rightPicture: right } : {}) };
    }),
    table: question.table,
    example: question.example,
    ...(question.type === 'mark' ? { mark: question.mark } : {}),
    ...(question.type === 'matching' && question.match === 'color' ? { match: question.match } : {}),
    ...(question.type === 'chart' && question.chart === 'draw' ? { chart: question.chart } : {}),
    ...(question.figure ? { figure: question.figure } : {}),
    ...(question.image ? { image: question.image } : {}),
    // A figure the model recognised in the shape bank: the paper draws it, in place of a picture cut out.
    ...(question.shape ? { shape: question.shape } : {}),
    ...(question.underline.length ? { underline: question.underline } : {}),
    ...(question.order.length ? { order: question.order } : {}),
    ...(question.review !== null ? { review: question.review } : {}),
    ...(linePictures.length ? { linePictures } : {}),
    ...(question.ruling ? { ruling: question.ruling } : {}),
    ...(question.sub ? { sub: true } : {}),
  });
  // Items side by side only where it has two or more to set so.
  return question.perLine && takesPerLine(created) ? { ...created, perLine: question.perLine } : created;
}

/** Whether a question read stands over sub-questions, as `subQuestionsOf` tells of the paper's own. */
const isHead = (questions: readonly CutQuestion[], index: number) => !(index > 0 && questions[index].sub) && questions[index + 1]?.sub === true;

/** How many of its items' and lines' pictures an imported question will hold. */
const itemPictureRefs = (question: CutQuestion) => (question.itemPictures
  ? [...question.choices.map((choice) => choice.picture), ...question.pairs.flatMap((pair) => [pair.leftPicture, pair.rightPicture]), ...question.linePictures ?? []]
    .filter((ref) => ref && question.itemPictures?.[ref]).length
  : 0);

export interface ImportOutcome {
  paper: ExamPaper;
  questions: number;
  /** Whether the reading text filled the empty text tab, or one already written stayed. */
  text: 'added' | 'kept' | null;
  /** Whether the paper could not take everything read: too many parts or questions. */
  cut: boolean;
  /** The first part added, to open. */
  firstPartId: string | null;
  /** The points shared among the questions the paper printed none for, and how many they were. */
  spread: { points: number; count: number } | null;
  /** The questions marked for the teacher to check. */
  review: number;
}

/**
 * Points for the questions the paper printed none for (0 as read): what the
 * exam's total leaves after the paper's own and the printed ones, shared in
 * half points (`spreadPoints`); 1 each when nothing is left to share.
 */
export function withPoints(questions: ExamPaperQuestion[], left: number, heads: ReadonlySet<string> = new Set()): { questions: ExamPaperQuestion[]; spread: ImportOutcome['spread'] } {
  // A head over sub-questions takes none: its points are theirs.
  const unpriced = questions.filter((question) => !(question.points > 0) && !heads.has(question.id));
  if (!unpriced.length) return { questions, spread: null };
  const share = left > 0 ? spreadPoints(left, unpriced.length) : null;
  let next = 0;
  return {
    questions: questions.map((question) => (question.points > 0 || heads.has(question.id) ? question : { ...question, points: share ? share[next++] : 1 })),
    spread: share ? { points: left, count: unpriced.length } : null,
  };
}

/**
 * The paper with what was read added. While it has no question, the parts
 * read replace its empty ones (a template's titled parts stay first);
 * otherwise they follow its own. A reading text fills an empty text tab only.
 */
export function withImportedPaper(paper: ExamPaper, read: ExamPaperImport): ImportOutcome {
  const kept = questionCount(paper) === 0 ? paper.parts.filter((part) => part.title.trim() || paper.freeBlocks?.some((b) => b.partId === part.id)) : paper.parts;
  // The pictures go while the paper has room for them; past it, a question is to check for its picture.
  let imageRoom = EXAM_PAPER_LIMITS.images - paperImageCount({ parts: kept, freeBlocks: paper.freeBlocks });
  let itemRoom = EXAM_PAPER_LIMITS.itemPictures - paperItemPictureCount({ parts: kept });
  const fitting = (question: CutQuestion): CutQuestion => {
    let fitted = question;
    if (fitted.image) {
      if (imageRoom > 0) imageRoom -= 1;
      else { const { image: _dropped, ...rest } = fitted; fitted = { ...rest, review: 'picture' }; }
    }
    const items = itemPictureRefs(fitted);
    if (items <= itemRoom) itemRoom -= items;
    else { const { itemPictures: _dropped, ...rest } = fitted; fitted = { ...rest, review: 'picture' }; }
    return fitted;
  };
  let partRoom = EXAM_PAPER_LIMITS.parts - kept.length;
  let questionRoom = EXAM_PAPER_LIMITS.questions - questionCount(paper);
  let cut = false;
  const added = [];
  for (const part of read.parts) {
    const questions = part.questions.slice(0, Math.max(0, questionRoom));
    if (partRoom <= 0 || !questions.length) { cut = true; break; }
    if (questions.length < part.questions.length) cut = true;
    added.push(createPart(part.title, 0, questions.map((question, index) => importedQuestion(fitting(question), isHead(questions, index)))));
    partRoom -= 1;
    questionRoom -= questions.length;
  }
  const imported = added.flatMap((part) => part.questions);
  const printed = imported.reduce((sum, question) => sum + (question.points > 0 ? question.points : 0), 0);
  const heads = new Set(added.flatMap((part) => part.questions.filter((_, index) => subQuestionsOf(part, index).length > 0).map((question) => question.id)));
  const priced = withPoints(imported, roundHalf(paper.header.totalPoints - paperPoints({ ...paper, parts: kept }) - printed), heads);
  let at = 0;
  const sharedParts = added.map((part) => ({ ...part, questions: part.questions.map(() => priced.questions[at++]) }));
  const takesText = Boolean(read.text) && !paper.text.body.trim();
  const parts = [...kept, ...sharedParts];
  const next: ExamPaper = {
    ...paper,
    parts: parts.length ? parts : paper.parts,
    text: read.text && takesText ? { ...paper.text, none: false, title: read.text.title || paper.text.title, body: read.text.body } : paper.text,
  };
  return {
    // « Exercice 1 : » over each question; a paper that had some keeps the numbers the teacher has.
    paper: imported.length && !questionCount(paper) ? withExercisesNamed(next) : next,
    questions: added.reduce((sum, part) => sum + part.questions.length, 0),
    text: read.text ? (takesText ? 'added' : 'kept') : null,
    cut,
    firstPartId: added[0]?.id ?? null,
    spread: priced.spread,
    review: imported.filter((question) => question.review !== undefined).length,
  };
}

// ---------------------------------------------------------------------------
// The files sent
// ---------------------------------------------------------------------------

export type ImportFileProblem = 'kind' | 'onePdf' | 'tooMany' | 'tooLarge' | 'unreadable';

export class ImportFileError extends Error {
  constructor(readonly problem: ImportFileProblem) { super(problem); }
}

const PICTURES: readonly string[] = ['image/png', 'image/jpeg', 'image/webp'];
export const IMPORT_FILE_ACCEPT = '.pdf,application/pdf,image/png,image/jpeg,image/webp';

function base64(bytes: Uint8Array) {
  let binary = '';
  for (let start = 0; start < bytes.length; start += 0x8000) binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  return btoa(binary);
}

/** Which files may go together: one PDF alone, or photos of the pages; refused with the reason otherwise. */
export function checkImportFiles(files: readonly { type: string; size: number }[]): ImportFileProblem | null {
  if (!files.length) return null;
  if (files.some((file) => file.type !== 'application/pdf' && !PICTURES.includes(file.type))) return 'kind';
  const pdfs = files.filter((file) => file.type === 'application/pdf');
  if (pdfs.length && files.length > 1) return 'onePdf';
  if (files.length > EXAM_PAPER_IMPORT_LIMITS.files) return 'tooMany';
  // Base64 takes 4 characters for 3 bytes; photos are made smaller before they go.
  if (pdfs.some((file) => Math.ceil(file.size / 3) * 4 > EXAM_PAPER_IMPORT_LIMITS.file)) return 'tooLarge';
  return null;
}

/**
 * The files as the import sends them: a PDF as it is, photos made small
 * enough for the model to read (as a paper's pictures are, larger).
 */
export async function importFiles(files: readonly File[]): Promise<ExamPaperImportFile[]> {
  const problem = checkImportFiles(files);
  if (problem) throw new ImportFileError(problem);
  const read: ExamPaperImportFile[] = [];
  for (const file of files) {
    try {
      if (file.type === 'application/pdf') {
        read.push({ mediaType: 'application/pdf', data: base64(new Uint8Array(await file.arrayBuffer())) });
        continue;
      }
      const url = await paperImageData(file, EXAM_PAPER_IMPORT_LIMITS.photo);
      const [, mediaType, data] = /^data:([^;]+);base64,(.*)$/u.exec(url) ?? [];
      read.push({ mediaType: mediaType as ExamPaperImportMedia, data });
    } catch {
      throw new ImportFileError('unreadable');
    }
  }
  if (read.reduce((sum, file) => sum + file.data.length, 0) > EXAM_PAPER_IMPORT_LIMITS.total) throw new ImportFileError('tooLarge');
  return read;
}

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const isDocx = (file: { name: string; type: string }) => file.type === DOCX || /\.docx$/iu.test(file.name);
const isPdf = (file: { type: string }) => file.type === 'application/pdf';
/** A PDF or a Word file is the whole paper; photos are its pages. */
export const isWholePaper = (file: { name: string; type: string }) => isDocx(file) || isPdf(file);
/** What the import's file input offers: a PDF, photos of the pages or a Word file. */
export const IMPORT_ACCEPT = `${IMPORT_FILE_ACCEPT},.docx,${DOCX}`;

/** The files once the chosen ones are added: one PDF or Word file alone, or photos of the pages. */
export function withChosenFiles<F extends { name: string; type: string; size: number }>(current: readonly F[], chosen: readonly F[]): { files: F[]; problem: ImportFileProblem | null } {
  const kept = [...current];
  if (!chosen.length) return { files: kept, problem: null };
  if (chosen.some((file) => !isDocx(file) && checkImportFiles([file]) === 'kind')) return { files: kept, problem: 'kind' };
  const whole = chosen.filter(isWholePaper);
  if (whole.length && chosen.length > 1) return { files: kept, problem: 'onePdf' };
  if (whole.length) {
    const file = whole[0];
    const problem = isPdf(file) ? checkImportFiles([file]) : file.size > EXAM_PAPER_IMPORT_LIMITS.file ? 'tooLarge' : null;
    return problem ? { files: kept, problem } : { files: [file], problem: null };
  }
  // New photos follow the pages already there; a PDF or Word file chosen before gives way.
  const pages = [...kept.filter((file) => !isWholePaper(file)), ...chosen];
  const problem = checkImportFiles(pages);
  return problem ? { files: kept, problem } : { files: pages, problem: null };
}

/** The import's steps as the teacher sees them: the files made ready, the model reading, the paper filled. */
export const IMPORT_STEPS = ['prepare', 'read', 'add'] as const;
export type ImportStep = (typeof IMPORT_STEPS)[number];

/**
 * The bar while the model reads, on an estimate since it reports no progress:
 * fast at first, then slower, never full before the answer comes
 * (about 55% after 10 s, 75% after 20 s, 90% after a minute).
 */
export function readingProgress(seconds: number) {
  return Math.min(92, 10 + 82 * (1 - Math.exp(-Math.max(0, seconds) / 12)));
}
