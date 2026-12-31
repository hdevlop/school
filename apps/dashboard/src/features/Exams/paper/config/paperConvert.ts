import {
  roundPoints, EXAM_PAPER_IMPORT_LIMITS, EXAM_PAPER_LIMITS, FREE_IMAGE_MM, examPaperPictureMark, examPaperShowsPoints, paperItemPictureCount, paperPictureCount,
  type ExamPaper, type ExamPaperImport, type ExamPaperPart, type ExamPaperQuestion, type ExamPaperReview, type FreeBlock, type FreeImageBlock, type FreeImageCrop, type FreeTableBlock, type FreeTextBlock,
} from '@sms/contracts';
import { createPart, newPaperId, paperPoints, questionCount, withoutSub } from './examPaperModel';
import { asked, beginsAt, drawingOf, drawingRow, holdsSlots, leftPictures, overDrawing, slotsOf, withoutFrame, withoutShape, withoutStrangers, withSlots, withTableParts, type Asked } from './convertDrawings';
import { exerciseIn, headedBy, isHeading, withExercise, withoutMarks } from './convertExercise';
import { EXERCISE_NAME, exerciseNumber, withExercisesNamed } from './exerciseNames';
import { sizeImage } from './freeImage';
import { withPoints } from './paperImport';
import { fold, gridKey, LINES_PICTURE, mergeWords, PRINTED_LABELS, questionWords } from './paperImportMerge';
import type { CutQuestion } from './paperImportPictures';
import { paperUnits, spanFits } from './paperSpan';
import { withWritingLook } from './questionLooks';
import { freeValue, paragraphStyle, sliceWriting } from './writingFormat';
import { ANSWER_LINE, convertSource, leadingNumber, proposeQuestion } from './writingQuestion';
import { writtenPoints } from './writtenPoints';
import { joinedTexts } from './writtenExercises';

/**
 * The paper's writing (a Word file imported as it is, words typed or pasted)
 * read by the AI and turned into the editor's own questions, in its place.
 *
 * The AI's answer is never trusted for the words: each question it read is
 * found again in the writing it came from, and compared with it. One that
 * lost or changed a word, or that the AI was unsure of, stays written as it
 * is unless the teacher ticks it. What no question took (a drawing, a table,
 * a reading text, a type the editor does not have) is never moved or removed.
 * Nor is the AI trusted for the pictures and the numbered lines to answer on:
 * they come from the writing itself (convertDrawings), and a picture no
 * question holds stays on the paper, whatever the teacher ticks. An
 * exercise's title, its letters and its marks do too (convertExercise), and
 * exercises numbered from 1 again are a part of their own.
 */

/** One paragraph, table, picture or answer area of the writing. */
export type ConvertPiece = {
  blockId: string;
  kind: FreeBlock['kind'];
  /** A paragraph's place in its text, and its characters there. */
  paragraph: number;
  start: number;
  end: number;
  text: string;
  words: string[];
  /** The number Word draws before a list's paragraph, which its words do not say. */
  listed?: number;
  /** The pictures it holds, by the number the AI is shown; 0 for one it is not. */
  pictures: number[];
  /** Between which of the paper's own questions and titles it stands: a question never takes writing across one. */
  stretch: number;
};
export type ConvertPicture = { src: string; crop?: FreeImageCrop; width: number };
export type ConvertWriting = { paper: ExamPaper; text: string; pieces: ConvertPiece[]; pictures: ConvertPicture[] };

/** The least a line of the writing is high, in millimetres. */
const LINE_MM = 5;
/**
 * The drawings laid over the words. `held`: the lines it goes with, those of
 * the text after it down to its foot; `under`: those of them it stands over,
 * for one can hang from an instruction, over the blank lines below it.
 */
function laidOver({ paper, pieces }: Pick<ConvertWriting, 'paper' | 'pieces'>) {
  const found = new Map<string, { held: number[]; under: number[] }>();
  pieces.forEach((piece, at) => {
    const block = piece.kind === 'image' ? paper.freeBlocks!.find((one): one is FreeImageBlock => one.id === piece.blockId && one.kind === 'image') : undefined;
    if (!block?.over || !block.inset) return;
    const under = pieces.findIndex((other, step) => step > at && !(other.kind === 'image' && paper.freeBlocks!.some((one) => one.id === other.blockId && one.kind === 'image' && one.over)));
    if (under < 0 || pieces[under].stretch !== piece.stretch) return;
    const foot = block.inset.top + ((block.width / 100) * FREE_IMAGE_MM.width) / block.ratio;
    const held = pieces.flatMap((other, step) => (other.blockId === pieces[under].blockId && other.paragraph * LINE_MM < foot ? [step] : []));
    found.set(block.id, { held, under: held.filter((step) => (pieces[step].paragraph + 1) * LINE_MM > block.inset!.top) });
  });
  return found;
}

/** The dotted lines an answer area is shown to the AI as: enough to count, never a page of them. */
const AREA_LINES = 12;
const AREA_LINE = '..............................';

