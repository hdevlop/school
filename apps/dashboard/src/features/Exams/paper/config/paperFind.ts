import { EXAM_PAPER_TEXT_STYLES, freeCellLength, freeTextFits, type ExamPaper, type ExamPaperBold, type ExamPaperQuestion, type ExamPaperStyles, type FreeTableBlock, type FreeTextBlock } from '@sms/contracts';
import { blankAnswers, blankMarks, cellPieces, findQuestion, isBlankCell, markedWords, markPieces, updateQuestion, withBlankAnswer } from './examPaperModel';
import { cellWriting } from './tableWriting';
import { boldWords, patchText } from './paperBold';
import { withWritingBlock, writingAt, writingRequestFits } from './paperFreeText';
import { BLOCK } from './paperPages';
import { partTexts, readingText, type PaperText, type TextPlace } from './paperTexts';
import { freeValue, replaceWriting, styleAt } from './writingFormat';

/**
 * Find and replace on an exam's paper, as Word's: every text the teacher
 * wrote, in the order the paper reads. The pupils' copy and the answer key are
 * searched apart, so a word replaced in one never changes the other: an answer
 * is found under « key » alone, and a replacement that would change which
 * words are blanks, marks or answers is left undone and counted.
 */

export type FindScope = 'copy' | 'key';
export type FindOptions = { matchCase?: boolean; wholeWord?: boolean };
export type FindPlace = TextPlace | { kind: 'writing'; blockId: string } | { kind: 'grid'; blockId: string; row: number; column: number };
type Span = { start: number; end: number };
type Hidden = Span & { shown: string };

/** A text searched: what of it may be found (`open`), and how words of it are replaced. */
interface FindField {
  key: string;
  place: FindPlace;
  text: string;
  /** The parts of the text this scope may touch; absent, all of it. */
  open?: Span[];
  /** What of it the pupils' copy never shows, each with what stands there instead: the search may not show it either. */
  hides?: Hidden[];
  /** Replaces `spans`, the last first so each stays in its place; tells how many could be. */
  replace: (paper: ExamPaper, spans: readonly Span[], inserted: string) => { paper: ExamPaper; done: number };
}

/** One place the words were found. `nth`: its rank in its text. */
export interface FindMatch extends Span {
  key: string;
  /** Its text's place in the reading order, among those of its scope. */
  order: number;
  nth: number;
  place: FindPlace;
  text: string;
  /** What of its text is not shown around it (`matchContext`). */
  hides?: Hidden[];
}

// ---------------------------------------------------------------------------
// Looking for words
// ---------------------------------------------------------------------------

/** Arabic vowel marks and tatweel: « النَّص » is found by « النص », unless the words looked for have marks of their own. */
const VOWELS = /[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed]/gu;
const TATWEEL = /\u0640/gu;
/** What shows nothing: joiners and direction marks. */
const UNSEEN = /[\u200b-\u200f\u2060\u2066-\u2069\ufeff]/gu;

type Folded = { value: string; from: number[]; to: number[] };
type Fold = { matchCase?: boolean; vowels: boolean };

/**
 * The text as it is compared, each of its characters with where it comes from:
 * a letter and the marks on it are one, so a match never cuts a vowelled
 * letter. A non-breaking space is a space and a curly apostrophe a straight one.
 */
function foldText(text: string, { matchCase, vowels }: Fold): Folded {
  let value = '';
  const from: number[] = [];
  const to: number[] = [];
  for (const { 0: cluster, index } of text.matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
    let plain = cluster.normalize('NFC').replace(UNSEEN, '').replace(TATWEEL, '');
    if (!vowels) plain = plain.replace(VOWELS, '');
    plain = plain.replace(/[^\S\n\u2028]/gu, ' ').replace(/[’‘ʼ]/gu, "'");
    if (!matchCase) plain = plain.toLowerCase();
    for (let unit = 0; unit < plain.length; unit++) { from.push(index); to.push(index + cluster.length); }
    value += plain;
  }
  return { value, from, to };
}

