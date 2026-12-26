import {
  EXAM_PAPER_IMPORT_LIMITS, EXAM_PAPER_LIMITS, FREE_IMAGE_MM, examPaperPictureMark, examPaperShowsPoints, paperItemPictureCount, paperPictureCount,
  type ExamPaper, type ExamPaperImport, type ExamPaperPart, type ExamPaperQuestion, type ExamPaperReview, type FreeBlock, type FreeImageCrop, type FreeTextBlock,
} from '@sms/contracts';
import { createPart, newPaperId, paperPoints, questionCount, roundHalf, withoutSub } from './examPaperModel';
import { importedQuestion, withPoints } from './paperImport';
import { fold, gridKey, LINES_PICTURE, mergeWords, PRINTED_LABELS, questionWords } from './paperImportMerge';
import type { CutQuestion } from './paperImportPictures';
import { paperUnits, spanFits } from './paperSpan';
import { withWritingLook } from './questionLooks';
import { freeValue, paragraphStyle, sliceWriting } from './writingFormat';
import { ANSWER_LINE, convertSource, leadingNumber, proposeQuestion, writtenPoints } from './writingQuestion';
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
  /** The pictures it holds, by the number the AI is shown; 0 for one it is not. */
  pictures: number[];
  /** Between which of the paper's own questions and titles it stands: a question never takes writing across one. */
  stretch: number;
};
export type ConvertPicture = { src: string; crop?: FreeImageCrop; width: number };
export type ConvertWriting = { paper: ExamPaper; text: string; pieces: ConvertPiece[]; pictures: ConvertPicture[] };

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
        piece(text, { paragraph, start, end: start + text.length });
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
        return [cell.replace(/\s+/gu, ' ').trim(), ...marks].filter(Boolean).join(' ');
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

type Entry = { title: string; questions?: undefined } | { title?: undefined; questions: { made: ExamPaperQuestion; read: CutQuestion }[] };

/** The words of a question a pupil reads: not its answers, which the AI gives and the teacher checks. */
const shownWords = (question: ExamPaperQuestion) => mergeWords([
  question.prompt, ...question.choices.map((choice) => choice.text), ...question.pairs.map((pair) => pair.left),
  ...(question.type === 'matching' ? question.pairs.map((pair) => pair.right) : []),
  ...question.sentences, ...question.table.columns, ...question.table.rows.flat(),
].join('\n').replace(/[{}]/gu, ''));

/** How surely an entry begins at a piece: 0 when it does not. */
function beginsAt(words: ReadonlySet<string>, piece: ConvertPiece) {
  if (!words.size || !piece.words.length) return 0;
  const there = new Set(piece.words);
  const shared = [...words].filter((word) => there.has(word)).length;
  const covered = shared / words.size;
  return covered < 0.6 ? 0 : covered * 0.8 + (shared / there.size) * 0.2;
}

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
  const scores = starts.map((words) => pieces.map((piece) => beginsAt(words, piece)));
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

/** « Exercice 2 : », « تمرين 2 - »: how a paper names an exercise, which the question's own number stands for. */
const EXERCISE_NAME = /^\s*(?:exercices?|exercises?|ejercicios?|activit(?:é|e|y)s?|(?:ال)?تمرين|(?:ال)?نشاط)(?![\p{L}])\s*(?:n\s*[°º]|رقم)?\s*\p{N}*\s*[:.)\-–]*/iu;
/** The words a piece says once its exercise's name, its lines' numbers and its marks are left out, and those marks. */
function saidBy(text: string) {
  const marks: number[] = [];
  const lines = text.split(/\n|\u2028/u).map((line) => {
    const mark = writtenPoints(line);
    if (mark) marks.push(mark.value);
    const said = mark ? `${line.slice(0, mark.start)} ${line.slice(mark.end)}` : line;
    return said.replace(EXERCISE_NAME, '');
  });
  return { words: mergeWords(lines.join('\n')), marks };
}
/** A word whose loss is told: a letter or two may be a label the question prints for itself. */
const telling = (word: string) => word.length > 2 || /\p{N}/u.test(word);
const letters = (text: string) => fold(text).replace(/[^\p{L}\p{N}]+/gu, '');
/** The pictures the AI set in a question: its own, its items', its lines'. */
const picturesOf = (question: CutQuestion) => [
  ...question.choices.map((choice) => choice.picture), ...question.pairs.flatMap((pair) => [pair.leftPicture, pair.rightPicture]),
  ...(question.linePictures ?? []), ...(question.image ? [question.pictures?.[0]] : []),
].filter((number): number is number => Boolean(number));

