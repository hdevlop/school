import {
  isPointStep, roundPoints, EXAM_PAPER_BOLD_LIMIT, EXAM_PAPER_LIMITS, EXAM_PAPER_LOOK_LIMITS, freeTextFits, tidyLook, type ExamPaper, type ExamPaperBold, type ExamPaperImage, type ExamPaperQuestion, type ExamPaperTextStyle,
  type FreeBlock, type FreeLinesBlock, type FreeTextBlock, type WritingRun,
  type ExamQuestionType,
} from '@sms/contracts';
import { correctChoicesAmong, createPart, createQuestion, DEFAULT_LINES, hasBlank, isSubQuestion, newPaperId, questionCount } from './examPaperModel';
import { readCalculation } from './paperCalc';
import { writingAt, writingRequestFits, withoutOnce, type FreeSelection } from './paperFreeText';
import { withWritingLook } from './questionLooks';
import { withPictureLine } from './pictureLine';
import { DIGITS, digitsOf, writtenPoints } from './writtenPoints';
import { freeValue, joinWriting, paragraphStyle, sliceWriting, writtenText } from './writingFormat';
import { mathTokens, scriptCharacters } from './writingMath';

/**
 * Words written on the paper turned into a guided question, chosen by the
 * teacher: the selection becomes a short answer, a multiple-choice question,
 * operations to set out or words to complete, in its place. Read on this
 * device: nothing is sent.
 *
 * Nothing selected is lost. Without recognition the whole selection is the
 * question's instruction, exactly as written. With it (asked for), answers
 * « a) b) » or boxes ☐, operations, typed points « (2 pts) », a leading
 * number and lines of dots are taken out of the words into the question's
 * own fields; every word not recognised stays in the instruction, in order.
 * The paragraphs' points, page break and the answer area right after them
 * pass to the question once, so the paper's total does not change.
 */

export const CONVERT_TYPES = ['short_answer', 'mcq', 'operations', 'fill_blank'] as const;
export type ConvertType = (typeof CONVERT_TYPES)[number];
/** Whether recognition reads words as this type: any other takes them as its instruction, word for word. */
export const readsType = (type: ExamQuestionType): type is ConvertType => (CONVERT_TYPES as readonly string[]).includes(type);

/** The selection a question is made of, and what it carries with it. */
export type ConvertSource = {
  at: FreeSelection & { id: string };
  block: FreeTextBlock;
  /** `block`'s text where the selection was read: the conversion is refused when it has changed since. */
  value: string;
  /** The words, start included, end excluded, in `value`: whole paragraphs when nothing was selected. */
  start: number;
  end: number;
  text: string;
  /** The points of the paragraphs that begin in the selection, if any have points. */
  points?: number;
  /** One of those paragraphs began a new page. */
  pageBreak: boolean;
  /** A page break on a paragraph after the selection's first: the question can begin a page only before it. */
  laterBreak: boolean;
  /** The answer area right after the selection, when it reaches its text's end. */
  area?: FreeLinesBlock;
  /** Its first letter is known to number it, even in capitals: alone, « A. Dumas » is a name. */
  lettered?: boolean;
  /** Read over several blocks as one text (`gather`): these, the picture among them, and how much of that text stands before it. */
  gathered?: { ids: readonly string[]; image?: ExamPaperImage; before: number };
};

export type ConvertNote =
  | { kind: 'pointsMoved'; points: number }
  | { kind: 'typedPoints'; text: string }
  | { kind: 'number'; text: string }
  /** « b) » before the words: a sub-question of the question before, its letter printed by the paper. */
  | { kind: 'subLetter'; text: string }
  | { kind: 'area'; count: number }
  | { kind: 'answerLines'; count: number }
  | { kind: 'linearMath'; text: string }
  | { kind: 'noChoices' }
  | { kind: 'noOperations' }
  | { kind: 'noBlanks' }
  | { kind: 'picture'; /** It stood where a question has no place for a picture, before all the words or among the answers: it prints under the words. */ moved: boolean }
  | { kind: 'pageBreak' }
  | { kind: 'laterBreak' };

export type ConvertProposal = {
  question: ExamPaperQuestion;
  /** The answer area after the selection becomes the question's lines, and leaves the paper. */
  takesArea: boolean;
  notes: ConvertNote[];
  /** Why it cannot be a question: never cut to fit. */
  refused?: { reason: 'tooLong' | 'answerMarks' } | { reason: 'tooMany' | 'points' | 'formatting'; max: number };
};

const LINE_BREAK = /\n|\u2028/u;
export const ANSWER_LINE = /^[\s._…ـ-]*[._…]{4,}[\s._…ـ-]*$/u;
/**
 * The places of the tabs a line of dots fills, as Word draws the room to
 * answer in: « Pourquoi ? ⇥ » runs to the end of its line. A tab goes to the
 * stop of its rank, those past the last one to it.
 */