// The paper's texts are compared at every letter typed in the field: each is folded once.
const folded = new Map<string, Folded>();
function cachedFold(text: string, fold: Fold) {
  const key = `${fold.matchCase ? 'c' : ''}${fold.vowels ? 'v' : ''}|${text}`;
  let known = folded.get(key);
  if (!known) {
    if (folded.size > 1500) folded.clear();
    known = foldText(text, fold);
    folded.set(key, known);
  }
  return known;
}

const WORD_BEFORE = /[\p{L}\p{N}\p{M}_]$/u;
const WORD_AFTER = /^[\p{L}\p{N}\p{M}_]/u;

/** Where `query` is in `text`, in order, never overlapping. */
export function findInText(text: string, query: string, options: FindOptions = {}): Span[] {
  const fold: Fold = { matchCase: options.matchCase, vowels: query.search(VOWELS) >= 0 };
  const wanted = foldText(query, fold).value;
  if (!wanted || !text) return [];
  const { value, from, to } = cachedFold(text, fold);
  const spans: Span[] = [];
  for (let at = value.indexOf(wanted); at >= 0;) {
    const last = at + wanted.length - 1;
    const span = { start: from[at], end: to[last] };
    // Whole characters only: not the half of a letter that two compared characters stand for.
    const whole = (at === 0 || from[at - 1] !== span.start) && (last + 1 >= from.length || from[last + 1] !== from[last]);
    const alone = !options.wholeWord || (!WORD_BEFORE.test(text.slice(0, span.start).slice(-2)) && !WORD_AFTER.test(text.slice(span.end, span.end + 2)));
    if (whole && alone) spans.push(span);
    at = value.indexOf(wanted, whole && alone ? last + 1 : at + 1);
  }
  return spans;
}

// ---------------------------------------------------------------------------
// The texts of each scope
// ---------------------------------------------------------------------------

const splice = (text: string, { start, end }: Span, inserted: string) => text.slice(0, start) + inserted + text.slice(end);
const descending = (spans: readonly Span[]) => [...spans].sort((a, b) => b.start - a.start);

/** Plain words replaced one place at a time: one too long, or refused by `allows`, is left as it is. */
function plainField(field: Omit<PaperText, 'place'> & { place: FindPlace }, allows: (before: string, after: string, paper: ExamPaper) => boolean = () => true,
  write: (paper: ExamPaper, after: string, span: Span, inserted: string) => ExamPaper = (paper, after) => field.write(paper, after)): Omit<FindField, 'open'> {
  return {
    key: field.key, place: field.place, text: field.text,
    replace: (paper, spans, inserted) => {
      let text = field.text;
      let next = paper;
      let done = 0;
      for (const span of descending(spans)) {
        const after = splice(text, span, inserted);
        if (after !== text) {
          if ((after.length > field.limit && after.length > text.length) || !allows(text, after, next)) continue;
          next = write(next, after, span, inserted);
          text = after;
        }
        done++;
      }
      return { paper: next, done };
    },
  };
}

/** A style's runs once the words at `span` are replaced: the new words take the style of the first one they replace, as Word's do. */
function movedRuns(after: string, runs: readonly ExamPaperBold[], { start, end }: Span, length: number): ExamPaperBold[] {
  const shift = length - (end - start);
  return boldWords(after, runs.flatMap((run) => [
    { start: run.start, end: Math.min(run.end, start) },
    ...(run.start <= start && run.end > start ? [{ start, end: start + length }] : []),
    { start: Math.max(run.start, end) + shift, end: run.end + shift },
  ]).filter((run) => run.start < run.end));
}

/** Every style's runs moved with the words, each named so that the change does not guess them again. */
const movedStyles = (after: string, styles: ExamPaperStyles, span: Span, length: number): ExamPaperStyles =>
  Object.fromEntries(EXAM_PAPER_TEXT_STYLES.flatMap((style) => (styles[style]?.length ? [[style, movedRuns(after, styles[style], span, length)]] : [])));