/** The paper's writing as the AI is sent it, a line for each paragraph and table row; null when nothing is written. */
export function convertWriting(written: ExamPaper): ConvertWriting | null {
  const paper = joinedTexts(written);
  const pieces: ConvertPiece[] = [];
  const pictures: ConvertPicture[] = [];
  const lines: string[] = [];
  const numbers = new Map<string, number>();
  const numberOf = (picture: ConvertPicture) => {
    const key = JSON.stringify([picture.src, picture.crop]);
    if (!numbers.has(key)) numbers.set(key, pictures.length < EXAM_PAPER_IMPORT_LIMITS.pictures ? pictures.push(picture) : 0);
    return numbers.get(key)!;
  };
  let stretch = 0;
  const units = paperUnits(paper);
  units.forEach((unit, index) => {
    if (unit.kind === 'title' || unit.kind === 'question') { stretch += 1; return; }
    if (!('block' in unit)) return;
    // Between a question and its sub-questions no question of its own can stand.
    const after = units.slice(index).find((next) => next.kind === 'title' || next.kind === 'question');
    if (after?.kind === 'question' && after.question.sub) return;
    const { block } = unit;
    const piece = (text: string, own: Partial<ConvertPiece> = {}) => pieces.push({
      blockId: block.id, kind: block.kind, paragraph: 0, start: 0, end: 0, text, words: mergeWords(text), pictures: [], stretch, ...own,
    });
    if (block.kind === 'text') {
      let start = 0;
      let listed = 0;
      for (const [paragraph, text] of freeValue(block).split('\n').entries()) {
        const { list } = paragraphStyle(block, paragraph);
        listed = list === 'number' ? listed + 1 : 0;
        // Word's own numbers and bullets are drawn, not written: the AI is told them.
        lines.push(`${text.trim() ? (listed ? `${listed}. ` : list ? '- ' : '') : ''}${text}`);
        piece(text, { paragraph, start, end: start + text.length, ...(listed ? { listed } : {}) });
        start += text.length + 1;
      }
    } else if (block.kind === 'table') {
      const held: number[] = [];
      block.rows.forEach((cells, row) => lines.push(cells.map((cell, column) => {
        const marks = (block.pictures ?? []).filter((picture) => picture.row === row && picture.column === column).map(({ src, width }) => {
          const number = numberOf({ src, width });
          held.push(number);
          return examPaperPictureMark(number || undefined);
        });
        // The only words of their row, an exercise in its frame: a line each, or its questions run together.
        const alone = cells.every((other, at) => at === column || !other.trim());
        const words = alone ? cell.split(/\n|\u2028/u).map((line) => line.replace(/\s+/gu, ' ').trim()).filter(Boolean).join('\n') : cell.replace(/\s+/gu, ' ').trim();
        return [words, ...marks].filter(Boolean).join(' ');
      }).join('\t')));
      piece(block.rows.flat().join('\n'), { pictures: held });
    } else if (block.kind === 'image') {
      const number = numberOf({ src: block.src, ...(block.crop ? { crop: block.crop } : {}), width: (block.width / 100) * FREE_IMAGE_MM.width });
      lines.push(examPaperPictureMark(number || undefined));
      piece('', { pictures: [number] });
    } else {
      lines.push(...Array.from({ length: Math.min(block.count, AREA_LINES) }, () => AREA_LINE));
      piece('');
    }
  });
  return pieces.some((piece) => piece.words.length || piece.pictures.length) ? { paper, text: lines.join('\n'), pieces, pictures } : null;
}

/** Why a question is left as written unless the teacher takes it. */
export type ConvertDoubt = 'words' | 'order' | Exclude<ExamPaperReview, 'answer' | 'mistake' | 'shape' | 'cropped' | 'missing'>;
/** To look at once converted, but no reason to leave the question written: the paper marks them « À vérifier ». */
const LOOKED_AT: readonly (ExamPaperReview | null | undefined)[] = ['answer', 'mistake', 'shape', 'cropped', 'missing', null, undefined];

/** A question the AI read, with its sub-questions, where its words stand; or several that one table holds. */
export type ConvertItem = {
  key: string;
  title: string | null;
  planned: number;
  questions: ExamPaperQuestion[];
  /** The piece it begins at, and those it takes the place of. */
  at: number;
  taken: number[];
  /** The writing's pictures its questions hold, by their numbers. */
  placed: ReadonlySet<number>;
  /** By the piece it was in, the drawing to complete that stays written under the question: its picture beside its lines. */
  drawings: ReadonlyMap<number, FreeTableBlock>;
  doubt: ConvertDoubt | null;
};
export type Conversion = {
  writing: ConvertWriting;
  items: ConvertItem[];
  /** Questions the AI read that were not found in the writing: nothing is done with them. */
  unplaced: number;
  /** The writing prints marks, and the paper would not: they would leave it with the words. */
  hiddenPoints: boolean;
};

type Entry = { title: string; questions?: undefined } | { title?: undefined; questions: Asked[] };

/** The words of a question a pupil reads: not its answers, which the AI gives and the teacher checks. */
const shownWords = (question: ExamPaperQuestion) => mergeWords([
  question.prompt, ...question.choices.map((choice) => choice.text), ...question.pairs.map((pair) => pair.left),
  ...(question.type === 'matching' ? question.pairs.map((pair) => pair.right) : []),
  ...question.sentences, ...question.table.columns, ...question.table.rows.flat(),
].join('\n').replace(/[{}]/gu, ''));

/** Where each entry begins, all in the paper's order: the best places together, -1 for one found nowhere. */
function placesOf(entries: Entry[], pieces: ConvertPiece[]): number[] {
  const starts = entries.map((entry) => {
    if (!entry.questions) return new Set(mergeWords(entry.title));
    const { made } = entry.questions[0];
    const first = mergeWords(made.prompt.split('\n').find((line) => mergeWords(line).length) ?? '');
    return new Set(first.length ? first : shownWords(made));
  });
  const width = pieces.length + 1;
  const best = Array.from({ length: entries.length + 1 }, () => new Float64Array(width));
  // Two exercises may begin alike (« Je complète »): the table that has the question's other words too is its own.
  const whole = entries.map((entry) => new Set(entry.questions?.flatMap(({ made }) => shownWords(made)) ?? []));
  const scores = starts.map((words, entry) => pieces.map((piece) => {
    const score = beginsAt(words, piece);
    if (!score || piece.kind !== 'table' || !whole[entry].size) return score;
    const there = new Set(piece.words);
    return score + 0.2 * ([...whole[entry]].filter((word) => there.has(word)).length / whole[entry].size);
  }));
  // One table may hold several questions; a paragraph begins one.
  const next = (at: number) => (pieces[at].kind === 'table' ? at : at + 1);
  for (let entry = entries.length - 1; entry >= 0; entry--) {
    for (let at = pieces.length; at >= 0; at--) {
      let value = best[entry + 1][at];
      if (at < pieces.length) {
        value = Math.max(value, best[entry][at + 1]);
        if (scores[entry][at]) value = Math.max(value, scores[entry][at] + best[entry + 1][next(at)]);
      }
      best[entry][at] = value;
    }
  }
  const places: number[] = [];
  let at = 0;
  for (let entry = 0; entry < entries.length; entry++) {
    let place = -1;
    for (let from = at; from < pieces.length && best[entry][at] > best[entry + 1][at] + 1e-9; from++) {
      if (scores[entry][from] && Math.abs(scores[entry][from] + best[entry + 1][next(from)] - best[entry][at]) < 1e-9) { place = from; break; }
    }
    places.push(place);
    if (place >= 0) at = next(place);
  }
  return places;
}

