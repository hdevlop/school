import type { ExamPaper, ExamPaperPart, ExamPaperQuestion, ExamQuestionType, FreeBlock, FreeTableBlock, FreeTextBlock } from '@sms/contracts';
import { alike } from '../adapter/alike';
import { formatPoints, isSubQuestion, LINED_TYPES, normalizePaper, partScore, pointsMissing, questionNames, scoredPoints, scoreSections, scoresOf, scoresParts } from './examPaperModel';
import { partTexts, type PaperText, type QuestionTextField } from './paperTexts';
import { pictureUnder } from './pictureLine';
import { wordHeaderLines } from './wordOpen';

/**
 * What changed between two copies of a paper (F12b), the older first, in words
 * a teacher knows: its questions, its text, its pictures, its marks and its
 * page. It only reads. Whatever differs is told: what has no words of its own
 * is said as a setting, never left out.
 */
export const CHANGE_GROUPS = ['questions', 'text', 'images', 'marks', 'page'] as const;
export type ChangeGroup = (typeof CHANGE_GROUPS)[number];

export type ChangeWhat =
  | 'questionAdded' | 'questionRemoved' | 'questionMoved' | 'questionType' | 'questionFromText' | 'questionToText'
  | 'answer' | 'answerLines' | 'drawing' | 'questionSettings' | 'partAdded' | 'partRemoved' | 'partMoved'
  | 'textAdded' | 'textRemoved' | 'textMoved' | 'textChanged' | 'tableAdded' | 'tableRemoved' | 'tableChanged'
  | 'linesAdded' | 'linesRemoved' | 'linesChanged' | 'look'
  | 'pictureAdded' | 'pictureRemoved' | 'pictureMoved' | 'pictureReplaced' | 'pictureChanged'
  | 'total' | 'points' | 'planned' | 'scoring' | 'scoreGroups'
  | 'header' | 'wordHeader' | 'layout' | 'language' | 'other';

/** Where a change is. `part`: its part, from 0, on a paper of several. */
export type ChangePlace =
  | { kind: 'question'; name: string; part?: number }
  | { kind: 'part'; index: number }
  /** Free writing before a question, at the end of a part, or outside them. */
  | { kind: 'before'; name: string; part?: number }
  | { kind: 'reading' }
  | { kind: 'paper' };

/** A right answer: its words, its picture, and its place among the choices where neither tells it from another. */
export type RightChoice = { text: string; picture?: string; number?: number };
/** The parts that make one score, by their titles and their places. */
export type ScoreGroup = { title: string; index: number }[];

export type PaperChange = {
  key: string;
  group: ChangeGroup;
  what: ChangeWhat;
  place: ChangePlace;
  /** What it said, and what it says. */
  before?: string;
  after?: string;
  field?: QuestionTextField | 'title';
  /** Kinds of question, for `questionType`. */
  types?: [ExamQuestionType, ExamQuestionType];
  /** Pictures as data: URLs. */
  picture?: { before?: string; after?: string };
  /** For `answer`, among choices. */
  choices?: { before: RightChoice[]; after: RightChoice[] };
  /** For `scoreGroups`. */
  groups?: { before: ScoreGroup[]; after: ScoreGroup[] };
};

type Pairs<T> = { both: [T, T][]; gone: T[]; come: T[] };
type Side = { paper: ExamPaper; names: Map<string, string>; places: Map<string, { question: ExamPaperQuestion; part: ExamPaperPart; partIndex: number; index: number }> };

const plain = (text: string) => text.replace(/\s+/gu, ' ').trim();
const words = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
const without = <T extends object>(value: T, ...keys: string[]) => Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)));

// ---------------------------------------------------------------------------
// Two lists side by side
// ---------------------------------------------------------------------------

/** Beyond it, the middle of two lists is not read item by item: one is said gone, the other come. */
const TABLE_LIMIT = 4_000_000;

/** The longest run of items both lists hold in the same order: pairs of places. */
function common<T>(before: readonly T[], after: readonly T[], same: (one: T, other: T) => boolean): [number, number][] {
  const found: [number, number][] = [];
  let start = 0;
  while (start < before.length && start < after.length && same(before[start], after[start])) { found.push([start, start]); start++; }
  let end = 0;
  while (end < before.length - start && end < after.length - start && same(before[before.length - 1 - end], after[after.length - 1 - end])) end++;
  const [rows, columns] = [before.length - start - end, after.length - start - end];
  if (rows && columns && rows * columns <= TABLE_LIMIT) {
    const width = columns + 1;
    const longest = new Uint32Array((rows + 1) * width);
    for (let row = rows - 1; row >= 0; row--) {
      for (let column = columns - 1; column >= 0; column--) {
        longest[row * width + column] = same(before[start + row], after[start + column])
          ? longest[(row + 1) * width + column + 1] + 1
          : Math.max(longest[(row + 1) * width + column], longest[row * width + column + 1]);
      }
    }
    for (let row = 0, column = 0; row < rows && column < columns;) {
      if (same(before[start + row], after[start + column])) { found.push([start + row, start + column]); row++; column++; }
      else if (longest[(row + 1) * width + column] >= longest[row * width + column + 1]) row++;
      else column++;
    }
  }
  for (let left = end; left > 0; left--) found.push([before.length - left, after.length - left]);
  return found;
}

/** How much of their words two texts share, from 0 to 1. */
function likeness(one: string, other: string) {
  const [first, second] = [words(one), words(other)];
  if (!first.length || !second.length) return 0;
  const left = new Map<string, number>();
  for (const word of first) left.set(word, (left.get(word) ?? 0) + 1);
  let shared = 0;
  for (const word of second) { const rest = left.get(word) ?? 0; if (rest) { shared++; left.set(word, rest - 1); } }
  return (2 * shared) / (first.length + second.length);
}
const REWRITTEN = 0.5;
/** How many lines further a rewritten one is looked for. */
const NEAR = 40;