/** The question with its styles set: one left with no words goes. */
function withStyles(question: ExamPaperQuestion, styles: ExamPaperStyles): ExamPaperQuestion {
  const next = { ...question };
  for (const style of EXAM_PAPER_TEXT_STYLES) {
    const runs = styles[style];
    if (!runs) continue;
    if (runs.length) next[style] = [...runs];
    else delete next[style];
  }
  return next;
}

/** The spans between `pattern`'s matches: what is printed around a question's blanks or braces. */
function around(text: string, taken: readonly Span[]): Span[] {
  const open: Span[] = [];
  let at = 0;
  for (const span of taken) { if (span.start > at) open.push({ start: at, end: span.start }); at = span.end; }
  if (at < text.length) open.push({ start: at, end: text.length });
  return open;
}

const odd = (pieces: string[]) => pieces.filter((_, index) => index % 2 === 1);
const even = (pieces: string[]) => pieces.filter((_, index) => index % 2 === 0);
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((item, index) => item === b[index]);

/** A question's words: the new ones take their styles, and its blanks and marked words stay as many, in their places. */
function promptField(field: PaperText, question: ExamPaperQuestion): FindField {
  const blanks: Span[] = [];
  if (question.type === 'fill_blank') {
    let at = 0;
    for (const mark of blankMarks(field.text)) { const start = field.text.indexOf(mark, at); at = start + mark.length; blanks.push({ start, end: at }); }
  }
  const braces = question.type === 'mark' ? [...field.text.matchAll(/[{}]/gu)].map((match) => ({ start: match.index, end: match.index + 1 })) : [];
  const allows = (before: string, after: string) => {
    if (question.type === 'fill_blank') return same(blankMarks(before), blankMarks(after));
    if (question.type === 'mark') return markPieces(before).length === markPieces(after).length && markedWords(before).length === markedWords(after).length;
    return true;
  };
  return {
    ...plainField(field, allows, (paper, after, span, inserted) => updateQuestion(paper, question.id,
      (current) => withStyles({ ...current, prompt: after }, movedStyles(after, current, span, inserted.length)))),
    open: blanks.length || braces.length ? around(field.text, [...blanks, ...braces]) : undefined,
    // The words to mark print among the others: their braces would point them out.
    hides: braces.map((span) => ({ ...span, shown: '' })),
  };
}

/** A table's cell: what it prints under the copy, what is between its braces under the key, and neither made of the other. */
function cellField(field: PaperText, scope: FindScope): FindField | null {
  const answers = [...field.text.matchAll(/\{[^{}\n]*\}/gu)].map((match) => ({ start: match.index, end: match.index + match[0].length }));
  if (scope === 'key' && !answers.length) return null;
  const [kept, changed] = scope === 'key' ? [even, odd] : [odd, even];
  return {
    ...plainField(field, (before, after) => {
      const [a, b] = [cellPieces(before), cellPieces(after)];
      // A cell emptied of what it prints would become one the pupil fills in.
      return same(kept(a), kept(b)) && changed(a).length === changed(b).length && isBlankCell(before) === isBlankCell(after);
    }),
    open: scope === 'key' ? answers.map(({ start, end }) => ({ start: start + 1, end: end - 1 })) : around(field.text, answers),
    hides: scope === 'key' ? undefined : answers.map((span) => ({ ...span, shown: '……' })),
  };
}

/** The types that print their expected answer as it is typed; a fill-in's is its blanks', the others keep one from a type they had. */
const EXPECTED_TYPES: readonly (ExamPaperQuestion['type'] | undefined)[] = ['short_answer', 'writing', 'table', 'label', 'problem', 'figure', 'chart'];

