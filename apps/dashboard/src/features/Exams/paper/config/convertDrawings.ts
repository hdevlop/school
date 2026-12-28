import { EXAM_PAPER_LIMITS, FREE_IMAGE_MM, FREE_IMAGE_WIDTH_MIN, freeImageMaxWidth, type ExamPaperQuestion, type FreeImageBlock, type FreeTableBlock } from '@sms/contracts';
import { createQuestion, hasBlank, newPaperId } from './examPaperModel';
import { editTable } from './freeTable';
import { importedQuestion } from './paperImport';
import { mergeWords } from './paperImportMerge';
import type { CutQuestion } from './paperImportPictures';
import { wordPictureWidth } from './paperImportWord';
import { ANSWER_LINE } from './writingQuestion';

/**
 * What a conversion (paperConvert) keeps from the writing itself, whatever
 * the AI answered: its pictures, and the numbered lines to answer on
 * (« 1 : ……… »). The AI says what a question asks; where a picture stands,
 * and how many lines are beside it, the writing already says.
 */

/** A question the AI read, as the editor makes it, and the writing's pictures it holds, by their numbers. */
export type Asked = { made: ExamPaperQuestion; read: CutQuestion; placed: ReadonlySet<number> };

/** The pictures the AI set in a question, those that could be made ready: its own, its items', its lines'. */
const picturesOf = (question: CutQuestion) => [
  ...[...question.choices.map((choice) => choice.picture), ...question.pairs.flatMap((pair) => [pair.leftPicture, pair.rightPicture]), ...(question.linePictures ?? [])]
    .filter((number) => number && question.itemPictures?.[number]),
  ...(question.image ? [question.pictures?.[0]] : []),
].filter((number): number is number => Boolean(number));
export const asked = (read: CutQuestion): Asked => ({ made: importedQuestion(read), read, placed: new Set(picturesOf(read)) });

/** The question without the pictures that stand elsewhere in the writing: the AI gave it another exercise's. */
export function withoutStrangers(question: Asked, stranger: (picture: number) => boolean): Asked {
  if (![...question.placed].some(stranger)) return question;
  const { read } = question;
  const own = (picture: number | undefined) => (picture && stranger(picture) ? undefined : picture);
  const { image, pictures, ...rest } = read;
  const lost = Boolean(pictures?.[0] && stranger(pictures[0]));
  const next = asked({
    ...rest,
    ...(lost ? {} : { ...(image ? { image } : {}), ...(pictures ? { pictures } : {}) }),
    choices: read.choices.map((choice) => ({ ...choice, picture: own(choice.picture) })),
    pairs: read.pairs.map((pair) => ({ ...pair, leftPicture: own(pair.leftPicture), rightPicture: own(pair.rightPicture) })),
    ...(read.linePictures ? { linePictures: read.linePictures.map((picture) => own(picture) ?? 0) } : {}),
  });
  // What the conversion settled since: its place under a head, or a head's having no lines.
  const { sub, lines } = question.made;
  return sub === next.made.sub && lines === next.made.lines ? next : { ...next, made: { ...next.made, sub, lines } };
}

/** The question without the figure the AI would draw again: the paper's own picture is there. */
export function withoutShape(question: Asked): Asked {
  const { shape: _shape, review, ...made } = question.made;
  return { ...question, made: { ...made, ...(review && review !== 'shape' ? { review } : {}) } };
}

/**
 * « Trace les flèches » over the paper's own picture: the pupil draws on it.
 * The AI reads a figure to draw, whose empty frame the paper does not have;
 * one it gives something to draw from (its shapes) keeps its frame, and so
 * does one whose picture stands under other words (`standsWith`): « Construis
 * un triangle », then « Observe la photographie ». The one picture it set
 * beside a line, small, is the question's, as large as written.
 */