/** The words a piece says once its exercise's name, its lines' numbers and its marks are left out, and those marks. */
function saidBy(text: string) {
  const marks: number[] = [];
  const lines = text.split(/\n|\u2028/u).map((line) => {
    const mark = writtenPoints(line);
    if (mark) marks.push(mark.value);
    const said = mark ? `${line.slice(0, mark.start)} ${line.slice(mark.end)}` : line;
    const own = said.replace(EXERCISE_NAME, '');
    // « 1/ Cite », « ١) أذكر »: written in a way the words' own reading does not leave out.
    return own.slice(leadingNumber(own)?.text.length ?? 0);
  });
  return { words: mergeWords(lines.join('\n')), marks };
}
/** A word whose loss is told: a letter or two may be a label the question prints for itself. */
const telling = (word: string) => word.length > 2 || /\p{N}/u.test(word);
/** « Document 1 », « الوثيقة 2 : … »: a line that names a picture, and asks nothing. */
const PICTURE_NAME = /^\s*(?:documents?|docs?|figures?|fig|schémas?|images?|photos?|(?:ال)?وثيقة|(?:ال)?شكل|(?:ال)?صورة)\.?\s*(?:n\s*[°º]\s*)?\p{N}/iu;
const letters = (text: string) => fold(text).replace(/[^\p{L}\p{N}]+/gu, '');
/** The AI's reading set against the writing: each question where it stands, with what it takes and whether to doubt it. */
export function readConversion(writing: ConvertWriting, read: ExamPaperImport): Conversion {
  const { paper, pieces } = writing;
  const entries: Entry[] = read.parts.flatMap((part) => {
    const groups: Extract<Entry, { questions: unknown[] }>[] = [];
    for (const question of part.questions as CutQuestion[]) {
      const own = asked(question);
      if (question.sub && groups.length) {
        const { questions } = groups.at(-1)!;
        // A title over sub-questions has no room to answer in, but for the lines the paper prints.
        if (questions.length === 1) questions[0] = { ...questions[0], made: { ...questions[0].made, lines: questions[0].read.lines } };
        questions.push(own);
      }
      else groups.push({ questions: [{ ...own, made: withoutSub(own.made) }] });
    }
    return [...(part.title.trim() ? [{ title: part.title.trim() }] : []), ...groups];
  });
  const places = placesOf(entries, pieces);
  const source = new Set(pieces.flatMap((piece) => piece.words));
  const passage = new Set(read.text ? mergeWords(`${read.text.title}\n${read.text.body}`) : []);
  const inPassage = (piece: ConvertPiece) => piece.words.length > 3 && piece.words.filter((word) => passage.has(word)).length >= piece.words.length * 0.6;

  const over = [...laidOver(writing).values()];
  const items: ConvertItem[] = [];
  let unplaced = 0;
  for (let index = 0; index < entries.length;) {
    const at = places[index];
    if (at < 0) { unplaced += entries[index].questions?.length ?? 0; index += 1; continue; }
    const together = [entries[index]];
    while (places[index + together.length] === at || (places[index + together.length] === -1 && places.slice(index + together.length).find((place) => place >= 0) === at)) together.push(entries[index + together.length]);
    index += together.length;
    const first = pieces[at];
    const block = paper.freeBlocks!.find((one) => one.id === first.blockId)!;
    // « Exercice 1 : Je complète » over a table's questions is their own first line, not a part's title.
    const title = together.find((entry) => entry.title !== undefined && !(block.kind === 'table' && together.some((one) => one.questions) && isHeading(entry.title, block)))?.title ?? null;
    // Up to the next question, or the next exercise when the AI read none in it.
    const following = places.slice(index).find((place) => place >= 0) ?? pieces.length;
    const other = pieces.findIndex((piece, step) => step > at && step < following && exerciseOf(piece) !== null);
    const next = other < 0 ? following : other;
    const { own, drawings, left } = withWritten(writing, together.flatMap((entry) => entry.questions ?? []), { at, next });
    // « Exercice 1 : Je complète » on a line of the writing: the question that begins there keeps it.
    if (own.length && title === null && first.kind === 'text' && exerciseNumber(first.text) !== null) own[0] = { ...own[0], made: headedBy(own[0].made, withoutMarks(first.text)) };
    const made = own.map(({ made: question }) => question);
    const written = title !== null && !own.length ? writtenPoints(first.text) : null;
    const heading = title !== null && first.kind === 'table' ? first.text.split('\n').find((line) => beginsAt(new Set(mergeWords(title)), { ...first, words: mergeWords(line) })) : undefined;
    const planned = title !== null ? (first.kind === 'text' ? paragraphStyle(textOf(paper, first.blockId), first.paragraph).points : undefined) ?? written?.value ?? (heading ? writtenPoints(heading)?.value : undefined) ?? 0 : 0;
    const item: ConvertItem = { key: `${first.blockId}:${first.start}:${items.length}`, title, planned, questions: made, at, taken: [at], placed: new Set(own.flatMap((question) => [...question.placed])), drawings, doubt: null };
    items.push(item);
    // A title takes its own line alone, and only when that line says nothing more.
    if (!own.length) {
      if (first.kind !== 'text' || first.words.some((word) => !mergeWords(title!).includes(word) && !mergeWords(written?.text ?? '').includes(word))) items.pop();
      continue;
    }

    // Its own words, those the paper prints beside it, and its pictures: what the writing under it is compared with.
    const has = new Set([...made.flatMap((question) => [...questionWords(question)]), ...mergeWords(title ?? ''), ...mergeWords(PRINTED_LABELS.join('\n'))]);
    const all = letters(JSON.stringify(made.map((question) => [question.prompt, question.expected, question.choices, question.pairs, question.sentences, question.table])));
    const grids = new Set(made.flatMap((question) => {
      const { columns, rows } = question.table;
      const two = question.pairs.map(({ left, right }) => [left, right]);
      return [columns.some((cell) => cell.trim()) ? [columns, ...rows] : rows, two, ...(question.type === 'chart' ? [[two.map(([one]) => one), two.map(([, other]) => other)]] : [])].map(gridKey);
    }));
    const operations = new Set(made.filter((question) => question.type === 'operations').flatMap((question) => question.pairs.map((pair) => mergeWords(pair.left).join(' '))));
    const { placed } = item;
    const lined = made.some((question) => question.lines > 0);
    let last = at;
    let words = false;
    let twice = false;
    let unheld = false;
    const priced = made.map((question) => question.points).filter((points) => points > 0);
    const given = new Set([...priced, priced.reduce((sum, points) => sum + points, 0), planned]);
    for (let step = at; step < next && pieces[step].stretch === first.stretch; step++) {
      const piece = pieces[step];
      const block = paper.freeBlocks!.find((one) => one.id === piece.blockId)!;
      let take: boolean;
      const drawing = drawings.get(step);
      if (block.kind === 'image') take = !block.foot && placed.has(piece.pictures[0]);
      else if (left.has(step)) take = false;
      else if (block.kind === 'lines') take = lined;
      // An exercise a table frames keeps its own passage: its question has all of it, or it stays written.
      else if (inPassage(piece) && !(step === at && block.kind === 'table')) take = false;
      else if (block.kind === 'table') {
        const rows = drawing ? block.rows.slice(0, block.rows.length - drawing.rows.length) : block.rows;
        const { words: said, marks } = saidBy(rows.flat().join('\n'));
        const numbers = said.some((word) => /\p{N}/u.test(word));
        const all = said.every((word) => has.has(word) || !telling(word)) && marks.every((mark) => given.has(mark) || (!priced.length && !planned));
        const pictured = drawing !== undefined || piece.pictures.every((picture) => placed.has(picture));
        // Where the question begins, a picture it has no place for stays on the paper under it.
        if (step === at && !pictured) unheld = true;
        take = all && (pictured || step === at)
          && (Boolean(piece.words.length) || Boolean(piece.pictures.length) || lined || made.some((question) => question.table.rows.length > 0))
          && (!numbers || step === at || drawing !== undefined || grids.has(gridKey(block.rows))
            || (operations.size > 0 && block.rows.flat().every((cell) => !cell.trim() || operations.has(mergeWords(cell).join(' ')))));
        // The same words left under the question would print twice.
        if (!take && all && said.length) twice = true;
        if (take && !priced.length && !planned && marks.length === 1) item.questions = shared(made, marks[0]);
      } else if (!piece.words.length) take = !letters(piece.text) || ANSWER_LINE.test(piece.text) || all.includes(letters(piece.text));
      else {
        const { words: said, marks } = saidBy(piece.text);
        const missing = said.filter((word) => !has.has(word));
        take = missing.length <= said.length / 2;
        // Its own line, with a word or a number the question does not have.
        if (take && (missing.some(telling) || (priced.length && marks.some((mark) => !given.has(mark))))) words = true;
        if (take && !priced.length && !planned && step === at && marks.length === 1) item.questions = shared(made, marks[0]);
      }
      const blank = block.kind === 'text' && !piece.text.trim();
      if (step === at && !take) words = true;
      if (take && step > at) item.taken.push(step);
      if (take && !blank) last = step;
    }
    // Blank lines past its last word are the writing's; what it leaves among its own words would change place.
    const within = item.taken.filter((step) => step <= last);
    const held = new Set(within);
    item.taken = within;
    // Its words gone, what is drawn over them would point at nothing.
    if (over.some(({ under }) => under.some((step) => held.has(step) && pieces[step].text.trim()))) unheld = true;
    const passedOver = pieces.slice(at, last + 1).some((piece, step) => !held.has(at + step) && !inPassage(piece) && Boolean(piece.text.trim() || piece.kind !== 'text'));
    const invented = made.flatMap(shownWords).some((word) => !source.has(word) && !mergeWords(PRINTED_LABELS.join('\n')).includes(word) && telling(word));
    const unsure = made.find((question) => !LOOKED_AT.includes(question.review))?.review as ConvertDoubt | undefined;
    item.doubt = words || invented ? 'words' : unsure ?? (unheld ? 'picture' : null) ?? (twice ? 'table' : null) ?? (passedOver ? 'order' : null);
  }
  const marked = items.some((item) => item.taken.some((step) => saidBy(pieces[step].text).marks.length
    || (pieces[step].kind === 'text' && paragraphStyle(textOf(paper, pieces[step].blockId), pieces[step].paragraph).points)));
  return { writing, items: withShares(paper, writing, items), unplaced, hiddenPoints: marked && !examPaperShowsPoints(paper.header) };
}