function questionFields(question: ExamPaperQuestion, texts: readonly PaperText[], scope: FindScope): FindField[] {
  return texts.flatMap((field): FindField[] => {
    if (field.place.kind !== 'question') return [];
    const part = field.place.field;
    if (question.type === 'table' && part === 'table' && field.key.includes(':cell:')) return [cellField(field, scope) ?? []].flat();
    if (Boolean(field.answer) !== (scope === 'key')) return [];
    if (part === 'prompt') return [promptField(field, question)];
    if (part === 'expected') {
      if (question.type === 'fill_blank') {
        // An answer for each blank, so a replacement never changes which blank the next one is for.
        // They are kept as one text: together they may be no longer than it.
        return blankAnswers(question).map((answer, index) => plainField({
          ...field, key: `${field.key}:${index}`, text: answer,
          write: (paper, text) => updateQuestion(paper, question.id, (current) => ({ ...current, expected: withBlankAnswer(current, index, text) })),
        }, (_, after, paper) => {
          const current = findQuestion(paper, question.id)?.question ?? question;
          const { length } = withBlankAnswer(current, index, after);
          return length <= field.limit || length <= current.expected.length;
        }));
      }
      return EXPECTED_TYPES.includes(question.type) ? [plainField(field)] : [];
    }
    // A choice, a row or a word to sort replaced by nothing would no longer print, and the key would point at another.
    return [plainField(field, (_, after) => scope === 'key' || Boolean(after.trim()))];
  });
}

/** A text, or (`cell`) a table's cell, which holds `limit` characters. */
function writingField(block: FreeTextBlock, cell?: Pick<FindField, 'key' | 'place'> & { limit: number }): FindField {
  const { limit = Infinity, ...at } = cell ?? {};
  const field = freeValue(block);
  return {
    key: BLOCK.free(block.id), place: { kind: 'writing', blockId: block.id }, ...at, text: field,
    replace: (paper, spans, inserted) => {
      let next = block;
      let done = 0;
      let length = field.length;
      for (const span of descending(spans)) {
        const longer = inserted.length - (span.end - span.start);
        if (longer > 0 && length + longer > limit) continue;
        length += longer;
        done += 1;
        if (field.slice(span.start, span.end) === inserted) continue;
        // The new words take the formatting of the first one they replace, as Word's do.
        next = replaceWriting(next, span, inserted, styleAt(next, field, span.start));
      }
      if (next === block) return { paper, done };
      const written = withWritingBlock(paper, next);
      return written ? { paper: written, done } : { paper, done: 0 };
    },
  };
}

function gridFields(table: FreeTableBlock): FindField[] {
  const limit = freeCellLength(table.align.length);
  return table.rows.flatMap((row, rowIndex) => row.flatMap((text, column) => (text ? [writingField(cellWriting(table, { row: rowIndex, column }), {
    key: `${BLOCK.table(table.id)}:${rowIndex}:${column}`, place: { kind: 'grid', blockId: table.id, row: rowIndex, column }, limit,
  })] : [])));
}

/** The scope's texts, in the order the paper reads. */
function findFields(paper: ExamPaper, scope: FindScope): FindField[] {
  const writing = (partId: string | null, beforeQuestionId: string | null) => (scope === 'key' ? [] : writingAt(paper, partId, beforeQuestionId)
    .flatMap((block) => (block.kind === 'text' ? [writingField(block)] : block.kind === 'table' ? gridFields(block) : [])));
  const copy = (field: PaperText) => (scope === 'copy' ? [plainField(field)] : []);
  const reading = scope === 'copy' ? readingText(paper).map((field): FindField => plainField(field, undefined, (current, after, span, inserted) => (
    { ...current, text: patchText(current.text, { body: after, ...movedStyles(after, current.text, span, inserted.length) } as Partial<ExamPaper['text']>) }))) : [];
  return [
    ...reading,
    ...writing(null, null),
    ...partTexts(paper).flatMap((part) => [
      ...copy(part.title),
      ...part.questions.flatMap(({ id, texts }) => {
        const question = findQuestion(paper, id)?.question;
        return [...writing(part.partId, id), ...(question ? questionFields(question, texts, scope) : [])];
      }),
      ...writing(part.partId, null),
    ]),
  ];
}

// ---------------------------------------------------------------------------
// Find, then replace
// ---------------------------------------------------------------------------

export type FindResult = { matches: FindMatch[]; keys: string[] };