export function withoutFrame(
  question: Asked, pictureOf: (number: number) => { src: string; width: number } | undefined, standsWith: (question: Asked, picture: number) => boolean, kept = false,
): Asked {
  const { review, linePictures, ...rest } = question.made;
  if (rest.type !== 'figure' || rest.figure.shapes.trim() || rest.figure.mirror) return question;
  const beside = (question.read.linePictures ?? []).filter((number) => number && question.placed.has(number) && standsWith(question, number));
  const own = !rest.image && beside.length === 1 ? pictureOf(beside[0]) : undefined;
  const drawnOn = rest.image ? !question.placed.size || [...question.placed].some((number) => standsWith(question, number)) : own !== undefined || kept;
  if (!drawnOn) return question;
  const made = { ...rest, ...(own ? { image: { src: own.src, width: wordPictureWidth(own.width) } } : linePictures ? { linePictures } : {}) };
  const plain = createQuestion('short_answer');
  return { ...question, made: { ...made, type: plain.type, figure: plain.figure, lines: 0, ...(review && review !== 'drawing' && review !== 'picture' ? { review } : {}) } };
}

/** How surely words begin at a line or a piece of the writing: 0 when they do not. */
export function beginsAt(words: ReadonlySet<string>, piece: { words: readonly string[] }) {
  if (!words.size || !piece.words.length) return 0;
  const there = new Set(piece.words);
  const shared = [...words].filter((word) => there.has(word)).length;
  const covered = shared / words.size;
  return covered < 0.6 ? 0 : covered * 0.8 + (shared / there.size) * 0.2;
}

// ---------------------------------------------------------------------------
// Numbered lines to answer on
// ---------------------------------------------------------------------------

/** « 1 : ……… », « 2) ……… », « ب- ……… », several side by side: a number or a letter, and only dots after it. */
const SLOT = '([0-9٠-٩]{1,2}|[a-hA-H]|[أابجدهوزح]|هـ)\\s*[-–).:：/](?=[\\s._…ـ-]*[._…]{2})[\\s._…ـ-]+';
const SLOTS = new RegExp(`^\\s*(?:${SLOT})+$`, 'u');
/** The numbers and letters of a line that has nothing else to say; none for any other line. */
export const slotsOf = (line: string) => (SLOTS.test(line) ? [...line.matchAll(new RegExp(SLOT, 'gu'))].map((found) => found[1]) : []);
/** A label alone, as a row or a cell of the AI's names it: « 1 », « 2 : », « 3) …… ». */
const labelIn = (text: string) => slotsOf(text)[0] ?? /^\s*([0-9٠-٩]{1,2}|\p{L})\s*[-–).:：/]?\s*$/u.exec(text)?.[1];

const itemsOf = (question: ExamPaperQuestion) => [
  ...question.choices.map((choice) => choice.text), ...question.pairs.map((pair) => pair.left), ...question.sentences, ...question.table.columns, ...question.table.rows.flat(),
];
/** Whether a question already prints these numbered lines. */
export function holdsSlots(question: ExamPaperQuestion, labels: readonly string[]) {
  const there = new Set([...question.prompt.split('\n').flatMap(slotsOf), ...itemsOf(question).map(labelIn)]);
  return labels.every((label) => there.has(label));
}

/** The question with these lines of the writing under its words; `lines`: the unnumbered ones it is also answered on. */
export function withSlots(question: ExamPaperQuestion, written: readonly string[], lines: number): ExamPaperQuestion {
  const prompt = [question.prompt.trimEnd(), ...written.map((line) => line.trim())].join('\n');
  if (prompt.length > EXAM_PAPER_LIMITS.prompt) return question;
  const { ruling, ...rest } = question;
  const left = Math.min(question.lines, lines);
  return { ...rest, prompt, lines: left, ...(left && ruling ? { ruling } : {}) };
}

// ---------------------------------------------------------------------------
// A table's pictures and numbered lines
// ---------------------------------------------------------------------------

