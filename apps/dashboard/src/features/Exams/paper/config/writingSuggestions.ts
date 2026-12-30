import type { ExamPaper, FreeTextBlock } from '@sms/contracts';
import { questionNames, questionNumbers } from './examPaperModel';
import { writtenText } from './writingFormat';
import { leadingNumber } from './writingQuestion';
import {
  asks, initialChoices, readWrittenExercises, withWrittenExercises, writtenQuestion, writtenScores,
  type WrittenChoice, type WrittenChoices, type WrittenExercise, type WrittenItem, type WrittenQuestion, type WrittenReading, type WrittenRefusal, type WrittenResult,
} from './writtenExercises';

/**
 * The exercises proposed by themselves while a paper is written (F6 of the
 * continuous editing plan), read as « Reconnaître les exercices » reads them:
 * on this device, without AI. Nothing here changes the paper. Asked for, the
 * reading shows all it finds; proposed unasked, it keeps to what looks like
 * questions: the numbered list of what to bring is left alone.
 */

/** Words of the paper a suggestion is made from: a paragraph, or what of it is taken, in the text it is written in. */
export type SuggestionSource = { blockId: string; start: number; end: number; text: string };

export type WritingSuggestion = {
  /** Its title and its first question, told apart from any others: the same while more is written under them, wherever the paper puts them. */
  key: string;
  /** The same of all its words: what was read is taken, nothing written since. */
  words: string;
  /** The exercise's name; null for questions under no exercise's. */
  title: string | null;
  /** Its exercise and questions, by their keys in the reading. */
  items: string[];
  questions: WrittenQuestion[];
  points: number;
  sources: SuggestionSource[];
};

export type SuggestionReading = { reading: WrittenReading; choices: WrittenChoices; suggestions: WritingSuggestion[] };

/** What an exercise is: its own questions under its title, or those that follow one another under none. */
type Group = { exercise: WrittenExercise | null; questions: WrittenQuestion[]; gap: string };

function groupsOf({ paper, items }: WrittenReading): Group[] {
  const gaps = new Map((paper.freeBlocks ?? []).map((block) => [block.id, `${block.partId}:${block.beforeQuestionId}`]));
  const groups: Group[] = [];
  for (const item of items) {
    const last = groups.at(-1);
    const gap = gaps.get(item.blockId) ?? '';
    if (item.kind === 'exercise') groups.push({ exercise: item, questions: [], gap });
    // An exercise that is one question is one suggestion, with those under it.
    else if (item.named !== undefined) groups.push({ exercise: null, questions: [item], gap });
    else if (last && (last.exercise?.key ?? null) === item.exercise && (item.exercise || last.gap === gap) && (last.questions[0]?.named === undefined || item.head === last.questions[0].key)) last.questions.push(item);
    else groups.push({ exercise: null, questions: [item], gap });
  }
  return groups;
}

/** « Écriture », « Calculs », « Observation »: a noun made of a verb that asks, a heading more often than a question. */
const NOUN = /^\s*\p{L}*(?:tures?|[st]ions?|aisons?|calculs?|calculatrices?)(?!\p{L})/iu;

/** Whether these words ask for something: a verb or a question mark, marks beside them, answers, blanks, or room to answer. */
function isAsked(paper: ExamPaper, question: WrittenQuestion, choice: WrittenChoice) {
  const words = question.named ?? question.words;
  return question.type !== 'short_answer' || question.written !== undefined || (asks(words) && !NOUN.test(words)) || /[?؟]/u.test(words)
    || Boolean(writtenQuestion(paper, question, choice)?.question.lines);
}