/** Everywhere the words are in the scope; `keys` its texts in order, for where to start from (`matchFrom`). */
export function findInPaper(paper: ExamPaper, query: string, scope: FindScope, options: FindOptions = {}): FindResult {
  const fields = findFields(paper, scope);
  const matches = query ? fields.flatMap((field, order) => findInText(field.text, query, options)
    .filter((span) => !field.open || field.open.some((open) => span.start >= open.start && span.end <= open.end))
    .map((span, nth): FindMatch => ({ ...span, key: field.key, order, nth, place: field.place, text: field.text, ...(field.hides?.length ? { hides: field.hides } : {}) }))) : [];
  return { matches, keys: fields.map((field) => field.key) };
}

/** Where the search goes on from: a text, or a whole block by its key, and how far in it. */
export type FindAnchor = { key: string; start: number };

/** The first match at the anchor or after it, round to the first; -1 with none. */
export function matchFrom({ matches, keys }: FindResult, anchor: FindAnchor | null): number {
  if (!matches.length) return -1;
  if (!anchor) return 0;
  // Its text is gone, or is the other scope's: its question's first one.
  const block = anchor.key.split(':').slice(0, 2).join(':');
  const exact = keys.indexOf(anchor.key);
  const order = exact >= 0 ? exact : keys.findIndex((key) => key === block || key.startsWith(`${block}:`));
  if (order < 0) return 0;
  const start = exact >= 0 ? anchor.start : 0;
  return Math.max(0, matches.findIndex((match) => match.order > order || (match.order === order && match.start >= start)));
}

export type ReplaceResult = {
  paper: ExamPaper;
  /** How many places took the new words. */
  replaced: number;
  /** How many were left: the new words would be too long there, or change an answer. */
  skipped: number;
};

/** The matches replaced by `inserted`, as one change; the same paper when none could be. */
export function replaceInPaper(paper: ExamPaper, matches: readonly FindMatch[], inserted: string, scope: FindScope): ReplaceResult {
  const words = inserted.replace(/[\r\n\t\0\u2028\u2029]+/gu, ' ');
  const fields = new Map(findFields(paper, scope).map((field) => [field.key, field]));
  const groups = new Map<string, FindMatch[]>();
  for (const match of matches) {
    const group = groups.get(match.key);
    if (group) group.push(match); else groups.set(match.key, [match]);
  }
  let next = paper;
  let replaced = 0;
  for (const [key, group] of groups) {
    const field = fields.get(key);
    // Typed in since it was searched: the offsets are another text's.
    if (!field || field.text !== group[0].text) continue;
    const result = field.replace(next, group, words);
    // A table's cells, or several writings, may be too much together.
    if (group[0].place.kind === 'grid' && !freeTextFits(result.paper.freeBlocks ?? [])) continue;
    next = result.paper;
    replaced += result.done;
  }
  if (next !== paper && !writingRequestFits(next)) return { paper, replaced: 0, skipped: matches.length };
  return { paper: next, replaced, skipped: matches.length - replaced };
}

/**
 * The words around a match, for the bar: where it is when the paper shows it
 * small. Never what the paper itself hides: the screen may be in front of the
 * class.
 */
export function matchContext({ text, start, end, hides = [] }: Pick<FindMatch, 'text' | 'start' | 'end' | 'hides'>, room = 28) {
  const line = (value: string) => value.replace(/\s+/gu, ' ');
  /** What the paper shows from `from` to `to`, where no hidden part is cut: a match is never in one. */
  const visible = (from: number, to: number) => {
    let shown = '';
    let at = from;
    for (const part of hides) {
      if (part.start < from || part.end > to) continue;
      shown += text.slice(at, part.start) + part.shown;
      at = part.end;
    }
    return shown + text.slice(at, to);
  };
  const before = visible(0, start);
  const after = visible(end, text.length);
  return {
    before: `${before.length > room ? '…' : ''}${line(before.slice(Math.max(0, before.length - room)))}`, word: text.slice(start, end),
    after: `${line(after.slice(0, room))}${after.length > room ? '…' : ''}`,
  };
}