export type Line = { row: number; column: number; text: string };
/** A table's words, a line at a time, in reading order. */
export const linesOf = (table: FreeTableBlock): Line[] => table.rows.flatMap((cells, row) => cells.flatMap((cell, column) => cell.split(/\n|\u2028/u).map((text) => ({ row, column, text }))));
/** Whether a line is only there to be answered on. */
export const isRoom = (text: string) => ANSWER_LINE.test(text) || slotsOf(text).length > 0;

/**
 * The row where a table is only a drawing to complete, down to its last one:
 * a picture beside its answer lines, or over numbered ones. Null when it has
 * none, or when words stand among them.
 */
export function drawingRow(table: FreeTableBlock): number | null {
  let from = table.rows.length;
  while (from > 0 && linesOf({ ...table, rows: [table.rows[from - 1]] }).every(({ text }) => !text.trim() || isRoom(text))) from -= 1;
  const pictures = (table.pictures ?? []).filter((picture) => picture.row >= from);
  const room = linesOf(table).filter((line) => line.row >= from && isRoom(line.text));
  const beside = pictures.some((picture) => room.some((line) => line.row === picture.row && line.column !== picture.column));
  if (!pictures.length || !(beside || room.some((line) => slotsOf(line.text).length))) return null;
  return table.merges?.some((merge) => merge.row < from && merge.row + merge.rows > from) ? null : from;
}
/** The table from that row on: its picture, its lines and their look as they were. */
export function drawingOf(table: FreeTableBlock, from: number): FreeTableBlock {
  let rest = table;
  for (let row = 0; row < from; row++) rest = editTable(rest, { id: table.id, row: 0, column: 0 }, 'deleteRow');
  return from ? { ...rest, header: false } : rest;
}

/**
 * A question whose drawing stays written under it: without the picture, the
 * numbered lines and the answer lines that would print twice. Null when the
 * AI made more of them than that: answers to choose from, words to match.
 */
export function overDrawing(question: Asked, drawing: FreeTableBlock, pictures: ReadonlySet<number>, options: { last: boolean; lines: number }): Asked | null {
  const { made, read } = question;
  if ([...read.choices.map((choice) => choice.picture), ...read.pairs.flatMap((pair) => [pair.leftPicture, pair.rightPicture])].some((picture) => picture && pictures.has(picture))) return null;
  const labels = new Set(linesOf(drawing).flatMap(({ text }) => slotsOf(text)));
  const placed = new Set([...question.placed].filter((picture) => !pictures.has(picture)));
  const ownGoes = Boolean(read.pictures?.[0] && pictures.has(read.pictures[0]));

  // The prompt's lines that only number an answer go; what was set on the others follows them.
  const kept: string[] = [];
  const linePictures: string[] = [];
  const underline: NonNullable<ExamPaperQuestion['underline']> = [];
  let start = 0;
  let next = 0;
  made.prompt.split('\n').forEach((text, index) => {
    const numbers = slotsOf(text);
    if (!options.last || !index || !numbers.length || !numbers.every((label) => labels.has(label))) {
      for (const run of made.underline ?? []) if (run.start >= start && run.end <= start + text.length) underline.push({ ...run, start: run.start - start + next, end: run.end - start + next });
      kept.push(text);
      const picture = read.linePictures?.[index];
      linePictures.push(picture && pictures.has(picture) ? '' : made.linePictures?.[index] ?? '');
      next += text.length + 1;
    }
    start += text.length + 1;
  });
  while (linePictures.length && !linePictures.at(-1)) linePictures.pop();
  const { image, linePictures: _pictures, underline: _underline, ruling, ...rest } = made;
  const words = {
    prompt: kept.join('\n'), ...(image && !ownGoes ? { image } : {}), ...(linePictures.length ? { linePictures } : {}), ...(underline.length ? { underline } : {}),
  };
  if (!options.last) return { ...question, placed, made: { ...rest, ...words, ...(ruling ? { ruling } : {}) } };

  const lines = Math.min(made.lines, options.lines);
  const items = itemsOf(made).filter((text) => text.trim());
  const onlyLabels = items.every((text) => ANSWER_LINE.test(text) || labels.has(labelIn(text) ?? ''));
  // What its type prints is the drawing's: it is an instruction over it.
  if (onlyLabels && !(made.type === 'fill_blank' && hasBlank(words.prompt))) {
    const named = made.pairs.filter((pair) => pair.right.trim()).map((pair) => `${pair.left.trim()} : ${pair.right.trim()}`.replace(/\s*:\s*:/u, ' :'));
    return {
      ...question, placed,
      made: {
        ...createQuestion('short_answer', { id: made.id, points: made.points, expected: made.expected.trim() ? made.expected : named.join('\n'), lines, ...words }),
        ...(made.sub ? { sub: true as const } : {}), ...(made.review ? { review: made.review } : {}),
      },
    };
  }
  return { ...question, placed, made: { ...rest, ...words, lines, ...(lines && ruling ? { ruling } : {}) } };
}