/** A short name for some words, the same each time: only this is kept of a suggestion put away, never the words. */
function fingerprint(text: string) {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let at = 0; at < text.length; at++) {
    const code = text.charCodeAt(at);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** Where a place of the paper read stands on the paper written, whose neighbouring texts the reading joins. */
function writtenPlaces(written: ExamPaper, read: ExamPaper) {
  const joined = new Set(read.freeBlocks?.map(({ id }) => id));
  const pieces = new Map<string, { id: string; at: number; value: string }[]>();
  const last = new Map<string, string>();
  for (const block of written.freeBlocks ?? []) {
    const gap = `${block.partId}:${block.beforeQuestionId}`;
    if (block.kind !== 'text') { last.delete(gap); continue; }
    const value = writtenText(block);
    const into = joined.has(block.id) ? block.id : last.get(gap);
    if (into === undefined) continue;
    last.set(gap, into);
    const before = pieces.get(into)?.at(-1);
    pieces.set(into, [...(pieces.get(into) ?? []), { id: block.id, at: before ? before.at + before.value.length + 1 : 0, value }]);
  }
  /** The paragraphs from one place to another, each in its own text; empty ones left out. */
  return (blockId: string, start: number, end: number): SuggestionSource[] => (pieces.get(blockId) ?? []).flatMap(({ id, at, value }) => {
    const [from, to] = [Math.max(0, start - at), Math.min(value.length, end - at)];
    const found: SuggestionSource[] = [];
    for (let cursor = from; cursor < to;) {
      const line = value.indexOf('\n', cursor);
      const stop = line < 0 || line > to ? to : line;
      const text = value.slice(cursor, stop);
      if (text.trim()) found.push({ blockId: id, start: cursor, end: stop, text });
      cursor = stop + 1;
    }
    return found;
  });
}

/** The exercises worth proposing on a paper, in its order. */
export function readSuggestions(written: ExamPaper): SuggestionReading {
  const reading = readWrittenExercises(written);
  const choices = initialChoices(reading);
  const { paper } = reading;
  const places = writtenPlaces(written, paper);
  const scores = writtenScores(reading, choices);
  const seen = new Map<string, number>();
  const suggestions = groupsOf(reading).flatMap(({ exercise, questions: all }): WritingSuggestion[] => {
    const questions = all.filter(({ key }) => choices[key].on);
    const asked = questions.filter((question) => isAsked(paper, question, choices[question.key])).length;
    if (!asked || asked * 2 < questions.length) return [];
    const titled = exercise && choices[exercise.key].on ? exercise : null;
    const sources = [
      ...(titled ? places(titled.blockId, titled.start, titled.end) : []),
      ...questions.flatMap((question) => places(question.blockId, question.start, choices[question.key].whole ? question.end : question.firstEnd)),
    ];
    const name = fingerprint(`${titled?.title ?? ''}\n${questions[0].label} ${questions[0].words}`);
    const same = seen.get(name) ?? 0;
    seen.set(name, same + 1);
    return [{
      key: same ? `${name}.${same}` : name, words: fingerprint(sources.map(({ text }) => text.trim()).join('\n')), title: titled?.title ?? (questions[0].named === undefined ? null : questions[0].words), questions, sources,
      items: [...(titled ? [titled.key] : []), ...questions.map(({ key }) => key)],
      points: questions.reduce((sum, { key }) => sum + (scores.get(key)?.points ?? 0), 0),
    }];
  });
  return { reading, choices, suggestions };
}

/** Whether a suggestion's words are still where they were read. */
export function isInPlace(paper: ExamPaper, { sources }: Pick<WritingSuggestion, 'sources'>) {
  const texts = new Map((paper.freeBlocks ?? []).filter((block): block is FreeTextBlock => block.kind === 'text').map((block) => [block.id, block]));
  return sources.every(({ blockId, start, end, text }) => { const block = texts.get(blockId); return block !== undefined && writtenText(block).slice(start, end) === text; });
}

/** The proposed choices with these items alone, the others left as written. */
export const onlyItems = (choices: WrittenChoices, keep: ReadonlySet<string>): WrittenChoices =>
  Object.fromEntries(Object.entries(choices).map(([key, choice]) => [key, choice.on && !keep.has(key) ? { ...choice, on: false } : choice]));

/** A question whose number on the paper is not the one written before it. */
export type Renumbered = { from: string; to: string };
export type SuggestionResult = WrittenResult & {
  renumbered: Renumbered[];
  /** The paper begins to print its points: marks were written in the words taken. */
  showsPoints: boolean;
};

const numbersChanged = (before: ReadonlyMap<string, number>, after: ReadonlyMap<string, number>) => [...before].some(([id, number]) => after.get(id) !== number);

/** The questions taken whose own number is not the one that was written; a sub-question's letter is its place's. */
function renumberedIn(items: readonly WrittenItem[], { paper, questions }: WrittenResult): Renumbered[] {
  const numbers = questionNumbers(paper);
  const names = questionNames(paper);
  return items.flatMap((item): Renumbered[] => {
    const question = item.kind === 'question' ? questions.get(item.key) : undefined;
    if (item.kind !== 'question' || !question || question.sub || !item.label) return [];
    const written = leadingNumber(`${item.label} a`);
    return written && written.value !== numbers.get(question.id) ? [{ from: item.label, to: names.get(question.id) ?? '' }] : [];
  });
}

/**
 * The paper with one suggestion taken, as one change. The others stay written:
 * numbers begin again in each exercise when the writing does so, or its second
 * exercise would go on from the first one's, taken before it. Null when its
 * words are no longer those read, a refusal when the paper has no room.
 */
export function withSuggestion({ reading, choices, suggestions }: SuggestionReading, asked: Pick<WritingSuggestion, 'key' | 'words'>): SuggestionResult | WrittenRefusal | null {
  const suggestion = suggestions.find(({ key, words }) => key === asked.key && words === asked.words);
  if (!suggestion) return null;
  const { paper, items } = reading;
  const mine = new Set(suggestion.items);
  const chosen = onlyItems(choices, mine);
  const showPoints = reading.hiddenPoints && items.some((item) => mine.has(item.key) && (item.kind === 'exercise' ? item.planned : item.written));
  const plain = withWrittenExercises(reading, chosen, { showPoints });
  if (typeof plain === 'string') return plain;
  const done = (result: WrittenResult): SuggestionResult => ({ ...result, renumbered: renumberedIn(items, result), showsPoints: showPoints });
  const usual = done(plain);
  if (paper.header.numbering === 'part' || !(reading.restarts || usual.renumbered.length)) return usual;
  const restarted = withWrittenExercises(reading, chosen, { showPoints, restart: true });
  if (typeof restarted === 'string' || numbersChanged(questionNumbers(paper), questionNumbers(restarted.paper))) return usual;
  const own = done(restarted);
  return own.renumbered.length < usual.renumbered.length || (reading.restarts && own.renumbered.length === usual.renumbered.length) ? own : usual;
}

/** The suggestions a change of the teacher's own brings: a question they made ordinary writing again is not proposed to them at once. */
export function broughtBy(before: ExamPaper, after: ExamPaper): string[] {
  const had = new Set(readSuggestions(before).suggestions.map(({ key }) => key));
  return readSuggestions(after).suggestions.flatMap(({ key }) => (had.has(key) ? [] : [key]));
}