export function filledTabs(block: FreeTextBlock, index: number): number[] {
  const { tabs } = paragraphStyle(block, index);
  if (!tabs?.some((stop) => stop.leader)) return [];
  return [...block.paragraphs[index].matchAll(/\t/gu)].filter((_, at) => tabs[Math.min(at, tabs.length - 1)].leader).map((found) => found.index);
}
/** Such a tab written as dots, among words to complete; and one that has its line, or the rest of it, to itself. */
const FILLED_BLANK = '.'.repeat(30);
const FILLED_LINE = '.'.repeat(60);
/** « 2) Calcule », « 3- اكتب », « 1/ Trace », « Question 4 : »: the number the writing gave its instruction; the question prints its own. */
const LEADING_NUMBER = new RegExp(`^\\s*(?:(?:question|السؤال|سؤال)\\s*(?:n[°º]|رقم)?\\s*(${DIGITS}{1,2})\\s*[:).\\-–]?|(${DIGITS}{1,3})\\s*(?:([).])(?=[^0-9٠-٩])|([-–_])(?=\\s*[\\p{L}«"])|(\\/)(?=\\s+\\p{L})))\\s*`, 'iu');
/** The number a line begins with: its value, how it is written (« ) », « . », « - »…) and the characters it takes. */
export function leadingNumber(text: string): { value: number; style: string; text: string } | null {
  const found = LEADING_NUMBER.exec(text);
  if (!found || found[0].length === text.length) return null;
  const style = found[1] ? 'question' : found[3] ?? (found[4] ? '-' : '/');
  return { value: digitsOf(found[1] ?? found[2]), style, text: found[0] };
}
const CHOICE = /^\s*(?:[a-hA-H]|[أبجدهوزح])\s*[).\-]\s+/u;
/** « b) Explique », « ب- اكتب »: a sub-question's letter before its words. */
export const SUB_LETTER = /^\s*([a-h]|[أابجدهوزح]|هـ)\s*[).\-–]\s*(?=\S)/u;
export const SUB_LETTERS: readonly (readonly string[])[] = [['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح']];
/** « A) Explique », « B. Calcule »: in capitals, a dot or a dash needs a space after it (« A-t-il »). */
const CAPITAL_LETTER = /^\s*([A-H])\s*(?:\)|[.\-–](?=\s))\s*(?=\S)/u;
/** The letter a line begins with, small or capital, and the characters it takes. */
export function letterMark(text: string): { letter: string; text: string } | null {
  const found = SUB_LETTER.exec(text) ?? CAPITAL_LETTER.exec(text);
  return found && { letter: found[1], text: found[0] };
}
/** The letter after `letter` in its alphabet: « b » after « a », « ب » after « أ ». */
const nextLetter = (letter: string) => {
  const found = letter === 'ا' ? 'أ' : letter.toLowerCase();
  for (const letters of SUB_LETTERS) {
    const index = letters.indexOf(found);
    if (index >= 0) return letters[index + 1];
  }
  return undefined;
};
export const CHECKBOX = /[☐□❑]/u;
/** « Rabat * »: the right answer. */
export const CORRECT_MARK = /\s*\*+\s*$/u;
// A slash or minus between numbers belongs to the calculation, even with spaces.
const OPERATION_NUMBER = /^\s*\d{1,2}\s*[).]\s+/u;
/** Only an operation's own number or letter before it: « b) ». */
const OPERATION_LABEL = /^(?:\d{1,2}|[a-h]|[أابجدهوزح]|هـ)\s*[).\-–]$/iu;

/** Where operations written on one line part: a tab, a semicolon, a wide gap, or the next one's number. */
const OPERATION_GAP = /\t|\s*;\s*|\s{3,}|\s+(?=\d{1,2}\s*[).]\s+\d)/u;
const OPERATION_START = /[\d(√∛∜−-]/u;

/** Where the paragraph holding `offset` starts and ends in `value`. */
const paragraphStart = (value: string, offset: number) => (offset ? value.lastIndexOf('\n', offset - 1) + 1 : 0);
const paragraphEnd = (value: string, offset: number) => {
  const next = value.indexOf('\n', offset);
  return next < 0 ? value.length : next;
};
/** Where the last text asked about has its line breaks: a paper is read line by line, always the same text. */
let counted: { value: string; breaks: number[] } = { value: '', breaks: [] };
/** How many line breaks `value` has before `offset`. */
function paragraphIndex(value: string, offset: number) {
  if (counted.value !== value) {
    const breaks: number[] = [];
    for (let at = value.indexOf('\n'); at >= 0; at = value.indexOf('\n', at + 1)) breaks.push(at);
    counted = { value, breaks };
  }
  let low = 0;
  let high = counted.breaks.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (counted.breaks[middle] < offset) low = middle + 1; else high = middle;
  }
  return low;
}

/**
 * The selection, read once when the teacher asks: whole paragraphs when only
 * the caret is in one, and the spaces at its edges left out. Null when there
 * is nothing to turn into a question there.
 */