type Step<T> = { before?: T; after?: T };
/** Two lists of lines read together: each line kept, rewritten, gone or come, in reading order. */
function readTogether<T extends { text: string }>(before: readonly T[], after: readonly T[]): Step<T>[] {
  const steps: Step<T>[] = [];
  let [from, to] = [0, 0];
  const between = (gone: readonly T[], come: readonly T[]) => {
    let next = 0;
    for (const line of gone) {
      const near = come.slice(next, next + NEAR).findIndex((each) => likeness(line.text, each.text) >= REWRITTEN);
      const at = near < 0 ? -1 : next + near;
      if (at < 0) { steps.push({ before: line }); continue; }
      for (; next < at; next++) steps.push({ after: come[next] });
      steps.push({ before: line, after: come[at] });
      next = at + 1;
    }
    for (; next < come.length; next++) steps.push({ after: come[next] });
  };
  const [old, now] = [before, after].map((lines) => lines.map(({ text }) => plain(text)));
  for (const [one, other] of [...common(old, now, (a, b) => a === b), [before.length, after.length] as [number, number]]) {
    between(before.slice(from, one), after.slice(to, other));
    if (one < before.length) steps.push({ before: before[one], after: after[other] });
    [from, to] = [one + 1, other + 1];
  }
  return steps;
}

/**
 * Whether something standing among lines read together is now on the other
 * side of one of them: `over` tells which lines come before it. Where every
 * line around it was written anew, its place among as many of them tells.
 */
function passed<T>(steps: readonly Step<T>[], over: (line: T) => boolean, overNow: (line: T) => boolean): boolean {
  let [old, now] = [[0, 0], [0, 0]];
  const uneven = () => old[0] !== now[0] && old[0] + old[1] === now[0] + now[1];
  for (const { before, after } of steps) {
    if (before && after) {
      if (over(before) !== overNow(after) || uneven()) return true;
      [old, now] = [[0, 0], [0, 0]];
    } else if (before) old[over(before) ? 0 : 1]++;
    else if (after) now[overNow(after) ? 0 : 1]++;
  }
  return uneven();
}

type Run = { start: number; end: number };
/** Whether a word both texts hold is written otherwise in the second: bold in one, not in the other. */
function restyled(before: { text: string; runs: readonly Run[] }, after: { text: string; runs: readonly Run[] }): boolean {
  if (!before.runs.length && !after.runs.length) return false;
  const cut = ({ text, runs }: typeof before) => [...text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)].map(({ 0: word, index }) => ({
    word, style: Object.assign({}, ...runs.filter(({ start, end }) => start <= index && end > index).map((run) => without(run, 'start', 'end'))) as object,
  }));
  const [old, now] = [cut(before), cut(after)];
  return common(old, now, (one, other) => one.word === other.word).some(([one, other]) => !alike(old[one].style, now[other].style));
}

export type WordPiece = { kind: 'same' | 'gone' | 'come'; text: string };
/** A text rewritten, word by word: what stayed, what went, what came. */
export function wordChanges(before: string, after: string): WordPiece[] {
  const cut = (text: string) => text.match(/\s+|[\p{L}\p{M}\p{N}]+|[^\s\p{L}\p{M}\p{N}]/gu) ?? [];
  const [old, now] = [cut(before), cut(after)];
  const pieces: WordPiece[] = [];
  const add = (kind: WordPiece['kind'], text: string) => {
    if (!text) return;
    const last = pieces.at(-1);
    if (last?.kind === kind) last.text += text; else pieces.push({ kind, text });
  };
  let [from, to] = [0, 0];
  for (const [one, other] of [...common(old, now, (a, b) => a === b), [old.length, now.length] as [number, number]]) {
    // A space alone kept between words that changed is read with them.
    add('gone', old.slice(from, one).join(''));
    add('come', now.slice(to, other).join(''));
    if (one < old.length) add('same', old[one]);
    [from, to] = [one + 1, other + 1];
  }
  return pieces;
}

/** Each item with its other self: the same ID first, then the first of the rest that `same` recognises. */
function pair<T extends { id: string }>(before: readonly T[], after: readonly T[], same: (one: T, other: T) => boolean): Pairs<T> {
  const ids = new Map(before.map((item) => [item.id, item]));
  const found = new Map<T, T>();
  for (const item of after) { const old = ids.get(item.id); if (old) { found.set(item, old); ids.delete(item.id); } }
  const left = before.filter((item) => ids.has(item.id));
  for (const item of after) {
    if (found.has(item)) continue;
    const at = left.findIndex((old) => same(old, item));
    if (at >= 0) found.set(item, left.splice(at, 1)[0]);
  }
  return { both: after.flatMap((item): [T, T][] => (found.has(item) ? [[found.get(item)!, item]] : [])), gone: left, come: after.filter((item) => !found.has(item)) };
}

/** Of items listed in their new order, those no longer in their old one: as few as possible. */
function outOfOrder(places: readonly number[]): Set<number> {
  const kept = new Set(common([...places].sort((a, b) => a - b), places, (a, b) => a === b).map(([, at]) => at));
  return new Set(places.map((_, at) => at).filter((at) => !kept.has(at)));
}

// ---------------------------------------------------------------------------
// The paper's own
// ---------------------------------------------------------------------------

function sideOf(paper: ExamPaper): Side {
  const places: Side['places'] = new Map();
  paper.parts.forEach((part, partIndex) => part.questions.forEach((question, index) => places.set(question.id, { question, part, partIndex, index })));
  return { paper, names: questionNames(paper), places };
}
const several = ({ paper }: Side) => paper.parts.length > 1;
function placeOf(side: Side, questionId: string): ChangePlace {
  const at = side.places.get(questionId);
  return { kind: 'question', name: side.names.get(questionId) ?? '', ...(at && several(side) ? { part: at.partIndex } : {}) };
}
function writingPlace(side: Side, { partId, beforeQuestionId }: Pick<FreeBlock, 'partId' | 'beforeQuestionId'>): ChangePlace {
  const at = beforeQuestionId ? side.places.get(beforeQuestionId) : undefined;
  if (at) return { kind: 'before', name: side.names.get(beforeQuestionId!) ?? '', ...(several(side) ? { part: at.partIndex } : {}) };
  const index = side.paper.parts.findIndex(({ id }) => id === partId);
  return index < 0 ? { kind: 'paper' } : { kind: 'part', index };
}