/** The AI's reading set against the writing: each question where it stands, with what it takes and whether to doubt it. */
export function readConversion(writing: ConvertWriting, read: ExamPaperImport): Conversion {
  const { paper, pieces } = writing;
  const entries: Entry[] = read.parts.flatMap((part) => {
    const groups: Extract<Entry, { questions: unknown[] }>[] = [];
    for (const question of part.questions as CutQuestion[]) {
      const own = { made: importedQuestion(question), read: question };
      if (question.sub && groups.length) groups.at(-1)!.questions.push(own);
      else groups.push({ questions: [{ ...own, made: withoutSub(own.made) }] });
    }
    return [...(part.title.trim() ? [{ title: part.title.trim() }] : []), ...groups];
  });
  const places = placesOf(entries, pieces);
  const source = new Set(pieces.flatMap((piece) => piece.words));
  const passage = new Set(read.text ? mergeWords(`${read.text.title}\n${read.text.body}`) : []);
  const inPassage = (piece: ConvertPiece) => piece.words.length > 3 && piece.words.filter((word) => passage.has(word)).length >= piece.words.length * 0.6;

  const items: ConvertItem[] = [];
  let unplaced = 0;
  for (let index = 0; index < entries.length;) {
    const at = places[index];
    if (at < 0) { unplaced += entries[index].questions?.length ?? 0; index += 1; continue; }
    const together = [entries[index]];
    while (places[index + together.length] === at || (places[index + together.length] === -1 && places.slice(index + together.length).find((place) => place >= 0) === at)) together.push(entries[index + together.length]);
    index += together.length;
    const title = together.find((entry) => entry.title !== undefined)?.title ?? null;
    const own = together.flatMap((entry) => entry.questions ?? []);
    const made = own.map(({ made: question }) => question);
    const first = pieces[at];
    const written = title !== null && !own.length ? writtenPoints(first.text) : null;
    const heading = title !== null && first.kind === 'table' ? first.text.split('\n').find((line) => beginsAt(new Set(mergeWords(title)), { ...first, words: mergeWords(line) })) : undefined;
    const planned = title !== null ? (first.kind === 'text' ? paragraphStyle(textOf(paper, first.blockId), first.paragraph).points : undefined) ?? written?.value ?? (heading ? writtenPoints(heading)?.value : undefined) ?? 0 : 0;
    const item: ConvertItem = { key: `${first.blockId}:${first.start}:${items.length}`, title, planned, questions: made, at, taken: [at], doubt: null };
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
    const placed = new Set(own.flatMap(({ read: question }) => picturesOf(question)));
    const lined = made.some((question) => question.lines > 0);
    let redrawn = made.filter((question) => question.shape).length;
    let ruled = made.some((question) => question.ruling === 'seyes');
    const next = places.slice(index).find((place) => place >= 0) ?? pieces.length;
    let last = at;
    let words = false;
    let twice = false;
    const priced = made.map((question) => question.points).filter((points) => points > 0);
    const given = new Set([...priced, priced.reduce((sum, points) => sum + points, 0), planned]);
    for (let step = at; step < next && pieces[step].stretch === first.stretch; step++) {
      const piece = pieces[step];
      const block = paper.freeBlocks!.find((one) => one.id === piece.blockId)!;
      let take: boolean;
      if (block.kind === 'image') {
        take = placed.has(piece.pictures[0]);
        if (!take && redrawn > 0) { take = true; redrawn -= 1; }
        if (!take && ruled && block.width >= LINES_PICTURE.width && block.ratio >= LINES_PICTURE.ratio) { take = true; ruled = false; }
      } else if (block.kind === 'lines') take = lined;
      else if (inPassage(piece)) take = false;
      else if (block.kind === 'table') {
        const { words: said, marks } = saidBy(piece.text);
        const numbers = said.some((word) => /\p{N}/u.test(word));
        const all = said.every((word) => has.has(word) || !telling(word)) && marks.every((mark) => given.has(mark) || (!priced.length && !planned));
        take = all && piece.pictures.every((picture) => placed.has(picture))
          && (Boolean(piece.words.length) || Boolean(piece.pictures.length) || lined || made.some((question) => question.table.rows.length > 0))
          && (!numbers || step === at || grids.has(gridKey(block.rows))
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
    const passedOver = pieces.slice(at, last + 1).some((piece, step) => !held.has(at + step) && !inPassage(piece) && Boolean(piece.text.trim() || piece.kind !== 'text'));
    const invented = made.flatMap(shownWords).some((word) => !source.has(word) && !mergeWords(PRINTED_LABELS.join('\n')).includes(word) && telling(word));
    const unsure = made.find((question) => !LOOKED_AT.includes(question.review))?.review as ConvertDoubt | undefined;
    item.doubt = words || invented ? 'words' : unsure ?? (twice ? 'table' : null) ?? (passedOver ? 'order' : null);
  }
  const marked = items.some((item) => item.taken.some((step) => saidBy(pieces[step].text).marks.length
    || (pieces[step].kind === 'text' && paragraphStyle(textOf(paper, pieces[step].blockId), pieces[step].paragraph).points)));
  return { writing, items: withShares(paper, writing, items), unplaced, hiddenPoints: marked && !examPaperShowsPoints(paper.header) };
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
  const rest = shared(next.flatMap((item) => item.questions), roundHalf(paper.header.totalPoints - paperPoints(paper) - total(next)), true);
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

/** The first line of a question left as written, as a question with no answer room: null when no number begins it. */
function numberedLine(paper: ExamPaper, piece: ConvertPiece, questions: ExamPaperQuestion[]): ExamPaperQuestion | null {
  if (piece.kind !== 'text') return null;
  const block = textOf(paper, piece.blockId);
  const number = leadingNumber(piece.text);
  if (!number && paragraphStyle(block, piece.paragraph).list !== 'number') return null;
  const source = convertSource(paper, { partId: block.partId, beforeQuestionId: block.beforeQuestionId, id: block.id, start: piece.start + (number?.text.length ?? 0), end: piece.end });
  if (!source) return null;
  const points = roundHalf(questions.reduce((sum, question) => sum + question.points, 0)) || 1;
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
    return own ? [{ ...item, questions: [own], taken: [item.at] }] : [];
  }) : [];
  const placedItems = [...on, ...left];
  const begins = new Map(placedItems.map((item) => [item.at, item]));
  const taken = new Set(placedItems.flatMap((item) => item.taken));
  const parts: ExamPaperPart[] = [];
  const freeBlocks: FreeBlock[] = [];
  let waiting: FreeBlock[] = [];
  let part: ExamPaperPart | null = null;
  let vacant = false;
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
      vacant = false;
    }
    const from = item.taken.flatMap((at) => {
      const { blockId, start, end } = pieces[at];
      const block = paper.freeBlocks?.find((each) => each.id === blockId);
      return block?.kind === 'text' ? [{ block, start, end }] : [];
    });
    item.questions.forEach((question) => add(withWritingLook(question, from)));
  };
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
    if (block.kind !== 'text' || !own.some((at) => taken.has(at))) {
      const item = own.length ? begins.get(own[0]) : undefined;
      if (item) place(item);
      if (!own.some((at) => taken.has(at))) { waiting.push(block); vacant = false; }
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
  settle(null);
  const kept = parts.filter((item) => item.questions.length || item.title.trim() || item.planned || freeBlocks.some((block) => block.partId === item.id));
  const restarts = converted && !questionCount(paper) && numbersRestart(items.filter((item) => on.has(item)), pieces);
  const next: ExamPaper = { ...paper, header: { ...paper.header, ...(restarts ? { numbering: 'part' as const } : {}), ...(options.showPoints && converted ? { showPoints: true } : {}) }, parts: on.size ? kept : parts, freeBlocks };
  if (next.parts.length > EXAM_PAPER_LIMITS.parts) return 'parts';
  if (questionCount(next) > EXAM_PAPER_LIMITS.questions) return 'questions';
  return spanFits(next) && paperPictureCount(next) <= EXAM_PAPER_LIMITS.images && paperItemPictureCount(next) <= EXAM_PAPER_LIMITS.itemPictures ? next : 'size';
}
