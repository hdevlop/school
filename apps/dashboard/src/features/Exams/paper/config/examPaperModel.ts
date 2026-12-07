import {
  EXAM_PAPER_LIMITS,
  examPaperShowsPoints,
  type ExamPaper,
  type ExamPaperHeader,
  type ExamPaperLanguage,
  type ExamPaperFigure,
  type ExamPaperPair,
  type ExamPaperPart,
  type ExamPaperQuestion,
  type ExamQuestionType,
} from '@sms/contracts';
import { chartValue, parseShapes } from './paperMath';

/**
 * The exam builder's model: pure functions over the paper, so the editor, the
 * preview, the publish check and the tests read the same rules.
 */

/** Short, unique enough within one paper, and within the server's id limit. */
export function newPaperId() {
  const random = Math.random().toString(36).slice(2, 10);
  return `${random}${Date.now().toString(36).slice(-4)}`.slice(0, EXAM_PAPER_LIMITS.id);
}

/** The answer lines a new question of each type prints. */
export const DEFAULT_LINES: Record<ExamQuestionType, number> = {
  mcq: 0,
  true_false: 0,
  short_answer: 2,
  fill_blank: 0,
  reorder: 0,
  writing: 8,
  matching: 0,
  table: 0,
  transform: 0,
  // The working lines under each operation, and the answer lines under a chart.
  operations: 6,
  figure: 0,
  chart: 3,
};

/** The types whose answer is written on lines. */
export const LINED_TYPES: readonly ExamQuestionType[] = ['short_answer', 'writing', 'operations', 'chart'];

/** The types whose rows are pairs: matching, transforms, operations and a chart's bars. */
export const PAIRED_TYPES: readonly ExamQuestionType[] = ['matching', 'transform', 'operations', 'chart'];

const emptyChoices = (count: number) => Array.from({ length: count }, () => ({ id: newPaperId(), text: '' }));
export const emptyPairs = (count: number): ExamPaperPair[] => Array.from({ length: count }, () => ({ id: newPaperId(), left: '', right: '' }));
const emptyTable = () => ({ columns: ['', ''], rows: [['', ''], ['', '']] });
/** Squared paper the width of the page, two lines of squares less than a third of it high. */
export const emptyFigure = (): ExamPaperFigure => ({ grid: true, columns: 32, rows: 10, axis: null, shapes: '' });
const PAIRS_OF: Partial<Record<ExamQuestionType, number>> = { matching: 3, transform: 3, operations: 3, chart: 4 };

export function createQuestion(type: ExamQuestionType, init: Partial<ExamPaperQuestion> = {}): ExamPaperQuestion {
  return {
    id: newPaperId(),
    type,
    prompt: '',
    points: 1,
    choices: type === 'mcq' ? emptyChoices(3) : [],
    correctChoiceId: null,
    answer: null,
    expected: '',
    lines: DEFAULT_LINES[type],
    sentences: type === 'reorder' ? ['', '', ''] : [],
    pairs: emptyPairs(PAIRS_OF[type] ?? 0),
    table: type === 'table' ? emptyTable() : { columns: [], rows: [] },
    example: type === 'transform',
    figure: emptyFigure(),
    ...init,
  };
}

/** A new type keeps everything typed; it only adds what the new type needs and has none of. */
export function changeQuestionType(question: ExamPaperQuestion, type: ExamQuestionType): ExamPaperQuestion {
  if (question.type === type) return question;
  return {
    ...question,
    type,
    choices: type === 'mcq' && question.choices.length === 0 ? emptyChoices(3) : question.choices,
    sentences: type === 'reorder' && question.sentences.length === 0 ? ['', '', ''] : question.sentences,
    lines: LINED_TYPES.includes(type) && question.lines === 0 ? DEFAULT_LINES[type] : question.lines,
    pairs: PAIRED_TYPES.includes(type) && question.pairs.length === 0 ? emptyPairs(PAIRS_OF[type] ?? 3) : question.pairs,
    table: type === 'table' && question.table.columns.length === 0 ? emptyTable() : question.table,
  };
}

export function createPart(title = '', planned = 0, questions: ExamPaperQuestion[] = []): ExamPaperPart {
  return { id: newPaperId(), title, planned, questions };
}

export const DEFAULT_HEADER: ExamPaperHeader = {
  kind: 'provincial',
  subject: '',
  component: '',
  level: '',
  session: '',
  duration: '',
  direction: '',
  school: '',
  totalPoints: 20,
  finalScale: 20,
  showPoints: true,
};