type Line = { text: string; answer?: boolean };
/** A question's texts as lines, field by field: a row of two sides or of several cells is one line. */
function fieldLines(texts: readonly PaperText[]): Map<QuestionTextField, Line[]> {
  const fields = new Map<QuestionTextField, Map<string, string[]>>();
  for (const { key, place, text } of texts) {
    if (place.kind !== 'question') continue;
    const name = key.split(':').slice(2);
    const row = place.field === 'pair' ? name[1] : place.field === 'table' ? (name[0] === 'column' ? 'head' : name[1]) : name.join(':');
    const rows = fields.get(place.field) ?? new Map<string, string[]>();
    rows.set(row, [...(rows.get(row) ?? []), text]);
    fields.set(place.field, rows);
  }
  return new Map([...fields].map(([field, rows]) => [field, [...rows.values()].map((cells) => ({ text: cells.filter((cell) => cell.trim()).join(field === 'pair' ? ' — ' : ' · ') })).filter(({ text }) => text.trim())]));
}

const isCorrect = ({ correctChoiceId, correctChoiceIds }: ExamPaperQuestion, id: string) => (correctChoiceIds ?? [correctChoiceId]).includes(id);
const correctOnes = (question: ExamPaperQuestion) => question.choices.filter(({ id }) => isCorrect(question, id));
/** The places of the right ones among the choices. */
const correctPlaces = (question: ExamPaperQuestion) => question.choices.flatMap(({ id }, index) => (isCorrect(question, id) ? [index] : []));
/** What a choice shows: its words and its picture. */
const shownChoice = ({ text, picture }: ExamPaperQuestion['choices'][number]) => JSON.stringify([plain(text), picture ?? '']);
/** Whether what these choices show tells each from every other of its question. */
const toldApart = ({ choices }: ExamPaperQuestion, some: ExamPaperQuestion['choices']) => {
  const all = choices.map(shownChoice);
  return some.every((choice) => (plain(choice.text) || choice.picture) && all.filter((each) => each === shownChoice(choice)).length === 1);
};
/**
 * Whether another choice is the right one. A choice's ID may be new, after an
 * import of the same paper, and what it shows may be nothing yet, or a picture
 * alone: with the same choices in the same places, their places tell; else what
 * they show, when that is theirs alone; else their IDs.
 */
function correctChanged(before: ExamPaperQuestion, after: ExamPaperQuestion) {
  if (Boolean(before.correctChoiceIds) !== Boolean(after.correctChoiceIds)) return true;
  if (alike(before.choices.map(shownChoice), after.choices.map(shownChoice))) return !alike(correctPlaces(before), correctPlaces(after));
  const [old, now] = [correctOnes(before), correctOnes(after)];
  if (alike(old.map(shownChoice).sort(), now.map(shownChoice).sort()) && toldApart(before, old) && toldApart(after, now)) return false;
  return !alike(old.map(({ id }) => id).sort(), now.map(({ id }) => id).sort());
}
const rightChoices = (question: ExamPaperQuestion): RightChoice[] => correctOnes(question).map((choice) => ({
  text: choice.text, ...(choice.picture ? { picture: choice.picture } : {}), ...(toldApart(question, [choice]) ? {} : { number: question.choices.indexOf(choice) + 1 }),
}));
/** Whether the right answers a pupil ticks changed: true or false, or among choices that may have new IDs. */
function answersChanged(before: ExamPaperQuestion, after: ExamPaperQuestion) {
  if (before.type === 'mcq') return correctChanged(before, after);
  if (before.type !== 'true_false') return false;
  return before.answer !== after.answer || !alike(before.pairs.map(({ right }) => right), after.pairs.map(({ right }) => right));
}

const LOOKS = ['bold', 'italic', 'underline', 'looks'];
/** The words written in bold, italics or underlined, as runs. */
const styledRuns = (held: Partial<Record<'bold' | 'italic' | 'underline', Run[]>>) => (['bold', 'italic', 'underline'] as const).flatMap((style) => (held[style] ?? []).map(({ start, end }) => ({ start, end, [style]: true })));
/** Whether the words a question kept, some of the others being changed, are written otherwise. */
function questionRestyled(before: ExamPaperQuestion, old: readonly PaperText[], after: ExamPaperQuestion, now: readonly PaperText[]) {
  const named = ({ key }: PaperText) => key.split(':').slice(2).join(':');
  const runs = (question: ExamPaperQuestion, at: string) => [...(question.looks ?? []).filter((look) => look.at === at).flatMap((look) => look.runs), ...(at === 'prompt' ? styledRuns(question) : [])];
  return old.some((one) => {
    const at = named(one);
    const other = now.find((each) => named(each) === at);
    return other && restyled({ text: one.text, runs: runs(before, at) }, { text: other.text, runs: runs(after, at) });
  });
}
const DRAWN = ['figure', 'shape', 'chart', 'mark', 'match'];
/** What a question has beside what is told of it by name. */
function settingsOf(question: ExamPaperQuestion) {
  const item = (each: object) => without(each, 'id', 'text', 'picture', 'left', 'right', 'leftPicture', 'rightPicture');
  return {
    ...without(question, 'id', 'type', 'prompt', 'expected', 'sentences', 'points', 'ungraded', 'planned', 'lines', 'answer', 'correctChoiceId', 'correctChoiceIds', 'image', 'pictureLine', 'linePictures', 'table', 'choices', 'pairs', 'labels', ...LOOKS, ...DRAWN),
    choices: question.choices.map(item), pairs: question.pairs.map(item), columns: question.table.columns.length, rows: question.table.rows.length,
  };
}
/** Texts its type does not print, kept for another. */
const unseen = ({ type, choices, pairs, sentences, table, labels, answer, expected }: ExamPaperQuestion) => ({
  ...(type === 'mcq' ? {} : { choices: choices.map(({ text }) => text) }), ...(type === 'reorder' ? {} : { sentences }),
  ...(type === 'table' || type === 'classify' ? {} : { table }), ...(type === 'label' ? {} : { labels }), ...(type === 'true_false' ? {} : { answer }), expected: expected.trim() ? '' : expected,
  ...(['matching', 'transform', 'problem', 'operations', 'chart', 'true_false'].includes(type) ? {} : { pairs: pairs.map(({ left, right }) => [left, right]) }),
});