/** At which of a table's lines each question begins, in their order. */
export function beginningsIn(questions: readonly Asked[], lines: readonly Line[]): number[] {
  let from = 0;
  return questions.map(({ made }) => {
    const words = new Set(mergeWords(made.prompt.split('\n').find((line) => mergeWords(line).length) ?? ''));
    let best = { at: from, score: 0 };
    lines.forEach((line, at) => { const score = at < from ? 0 : beginsAt(words, { words: mergeWords(line.text) }); if (score > best.score) best = { at, score }; });
    from = best.at;
    return best.at;
  });
}

/**
 * A table's pictures and numbered lines the AI left out, given to the
 * question they stand with: the one that begins in the picture's row, else
 * the last one begun before it. A question holds one picture of its own: any
 * other stays on the paper (`leftPictures`).
 */
export function withTableParts(questions: readonly Asked[], table: FreeTableBlock, numbers: readonly number[], pictureOf: (number: number) => { src: string; width: number } | undefined): Asked[] {
  const next = [...questions];
  const lines = linesOf(table);
  const begins = beginningsIn(questions, lines);
  const lastBefore = (test: (line: number) => boolean) => Math.max(0, begins.findLastIndex(test));

  (table.pictures ?? []).forEach((picture, index) => {
    const number = numbers[index];
    if (!number || next.some((question) => question.placed.has(number))) return;
    const inRow = begins.findIndex((at) => lines[at]?.row === picture.row);
    const owner = inRow >= 0 ? inRow : lastBefore((at) => lines[at].row <= picture.row);
    const source = pictureOf(number);
    if (!source || next[owner].made.image) return;
    const { made, placed, read } = withoutShape(next[owner]);
    next[owner] = { read, placed: new Set([...placed, number]), made: { ...made, image: { src: source.src, width: wordPictureWidth(source.width) } } };
  });

  const owned = new Map<number, Line[]>();
  lines.forEach((line, at) => { if (isRoom(line.text)) { const owner = lastBefore((begin) => begin <= at); owned.set(owner, [...owned.get(owner) ?? [], line]); } });
  for (const [owner, room] of owned) {
    const missing = room.filter(({ text }) => slotsOf(text).length && !holdsSlots(next[owner].made, slotsOf(text)));
    if (missing.length) next[owner] = { ...next[owner], made: withSlots(next[owner].made, missing.map(({ text }) => text), room.filter(({ text }) => ANSWER_LINE.test(text)).length) };
  }
  return next;
}

/** The pictures of a table that no question holds, each as an ordinary picture of the paper. */
export function leftPictures(table: FreeTableBlock, numbers: readonly number[], placed: ReadonlySet<number>): FreeImageBlock[] {
  return (table.pictures ?? []).filter((_, index) => !placed.has(numbers[index])).map(({ src, width, ratio, align }) => ({
    kind: 'image', id: newPaperId(), partId: null, beforeQuestionId: null, src, ratio, align: align ?? 'center',
    width: Math.round(Math.min(freeImageMaxWidth(ratio), Math.max(FREE_IMAGE_WIDTH_MIN, (width / FREE_IMAGE_MM.width) * 100))),
  }));
}