export function convertSource(paper: ExamPaper, at: FreeSelection): ConvertSource | null {
  if (!at.id) return null;
  const siblings = writingAt(paper, at.partId, at.beforeQuestionId);
  const index = siblings.findIndex((block) => block.id === at.id);
  const block = siblings[index];
  if (block?.kind !== 'text') return null;
  const value = writtenText(block);
  let start = Math.max(0, Math.min(at.start, at.end, value.length));
  let end = Math.min(value.length, Math.max(at.start, at.end));
  const asked = end;
  if (start === end) {
    start = paragraphStart(value, start);
    end = paragraphEnd(value, end);
  }
  while (start < end && /\s/u.test(value[start])) start++;
  while (end > start && /\s/u.test(value[end - 1])) end--;
  if (start === end) return null;
  // Only spaces between the selection and its paragraph's edge: the paragraph is taken whole.
  if (!value.slice(paragraphStart(value, start), start).trim()) start = paragraphStart(value, start);
  if (!value.slice(end, paragraphEnd(value, end)).trim()) end = paragraphEnd(value, end);
  // A line of dots a tab draws has no words of its own: it is the question's room, not a space after it.
  for (let to = end; to < asked;) {
    const from = to + 1;
    to = paragraphEnd(value, from);
    if (to > asked || value.slice(from, to).trim()) break;
    if (filledTabs(block, paragraphIndex(value, from)).length) end = to;
  }

  // The paragraphs the selection begins: what they have once goes with them.
  let points = 0;
  let pageBreak = false;
  let laterBreak = false;
  const first = paragraphIndex(value, start);
  const last = paragraphIndex(value, end - 1);
  for (let paragraph = first; paragraph <= last; paragraph++) {
    if (paragraph === first && paragraphStart(value, start) !== start) continue;
    const style = paragraphStyle(block, paragraph);
    points += style.points ?? 0;
    if (style.pageBreak) {
      if (paragraph === first) pageBreak = true;
      else laterBreak = true;
    }
  }
  const next = siblings[index + 1];
  const area = !value.slice(end).trim() && next?.kind === 'lines' ? next : undefined;
  return {
    at: { ...at, id: block.id, start, end }, block, value, start, end, text: value.slice(start, end),
    points: points ? roundPoints(points) : undefined, pageBreak, laterBreak, area,
  };
}

/** A text with, for each of its characters, the place in the writing it was read from (-1: none). */
/** `beside`: a line of dots that began after words on their own line. */
type Traced = { text: string; origin: number[]; beside?: boolean };
const traced = (text: string, from: number): Traced => ({ text, origin: Array.from(text, (_, i) => from + i) });
const joinTraced = (pieces: Traced[], separator: string): Traced => {
  const out: Traced = { text: '', origin: [] };
  pieces.forEach((piece, index) => {
    if (index) { out.text += separator; out.origin.push(...Array.from(separator, () => -1)); }
    out.text += piece.text;
    out.origin.push(...piece.origin);
  });
  return out;
};
const sliceTraced = (piece: Traced, start: number, end = piece.text.length): Traced =>
  ({ text: piece.text.slice(start, end), origin: piece.origin.slice(start, end) });
const trimTraced = (piece: Traced): Traced => {
  let start = 0;
  let end = piece.text.length;
  while (start < end && /\s/u.test(piece.text[start])) start++;
  while (end > start && /\s/u.test(piece.text[end - 1])) end--;
  return sliceTraced(piece, start, end);
};

/**
 * The writing's mathematics as a question prints it. A question's text sets
 * « 3/4 » stacked and « m2 » as m², and nothing else: « x^2 » is written x²
 * there, raised characters reading the same; a fraction of brackets, a root
 * of a bracket or a power Unicode cannot raise stay as typed, in line, their
 * brackets printed, so they keep their meaning. Those are reported.
 */
function questionMath(piece: Traced): { piece: Traced; linear: string[] } {
  const linear: string[] = [];
  let text = '';
  const origin: number[] = [];
  let cursor = 0;
  for (const token of mathTokens(piece.text)) {
    text += piece.text.slice(cursor, token.start);
    origin.push(...piece.origin.slice(cursor, token.start));
    cursor = token.start;
    if (token.kind === 'power' || token.kind === 'index') {
      const script = token.kind === 'power' ? token.exponent : token.index;
      const inner = script.grouped ? piece.text.slice(script.start + 1, script.end - 1) : piece.text.slice(script.start, script.end);
      const moved = scriptCharacters(inner, token.kind === 'power');
      if (moved) {
        text += moved;
        origin.push(...Array.from(moved, () => piece.origin[script.start] ?? -1));
        cursor = token.end;
        continue;
      }
    } else if (token.kind === 'fraction') {
      const plain = (part: { start: number; end: number; grouped: boolean }) => {
        const inner = piece.text.slice(part.start + (part.grouped ? 1 : 0), part.end - (part.grouped ? 1 : 0));
        return /^\p{Nd}+$/u.test(inner) ? { inner, at: part.start + (part.grouped ? 1 : 0) } : null;
      };
      const num = plain(token.num);
      const den = plain(token.den);
      // « (3)/(4) » is 3/4: stacked in a question too.
      if (num && den) {
        text += `${num.inner}/${den.inner}`;
        origin.push(...piece.origin.slice(num.at, num.at + num.inner.length), piece.origin[token.num.end] ?? -1, ...piece.origin.slice(den.at, den.at + den.inner.length));
        cursor = token.end;
        continue;
      }
    } else if (!token.radicand.grouped) {
      continue;
    }
    linear.push(piece.text.slice(token.start, token.end));
  }
  text += piece.text.slice(cursor);
  origin.push(...piece.origin.slice(cursor));
  return { piece: { text, origin }, linear };
}