type FreeLine = { text: string; block: FreeTextBlock; index: number; points: number | null; look: { runs: Run[]; layout: object } };
/** The free writing's lines in paper order, each with its marks and its look. */
function freeLines(paper: ExamPaper): FreeLine[] {
  return (paper.freeBlocks ?? []).flatMap((block) => {
    if (block.kind !== 'text') return [];
    let start = 0;
    return block.paragraphs.flatMap((text, index) => {
      const [from, to] = [start, start + text.length];
      start = to + 1;
      const { index: _index, points = null, ...layout } = block.layout?.find((item) => item.index === index) ?? { index };
      const runs = (block.runs ?? []).filter((run) => run.start < to && run.end > from).map((run) => ({ ...run, start: Math.max(run.start, from) - from, end: Math.min(run.end, to) - from }));
      return text.trim() || points ? [{ text, block, index, points, look: { runs, layout } }] : [];
    });
  });
}

type Shown = { slot: string; holder: string; src: string; look: unknown; anchor?: FreeBlock; place: ChangePlace };
/** Every picture of the paper, where it is and how it is shown. `known` gives a question the ID of its older self. */
function picturesOf(side: Side, known: (id: string) => string): Shown[] {
  const free = (side.paper.freeBlocks ?? []).flatMap((block): Shown[] => {
    const at = { holder: 'free', place: writingPlace(side, block) };
    if (block.kind === 'image') return [{ ...at, slot: block.id, src: block.src, look: without(block, 'id', 'src', 'partId', 'beforeQuestionId'), anchor: block }];
    if (block.kind !== 'table') return [];
    return (block.pictures ?? []).map((picture, index) => ({ ...at, slot: `${block.id}:${index}`, src: picture.src, look: without(picture, 'src') }));
  });
  return [...free, ...[...side.places].flatMap(([id, { question }]): Shown[] => {
    const at = { holder: known(id), place: placeOf(side, id) };
    const small = [
      ...(question.linePictures ?? []).map((src, index) => [`line:${index}`, src]),
      ...question.choices.map(({ picture }, index) => [`choice:${index}`, picture]),
      ...question.pairs.flatMap(({ leftPicture, rightPicture }, index) => [[`left:${index}`, leftPicture], [`right:${index}`, rightPicture]]),
    ].flatMap(([slot, src]) => (src ? [{ ...at, slot: `${at.holder}:${slot}`, src, look: slot }] : []));
    return [
      ...(question.image ? [{ ...at, slot: `${at.holder}:image`, src: question.image.src, look: without(question.image, 'src') }] : []),
      ...small,
    ];
  })];
}

/** What the paper keeps for itself: the names of its pieces, and which parts were scored together (`scoreGroup`), written so that a score stays as it was. */
const NAMES = new Set(['scoreGroup', 'id', 'partId', 'beforeQuestionId', 'correctChoiceId', 'correctChoiceIds', 'at']);
const unnamed = (value: unknown): unknown => (Array.isArray(value) ? value.map(unnamed)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter(([key]) => !NAMES.has(key)).map(([key, item]) => [key, unnamed(item)])) : value);

/** What those names point at, by its place: the question each free block stands before, and which choices are right. */
const pointedAt = ({ paper, places }: Side) => ({
  blocks: (paper.freeBlocks ?? []).map(({ partId, beforeQuestionId }) => {
    const at = beforeQuestionId ? places.get(beforeQuestionId) : undefined;
    return [paper.parts.findIndex(({ id }) => id === partId), at?.partIndex ?? -1, at?.index ?? -1];
  }),
  right: [...places.values()].map(({ question }) => (question.type === 'mcq' ? correctPlaces(question) : [])),
});