/**
 * The questions with what the writing itself says of their pictures and
 * numbered lines, over the pieces from the one they begin at up to the next
 * question. `drawings`: the tables, or their last rows, that stay written
 * under them; `left`: the pieces they leave as they are.
 */
function withWritten({ paper, pieces, pictures }: ConvertWriting, questions: Asked[], { at, next }: { at: number; next: number }) {
  const drawings = new Map<number, FreeTableBlock>();
  const left = new Set<number>();
  if (!questions.length) return { own: questions, drawings, left };
  const blockOf = (piece: ConvertPiece) => paper.freeBlocks!.find((one) => one.id === piece.blockId)!;
  const steps = Array.from({ length: next - at }, (_, step) => at + step).filter((step) => pieces[step].stretch === pieces[at].stretch);

  // A picture that stands elsewhere is not theirs, and would print twice: another exercise's, one before their words,
  // one in a table of other words. One laid over the words is tied to them, and no question's own; one at the foot of
  // the page is the page's, wherever its words are (as `answeredOn` has it).
  const atFoot = (block: FreeBlock) => block.kind === 'image' && block.foot === true;
  const free = (piece: ConvertPiece) => !('over' in blockOf(piece)) && !atFoot(blockOf(piece));
  const known = new Set(questions.flatMap(({ made }) => [...questionWords(made)]));
  const theirs = (step: number) => step === at || pieces[step].kind !== 'table' || saidBy(pieces[step].text).words.every((word) => !telling(word) || known.has(word));
  const near = new Set(steps.filter((step) => free(pieces[step]) && theirs(step)).flatMap((step) => pieces[step].pictures));
  const pictureOf = (number: number) => pictures[number - 1];
  // The writing a row at a time, and the words of another question between one and a picture: those after it up to
  // the picture's row, or from there down to it. A line the AI left out is one, unless it only names the picture.
  const rows = steps.flatMap((step) => {
    const piece = pieces[step];
    const block = blockOf(piece);
    if (block.kind !== 'table') return [{ step, row: 0, lines: [piece.listed && piece.text.trim() ? `${piece.listed}. ${piece.text}` : piece.text] }];
    return block.rows.map((cells, row) => ({ step, row, lines: cells.flatMap((cell) => cell.split(/\n|\u2028/u)) }));
  });
  const rowsOf = (number: number) => rows.flatMap(({ step, row }, at) => {
    const block = blockOf(pieces[step]);
    return pieces[step].pictures.some((picture, index) => picture === number && (block.kind !== 'table' || block.pictures![index].row === row)) ? [at] : [];
  });
  const othersBefore = ({ made }: Asked, places: readonly number[]) => {
    const words = new Set(mergeWords(made.prompt.split('\n').find((line) => mergeWords(line).length) ?? ''));
    let begin = { row: 0, line: 0, score: 0 };
    rows.forEach(({ lines }, row) => lines.forEach((line, at) => { const score = beginsAt(words, { words: mergeWords(line) }); if (score > begin.score) begin = { row, line: at, score }; }));
    const place = [...places].sort((a, b) => Math.abs(a - begin.row) - Math.abs(b - begin.row))[0];
    if (place === undefined || place === begin.row) return [];
    const under = place > begin.row;
    const between = rows.slice(Math.min(place, begin.row), Math.max(place, begin.row) + 1)
      .flatMap((each) => (each !== rows[begin.row] ? each.lines : under ? each.lines.slice(begin.line + 1) : each.lines.slice(0, begin.line)));
    const said = questionWords(made);
    return between.filter((line) => {
      const { words: there } = saidBy(line);
      return there.length > 0 && !PICTURE_NAME.test(line) && there.filter((word) => !said.has(word)).length > there.length / 2;
    });
  };
  const standsWith = (question: Asked, picture: number) => !othersBefore(question, rowsOf(picture)).length;
  // Under another question's number it is that one's, whichever the AI gave it to.
  const stranger = (question: Asked, picture: number) => !near.has(picture) || othersBefore(question, rowsOf(picture)).some((line) => leadingNumber(line) !== null);
  let own = questions.map((question) => withoutFrame(withoutStrangers(question, (picture) => stranger(question, picture)), pictureOf, standsWith));

  const settled = new Set<string>();
  // Unnumbered lines typed under a question are its own to keep, whatever a drawing has.
  const room = steps.filter((step) => pieces[step].kind === 'lines' || (pieces[step].kind === 'text' && !pieces[step].listed && ANSWER_LINE.test(pieces[step].text))).length;
  for (const step of steps) {
    const piece = pieces[step];
    const block = blockOf(piece);
    if (atFoot(block)) continue;
    if (block.kind === 'image' && !own.some((question) => question.placed.has(piece.pictures[0]))) {
      // It stays under them as it is: neither a figure drawn again by the AI nor lines ruled in its place print beside it.
      const place = rows.findIndex((row) => row.step === step);
      const theirs = (question: Asked) => !othersBefore(question, [place]).length;
      const redrawn = own.findIndex((question) => question.made.shape && theirs(question));
      const ruled = own.findIndex((question) => question.made.ruling === 'seyes' && theirs(question));
      const lined = ruled >= 0 && block.width >= LINES_PICTURE.width && block.ratio >= LINES_PICTURE.ratio;
      own = own.map((question, index) => {
        if (index === redrawn) return withoutShape(question);
        if (own.length === 1 && question.made.type === 'figure' && theirs(question)) return withoutFrame(question, pictureOf, standsWith, true);
        if (lined && index === ruled) { const { ruling: _ruling, ...made } = question.made; return { ...question, made: { ...made, lines: 0 } }; }
        return question;
      });
    } else if (block.kind === 'table') {
      const from = drawingRow(block);
      const drawing = from !== null && (from > 0 || step > at) ? drawingOf(block, from) : null;
      const said = drawing ? saidBy(block.rows.slice(0, from!).flat().join('\n')).words : [];
      const theirs = step === at || said.every((word) => !telling(word) || own.some(({ made }) => questionWords(made).has(word)));
      if (drawing && theirs) {
        const numbers = new Set(piece.pictures.slice(-(drawing.pictures?.length ?? 0)));
        const lines = room + block.rows.slice(0, from!).flat().join('\n').split('\n').filter((line) => ANSWER_LINE.test(line)).length;
        const over = own.map((question, index) => overDrawing(question, drawing, numbers, { last: index === own.length - 1, lines }));
        if (over.every((question) => question !== null)) {
          // A picture over the drawing's own rows still goes to the question it stands with.
          own = withTableParts(over, { ...block, rows: block.rows.slice(0, from!), pictures: block.pictures!.filter((picture) => picture.row < from!) }, piece.pictures, pictureOf);
          if (step === at) own = withExercise(own, { ...block, rows: block.rows.slice(0, from!) }, piece.pictures);
          if (from) drawings.set(step, drawing); else left.add(step);
          settled.add(own.at(-1)!.made.id);
          continue;
        }
      }
      if (step !== at) continue;
      own = withExercise(own, block, piece.pictures);
      const before = own;
      own = withTableParts(own, block, piece.pictures, pictureOf);
      own.forEach((question, index) => { if (question.placed.size > before[index].placed.size) settled.add(question.made.id); });
    } else if (block.kind === 'text') {
      const line = piece.listed && ANSWER_LINE.test(piece.text) ? `${piece.listed}. ${piece.text.trim()}` : piece.text;
      const labels = slotsOf(line);
      if (!labels.length) continue;
      const owner = Math.max(0, own.findLastIndex(({ made }) => steps.some((one) => one <= step && beginsAt(new Set(mergeWords(made.prompt.split('\n')[0])), pieces[one]))));
      const { made } = own[owner];
      if (holdsSlots(made, labels)) continue;
      // Under words alone they are its next lines; under a picture or rows of its own they stay where they are.
      const plain = ['short_answer', 'writing', 'fill_blank'].includes(made.type) && !made.image && !near.size;
      const filled = plain ? withSlots(made, [line], room) : { ...made, lines: Math.min(made.lines, room) };
      if (!holdsSlots(filled, labels)) left.add(step);
      own = own.map((question, index) => (index === owner ? { ...question, made: filled } : question));
    }
  }
  // The AI could not copy a picture that the paper keeps itself: nothing is left to check about it.
  own = own.map((one) => {
    const question = withoutFrame(one, pictureOf, standsWith);
    const { review, ...made } = question.made;
    return settled.has(made.id) && (review === 'picture' || review === 'drawing') ? { ...question, made } : question;
  });
  return { own, drawings, left };
}