/** The writing's other formats (colour, highlight, font, size…), on the question's words that came from it. */
function promptLook(block: FreeTextBlock, prompt: Traced): WritingRun[] {
  const written = writtenText(block);
  return tidyLook(prompt.text, prompt.origin.flatMap((from, at): WritingRun[] => {
    const run = from < 0 ? undefined : block.runs?.find((item) => item.start <= from && from < item.end);
    if (!run) return [];
    const { bold: _bold, italic: _italic, underline: _underline, script, ...look } = run;
    // A power now typed as its own character (²) is raised already.
    return [{ ...look, ...(script && written[from] === prompt.text[at] ? { script } : {}), start: at, end: at + 1 }];
  }));
}

/** Bold, italic and underline of the writing, on the question's words that came from it. */
function promptStyles(block: FreeTextBlock, prompt: Traced) {
  const styles: Partial<Record<ExamPaperTextStyle, ExamPaperBold[]>> = {};
  for (const style of ['bold', 'italic', 'underline'] as const) {
    const runs: ExamPaperBold[] = [];
    for (let i = 0; i < prompt.text.length; i++) {
      const from = prompt.origin[i];
      const on = from >= 0 && /\S/u.test(prompt.text[i]) && Boolean(block.runs?.some((run) => run.start <= from && run.end > from && run[style]));
      if (!on) continue;
      const lastRun = runs.at(-1);
      // Spaces between two styled words keep the run whole.
      if (lastRun && !prompt.text.slice(lastRun.end, i).trim()) lastRun.end = i + 1;
      else runs.push({ start: i, end: i + 1 });
    }
    if (runs.length) styles[style] = runs;
  }
  return styles;
}

/** Check the arithmetic syntax without evaluating powers or radicals. A lone number stays part of the prompt. */
function isOperation(part: string) {
  const arithmetic = part.replace(/[√∛∜](?=\d)/gu, '').replace(/\^([-−]?\d+(?:[.,]\d+)?)/gu, '×1');
  return /[\d)%\]]\s*[+\-–−×xX*·÷:/]/u.test(arithmetic) && readCalculation(arithmetic) !== null;
}

/** A line of operations alone, whatever number or letter they have. */
export function onlyOperations(text: string) {
  const found = lineOperations(traced(text, 0));
  return Boolean(found && !found.words);
}

/** Answers on one line, « a) Paris    b) Rome », one by one; any other line as it is. */
function splitChoices(line: Traced): Traced[] {
  const pieces: Traced[] = [];
  let start = 0;
  let letter = line.text.match(CHOICE)?.[0].trim()[0];
  for (const gap of letter ? line.text.matchAll(/(?:\t|\s{2,})(?=([a-hA-H]|[أبجدهوزح])\s*[).\-]\s)/gu) : []) {
    if (gap[1].toLowerCase() !== nextLetter(letter!)) continue;
    pieces.push(sliceTraced(line, start, gap.index));
    start = gap.index + gap[0].length;
    letter = gap[1];
  }
  return [...pieces, sliceTraced(line, start)];
}
/**
 * The lines without the « * » beside the right answer, for a question that
 * shows its answers in its words: only the pupil would learn from it. The
 * answers are those a multiple choice would have, two or more; a star
 * anywhere else is the teacher's.
 */
function withoutAnswerMarks(lines: Traced[]): Traced[] {
  let answers = 0;
  const cleaned = lines.map((line) => {
    const { text } = line;
    const boxes = [...text.matchAll(new RegExp(CHECKBOX, 'gu'))].map((box) => box.index + box[0].length);
    let starts = boxes;
    if (!boxes.length && (CHOICE.test(text) || letterMark(text))) {
      let from = 0;
      starts = splitChoices(line).map((piece) => { const at = text.indexOf(piece.text, from); from = at + piece.text.length; return at; });
    }
    answers += starts.length;
    // A line after the answers goes on with the last one.
    if (!starts.length && answers && text.trim()) starts = [0];
    const pieces: Traced[] = [];
    let kept = 0;
    starts.forEach((start, index) => {
      const answer = text.slice(start, boxes.length && index + 1 < starts.length ? starts[index + 1] - 1 : starts[index + 1] ?? text.length);
      const mark = CORRECT_MARK.exec(answer);
      if (!mark) return;
      pieces.push(sliceTraced(line, kept, start + mark.index));
      kept = start + mark.index + mark[0].trimEnd().length;
    });
    return pieces.length ? joinTraced([...pieces, sliceTraced(line, kept)], '') : line;
  });
  return answers >= 2 ? cleaned : lines;
}
export const choicesOnLine = (text: string) => splitChoices(traced(text, 0)).map((piece) => piece.text);

/**
 * Several blocks side by side as a question holds them: their words one text,
 * with the first one's name, then the answer lines after it. The one picture
 * among them is given apart. Null when they are something else: a table, two
 * pictures, one drawn over the words, lines with words after them.
 */