/** What changed from `earlier` to `later`. Empty: the two copies are the same. */
export function paperChanges(earlier: ExamPaper, later: ExamPaper): PaperChange[] {
  // As the editor opens them: a copy from before a field existed is not one that lost it.
  const [before, after] = [earlier, later].map((paper) => sideOf(normalizePaper(paper)));
  if (alike(before.paper, after.paper)) return [];
  const list: PaperChange[] = [];
  const tell = (group: ChangeGroup, what: ChangeWhat, place: ChangePlace, more: Partial<PaperChange> = {}) => {
    list.push({ key: `${list.length}`, group, what, place, ...more });
  };
  const said = { kind: 'paper' } as const;
  const marks = (points: number | null | undefined, { paper }: Side) => (points ? formatPoints(points, paper.language) : '');
  /** A question's own: 0 where it is worth nothing on purpose, none while it is still to give. */
  const worth = (question: ExamPaperQuestion, { paper }: Side) => (pointsMissing(question) ? '' : formatPoints(question.points, paper.language));
  /** What the paper comes to as the editor says it: « 20 + 10 » where its parts have scores of their own. */
  const whole = ({ paper }: Side) => [scoredPoints(paper), ...(scoresParts(paper) ? scoresOf(paper).slice(1) : [])].map((score) => formatPoints(score, paper.language) || '0').join(' + ');

  const parts = pair(before.paper.parts, after.paper.parts, (one, other) => Boolean(plain(one.title)) && plain(one.title) === plain(other.title));
  const oldPart = new Map(parts.both.map(([one, other]) => [other.id, one.id]));
  const questionsOf = ({ places }: Side) => [...places.values()].map(({ question }) => question);
  const questions = pair(questionsOf(before), questionsOf(after), (one, other) => one.type === other.type && Boolean(plain(one.prompt)) && plain(one.prompt) === plain(other.prompt));
  const oldQuestion = new Map(questions.both.map(([one, other]) => [other.id, one.id]));

  // Marks: the whole first.
  const totals = [whole(before), whole(after)];
  if (totals[0] !== totals[1]) tell('marks', 'total', said, { before: totals[0], after: totals[1] });

  // Free writing, line by line, and what became a question or stopped being one.
  const texts = new Map([before, after].map((side) => [side, new Map(partTexts(side.paper).flatMap((part) => part.questions.map(({ id, texts: own }) => [id, own] as const)))]));
  const steps = readTogether(freeLines(before.paper), freeLines(after.paper));
  const gone = steps.filter((step) => !step.after);
  const come = steps.filter((step) => !step.before);
  /** The lines whose words are nearly all in the question: what it was made from, or was turned into. */
  const linesOf = (side: Side, { id }: ExamPaperQuestion, from: Step<FreeLine>[]) => {
    const held = new Set(words((texts.get(side)!.get(id) ?? []).map(({ text }) => text).join('\n')));
    const its = from.filter((step) => { const line = words((step.before ?? step.after)!.text); return line.length > 0 && line.filter((word) => held.has(word)).length >= line.length * 0.8; });
    const asked = words(side.places.get(id)!.question.prompt);
    return its.some((step) => likeness((step.before ?? step.after)!.text, asked.join(' ')) >= REWRITTEN) ? its : [];
  };
  const used = new Set<Step<FreeLine>>();
  for (const question of questions.gone) {
    const its = linesOf(before, question, come.filter((step) => !used.has(step)));
    its.forEach((step) => used.add(step));
    tell('questions', its.length ? 'questionToText' : 'questionRemoved', placeOf(before, question.id), { before: question.prompt });
  }
  for (const question of questions.come) {
    const its = linesOf(after, question, gone.filter((step) => !used.has(step)));
    its.forEach((step) => used.add(step));
    tell('questions', its.length ? 'questionFromText' : 'questionAdded', placeOf(after, question.id), { after: question.prompt });
  }

  // Their headings and answer lines went with them.
  const titled = (title: string, line: string) => { const [name, said] = [words(title), words(line)]; return name.length > 0 && said.length <= name.length + 6 && name.every((word) => said.includes(word)); };
  for (const [list0, own] of [[parts.gone, come], [parts.come, gone]] as const) {
    for (const { title } of list0) { const step = own.find((each) => !used.has(each) && titled(title, (each.before ?? each.after)!.text)); if (step) used.add(step); }
  }
  steps.forEach((step, at) => {
    if ((!step.before || !step.after) && !words((step.before ?? step.after)!.text).length && at > 0 && used.has(steps[at - 1])) used.add(step);
  });

  // Parts.
  for (const part of parts.gone) tell('questions', 'partRemoved', { kind: 'part', index: before.paper.parts.indexOf(part) }, { before: part.title });
  for (const part of parts.come) tell('questions', 'partAdded', { kind: 'part', index: after.paper.parts.indexOf(part) }, { after: part.title });
  const partMoves = outOfOrder(parts.both.map(([one]) => before.paper.parts.indexOf(one)));
  parts.both.forEach(([one, other], at) => {
    const place = { kind: 'part', index: after.paper.parts.indexOf(other) } as const;
    if (partMoves.has(at)) tell('questions', 'partMoved', place, { after: other.title });
    if (one.title !== other.title) tell('text', 'textChanged', place, { field: 'title', before: one.title, after: other.title });
    if (one.planned !== other.planned) tell('marks', 'planned', place, { before: marks(one.planned, before), after: marks(other.planned, after) });
    const rest = (part: ExamPaperPart) => without(part, 'id', 'title', 'planned', 'questions', 'scoreGroup', 'titleBox');
    if (!alike(one.titleBox, other.titleBox)) tell('text', 'look', place, { after: other.title });
    if (!alike(rest(one), rest(other))) tell('marks', 'scoring', place);
  });
  // Which of them are scored together, whatever the scores come to: told of parts both copies hold, a part without marks being in no score yet.
  if ([before, after].every(({ paper }) => paper.header.scoring === 'part')) {
    const scored = new Map(parts.both.filter(([one, other]) => partScore(before.paper, one) > 0 || partScore(after.paper, other) > 0).map(([one, other]) => [other.id, one.id]));
    const kept = new Set(scored.values());
    const groupsOf = ({ paper }: Side, known: (id: string) => string | undefined) => scoreSections(paper)
      .map((section) => section.flatMap(({ id }) => { const name = known(id); return name !== undefined && kept.has(name) ? [name] : []; }).sort()).filter((names) => names.length);
    const named = ({ paper }: Side): ScoreGroup[] => scoreSections(paper).map((section) => section.map((part) => ({ title: plain(part.title), index: paper.parts.indexOf(part) })));
    if (!alike(groupsOf(before, (id) => id), groupsOf(after, (id) => scored.get(id)))) tell('marks', 'scoreGroups', said, { groups: { before: named(before), after: named(after) } });
  }

  // Questions both copies hold.
  const moved = new Set<string>();
  for (const [oldId, newId] of [...parts.both.map(([one, other]) => [one.id, other.id])]) {
    const inPart = questions.both.filter(([one, other]) => before.places.get(one.id)!.part.id === oldId && after.places.get(other.id)!.part.id === newId);
    const places = outOfOrder(inPart.map(([one]) => before.places.get(one.id)!.index));
    inPart.forEach(([, other], at) => { if (places.has(at)) moved.add(other.id); });
  }
  for (const [one, other] of questions.both) {
    const [was, is] = [before.places.get(one.id)!, after.places.get(other.id)!];
    const place = placeOf(after, other.id);
    const older = oldPart.get(is.part.id);
    if (moved.has(other.id) || (older !== was.part.id && (older || parts.both.some(([part]) => part.id === was.part.id)))) {
      tell('questions', 'questionMoved', place, { before: before.names.get(one.id), after: other.prompt });
    }
    const start = list.length;
    let reworded = false;
    const typed = one.type !== other.type;
    if (typed) tell('questions', 'questionType', place, { types: [one.type, other.type], after: other.prompt });
    const [old, now] = [fieldLines(texts.get(before)!.get(one.id) ?? []), fieldLines(texts.get(after)!.get(other.id) ?? [])];
    for (const field of new Set([...old.keys(), ...now.keys()])) {
      const whole = field === 'prompt' || field === 'expected';
      const lines = whole ? [{ before: old.get(field)?.[0], after: now.get(field)?.[0] }] : readTogether(old.get(field) ?? [], now.get(field) ?? []);
      for (const step of lines) {
        const [said0, said1] = [step.before?.text ?? '', step.after?.text ?? ''];
        if (said0 === said1) continue;
        reworded = true;
        tell('text', !said0 ? 'textAdded' : !said1 ? 'textRemoved' : 'textChanged', place, { field, ...(said0 ? { before: said0 } : {}), ...(said1 ? { after: said1 } : {}) });
      }
    }
    if (!typed && answersChanged(one, other)) {
      const right = (question: ExamPaperQuestion) => correctOnes(question).map(({ text }) => text).filter(Boolean).join(', ');
      tell('questions', 'answer', place, one.type === 'mcq' ? { before: right(one), after: right(other), choices: { before: rightChoices(one), after: rightChoices(other) } } : {});
    }
    // Its picture between two of its paragraphs: one added over it moves neither.
    if (one.image && other.image) {
      const linesIn = ({ prompt }: ExamPaperQuestion) => prompt.split('\n').map((text, index) => ({ text, index }));
      const over = (question: ExamPaperQuestion) => { const line = pictureUnder(question) ?? Infinity; return ({ index }: { index: number }) => index <= line; };
      if (passed(readTogether(linesIn(one), linesIn(other)), over(one), over(other))) tell('images', 'pictureMoved', place, { picture: { after: other.image.src } });
    }
    if (one.points !== other.points || one.ungraded !== other.ungraded) tell('marks', 'points', place, { before: worth(one, before), after: worth(other, after) });
    if ((one.planned ?? 0) !== (other.planned ?? 0)) tell('marks', 'planned', place, { before: marks(one.planned, before), after: marks(other.planned, after) });
    if (one.lines !== other.lines && (!typed || [one, other].some(({ type }) => LINED_TYPES.includes(type)))) tell('questions', 'answerLines', place, { before: String(one.lines), after: String(other.lines) });
    const own = (question: ExamPaperQuestion, keys: string[]) => keys.map((key) => (question as unknown as Record<string, unknown>)[key] ?? null);
    // Words that came or went take their look with them: it is said of those that stayed.
    if (reworded ? questionRestyled(one, texts.get(before)!.get(one.id) ?? [], other, texts.get(after)!.get(other.id) ?? []) : !alike(own(one, LOOKS), own(other, LOOKS))) {
      tell('text', 'look', place, { after: other.prompt });
    }
    const asSub = !isSubQuestion(was.part, was.index) !== !isSubQuestion(is.part, is.index);
    if (typed) {
      // Its answers and rows are another kind's now: what is left to tell is what every kind has.
      const kept = (question: ExamPaperQuestion) => without(settingsOf(question), 'choices', 'pairs', 'columns', 'rows', 'example', 'order', 'perLine');
      if (asSub || !alike(kept(one), kept(other)) || !alike(one.shape, other.shape)) tell('questions', 'questionSettings', place);
      continue;
    }
    const spots = ({ type, labels, pairs }: ExamPaperQuestion) => [(labels ?? []).map(({ x, y }) => [x, y]), type === 'chart' ? pairs.map(({ right }) => right) : []];
    if (!alike(own(one, DRAWN), own(other, DRAWN)) || !alike(spots(one), spots(other))) tell('questions', 'drawing', place);
    if (asSub || !alike(settingsOf(one), settingsOf(other))) tell('questions', 'questionSettings', place);
    if (list.length === start && !alike(unseen(one), unseen(other))) tell('questions', 'questionSettings', place);
  }

  // The free writing itself, neighbours told together.
  const told = new Set<string>();
  const anchorOf = (block: FreeBlock, mine: boolean) => [
    block.partId && (mine ? oldPart.get(block.partId) ?? `+${block.partId}` : block.partId),
    block.beforeQuestionId && (mine ? oldQuestion.get(block.beforeQuestionId) ?? `+${block.beforeQuestionId}` : block.beforeQuestionId),
  ];
  const body = (block: FreeBlock) => without(block, 'id', 'partId', 'beforeQuestionId', 'pictures');
  const goneIds = new Set([...parts.gone, ...questions.gone].map(({ id }) => id));
  /** Whether a block stands elsewhere, other than by its neighbour having come or gone. */
  const elsewhere = (old: FreeBlock, now: FreeBlock) => {
    const [from, to] = [anchorOf(old, false), anchorOf(now, true)];
    return !alike(from, to) && !from.some((id) => id && goneIds.has(id)) && !to.some((id) => id?.startsWith('+'));
  };
  const come1 = new Map<string, Step<FreeLine>[]>();
  for (const step of come) if (!used.has(step)) { const key = plain(step.after!.text); come1.set(key, [...(come1.get(key) ?? []), step]); }
  const carried = new Map<Step<FreeLine>, Step<FreeLine>>();
  for (const step of gone) {
    const twin = !used.has(step) && come1.get(plain(step.before!.text))?.shift();
    if (twin) { carried.set(twin, step); used.add(step); }
  }
  // Pictures, tables and answer areas stand among those lines: moved past one of them, or past one another, they moved too.
  const placeIn = (side: Side) => { const at = new Map((side.paper.freeBlocks ?? []).map((block, index) => [block.id, index])); return (block: FreeBlock) => at.get(block.id)!; };
  const [oldPlace, newPlace] = [placeIn(before), placeIn(after)];
  const together0 = (one: FreeBlock, other: FreeBlock) => one.partId === other.partId && one.beforeQuestionId === other.beforeQuestionId;
  const pastLine = (old: FreeBlock, now: FreeBlock) => passed(steps.flatMap((step): Step<FreeLine>[] => {
    if (used.has(step) || carried.has(step)) return [];
    const [was, is] = [step.before && together0(step.before.block, old), step.after && together0(step.after.block, now)];
    return was === false || is === false ? [] : [step];
  }), ({ block }) => oldPlace(block) < oldPlace(old), ({ block }) => newPlace(block) < newPlace(now));
  const things = ({ paper }: Side) => (paper.freeBlocks ?? []).filter(({ kind }) => kind !== 'text');
  const pastOther = new Set<string>();
  const inGaps = new Map<string, [FreeBlock, FreeBlock][]>();
  for (const twins of pair(things(before), things(after), (one, other) => one.kind === other.kind && (one.kind === 'image' && other.kind === 'image' ? one.src === other.src : alike(body(one), body(other)))).both) {
    const [one, other] = twins;
    if (one.kind !== other.kind || elsewhere(one, other) || pastLine(one, other)) continue;
    const gap = JSON.stringify([one.partId, one.beforeQuestionId, other.partId, other.beforeQuestionId]);
    inGaps.set(gap, [...(inGaps.get(gap) ?? []), twins]);
  }
  for (const twins of inGaps.values()) for (const at of outOfOrder(twins.map(([one]) => oldPlace(one)))) pastOther.add(`${twins[at][0].id} ${twins[at][1].id}`);
  const displaced = (old: FreeBlock, now: FreeBlock) => elsewhere(old, now) || pastLine(old, now) || pastOther.has(`${old.id} ${now.id}`);
  let displacedOne = false;

  let run: { what: ChangeWhat; place: ChangePlace; before: string[]; after: string[] } | null = null;
  const close = () => {
    if (run) tell('text', run.what, run.place, { ...(run.before.length ? { before: run.before.join('\n') } : {}), ...(run.after.length ? { after: run.after.join('\n') } : {}) });
    run = null;
  };
  const together = (what: ChangeWhat, place: ChangePlace, old?: string, now?: string) => {
    if (!run || run.what !== what || !alike(run.place, place)) { close(); run = { what, place, before: [], after: [] }; }
    if (old !== undefined) run.before.push(old);
    if (now !== undefined) run.after.push(now);
  };
  for (const step of steps) {
    const [old, now] = [step.before ?? carried.get(step)?.before, step.after];
    for (const line of [old, now]) if (line && (!step.before || !step.after || step.before.text !== step.after.text)) told.add(line.block.id);
    if (used.has(step)) { close(); continue; }
    if (!now) { together('textRemoved', writingPlace(before, old!.block), old!.text); continue; }
    const place = writingPlace(after, now.block);
    if (!old) { together('textAdded', place, undefined, now.text); if (now.points) { close(); tell('marks', 'points', place, { before: '', after: marks(now.points, after), field: undefined }); } continue; }
    // A line may stand elsewhere and say something else too: each is told.
    const goes = carried.has(step) || elsewhere(old.block, now.block);
    const looks = old.text === now.text ? !alike(old.look, now.look)
      : !alike(old.look.layout, now.look.layout) || restyled({ text: old.text, runs: old.look.runs }, { text: now.text, runs: now.look.runs });
    if (goes) together('textMoved', place, undefined, now.text);
    if (old.text !== now.text && !(goes && plain(old.text) === plain(now.text))) { close(); tell('text', 'textChanged', place, { before: old.text, after: now.text }); }
    if (looks) together('look', place, undefined, now.text);
    if (goes || looks) { told.add(old.block.id); told.add(now.block.id); }
    if (!goes && !looks) close();
    if (old.points !== now.points) { close(); told.add(old.block.id); told.add(now.block.id); tell('marks', 'points', place, { before: marks(old.points, before), after: marks(now.points, after) }); }
  }
  close();

  // Tables and answer areas, then writing that changed in no word: a blank line, a block cut in two.
  const blocks = ({ paper }: Side, kind: FreeBlock['kind']) => (paper.freeBlocks ?? []).filter((block) => block.kind === kind);
  for (const kind of ['table', 'lines'] as const) {
    const found = pair(blocks(before, kind), blocks(after, kind), (one, other) => alike(body(one), body(other)));
    const rows = (block: FreeBlock): Line[] => (block.kind === 'table' ? (block as FreeTableBlock).rows.map((row) => ({ text: row.filter((cell) => cell.trim()).join(' · ') })) : []);
    const said0 = (block: FreeBlock) => rows(block).map(({ text }) => text).filter(Boolean).join('\n');
    const count = (block: FreeBlock) => (block.kind === 'lines' ? String(block.count) : said0(block));
    for (const block of found.gone) tell('text', `${kind}Removed`, writingPlace(before, block), { before: count(block) });
    for (const block of found.come) tell('text', `${kind}Added`, writingPlace(after, block), { after: count(block) });
    for (const [one, other] of found.both) {
      const place = writingPlace(after, other);
      let reworded = false;
      if (displaced(one, other)) { displacedOne = true; tell('text', 'textMoved', place, { after: count(other) }); }
      if (kind === 'lines' && one.kind === 'lines' && other.kind === 'lines' && one.count !== other.count) tell('text', 'linesChanged', place, { before: count(one), after: count(other) });
      for (const step of readTogether(rows(one), rows(other))) {
        if (step.before?.text === step.after?.text) continue;
        reworded = true;
        tell('text', 'tableChanged', place, { ...(step.before?.text ? { before: step.before.text } : {}), ...(step.after?.text ? { after: step.after.text } : {}) });
      }
      // Its look beside its words; what is said cell by cell, only where it has as many of them.
      const size = (block: FreeBlock) => (block.kind === 'table' ? [block.rows.length, block.rows[0]?.length] : []);
      const drawn = (block: FreeBlock) => (!reworded ? without(body(block), 'count')
        : without(body(block), 'rows', 'formats', ...(alike(size(one), size(other)) ? [] : ['align', 'widths', 'heights', 'merges', 'shading', 'cellLooks'])));
      if (!alike(drawn(one), drawn(other))) tell('text', 'look', place, { after: count(other) });
    }
  }
  const quiet = pair(blocks(before, 'text').filter(({ id }) => !told.has(id)), blocks(after, 'text').filter(({ id }) => !told.has(id)), () => false);
  const spaced = () => [...quiet.gone.map((block) => [before, block] as const), ...quiet.come.map((block) => [after, block] as const),
    ...quiet.both.flatMap(([one, other]) => (alike(body(one), body(other)) && !elsewhere(one, other) ? [] : [[after, other] as const]))];
  // Pictures: the same one in its place, elsewhere, then another in that place.
  const old = picturesOf(before, (id) => id), now = picturesOf(after, (id) => oldQuestion.get(id) ?? id);
  const match = (same: (one: Shown, other: Shown) => boolean, matched: (one: Shown, other: Shown) => void) => {
    for (const other of [...now]) {
      const at = old.findIndex((one) => same(one, other));
      if (at >= 0) { matched(old[at], other); old.splice(at, 1); now.splice(now.indexOf(other), 1); }
    }
  };
  const movedTo = (one: Shown, other: Shown) => {
    if (one.anchor && other.anchor && displaced(one.anchor, other.anchor)) { displacedOne = true; tell('images', 'pictureMoved', other.place, { picture: { after: other.src } }); }
  };
  const seen = (one: Shown, other: Shown) => {
    movedTo(one, other);
    if (!alike(one.look, other.look)) tell('images', 'pictureChanged', other.place, { picture: { after: other.src } });
  };
  match((one, other) => one.slot === other.slot && one.src === other.src, seen);
  match((one, other) => one.holder === other.holder && one.src === other.src, seen);
  match((one, other) => one.src === other.src, (_, other) => tell('images', 'pictureMoved', other.place, { picture: { after: other.src } }));
  match((one, other) => one.slot === other.slot, (one, other) => {
    movedTo(one, other);
    tell('images', 'pictureReplaced', other.place, { picture: { before: one.src, after: other.src } });
  });
  for (const one of old) tell('images', 'pictureRemoved', one.place, { picture: { before: one.src } });
  for (const other of now) tell('images', 'pictureAdded', other.place, { picture: { after: other.src } });

  // A block cut in two, or two made one, around what moved is no change of its own: only the blank lines could be.
  const blank = (side: Side) => {
    const line = side === before ? 'before' : 'after';
    const kept = new Map(steps.flatMap((step, at) => (step.before && step.after ? [[`${step[line]!.block.id} ${step[line]!.index}`, at] as const] : [])));
    let last = -1;
    return (side.paper.freeBlocks ?? []).flatMap((block) => (block.kind !== 'text' ? [] : block.paragraphs.flatMap((text, index) => {
      last = kept.get(`${block.id} ${index}`) ?? last;
      const layout = block.layout?.find((item) => item.index === index);
      return text.trim() || layout?.points ? [] : [[last, text, layout && without(layout, 'index')]];
    })));
  };
  if (!displacedOne || !alike(blank(before), blank(after))) {
    for (const [side, block] of spaced()) tell('text', 'look', writingPlace(side, block), { after: plain((block as FreeTextBlock).paragraphs.join(' ')) });
  }

  // The reading text, then the page.
  const reading = [before.paper.text, after.paper.text].map((text) => (text.none ? '' : text.body));
  if (reading[0] !== reading[1]) {
    tell('text', !reading[0] ? 'textAdded' : !reading[1] ? 'textRemoved' : 'textChanged', { kind: 'reading' }, { ...(reading[0] ? { before: reading[0] } : {}), ...(reading[1] ? { after: reading[1] } : {}) });
  }
  const [named0, named1] = [before.paper.text, after.paper.text].map((text) => ({ title: text.none ? '' : text.title, from: text.none ? '' : text.source ?? '' })).map((each) => [each.title, each.from].filter(Boolean).join(' · '));
  if (named0 !== named1) tell('text', !named0 ? 'textAdded' : !named1 ? 'textRemoved' : 'textChanged', { kind: 'reading' }, { field: 'title', ...(named0 ? { before: named0 } : {}), ...(named1 ? { after: named1 } : {}) });
  // Its styled words move with it: their look is told alone only where the words stayed.
  // One that is not on the paper in either has no words told above: any difference is told here.
  const kept = reading[0] !== reading[1] && restyled({ text: reading[0], runs: styledRuns(before.paper.text) }, { text: reading[1], runs: styledRuns(after.paper.text) });
  const styled = ({ paper: { text } }: Side) => without(text, ...(before.paper.text.none && after.paper.text.none ? [] : ['title', 'source', 'body']), ...(reading[0] === reading[1] ? [] : ['none', 'bold', 'italic', 'underline']));
  if (kept || !alike(styled(before), styled(after))) tell('text', 'look', { kind: 'reading' }, { after: reading[1] });
  if (before.paper.language !== after.paper.language) tell('page', 'language', said, { before: before.paper.language, after: after.paper.language });
  const heads = [before.paper.header, after.paper.header].map((header) => header as unknown as Record<string, unknown>);
  const differs = Object.keys({ ...heads[0], ...heads[1] }).filter((key) => !alike(heads[0][key], heads[1][key]));
  if (differs.some((key) => ['scoring', 'showPoints', 'totalPoints', 'finalScale'].includes(key))) {
    const [scale0, scale1] = [before, after].map(({ paper }) => formatPoints(paper.header.finalScale !== paper.header.totalPoints && before.paper.header.totalPoints === after.paper.header.totalPoints ? paper.header.finalScale : paper.header.totalPoints, paper.language));
    tell('marks', 'scoring', said, scale0 === scale1 ? {} : { before: scale0, after: scale1 });
  }
  if (differs.some((key) => ['page', 'textSize', 'spacing', 'numbering', 'numberStyle'].includes(key))) tell('page', 'layout', said);
  const details = differs.filter((key) => ['kind', 'subject', 'component', 'level', 'session', 'duration', 'direction', 'school', 'coefficient', 'officialTitle', 'showLetterhead'].includes(key));
  const named = (head: Record<string, unknown>, title: string) => [title, ...details.flatMap((key) => (key === 'officialTitle' ? [head[key]].flat() : key !== 'kind' && typeof head[key] === 'string' ? [head[key]] : []))].filter(Boolean).join(' · ');
  if (details.length || before.paper.title !== after.paper.title) {
    const [title0, title1] = before.paper.title === after.paper.title ? ['', ''] : [before.paper.title, after.paper.title];
    tell('page', 'header', said, { before: named(heads[0], title0), after: named(heads[1], title1) });
  }
  // The Word file's own header, kept aside: on no page, but what « Restaurer l'en-tête original » would put back.
  const aside = [before.paper, after.paper].map((paper) => (paper.wordHeader ?? []).map(body));
  if (!alike(aside[0], aside[1])) {
    const [aside0, aside1] = [before.paper, after.paper].map((paper) => wordHeaderLines(paper).join('\n'));
    tell('page', 'wordHeader', said, aside0 === aside1 ? {} : { before: aside0, after: aside1 });
  }
  if (!list.length && !(alike(unnamed(before.paper), unnamed(after.paper)) && alike(pointedAt(before), pointedAt(after)))) tell('page', 'other', said);
  return list;
}