const textOf = (paper: ExamPaper, id: string) => paper.freeBlocks!.find((block) => block.id === id) as FreeTextBlock;

/** Points for the questions that print none: their line's marks, their share of their title's, then of what the exam has left. */
function withShares(paper: ExamPaper, { pieces }: ConvertWriting, items: ConvertItem[]): ConvertItem[] {
  const priced = items.map((item) => {
    if (item.questions.some((question) => question.points > 0)) return item;
    const marks = item.taken.reduce((sum, step) => sum + (pieces[step].kind === 'text' ? paragraphStyle(textOf(paper, pieces[step].blockId), pieces[step].paragraph).points ?? 0 : 0), 0);
    return marks ? { ...item, questions: shared(item.questions, marks) } : item;
  });
  const total = (some: ConvertItem[]) => some.flatMap((item) => item.questions).reduce((sum, question) => sum + question.points, 0);
  const next = [...priced];
  priced.forEach((title, index) => {
    if (title.title === null || !title.planned) return;
    const end = priced.findIndex((item, at) => at > index && item.title !== null);
    const under = priced.slice(index, end < 0 ? priced.length : end);
    const questions = shared(under.flatMap((item) => item.questions), title.planned - total(under));
    let at = 0;
    under.forEach((item, step) => { next[index + step] = { ...item, questions: item.questions.map(() => questions[at++]) }; });
  });
  const rest = shared(next.flatMap((item) => item.questions), roundPoints(paper.header.totalPoints - paperPoints(paper) - total(next)), true);
  let at = 0;
  return next.map((item) => ({ ...item, questions: item.questions.map(() => rest[at++]) }));
}
/** A question over sub-questions takes no points: theirs are its own. */
function shared(questions: ExamPaperQuestion[], points: number, always = false) {
  if (!always && points <= 0) return questions;
  const heads = new Set(questions.filter((question, index) => !question.sub && questions[index + 1]?.sub).map((question) => question.id));
  const { questions: priced, spread } = withPoints(questions, points, heads);
  return spread || always ? priced : questions;
}