function gather(paper: ExamPaper, ids: readonly string[]) {
  const first = paper.freeBlocks?.find((block) => block.id === ids[0]);
  if (!first) return null;
  const siblings = writingAt(paper, first.partId, first.beforeQuestionId);
  const from = siblings.indexOf(first);
  const chosen = siblings.slice(from, from + ids.length);
  if (chosen.length !== ids.length || chosen.some((block, index) => block.id !== ids[index])) return null;
  const texts = chosen.filter((block): block is FreeTextBlock => block.kind === 'text');
  const pictures = chosen.filter((block) => block.kind === 'image');
  const lines = chosen.filter((block) => block.kind === 'lines');
  if (!texts.length || pictures.length > 1 || lines.length > 1 || texts.length + pictures.length + lines.length < chosen.length) return null;
  if (lines.length && chosen.indexOf(texts.at(-1)!) > chosen.indexOf(lines[0])) return null;
  const [picture] = pictures;
  if (picture && (picture.crop || picture.over || picture.foot || picture.wrap || picture.border)) return null;
  const text = { ...texts.reduce(joinWriting), id: texts[0].id };
  const { imageWidthMin, imageWidthMax } = EXAM_PAPER_LIMITS;
  const image = picture && { src: picture.src, width: Math.max(imageWidthMin, Math.min(imageWidthMax, Math.round(picture.width))) };
  const blocks = [...siblings.slice(0, from), text, ...lines, ...siblings.slice(from + ids.length)];
  return {
    paper: { ...paper, freeBlocks: [...blocks, ...(paper.freeBlocks ?? []).filter((block) => !siblings.includes(block))] },
    text, last: texts.at(-1)!, image, before: picture ? texts.filter((block) => chosen.indexOf(block) < chosen.indexOf(picture)).map(freeValue).join('\n').length : 0,
  };
}

/**
 * A selection over several blocks, read as `convertSource` reads one: `start`
 * in the first of them, `end` in the last, whole where they are not text.
 * Null when they are not what one question holds.
 */
export function gatheredSource(paper: ExamPaper, ids: readonly string[], start: number, end: number): ConvertSource | null {
  const all = gather(paper, ids);
  if (!all) return null;
  const block = (id: string) => paper.freeBlocks?.find((item) => item.id === id);
  const length = freeValue(all.text).length;
  const from = block(ids[0])?.kind === 'text' ? start : 0;
  const lastBlock = block(ids.at(-1)!);
  const to = lastBlock?.kind === 'text' ? length - freeValue(lastBlock).length + end : length;
  const { partId, beforeQuestionId, id } = all.text;
  const source = to > from ? convertSource(all.paper, { partId, beforeQuestionId, id, start: from, end: to }) : null;
  return source && { ...source, gathered: { ids, ...(all.image ? { image: all.image } : {}), before: all.before } };
}

/**
 * The selection's lines. A list's bullets and numbers are drawn by the
 * paper's writing, which a question has not: they are written in its words.
 * The first paragraph's number is the question's own.
 */
/** The line with its filled tabs as dots: in their place for words to complete, else a line of their own under the words when they end it. */
function withRoom(line: Traced, tabs: readonly number[], inPlace: boolean): Traced[] {
  if (!tabs.length) return [line];
  const last = tabs.at(-1)!;
  const ends = !line.text.slice(last + 1).trim();
  const pieces: Traced[] = [];
  let from = 0;
  for (const tab of tabs) {
    pieces.push(sliceTraced(line, from, tab));
    if (inPlace || !ends || tab !== last) pieces.push(traced(` ${line.text.trim() ? FILLED_BLANK : FILLED_LINE} `, -1e9));
    from = tab + 1;
  }
  pieces.push(sliceTraced(line, from));
  const words = joinTraced(pieces, '');
  if (inPlace || !ends) return [words];
  return [...(words.text.trim() ? [words] : []), { ...traced(FILLED_LINE, -1e9), beside: Boolean(words.text.trim()) }];
}

function sourceLines({ block, text, start }: ConvertSource, inPlace = false): Traced[] {
  const value = writtenText(block);
  const lines: Traced[] = [];
  let offset = 0;
  text.split('\n').forEach((paragraph, at) => {
    const index = paragraphIndex(value, start + offset);
    const { list } = paragraphStyle(block, index);
    let marker = '';
    if (at && list && paragraph.trim()) {
      let number = 1;
      while (list === 'number' && index - number >= 0 && paragraphStyle(block, index - number).list === 'number') number++;
      marker = list === 'number' ? `${number}) ` : '• ';
    }
    let from = start + offset;
    const paragraphAt = value.lastIndexOf('\n', start + offset - 1) + 1;
    const filled = filledTabs(block, index).map((tab) => paragraphAt + tab);
    paragraph.split('\u2028').forEach((line, soft) => {
      const [piece, ...room] = withRoom(traced(line, from), filled.filter((tab) => tab >= from && tab < from + line.length).map((tab) => tab - from), inPlace);
      lines.push(marker && !soft ? joinTraced([traced(marker.trimEnd(), -1e9), piece], ' ') : piece, ...room);
      from += line.length + 1;
    });
    offset += paragraph.length + 1;
  });
  return lines;
}