export function emptyPaper(init: { title?: string; language?: ExamPaperLanguage; header?: Partial<ExamPaperHeader> } = {}): ExamPaper {
  return {
    version: 1,
    title: init.title ?? '',
    language: init.language ?? 'fr',
    header: { ...DEFAULT_HEADER, ...init.header },
    text: { none: false, title: '', body: '' },
    parts: [createPart()],
  };
}

/**
 * A paper as saved before matching, tables and transforms existed, with the
 * fields it lacks: the builder and the server then read one shape.
 */
export function normalizePaper(paper: ExamPaper): ExamPaper {
  return {
    ...paper,
    header: { ...DEFAULT_HEADER, ...paper.header },
    parts: paper.parts.map((part) => ({
      ...part,
      questions: part.questions.map((question) => ({
        ...question,
        pairs: question.pairs ?? [],
        table: question.table ?? { columns: [], rows: [] },
        example: question.example ?? false,
        figure: question.figure ?? emptyFigure(),
      })),
    })),
  };
}

/** Whether the paper prints and checks points. */
export const showsPoints = (paper: ExamPaper) => examPaperShowsPoints(paper.header);

/** Whether nothing was written yet: a template may replace it without asking. */
export function isPaperBlank(paper: ExamPaper) {
  return !paper.text.title.trim() && !paper.text.body.trim()
    && paper.parts.every((part) => !part.title.trim() && part.questions.length === 0);
}

// ---------------------------------------------------------------------------
// Points, numbers and words
// ---------------------------------------------------------------------------

/** Rounded to the half point, so 0.1 + 0.2 never shows as 0.30000000000000004. */
export const roundHalf = (value: number) => Math.round(value * 2) / 2;
const sum = (values: number[]) => roundHalf(values.reduce((total, value) => total + (Number.isFinite(value) ? value : 0), 0));

export const partPoints = (part: ExamPaperPart) => sum(part.questions.map((question) => question.points));
export const paperPoints = (paper: ExamPaper) => sum(paper.parts.map(partPoints));
export const questionCount = (paper: ExamPaper) => paper.parts.reduce((total, part) => total + part.questions.length, 0);

/**
 * The paper's points brought to another total, on half points: a template
 * written out of 40 for an exam marked out of 20 or 10. The total's half
 * points are shared out by each question's weight, so the questions add up to
 * it exactly. Every question keeps a half point at least: with more questions
 * than half points the total is passed, and the checker says so. A part whose
 * planned points matched its questions keeps matching them.
 */
export function scalePaperPoints(paper: ExamPaper, to: number): ExamPaper {
  const from = paperPoints(paper);
  if (!(from > 0) || !(to > 0) || from === to) return paper;
  const weighted = paper.parts.flatMap((part) => part.questions).filter((question) => question.points > 0);
  const units = Math.round(to * 2);
  const shares = weighted.map((question) => {
    const ideal = (question.points / from) * units;
    return { id: question.id, ideal, units: Math.max(1, Math.floor(ideal)) };
  });
  let left = units - shares.reduce((total, share) => total + share.units, 0);
  // Largest remainders take what is left; the most over their share give back first.
  const byRemainder = [...shares].sort((a, b) => (b.ideal - b.units) - (a.ideal - a.units));
  for (let index = 0; left > 0; index = (index + 1) % byRemainder.length, left--) byRemainder[index].units++;
  while (left < 0 && byRemainder.some((share) => share.units > 1)) {
    for (let index = byRemainder.length - 1; left < 0 && index >= 0; index--) {
      if (byRemainder[index].units > 1) { byRemainder[index].units--; left++; }
    }
  }
  const points = new Map(shares.map((share) => [share.id, share.units / 2]));
  return {
    ...paper,
    parts: paper.parts.map((part) => {
      const questions = part.questions.map((question) => ({ ...question, points: points.get(question.id) ?? question.points }));
      const scaled = { ...part, questions };
      const planned = part.planned > 0
        ? (part.planned === partPoints(part) ? partPoints(scaled) : roundHalf(part.planned * (to / from)))
        : part.planned;
      return { ...scaled, planned };
    }),
  };
}

/** Every question's number, 1, 2, 3… across the whole paper. */
export function questionNumbers(paper: ExamPaper) {
  const numbers = new Map<string, number>();
  let next = 1;
  for (const part of paper.parts) for (const question of part.questions) numbers.set(question.id, next++);
  return numbers;
}

/** "1,5" on a French paper, "1.5" on an Arabic one. */
export function formatPoints(value: number, language: ExamPaperLanguage) {
  const text = String(roundHalf(value));
  return language === 'fr' ? text.replace('.', ',') : text;
}