/** Ticked to start with: every question read without a doubt. */
export const certainItems = ({ items }: Conversion) => new Set(items.filter((item) => item.questions.length && !item.doubt).map((item) => item.key));

/** The first line of a question left as written (« 6) Trace », « Exercice 2 : Trace »), as a question with no answer room: null when no number begins it. */
function numberedLine(paper: ExamPaper, piece: ConvertPiece, questions: ExamPaperQuestion[]): ExamPaperQuestion | null {
  if (piece.kind !== 'text') return null;
  const block = textOf(paper, piece.blockId);
  const number = leadingNumber(piece.text);
  // An exercise's marks are printed by the question; its name with no words after it stays as it is.
  const named = !number && exerciseNumber(piece.text) !== null ? EXERCISE_NAME.exec(piece.text)![0].length : 0;
  const marks = named ? writtenPoints(piece.text) : null;
  const end = marks && marks.end === piece.text.trimEnd().length ? marks.start : piece.text.length;
  if (named && !piece.text.slice(named, end).trim()) return null;
  if (!number && !named && paragraphStyle(block, piece.paragraph).list !== 'number') return null;
  const source = convertSource(paper, { partId: block.partId, beforeQuestionId: block.beforeQuestionId, id: block.id, start: piece.start + (number?.text.length ?? 0), end: piece.start + end });
  if (!source) return null;
  const points = roundPoints(questions.reduce((sum, question) => sum + question.points, 0)) || 1;
  const { question, refused } = proposeQuestion(source, 'short_answer', { recognise: false, points });
  return refused ? null : { ...question, lines: 0 };
}
/** Whether every titled part of the writing numbers its questions from 1 again. */
function numbersRestart(items: ConvertItem[], pieces: ConvertPiece[]) {
  const firsts: (number | undefined)[] = [];
  for (const item of items) {
    if (item.title !== null) firsts.push(undefined);
    if (!firsts.length || firsts.at(-1) !== undefined || !item.questions.length) continue;
    const lines = pieces[item.at].text.split('\n').slice(item.title !== null ? 1 : 0);
    firsts[firsts.length - 1] = lines.map((line) => leadingNumber(line)?.value).find((value) => value !== undefined);
  }
  const numbered = firsts.filter((value) => value !== undefined);
  return numbered.length > 1 && numbered.every((value) => value === 1);
}