/** « Calcule : 245 + 378 = …… » as its words and its operations; null when the line has none. */
function lineOperations(line: Traced): { words: Traced | null; operations: string[] } | null {
  const text = line.text;
  for (let i = 0; i < text.length; i++) {
    if (!OPERATION_START.test(text[i]) || (i > 0 && !/[\s:：]/u.test(text[i - 1]))) continue;
    const operations = text.slice(i).split(OPERATION_GAP)
      .map((part) => part.replace(OPERATION_NUMBER, '').replace(/\s*=[\s._…]*$/u, '').trim())
      .filter(Boolean);
    if (!operations.length || !operations.every(isOperation)) continue;
    const words = trimTraced(sliceTraced(line, 0, i));
    return { words: words.text && !OPERATION_LABEL.test(words.text) ? words : null, operations };
  }
  return null;
}

type Read = {
  prompt: Traced;
  choices: { text: string; correct: boolean }[];
  operations: string[];
  answerLines: number;
  /** The first of them is on the last line of the words. */
  beside?: boolean;
  typed?: { text: string; value: number };
  number?: string;
  subLetter?: string;
};

/** The selection's lines, with what recognition finds for `type` taken out of them. */
function recognise(source: ConvertSource, type: ConvertType): Read {
  let lines = sourceLines(source, type === 'fill_blank');
  const read: Read = { prompt: { text: '', origin: [] }, choices: [], operations: [], answerLines: 0 };

  // The last points written, with the space before them.
  for (let index = lines.length - 1; index >= 0 && !read.typed; index--) {
    const mark = writtenPoints(lines[index].text);
    if (!mark) continue;
    read.typed = { text: mark.text, value: mark.value };
    const line = lines[index];
    let before = mark.start;
    while (before > 0 && /\s/u.test(line.text[before - 1])) before--;
    const rest = trimTraced(sliceTraced(line, mark.end));
    lines[index] = joinTraced([sliceTraced(line, 0, before), rest].filter((piece) => piece.text), ' ');
  }
  // Lines of dots alone are where the pupil writes; in words to complete, each is a blank in its place.
  if (type !== 'fill_blank') {
    if (lines.some((line, index) => index > 0 && line.beside && lines[index - 1].text.trim()) && lines.slice(lines.findIndex((line) => line.beside)).every((line) => ANSWER_LINE.test(line.text) || !line.text.trim())) read.beside = true;
    read.answerLines = lines.filter((line) => ANSWER_LINE.test(line.text)).length;
    lines = lines.filter((line) => !ANSWER_LINE.test(line.text));
  }
  // The instruction's own number.
  const firstIndex = lines.findIndex((line) => line.text.trim());
  const number = firstIndex >= 0 ? leadingNumber(lines[firstIndex].text) : null;
  if (number) {
    read.number = number.text.trim();
    lines[firstIndex] = sliceTraced(lines[firstIndex], number.text.length);
  }
  if (type !== 'mcq') lines = withoutAnswerMarks(lines);
  // Else a letter: a sub-question's, unless the next line goes on with the next letter (answers a), b) to choose).
  const letter = !number && firstIndex >= 0 ? letterMark(lines[firstIndex].text) : null;
  if (letter && (source.lettered || !/[A-H]/u.test(letter.letter))) {
    const next = lines.slice(firstIndex + 1).find((line) => line.text.trim());
    const following = next && letterMark(next.text);
    if (!following || following.letter.toLowerCase() !== nextLetter(letter.letter)) {
      read.subLetter = letter.text.trim();
      lines[firstIndex] = sliceTraced(lines[firstIndex], letter.text.length);
    }
  }

  if (type === 'mcq') lines = lines.flatMap(splitChoices);
  const kept: Traced[] = [];
  const addChoice = (text: string, continuation = false) => {
    const value = text.trim();
    if (!value) return;
    const choice = { text: value.replace(CORRECT_MARK, '').trim(), correct: CORRECT_MARK.test(value) };
    const last = continuation && read.choices.at(-1);
    if (!last) read.choices.push(choice);
    else {
      last.text = [last.text, choice.text].filter(Boolean).join(' ');
      last.correct ||= choice.correct;
    }
  };
  for (const line of lines) {
    if (type === 'mcq') {
      if (CHECKBOX.test(line.text)) {
        const [prefix, ...choices] = line.text.split(CHECKBOX);
        if (prefix.trim()) kept.push(trimTraced(sliceTraced(line, 0, prefix.length)));
        for (const answer of choices) addChoice(answer);
        continue;
      }
      const choice = line.text.match(CHOICE);
      if (choice) {
        addChoice(line.text.slice(choice[0].length));
        continue;
      }
      // A line after the answers continues the last one, so no word changes place.
      if (read.choices.length && line.text.trim()) { addChoice(line.text, true); continue; }
    } else if (type === 'operations') {
      const found = lineOperations(line);
      if (found) {
        read.operations.push(...found.operations);
        if (found.words) kept.push(found.words);
        continue;
      }
    }
    kept.push(line);
  }
  // Commit the split only when it can form a question. Otherwise keep the original lines and style offsets.
  read.prompt = trimTraced(joinTraced(type === 'mcq' && read.choices.length < 2 ? lines : kept, '\n'));
  return read;
}