/** 90 → "1h30", 60 → "1h", 45 → "45 min". */
/** An exam's duration as the paper prints it; shared with the server. */
export { durationLabel } from '@sms/contracts';

export const wordCount = (text: string) => text.trim().split(/\s+/u).filter(Boolean).length;

/** The length a French reading text is advised to have. */
export const ADVISED_WORDS = { min: 100, max: 120 } as const;

/** Where a pupil writes a missing word: three underscores or more, or four dots or more. */
const BLANK = /_{3,}|\.{4,}|…{2,}/u;
const BLANKS = /_{3,}|\.{4,}|…{2,}/gu;
export const hasBlank = (text: string) => BLANK.test(text);
/** The text around each blank: n blanks give n + 1 pieces. */
export const splitBlanks = (text: string) => text.split(BLANKS);

// ---------------------------------------------------------------------------
// Reorder: a shuffle that stays the same on every render and every print
// ---------------------------------------------------------------------------

function seedOf(text: string) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function random(seed: number) {
  let state = seed || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The order the sentences print in: `order[k]` is the sentence printed k-th.
 * Seeded by the question, so it never moves while the teacher types; never
 * the correct order when there are two sentences or more.
 */
export function shuffledOrder(questionId: string, count: number): number[] {
  const order = Array.from({ length: count }, (_, index) => index);
  if (count < 2) return order;
  const next = random(seedOf(`${questionId}:${count}`));
  for (let index = count - 1; index > 0; index--) {
    const swap = Math.floor(next() * (index + 1));
    [order[index], order[swap]] = [order[swap], order[index]];
  }
  if (order.every((value, index) => value === index)) order.push(order.shift()!);
  return order;
}

/** The letters printed before the shuffled sentences: a, b, c… or أ، ب، ج… */
export const ORDER_LETTERS: Record<ExamPaperLanguage, readonly string[]> = {
  fr: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'],
  ar: ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي', 'ك', 'ل'],
};

/** The answer key: the printed letters, read in the correct order. */
export function orderKey(order: number[], language: ExamPaperLanguage) {
  const letters = ORDER_LETTERS[language];
  return order.map((_, sentence) => letters[order.indexOf(sentence)] ?? '?');
}

// ---------------------------------------------------------------------------
// Warnings
// ---------------------------------------------------------------------------

export type QuestionIssue = 'prompt' | 'points' | 'choices' | 'correct' | 'blank' | 'sentences' | 'pairs' | 'table' | 'operations' | 'bars' | 'shapes';

/** What a question still lacks; none when it is complete. Points count only on a paper that shows them. */
export function questionIssues(question: ExamPaperQuestion, options: { points?: boolean } = {}): QuestionIssue[] {
  const issues: QuestionIssue[] = [];
  if (!question.prompt.trim()) issues.push('prompt');
  if ((options.points ?? true) && !(question.points > 0)) issues.push('points');
  if (question.type === 'mcq') {
    if (question.choices.filter((choice) => choice.text.trim()).length < 2) issues.push('choices');
    const correct = question.choices.find((choice) => choice.id === question.correctChoiceId);
    if (!correct || !correct.text.trim()) issues.push('correct');
  }
  if (question.type === 'fill_blank' && question.prompt.trim() && !hasBlank(question.prompt)) issues.push('blank');
  if (question.type === 'reorder' && question.sentences.filter((sentence) => sentence.trim()).length < 2) issues.push('sentences');
  if (question.type === 'matching' && question.pairs.filter((pair) => pair.left.trim() && pair.right.trim()).length < 2) issues.push('pairs');
  // A transform needs two rows to do, besides its example.
  if (question.type === 'transform' && question.pairs.slice(question.example ? 1 : 0).filter((pair) => pair.left.trim()).length < 2) issues.push('pairs');
  if (question.type === 'table' && (!question.table.columns.some((column) => column.trim()) || question.table.rows.length === 0)) issues.push('table');
  if (question.type === 'operations' && !question.pairs.some((pair) => pair.left.trim())) issues.push('operations');
  if (question.type === 'chart' && question.pairs.filter((pair) => pair.left.trim() && chartValue(pair.right) !== null).length < 2) issues.push('bars');
  if (question.type === 'figure' && parseShapes(question.figure.shapes).errors.length) issues.push('shapes');
  return issues;
}

export type PaperIssue =
  | { kind: 'text' }
  | { kind: 'empty' }
  | { kind: 'total'; points: number; expected: number }
  | { kind: 'part'; partId: string; title: string; index: number; points: number; planned: number }
  | { kind: 'question'; partId: string; questionId: string; number: number; issues: QuestionIssue[] };

/** Everything the builder warns about, in the order of the paper. */
export function paperIssues(paper: ExamPaper): PaperIssue[] {
  const issues: PaperIssue[] = [];
  if (!paper.text.none && !paper.text.body.trim()) issues.push({ kind: 'text' });
  const count = questionCount(paper);
  if (!count) issues.push({ kind: 'empty' });
  // A class test that prints no points has none to add up.
  const pointed = showsPoints(paper);
  const points = paperPoints(paper);
  if (pointed && count && points !== roundHalf(paper.header.totalPoints)) issues.push({ kind: 'total', points, expected: paper.header.totalPoints });
  const numbers = questionNumbers(paper);
  paper.parts.forEach((part, index) => {
    const planned = roundHalf(part.planned);
    const actual = partPoints(part);
    if (pointed && planned > 0 && actual !== planned) issues.push({ kind: 'part', partId: part.id, title: part.title, index, points: actual, planned });
    for (const question of part.questions) {
      const missing = questionIssues(question, { points: pointed });
      if (missing.length) issues.push({ kind: 'question', partId: part.id, questionId: question.id, number: numbers.get(question.id) ?? 0, issues: missing });
    }
  });
  return issues;
}

export type EditorTab = 'infos' | 'text' | 'questions';

/** The tab each warning sends the teacher to. */
export const issueTab = (issue: PaperIssue): EditorTab => (issue.kind === 'text' ? 'text' : 'questions');

export function tabIssueCounts(issues: PaperIssue[]): Record<EditorTab, number> {
  const counts: Record<EditorTab, number> = { infos: 0, text: 0, questions: 0 };
  for (const issue of issues) counts[issueTab(issue)]++;
  return counts;
}

// ---------------------------------------------------------------------------
// Changes: each returns a new paper and leaves the given one as it was
// ---------------------------------------------------------------------------

export type QuestionPlace = { part: ExamPaperPart; partIndex: number; question: ExamPaperQuestion; index: number };

export function findQuestion(paper: ExamPaper, questionId: string): QuestionPlace | null {
  for (let partIndex = 0; partIndex < paper.parts.length; partIndex++) {
    const part = paper.parts[partIndex];
    const index = part.questions.findIndex((question) => question.id === questionId);
    if (index >= 0) return { part, partIndex, question: part.questions[index], index };
  }
  return null;
}

const withParts = (paper: ExamPaper, parts: ExamPaperPart[]): ExamPaper => ({ ...paper, parts });
const mapPart = (paper: ExamPaper, partId: string, change: (part: ExamPaperPart) => ExamPaperPart) =>
  withParts(paper, paper.parts.map((part) => (part.id === partId ? change(part) : part)));

/**
 * A total shared evenly among questions on half points, adding up to it
 * exactly: 10 among 3 is 3, 3.5, 3.5. The half points left over go to the last
 * questions, one each. Null when there are no questions or fewer half points
 * than questions (a question would get nothing).
 */
export function spreadPoints(total: number, count: number): number[] | null {
  const units = Math.round(total * 2);
  if (count <= 0 || units < count) return null;
  const base = Math.floor(units / count);
  const extra = units - base * count;
  return Array.from({ length: count }, (_, index) => (base + (index >= count - extra ? 1 : 0)) / 2);
}

/** The part's planned points shared among its questions (`spreadPoints`), or null when they cannot be. */
export function spreadPartPoints(paper: ExamPaper, partId: string): ExamPaper | null {
  const part = paper.parts.find((item) => item.id === partId);
  if (!part || !(part.planned > 0)) return null;
  const points = spreadPoints(part.planned, part.questions.length);
  if (!points) return null;
  return mapPart(paper, partId, (current) => ({
    ...current,
    questions: current.questions.map((question, index) => ({ ...question, points: points[index] })),
  }));
}

/** A new question's points: the last value the teacher set in the part, else its last question's, else 1. */
export function nextQuestionPoints(part: ExamPaperPart | undefined, lastSet?: number): number {
  if (lastSet !== undefined && lastSet > 0) return lastSet;
  const last = part?.questions[part.questions.length - 1];
  return last && last.points > 0 ? last.points : 1;
}

/** The types only a mathematics paper uses: operations to set out, a figure, a bar chart. */
export const MATH_QUESTION_TYPES: readonly ExamQuestionType[] = ['operations', 'figure', 'chart'];

/** Whether the paper's subject is mathematics, whose papers use every type. */
export const isMathSubject = (subject: string) => /math|calcul|رياضيات|الحساب/iu.test(subject);

export function updatePart(paper: ExamPaper, partId: string, patch: Partial<Omit<ExamPaperPart, 'id' | 'questions'>>) {
  return mapPart(paper, partId, (part) => ({ ...part, ...patch }));
}

export function addPart(paper: ExamPaper, part: ExamPaperPart = createPart()) {
  return withParts(paper, [...paper.parts, part]);
}

export function removePart(paper: ExamPaper, partId: string) {
  return withParts(paper, paper.parts.filter((part) => part.id !== partId));
}

export function movePart(paper: ExamPaper, partId: string, toIndex: number) {
  const parts = [...paper.parts];
  const from = parts.findIndex((part) => part.id === partId);
  if (from < 0) return paper;
  const [moved] = parts.splice(from, 1);
  parts.splice(Math.max(0, Math.min(toIndex, parts.length)), 0, moved);
  return withParts(paper, parts);
}

/** Adds a question at the end of a part, or right after `afterId`. */
export function addQuestion(paper: ExamPaper, partId: string, question: ExamPaperQuestion, afterId?: string) {
  return mapPart(paper, partId, (part) => {
    const after = afterId ? part.questions.findIndex((item) => item.id === afterId) : -1;
    const questions = [...part.questions];
    questions.splice(after >= 0 ? after + 1 : questions.length, 0, question);
    return { ...part, questions };
  });
}

export function addQuestions(paper: ExamPaper, partId: string, added: ExamPaperQuestion[]) {
  return mapPart(paper, partId, (part) => ({ ...part, questions: [...part.questions, ...added] }));
}

export function updateQuestion(paper: ExamPaper, questionId: string, change: Partial<ExamPaperQuestion> | ((question: ExamPaperQuestion) => ExamPaperQuestion)) {
  const place = findQuestion(paper, questionId);
  if (!place) return paper;
  return mapPart(paper, place.part.id, (part) => ({
    ...part,
    questions: part.questions.map((question) => (question.id === questionId
      ? (typeof change === 'function' ? change(question) : { ...question, ...change })
      : question)),
  }));
}

export function removeQuestion(paper: ExamPaper, questionId: string) {
  const place = findQuestion(paper, questionId);
  if (!place) return paper;
  return mapPart(paper, place.part.id, (part) => ({ ...part, questions: part.questions.filter((question) => question.id !== questionId) }));
}

/** A copy right after the question, with new ids for itself and its answers. */
export function duplicateQuestion(paper: ExamPaper, questionId: string): { paper: ExamPaper; id: string | null } {
  const place = findQuestion(paper, questionId);
  if (!place) return { paper, id: null };
  const choiceIds = new Map(place.question.choices.map((choice) => [choice.id, newPaperId()]));
  const copy: ExamPaperQuestion = {
    ...place.question,
    id: newPaperId(),
    choices: place.question.choices.map((choice) => ({ ...choice, id: choiceIds.get(choice.id)! })),
    correctChoiceId: place.question.correctChoiceId ? choiceIds.get(place.question.correctChoiceId) ?? null : null,
    sentences: [...place.question.sentences],
    pairs: place.question.pairs.map((pair) => ({ ...pair, id: newPaperId() })),
    table: { columns: [...place.question.table.columns], rows: place.question.table.rows.map((row) => [...row]) },
    figure: { ...place.question.figure },
  };
  return { paper: addQuestion(paper, place.part.id, copy, questionId), id: copy.id };
}

/** Moves a question to a place in a part (that part's index, counted without the question). */
export function moveQuestion(paper: ExamPaper, questionId: string, toPartId: string, toIndex: number) {
  const place = findQuestion(paper, questionId);
  if (!place || !paper.parts.some((part) => part.id === toPartId)) return paper;
  const without = removeQuestion(paper, questionId);
  return mapPart(without, toPartId, (part) => {
    const questions = [...part.questions];
    questions.splice(Math.max(0, Math.min(toIndex, questions.length)), 0, place.question);
    return { ...part, questions };
  });
}

/**
 * One step up or down (Alt + ↑ / ↓). Past a part's first or last question it
 * goes to the end of the part before or the start of the part after.
 */
export function moveQuestionBy(paper: ExamPaper, questionId: string, delta: -1 | 1) {
  const place = findQuestion(paper, questionId);
  if (!place) return paper;
  const target = place.index + delta;
  if (target >= 0 && target < place.part.questions.length) return moveQuestion(paper, questionId, place.part.id, target);
  const neighbour = paper.parts[place.partIndex + delta];
  if (!neighbour) return paper;
  return moveQuestion(paper, questionId, neighbour.id, delta < 0 ? neighbour.questions.length : 0);
}