const exerciseOf = (piece: ConvertPiece) => exerciseIn(piece.text.split('\n').find((line) => line.trim()) ?? '');

/**
 * What a group's exercises are worth together, as their headings say, when
 * one of them stays as it was written: its part's questions alone would print
 * less. 0 when they say it already, or when a heading gives no marks.
 */
function groupPoints(pieces: ConvertPiece[], taken: (at: number) => boolean, from: number, to: number) {
  const named = pieces.flatMap((piece, at) => { const exercise = at >= from && at < to ? exerciseOf(piece) : null; return exercise ? [{ at, points: exercise.points }] : []; });
  return named.every(({ points }) => points > 0) && named.some(({ at }) => !taken(at)) ? named.reduce((sum, { points }) => sum + points, 0) : 0;
}

/**
 * Where exercises are numbered from 1 again (a French paper, then an Arabic
 * one in the same file): `groups`, the pieces each group begins at, none on a
 * paper of one series; `starts`, those a part is to begin at, as no title
 * taken for a part's begins one there. A group the teacher leaves as written
 * is a part all the same, the first one too, or its marks would count in
 * another's.
 */
function groupStarts(pieces: ConvertPiece[], items: readonly ConvertItem[], on: ReadonlySet<ConvertItem>): { groups: number[]; starts: Set<number> } {
  if (![...on].some((item) => item.questions.length)) return { groups: [], starts: new Set() };
  const groups: number[] = [];
  const starts = new Set<number>();
  const begin = (after: number, at: number) => {
    const titles = items.filter((item) => item.title !== null && item.at > after && item.at <= at);
    const taken = titles.findLast((item) => on.has(item));
    // At its title, when no question under it is taken and the title stays as written.
    const start = (taken ?? titles[0])?.at ?? at;
    groups.push(start);
    if (!taken) starts.add(start);
  };
  let first = -1;
  let before = -1;
  pieces.forEach((piece, at) => {
    const named = exerciseOf(piece);
    if (!named) return;
    if (before < 0) first = at;
    else if (named.first) begin(before, at);
    before = at;
  });
  if (!groups.length) return { groups, starts };
  const [second] = groups;
  begin(-1, first);
  // With a question taken in it, the first group has its part already.
  if ([...on].some((item) => item.at < second)) starts.delete(groups.at(-1)!);
  return { groups: groups.sort((a, b) => a - b), starts };
}