/** The line of the question's words its picture stands under; null under them all. `moved`: it cannot stand where it was written. */
function pictureOver({ gathered, value }: ConvertSource, { text, origin }: Traced, typed = ''): { line: number | null; moved: boolean } {
  const { before } = gathered!;
  let at = 0;
  let last = -1;
  let line: number | null = null;
  text.split('\n').forEach((words, index) => {
    const own = origin.slice(at, at + words.length).filter((place) => place >= 0 && place < before);
    at += words.length + 1;
    if (own.length) { line = index; last = Math.max(last, ...own); }
  });
  return line === null ? { line, moved: true } : { line, moved: Boolean(value.slice(last + 1, before).replace(typed, '').trim()) };
}

/** The question the selection makes as `type`: recognised when asked, else the words as written. */
export function proposeQuestion(source: ConvertSource, type: ExamQuestionType, options: { recognise: boolean; points?: number }): ConvertProposal {
  const notes: ConvertNote[] = [];
  const read: Read = options.recognise && readsType(type) ? recognise(source, type)
    : { prompt: trimTraced(joinTraced(sourceLines(source), '\n')), choices: [], operations: [], answerLines: 0 };
  const { piece: prompt, linear } = questionMath(read.prompt);
  const adapted = (text: string) => {
    const done = questionMath(traced(text, -1));
    linear.push(...done.linear);
    return done.piece.text;
  };
  const choices = read.choices.map((choice) => ({ ...choice, text: adapted(choice.text) }));
  const operations = read.operations.map(adapted);

  if (source.points) notes.push({ kind: 'pointsMoved', points: source.points });
  else if (read.typed) notes.push({ kind: 'typedPoints', text: read.typed.text });
  const points = options.points ?? source.points ?? read.typed?.value ?? 1;
  if (read.number) notes.push({ kind: 'number', text: read.number });
  if (read.subLetter) notes.push({ kind: 'subLetter', text: read.subLetter });

  // Lines to answer on: those that follow the words are the question's, not a second set under it.
  const lined = type === 'short_answer' || type === 'writing';
  const takesArea = lined && Boolean(source.area) && source.area!.ruling !== 'box';
  const writtenLines = !options.recognise && source.text.split(LINE_BREAK).some((line) => ANSWER_LINE.test(line));
  // The line begun beside the words is the first of them, over those of the area.
  const beside = lined && Boolean(read.beside) && (!takesArea || source.area!.ruling === 'dotted');
  const lines = takesArea ? Math.min(source.area!.count + (beside ? read.answerLines : 0), EXAM_PAPER_LIMITS.lines)
    : read.answerLines ? Math.min(read.answerLines, EXAM_PAPER_LIMITS.lines)
    : writtenLines ? 0 : DEFAULT_LINES[type];
  if (lined) {
    if (takesArea) notes.push({ kind: 'area', count: source.area!.count });
    else if (read.answerLines) notes.push({ kind: 'answerLines', count: read.answerLines });
  }

  const styled = promptStyles(source.block, prompt);
  const look = promptLook(source.block, prompt);
  const base = { prompt: prompt.text, points, ...styled, ...(look.length ? { looks: [{ at: 'prompt', runs: look }] } : {}), ...(source.pageBreak ? { pageBreak: true } : {}), ...(read.subLetter ? { sub: true } : {}) };
  let question: ExamPaperQuestion;
  if (type === 'mcq' && choices.length >= 2) {
    const built = choices.map((choice) => ({ id: newPaperId(), ...choice }));
    question = createQuestion('mcq', {
      ...base,
      choices: built.map(({ id, text }) => ({ id, text })),
      ...correctChoicesAmong(built, prompt.text),
    });
  } else if (type === 'operations' && operations.length) {
    question = createQuestion('operations', { ...base, pairs: operations.map((left) => ({ id: newPaperId(), left, right: '' })) });
  } else {
    // Nothing of the type recognised: every word stays in the instruction, the answers or operations to add.
    if (type === 'mcq') notes.push({ kind: 'noChoices' });
    if (type === 'operations') notes.push({ kind: 'noOperations' });
    if (type === 'fill_blank' && !hasBlank(prompt.text)) notes.push({ kind: 'noBlanks' });
    question = createQuestion(type, lined
      ? { ...base, lines, ...(beside ? { linesBeside: true } : {}), ...(takesArea && source.area!.ruling !== 'dotted' ? { ruling: source.area!.ruling as ExamPaperQuestion['ruling'] } : {}) }
      : base);
  }
  question = withWritingLook(question, [source]);
  for (const text of new Set(linear)) notes.push({ kind: 'linearMath', text });
  if (source.gathered?.image) {
    const { line, moved } = pictureOver(source, prompt, read.typed?.text);
    question = withPictureLine({ ...question, image: source.gathered.image }, line);
    notes.push({ kind: 'picture', moved });
  }
  if (source.pageBreak) notes.push({ kind: 'pageBreak' });
  if (source.laterBreak) notes.push({ kind: 'laterBreak' });

  const limits = EXAM_PAPER_LIMITS;
  let refused: ConvertProposal['refused'];
  if (choices.length < 2 && choices.some((choice) => choice.correct)) refused = { reason: 'answerMarks' };
  else if (!(points > 0 && points <= limits.points && isPointStep(points))) refused = { reason: 'points', max: limits.points };
  else if (look.length > EXAM_PAPER_LOOK_LIMITS.runs || Object.values(styled).some((ranges) => ranges.length > EXAM_PAPER_BOLD_LIMIT)) refused = { reason: 'formatting', max: EXAM_PAPER_BOLD_LIMIT };
  else if (question.prompt.length > limits.prompt || question.choices.some((choice) => choice.text.length > limits.choiceText)
    || question.pairs.some((pair) => pair.left.length > limits.pairText)) refused = { reason: 'tooLong' };
  else if (question.choices.length > limits.choices) refused = { reason: 'tooMany', max: limits.choices };
  else if (question.pairs.length > limits.pairs) refused = { reason: 'tooMany', max: limits.pairs };
  return { question, takesArea, notes, ...(refused ? { refused } : {}) };
}

/** What recognition finds in the selection, without making a question of it. */
export function readSource(source: ConvertSource) {
  const { choices } = recognise(source, 'mcq');
  const { operations, prompt: around } = recognise(source, 'operations');
  const { prompt, typed, answerLines } = recognise(source, 'short_answer');
  return { choices, operations, around: around.text, prompt: prompt.text, points: source.points ?? typed?.value, answerLines };
}

/** Whether the words hold what a type is made of: answers « a) b) » for a multiple choice, sums for operations. */
export function readsAs(source: ConvertSource, type: ExamQuestionType) {
  if (type === 'mcq') return recognise(source, type).choices.length >= 2;
  return type === 'operations' && recognise(source, type).operations.length > 0;
}

/** What recognition would make of the selection: answers, else operations, else a short answer. */
export function guessConvertType(source: ConvertSource): ConvertType {
  if (recognise(source, 'mcq').choices.length >= 2) return 'mcq';
  return recognise(source, 'operations').operations.length ? 'operations' : 'short_answer';
}

/**
 * The paper with the question in the selection's place, as one change: the
 * words before it stay where they were, those after it follow the question,
 * and the answer area it took is gone. A selection in the opening writing
 * brings the question a part of its own, first, as inserting one there does;
 * one between a question and its sub-questions makes another of them.
 * Null when the writing changed since it was read, or the paper has no room.
 */
export function convertWriting(written: ExamPaper, source: ConvertSource, proposal: ConvertProposal): ExamPaper | null {
  if (proposal.refused) return null;
  const paper = source.gathered ? gather(written, source.gathered.ids)?.paper : written;
  if (!paper) return null;
  const { at } = source;
  const siblings = writingAt(paper, at.partId, at.beforeQuestionId);
  const index = siblings.findIndex((block) => block.id === at.id);
  const block = siblings[index];
  if (block?.kind !== 'text' || freeValue(block) !== source.value) return null;
  const { value, start, end } = source;
  const length = value.length;
  // The line breaks at the selection's edges go with it: the question stands between paragraphs.
  const head = start > 0 ? sliceWriting(block, 0, value[start - 1] === '\n' ? start - 1 : start) : null;
  let tail = end < length ? sliceWriting(block, value[end] === '\n' ? end + 1 : end, length) : null;
  // A paragraph cut by the selection's end: what it had once is the question's, or stayed before it.
  if (tail && value[end] !== '\n') tail = withoutOnce(tail, 0);
  let after = siblings.slice(index + 1);
  if (proposal.takesArea && source.area && after[0]?.id === source.area.id) after = after.slice(1);

  const part = paper.parts.find((item) => item.id === at.partId) ?? createPart();
  const parts = at.partId === null ? [part, ...paper.parts] : paper.parts;
  const { question } = proposal;
  const placed = parts.map((item) => {
    if (item.id !== part.id) return item;
    const questions = [...item.questions];
    const before = questions.findIndex((q) => q.id === at.beforeQuestionId);
    questions.splice(before < 0 ? questions.length : before, 0, isSubQuestion(item, before) ? { ...question, sub: true } : question);
    return { ...item, questions };
  });
  const beforeGap = at.partId === null ? { partId: null, beforeQuestionId: null } : { partId: part.id, beforeQuestionId: question.id };
  const afterGap = { partId: part.id, beforeQuestionId: at.beforeQuestionId };
  const left: FreeBlock[] = [...siblings.slice(0, index), ...(head ? [head] : [])];
  const right: FreeBlock[] = [...(tail ? [{ ...tail, id: head ? newPaperId() : block.id }] : []), ...after];
  const freeBlocks = [
    ...left.map((item) => ({ ...item, ...beforeGap })),
    ...right.map((item) => ({ ...item, ...afterGap })),
    ...(paper.freeBlocks ?? []).filter((item) => !siblings.includes(item)),
  ];
  const next: ExamPaper = { ...paper, parts: placed, freeBlocks };
  if (next.parts.length > EXAM_PAPER_LIMITS.parts || questionCount(next) > EXAM_PAPER_LIMITS.questions
    || !freeTextFits(freeBlocks) || !writingRequestFits(next)) return null;
  return next;
}