export type ConvertRefusal = 'parts' | 'questions' | 'size';
/** The paper with the ticked questions in their words' place, as one change; everything else as it was written. */
export function withConversion({ writing: { paper, pieces }, items }: Conversion, chosen: ReadonlySet<string>, options: { showPoints?: boolean } = {}): ExamPaper | ConvertRefusal {
  // A title becomes a part's when a question under it is taken.
  const on = new Set(items.filter((item, index) => {
    if (item.questions.length) return chosen.has(item.key);
    const end = items.findIndex((other, at) => at > index && other.title !== null);
    return items.slice(index + 1, end < 0 ? items.length : end).some((other) => chosen.has(other.key));
  }));
  const converted = [...on].some((item) => item.questions.length);
  // Left as written among questions the paper numbers, « 6) Trace » would print beside another 6: its line alone
  // becomes a question, with its own words and look, and all that stands under it stays as it is.
  const left = converted ? items.flatMap((item) => {
    const own = !on.has(item) && item.questions.length && item.title === null ? numberedLine(paper, pieces[item.at], item.questions) : null;
    return own ? [{ ...item, questions: [own], taken: [item.at], placed: new Set<number>(), drawings: new Map<number, FreeTableBlock>() }] : [];
  }) : [];
  const placedItems = [...on, ...left];
  const begins = new Map(placedItems.map((item) => [item.at, item]));
  const taken = new Map(placedItems.flatMap((item) => item.taken.map((at) => [at, item] as const)));
  // A question already on the paper stays in its own part.
  const { groups, starts } = questionCount(paper) ? { groups: [], starts: new Set<number>() } : groupStarts(pieces, items, on);
  const parts: ExamPaperPart[] = [];
  const freeBlocks: FreeBlock[] = [];
  let waiting: FreeBlock[] = [];
  let part: ExamPaperPart | null = null;
  let vacant = false;
  /** The parts a group of exercises begins, and at which piece. */
  const begun = new Map<string, number>();
  const settle = (beforeQuestionId: string | null) => {
    freeBlocks.push(...waiting.map((block) => ({ ...block, partId: part?.id ?? null, beforeQuestionId })));
    waiting = [];
  };
  const open = (next: ExamPaperPart) => { settle(null); part = next; parts.push(next); };
  const add = (question: ExamPaperQuestion) => {
    if (!part) open(createPart());
    settle(question.id);
    part!.questions.push(question);
    vacant = false;
  };
  const place = (item: ConvertItem) => {
    if (item.title !== null) {
      if (part && vacant) Object.assign(part, { title: item.title.slice(0, EXAM_PAPER_LIMITS.partTitle), planned: item.planned });
      else open(createPart(item.title.slice(0, EXAM_PAPER_LIMITS.partTitle), item.planned));
      if (groups.includes(item.at)) begun.set(part!.id, item.at);
      vacant = false;
    }
    const from = item.taken.flatMap((at) => {
      const { blockId, start, end } = pieces[at];
      const block = paper.freeBlocks?.find((each) => each.id === blockId);
      return block?.kind === 'text' ? [{ block, start, end }] : [];
    });
    item.questions.forEach((question) => add(withWritingLook(question, from)));
    waiting.push(...loose.filter((one) => one.item === item).map((one) => alone(one.block)));
    loose = loose.filter((one) => one.item !== item);
  };
  // A drawing whose words are taken stands under their question, as a picture on its own.
  const over = laidOver({ paper, pieces });
  let loose: { block: FreeBlock; item: ConvertItem }[] = [];
  const alone = (block: FreeBlock): FreeBlock => {
    if (block.kind !== 'image') return block;
    const { over: _over, inset: _inset, ...rest } = block;
    return { ...rest, width: sizeImage(rest, block.width) };
  };
  const begin = (at: number) => { if (starts.has(at)) { open(createPart()); begun.set(part!.id, at); vacant = true; } };
  const plain = (block: FreeTextBlock, paragraph: number) => {
    const { points, pageBreak } = paragraphStyle(block, paragraph);
    return !block.paragraphs[paragraph].trim() && !points && !pageBreak;
  };

  let step = 0;
  for (const unit of paperUnits(paper)) {
    if (unit.kind === 'title') {
      open({ ...unit.part, questions: [] });
      vacant = !unit.part.title.trim() && !unit.part.planned && !unit.part.questions.length;
      continue;
    }
    if (unit.kind === 'question') { add(unit.question); continue; }
    if (!('block' in unit)) continue;
    const { block } = unit;
    const own: number[] = [];
    while (pieces[step]?.blockId === block.id) own.push(step++);
    if (block.kind !== 'text' || !own.some((at) => taken.has(at) || starts.has(at))) {
      if (own.length) begin(own[0]);
      const item = own.length ? begins.get(own[0]) : undefined;
      if (item) place(item);
      const by = own.length ? taken.get(own[0]) : undefined;
      const above = over.get(block.id)?.held.find((at) => taken.has(at) && pieces[at].text.trim());
      if (above !== undefined) {
        const item = taken.get(above)!;
        // Its question is on the paper already, or comes with the words.
        if (item.at < own[0]) waiting.push(alone(block)); else loose.push({ block, item });
        vacant = false;
        continue;
      }
      if (!by) { waiting.push(block); vacant = false; continue; }
      // The table gone, its drawing stays as it was; and so does a picture none of its questions holds.
      const drawing = by.drawings.get(own[0]);
      if (block.kind === 'table') waiting.push(...(drawing ? [drawing] : leftPictures(block, pieces[own[0]].pictures, by.placed)));
      continue;
    }
    let first = true;
    let run: ConvertPiece[] = [];
    /** The paragraphs left between two questions, without the empty lines that only kept them apart. */
    const write = (after: boolean, before: boolean) => {
      while (before && run.length && plain(block, run[0].paragraph)) run.shift();
      while (after && run.length && plain(block, run.at(-1)!.paragraph)) run.pop();
      if (run.length) {
        const slice = sliceWriting(block, run[0].start, run.at(-1)!.end);
        waiting.push(first ? { ...slice, id: block.id } : { ...slice, id: newPaperId() });
        first = false;
        vacant = false;
      }
      run = [];
    };
    let cut = false;
    for (const at of own) {
      const piece = pieces[at];
      if (starts.has(at)) { write(true, cut); cut = true; begin(at); }
      if (!taken.has(at)) { run.push(piece); continue; }
      write(true, cut);
      cut = true;
      // A new page begins with an empty line of its own: a question's instruction has no page break.
      if (paragraphStyle(block, piece.paragraph).pageBreak) waiting.push({ kind: 'text', id: newPaperId(), partId: null, beforeQuestionId: null, paragraphs: [''], layout: [{ index: 0, pageBreak: true }] });
      const item = begins.get(at);
      if (item) place(item);
    }
    write(false, cut);
  }
  // Never a drawing lost with its words.
  waiting.push(...loose.map((one) => alone(one.block)));
  settle(null);
  const titles = [...on].flatMap((item) => (item.title !== null ? [item.at] : []));
  if (groups.length) {
    if (parts[0] && !begun.has(parts[0].id)) begun.set(parts[0].id, 0);
    const from = [...groups, ...titles].sort((a, b) => a - b);
    for (const each of parts) {
      const start = begun.get(each.id);
      if (start === undefined || each.planned || !each.questions.length) continue;
      each.planned = groupPoints(pieces, (at) => taken.has(at), start, from.find((at) => at > start) ?? pieces.length);
    }
  }
  const kept = parts.filter((item) => item.questions.length || item.title.trim() || item.planned || freeBlocks.some((block) => block.partId === item.id));
  // A title among a group's exercises goes on from the numbers before it: only titles that each begin a group say they restart.
  const restarts = converted && !questionCount(paper) && (starts.size > 0 || (groups.length > 0 && titles.every((at) => groups.includes(at))) || numbersRestart(items.filter((item) => on.has(item)), pieces));
  const made: ExamPaper = { ...paper, header: { ...paper.header, ...(restarts ? { numbering: 'part' as const } : {}), ...(options.showPoints && converted ? { showPoints: true } : {}) }, parts: on.size ? kept : parts, freeBlocks };
  // « Exercice 1 : » over each question that does not name itself; a paper that had some keeps the numbers the teacher has.
  const next = converted && !questionCount(paper) ? withExercisesNamed(made) : made;
  if (next.parts.length > EXAM_PAPER_LIMITS.parts) return 'parts';
  if (questionCount(next) > EXAM_PAPER_LIMITS.questions) return 'questions';
  return spanFits(next) && paperPictureCount(next) <= EXAM_PAPER_LIMITS.images && paperItemPictureCount(next) <= EXAM_PAPER_LIMITS.itemPictures ? next : 'size';
}
