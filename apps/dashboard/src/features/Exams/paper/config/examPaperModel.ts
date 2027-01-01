import { paperCorrection, type CorrectionPlace } from './correctionSheet';
import {
  roundPoints,
  freeTextFits,
  EXAM_PAPER_LIMITS,
  EXAM_PAPER_REVIEW_VALUES,
  EXAM_PAPER_TEXT_STYLES,
  correctChoicesOf, examPaperShowsPoints, writingPoints,
  questionItemPictures,
  type ExamPaper,
  type ExamPaperChoice,
  type ExamPaperHeader,
  type ExamPaperLanguage,
  type ExamPaperFigure,
  type ExamPaperPair,
  type ExamPaperPart,
  type ExamPaperQuestion,
  type ExamBankExercise,
  type ExamPaperReview,
  type ExamPaperState,
  type ExamPaperSubLabels,
  type ExamQuestionType, type FreeBlock,
} from '@sms/contracts';
import { exerciseNumber, namedNumber, numberAfter, writtenMarks } from './exerciseNames';
import { hasMarkedParagraph, hasWriting, leaveWriting, splitWriting, writingRequestFits, type FreeSelection } from './paperFreeText';
import { freeValue } from './writingFormat';
import { bareScaleOf, fieldsOf, isExamScale, namesMark, scaleOf } from './headerLines';
import { cellId } from './tableWriting';
import { hasWrongResult } from './paperCalc';
import { chartValue, figureShapes } from './paperMath';
import { rebaseBold } from './paperBold';
import { copiedLooks, withLooksMoved } from './questionLooks';
import { scoreBoxTotals, withScoreBoxes } from './scoreBox';
import { paperImageCount, paperItemPictureCount, withoutItemPictures } from './paperImage';
import { withPictureKept } from './pictureLine';
import { belowQuestion, pastBelow, writingOf } from './questionBelow';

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
  mark: 0,
  classify: 0,
  // A picture's numbered points have their own lines; more are for questions about it.
  label: 0,
  // The working lines under each operation, and the answer lines under a chart.
  operations: 6,
  figure: 0,
  chart: 3,
  // A problem's box, Opérations beside Réponse, in lines.
  problem: 5,
};

/** The types whose answer is written on lines. */
export const LINED_TYPES: readonly ExamQuestionType[] = ['short_answer', 'writing', 'operations', 'chart', 'problem'];

/** The types whose rows are pairs: matching, transforms, operations, a chart's bars and a problem's questions. */
export const PAIRED_TYPES: readonly ExamQuestionType[] = ['matching', 'transform', 'operations', 'chart', 'problem'];

const emptyChoices = (count: number) => Array.from({ length: count }, () => ({ id: newPaperId(), text: '' }));
export const emptyPairs = (count: number): ExamPaperPair[] => Array.from({ length: count }, () => ({ id: newPaperId(), left: '', right: '' }));
/** A new table: three columns, three rows under its headers; its toolbar's grid sets another size. */
const emptyTable = () => ({ columns: ['', '', ''], rows: [['', '', ''], ['', '', ''], ['', '', '']] });
/** A new « classify » question: two columns to name, and three rows of the grid to type its words in. */
const emptyColumns = () => ({ columns: ['', ''], rows: [['', ''], ['', ''], ['', '']] });
/** What a new question of each type starts with in its table. */
const tableOf = (type: ExamQuestionType) => (type === 'table' ? emptyTable() : type === 'classify' ? emptyColumns() : { columns: [], rows: [] });
/** Squared paper the width of the page, two lines of squares less than a third of it high. */
export const emptyFigure = (): ExamPaperFigure => ({ grid: true, columns: 32, rows: 10, axis: null, shapes: '' });
/** A problem starts with one question: its statement may ask it alone. */
const PAIRS_OF: Partial<Record<ExamQuestionType, number>> = { matching: 3, transform: 3, operations: 3, chart: 4, problem: 1 };

export function createQuestion(type: ExamQuestionType, init: Partial<ExamPaperQuestion> = {}): ExamPaperQuestion {
  return {
    id: newPaperId(),
    type,
    prompt: '',
    points: 1,
    // Two answers to start: a true/false choice or a pair of words is common, and a third is one click away.
    choices: type === 'mcq' ? emptyChoices(2) : [],
    correctChoiceId: null,
    answer: null,
    expected: '',
    lines: DEFAULT_LINES[type],
    sentences: type === 'reorder' ? ['', '', ''] : [],
    // A problem starts as a question and its answer box; more of each are added in the order they print.
    pairs: type === 'problem' ? [...emptyPairs(1), problemBox()] : emptyPairs(PAIRS_OF[type] ?? 0),
    table: tableOf(type),
    // A worked example is the teacher's choice: most transforms are set without one.
    example: false,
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
    choices: type === 'mcq' && question.choices.length === 0 ? emptyChoices(2) : question.choices,
    sentences: type === 'reorder' && question.sentences.length === 0 ? ['', '', ''] : question.sentences,
    lines: LINED_TYPES.includes(type) && question.lines === 0 ? DEFAULT_LINES[type] : question.lines,
    // A problem's boxes are its own: another type keeps its rows without them.
    pairs: PAIRED_TYPES.includes(type) && question.pairs.length === 0
      ? (type === 'problem' ? [...emptyPairs(1), problemBox()] : emptyPairs(PAIRS_OF[type] ?? 3))
      : type === 'problem' ? question.pairs : question.pairs.filter((pair) => !pair.box),
    table: (type === 'table' || type === 'classify') && question.table.columns.length === 0 ? tableOf(type) : question.table,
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
    parts: paper.parts.map((part) => ({ ...part, questions: part.questions.map(normalizeQuestion) })),
  };
}

/** A question as saved before matching, tables and transforms existed (on a paper or in the bank), with the fields it lacks. */
function normalizeQuestion(question: ExamPaperQuestion): ExamPaperQuestion {
  return withTableKeyInCells({
    ...question,
    pairs: question.pairs ?? [],
    table: question.table ?? { columns: [], rows: [] },
    example: question.example ?? false,
    figure: question.figure ?? emptyFigure(),
    ...(question.review !== undefined ? { review: reviewReason(question.review) } : {}),
  });
}

/** A reason to check, or "unclear" for a note the first AI import wrote in its own words. */
const reviewReason = (review: string): ExamPaperReview =>
  (EXAM_PAPER_REVIEW_VALUES as readonly string[]).includes(review) ? review as ExamPaperReview : 'unclear';

/**
 * A table whose answer key was written apart, before answers went in their
 * cells, with each answer moved to its cell. What finds no row stays in the
 * key, which the answer key prints under the table.
 */
function withTableKeyInCells(question: ExamPaperQuestion): ExamPaperQuestion {
  if (question.type !== 'table' || !question.expected.trim()) return question;
  const spread = spreadTableKey(question.table, question.expected);
  return spread ? { ...question, table: spread.table, expected: spread.rest } : question;
}

/** Whether the paper prints and checks points. */
export const showsPoints = (paper: ExamPaper) => examPaperShowsPoints(paper.header);

/**
 * Whether the teacher put nothing on it yet: a template may replace it without
 * asking, and it opens cleared. Points given before any words are theirs too,
 * a paragraph's or a part's.
 */
export function isPaperBlank(paper: ExamPaper) {
  return !hasWriting(paper) && !hasMarkedParagraph(paper)
    && !paper.text.body.trim() && (paper.text.none || !paper.text.title.trim())
    && paper.parts.every((part) => !part.title.trim() && !part.planned && part.questions.length === 0);
}

/** The exam's total marks for the whole paper again: said of its parts, it goes with them. */
export function withoutScoring(paper: ExamPaper): ExamPaper {
  if (!paper.header.scoring) return paper;
  const { scoring: _scoring, ...header } = paper.header;
  return { ...paper, header, parts: paper.parts.map(({ scoreGroup: _group, ...part }) => part) };
}

/**
 * A paper with nothing on it: no reading text, no part, its header kept. The
 * builder starts from it (a new paper, one saved before anything was written
 * in it, the blank template); what the teacher then adds shows at once. The
 * words of a reading text go with it: one added later starts empty.
 */
export function clearedPaper(paper: ExamPaper): ExamPaper {
  // The header of the Word file that was there goes with it.
  const { wordHeader: _header, ...rest } = withoutScoring(paper);
  return { ...rest, ...(paper.freeBlocks && { freeBlocks: [] }), text: { none: true, title: '', body: '' }, parts: [] };
}

/** A paper as the builder opens it: one with nothing written in it yet starts cleared, as a new one does. */
export const openedPaper = (paper: ExamPaper) => (isPaperBlank(paper) ? clearedPaper(paper) : paper);

// ---------------------------------------------------------------------------
// Points, numbers and words
// ---------------------------------------------------------------------------

const sum = (values: number[]) => roundPoints(values.reduce((total, value) => total + (Number.isFinite(value) ? value : 0), 0));

/** A part's guided questions' points; `partTotal` adds the instructions in its free writing. */
export const partPoints = (part: ExamPaperPart) => sum(part.questions.map((question) => question.points));
/** A part's marks: its questions' and its free-writing instructions', each counted once. */
export const partTotal = (paper: ExamPaper, part: ExamPaperPart) => roundPoints(partPoints(part) + writingPoints(paper.freeBlocks, part.id));
/** The paper's marks: every question's and every free-writing instruction's, each counted once. */
export const paperPoints = (paper: ExamPaper) => roundPoints(sum(paper.parts.map(partPoints)) + writingPoints(paper.freeBlocks));
/** The part whose writing a block is: the opening writing goes with the first. */
const blocksOf = (paper: ExamPaper, part: ExamPaperPart) => (paper.freeBlocks ?? []).filter((block) => block.partId === part.id || (block.partId === null && part === paper.parts[0]));
/** A part's marks as they print: `partTotal`, and those printed on its exercises left as written, on a paper with questions of the editor's. */
export const partScore = (paper: ExamPaper, part: ExamPaperPart) => roundPoints(partTotal(paper, part) + (questionCount(paper) ? writtenMarks(blocksOf(paper, part)) : 0));
/**
 * The parts that make one score together, where each has its own: a part, or
 * the exercises that are parts and follow one another. « Exercice 1 » to
 * « Exercice 5 » are one, and « تمرين 1 » after them begins another. A part
 * that keeps its score (`scoreGroup`, see `withScoreGroups`) is in it whatever
 * its heading says; one put on the paper since goes where its heading does.
 */
export function scoreSections(paper: ExamPaper): ExamPaperPart[][] {
  const runs: ExamPaperPart[][] = [];
  let last: number | null = null;
  for (const part of paper.parts) {
    const number = exerciseNumber(part.title);
    if (number !== null && last !== null && number > last) runs.at(-1)!.push(part);
    else runs.push([part]);
    last = number;
  }
  if (!paper.parts.some((part) => part.scoreGroup !== undefined)) return runs;
  const groups = new Map<number, ExamPaperPart[]>();
  const separate: ExamPaperPart[][] = [];
  let before: ExamPaperPart | undefined;
  let beforeGroup: number | undefined;
  for (const run of runs) {
    // Exercise 6 begins no series: it goes on from the one before it, whose heading may name no number now.
    const goesOn = before && exerciseNumber(before.title) === null && (exerciseNumber(run[0].title) ?? 1) > 1 ? beforeGroup : undefined;
    let group = goesOn ?? run.find((part) => part.scoreGroup !== undefined)?.scoreGroup;
    const own: ExamPaperPart[] = [];
    for (const part of run) {
      group = part.scoreGroup ?? group;
      if (group === undefined) own.push(part);
      else groups.set(group, [...(groups.get(group) ?? []), part]);
    }
    if (own.length) separate.push(own);
    before = run.at(-1);
    beforeGroup = group;
  }
  return [...[...groups.keys()].sort((a, b) => a - b).map((key) => groups.get(key)!), ...separate];
}

/**
 * The paper with the scores its parts had `before` a change of its headings or
 * of their order: only the marks change a score. They are kept (`scoreGroup`)
 * when the headings no longer tell them, and not before, so that a paper edited
 * otherwise stays as every build reads it. A part without marks has no score
 * to keep: a new exercise, its title still being typed, goes where that says.
 */
export function withScoreGroups(paper: ExamPaper, before: ExamPaper): ExamPaper {
  if (paper.header.scoring !== 'part' || before.header.scoring !== 'part') return paper;
  if (paper.parts.length === before.parts.length && paper.parts.every((part, index) => {
    const was = before.parts[index];
    return part.id === was.id && part.title === was.title && part.scoreGroup === was.scoreGroup;
  })) return paper;
  const were = scoreSections(before);
  const left = new Set(paper.parts.map((part) => part.id));
  const kept = were.map((section) => section.filter((part) => left.has(part.id) && (part.scoreGroup !== undefined || partScore(before, part) > 0)).map((part) => part.id));
  const held = new Set(kept.flat());
  const now = scoreSections(paper).map((section) => section.map((part) => part.id).filter((id) => held.has(id)).sort().join());
  const same = kept.filter((ids) => ids.length).map((ids) => [...ids].sort().join());
  // The first score is the one the exam's total is for: nothing new comes before it.
  if (!same.length || (now[0] && now.filter(Boolean).join('|') === same.join('|'))) return paper;
  return keepScores(paper, were, held);
}

/** The parts of `held` in the scores they are in, whatever their headings say from now on. */
function keepScores(paper: ExamPaper, sections: readonly ExamPaperPart[][], held: ReadonlySet<string>): ExamPaper {
  let next = Math.max(-1, ...sections.flat().map((part) => part.scoreGroup ?? -1)) + 1;
  const groups = new Map(sections.flatMap((section) => {
    const ids = section.filter((part) => held.has(part.id)).map((part) => part.id);
    if (!ids.length) return [];
    const group = section.find((part) => part.scoreGroup !== undefined)?.scoreGroup ?? next++;
    return ids.map((id) => [id, group] as const);
  }));
  return { ...paper, parts: paper.parts.map((part) => (groups.has(part.id) ? { ...part, scoreGroup: groups.get(part.id) } : part)) };
}

const sectionScore = (paper: ExamPaper, section: readonly ExamPaperPart[]) => sum(section.map((part) => partScore(paper, part)));
/** What each score of the paper comes to, in order. */
export const scoresOf = (paper: ExamPaper) => scoreSections(paper).map((section) => sectionScore(paper, section));
/** Whether the exam's total marks are the first part's alone, or its first exercises'. */
export const scoresParts = (paper: ExamPaper) => paper.header.scoring === 'part' && scoreSections(paper).length > 1;
/** What the exam's total marks are compared with: the first part's score when each part has its own, else the paper's. */
export function scoredPoints(paper: ExamPaper) {
  if (scoresParts(paper)) return roundPoints(sectionScore(paper, scoreSections(paper)[0]) + writingPoints(paper.freeBlocks, null));
  return roundPoints(paperPoints(paper) + sum(paper.parts.map((part) => partScore(paper, part) - partTotal(paper, part))));
}
/**
 * Each part's score, when a paper of parts numbered on their own does not add
 * up to the exam's total: only the teacher knows whether they are one score or
 * several. Null when there is nothing to choose.
 */
export function separateScores(paper: ExamPaper): number[] | null {
  if (!showsPoints(paper)) return null;
  const sections = scoreSections(paper);
  // Exercises that begin again at 1 say it by themselves.
  if (sections.length < 2 || (paper.header.numbering !== 'part' && !sections.some((section) => section.length > 1))) return null;
  const scores = scoresOf(paper);
  return scores.every((score) => score > 0) && sum(scores) !== roundPoints(paper.header.totalPoints) ? scores : null;
}
/** A part's own score and what it is out of: `scale` null where nothing says it. `exercises`: that of several parts, from this one on. */
export type SectionScore = { part: ExamPaperPart; index: number; score: number; scale: number | null; exercises?: true };
/**
 * Where each part has its own score, those of every part: « 20 / 20 » in
 * French, « 10 / 10 » in Arabic. The first is out of the exam's total marks;
 * another, out of the points planned for it, else of what the box for the
 * pupil's mark written over it says. Null on a paper with one score.
 */
export function sectionScores(paper: ExamPaper): SectionScore[] | null {
  if (!scoresParts(paper)) return null;
  return scoreSections(paper).map((section, at) => {
    const [part] = section;
    const index = paper.parts.indexOf(part);
    const several = section.length > 1;
    const planned = several ? 0 : part.planned;
    // One written after a part's last question is over the next.
    const over = at && !(planned > 0) ? (paper.freeBlocks ?? []).filter((block) => (block.partId === part.id && block.beforeQuestionId !== null)
      || (block.partId === paper.parts[index - 1]?.id && block.beforeQuestionId === null)) : [];
    const written = scoreBoxTotals(over)[0];
    return {
      part, index, score: at ? sectionScore(paper, section) : scoredPoints(paper),
      scale: at ? (planned > 0 ? roundPoints(planned) : written ?? null) : roundPoints(paper.header.totalPoints), ...(several ? { exercises: true as const } : {}),
    };
  });
}
export const questionCount = (paper: ExamPaper) => paper.parts.reduce((total, part) => total + part.questions.length, 0);

/**
 * The paper's points brought to another total: a template
 * written out of 40 for an exam marked out of 20 or 10. The total is
 * shared out by each question's weight, on half points or, where they do not
 * do (`unitsIn`), on quarters, so the questions add up to it exactly. Every
 * question keeps a quarter at least: with more questions than quarters the
 * total is passed, and the checker says so. A part whose
 * planned points matched its questions keeps matching them. Points the
 * teacher gave free-writing instructions stay as they are: the questions
 * share what the total leaves. All of it or none: where a question or a part
 * would pass the most it may carry, every point stays as written
 * (`scalingLimit`). Where each part has its own score, the total is the
 * first's, and the others stay. A score written over a part (« Note : … / 10 »)
 * follows its part's (`withScoresWritten`).
 */
export function scalePaperPoints(paper: ExamPaper, total: number): ExamPaper {
  const scaled = scaledPaper(paper, total);
  return limitPassed(scaled) ? paper : scaled;
}

/** What would pass the most points it may carry, and keeps a paper from being brought to another total. */
export type PointsLimit = 'question' | 'part';

/** What keeps the paper's points from being brought to `total`; null when nothing does. */
export const scalingLimit = (paper: ExamPaper, total: number): PointsLimit | null => limitPassed(scaledPaper(paper, total));

/** The server refuses a paper past either: a question's points, or the points planned for a part. */
function limitPassed(paper: ExamPaper): PointsLimit | null {
  if (paper.parts.some((part) => part.questions.some((question) => question.points > EXAM_PAPER_LIMITS.points || (question.planned ?? 0) > EXAM_PAPER_LIMITS.points))) return 'question';
  return paper.parts.some((part) => part.planned > EXAM_PAPER_LIMITS.totalPoints) ? 'part' : null;
}

/** The paper with its points in proportion, whatever they come to. */
function scaledPaper(paper: ExamPaper, total: number): ExamPaper {
  const [first] = scoreSections(paper);
  const scored = scoresParts(paper) ? { ...paper, parts: first, freeBlocks: (paper.freeBlocks ?? []).filter((block) => block.partId === null || first.some(({ id }) => id === block.partId)) } : paper;
  const points = scaledPoints(scored, total);
  if (!points) return paper;
  const before = scoredPoints(paper);
  const next: ExamPaper = {
    ...paper,
    parts: paper.parts.map((part) => {
      if (!scored.parts.includes(part)) return part;
      const priced = { ...part, questions: part.questions.map((question) => ({ ...question, points: points.get(question.id) ?? question.points })) };
      // An exercise's own target follows its questions, as the part's does.
      const scaled = { ...priced, questions: priced.questions.map((question, at) => {
        const target = groupTarget(part, at);
        return target === null ? question : { ...question, planned: target === groupPoints(part, at) ? groupPoints(priced, at) : roundPoints(target * (total / before)) };
      }) };
      const planned = part.planned > 0
        ? (part.planned === partScore(paper, part) ? roundPoints(partScore(paper, part) + partPoints(scaled) - partPoints(part)) : roundPoints(part.planned * (total / before)))
        : part.planned;
      return { ...scaled, planned };
    }),
  };
  return withScoresWritten(paper, next);
}

/**
 * The boxes for the pupil's mark written on the paper (« النقطة : …… / 10 »
 * over an Arabic part) out of what their part is worth now. One that stands
 * after a part's last question may be the next part's. The first part's says
 * the whole paper's total when that is what it is out of, and so does one
 * written before every part.
 */
function withScoresWritten(before: ExamPaper, after: ExamPaper): ExamPaper {
  // A box over exercises that are parts is out of what they are worth together.
  const sections = before.parts.map((part) => scoreSections(before).findIndex((section) => section.includes(part)));
  const [were, are] = [scoresOf(before), scoresOf(after)];
  const scores = were.length === are.length ? sections.map((section) => ({ was: were[section], now: are[section] }))
    : before.parts.map((part, index) => ({ was: partScore(before, part), now: partScore(after, after.parts[index]) }));
  if (scores.every(({ was, now }) => was === now)) return after;
  const [whole, total] = [scoredPoints(before), scoredPoints(after)];
  const freeBlocks = after.freeBlocks?.map((block) => {
    const at = Math.max(0, before.parts.findIndex((part) => part.id === block.partId));
    const near = block.partId !== null && block.beforeQuestionId === null ? [at + 1, at] : [at];
    return withScoreBoxes(block, (value) => {
      const own = near.find((index) => scores[index]?.was === value);
      if (own === undefined) return block.partId === null && value === whole ? total : value;
      return sections[own] === 0 && value === total ? value : scores[own].now;
    });
  });
  return freeBlocks ? { ...after, freeBlocks } : after;
}

/** The next whole step above a value, or below it: 0,25 goes up to 0,5 by halves, never past it. */
export function nextStep(value: number, step: number, up: boolean) {
  const steps = value / step;
  const next = up ? Math.floor(steps + 1e-6) + 1 : Math.ceil(steps - 1e-6) - 1;
  return Math.round(next * step * 1e6) / 1e6;
}

/**
 * How a total is cut to be shared: 2 a point, or 4. The one that gives every
 * share exactly (3 between 4 is 0.75 each), else half points, as marks mostly
 * go, while there is one for each; else quarters.
 */
function unitsIn(total: number, shares: readonly number[]) {
  const whole = (value: number) => Math.abs(value - Math.round(value)) < 1e-9;
  return [2, 4].find((units) => shares.every((share) => whole(share * units))) ?? (whole(total * 2) && total * 2 >= shares.length ? 2 : 4);
}

/** Each question's points once the paper's are brought to `total`; null when there is nothing to bring. */
function scaledPoints(paper: ExamPaper, total: number): Map<string, number> | null {
  const from = sum(paper.parts.map(partPoints));
  const fixed = roundPoints(scoredPoints(paper) - from);
  const to = roundPoints(total - fixed);
  if (!(from > 0) || !(to > 0) || from === to) return null;
  const weighted = paper.parts.flatMap((part) => part.questions).filter((question) => question.points > 0);
  const cut = unitsIn(to, weighted.map((question) => (question.points / from) * to));
  const units = Math.round(to * cut);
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
  return new Map(shares.map((share) => [share.id, share.units / cut]));
}

/**
 * Every question's number: 1, 2, 3… across the whole paper, or from 1 again
 * in each part when the header asks for it (I-1, II-1, as official papers).
 * An exercise a table frames whole among them (« Exercice 2 : … ») keeps its
 * own, and so does a question that names its exercise.
 */
export function questionNumbers(paper: ExamPaper) {
  const numbers = new Map<string, number>();
  const restart = paper.header.numbering === 'part';
  const before = (partId: string | null, beforeQuestionId: string | null) => (paper.freeBlocks ?? []).filter((block) => block.partId === partId && block.beforeQuestionId === beforeQuestionId);
  let next = numberAfter(before(null, null), 1);
  let head = 0;
  paper.parts.forEach((part, at) => {
    if (restart && at > 0) next = 1;
    part.questions.forEach((question, index) => {
      // A sub-question takes its head's number: a), b) print under it.
      if (!isSubQuestion(part, index)) { head = Math.max(numberAfter(before(part.id, question.id), next), namedNumber(question.prompt) ?? 0); next = head + 1; }
      numbers.set(question.id, head);
    });
    next = numberAfter(before(part.id, null), next);
  });
  return numbers;
}

// ---------------------------------------------------------------------------
// Sub-questions: « 3) Observe l'image. a) … b) … »
// ---------------------------------------------------------------------------

/** Whether the question at `index` of its part is a sub-question: marked so, and not the part's first. */
export const isSubQuestion = (part: ExamPaperPart, index: number) => index > 0 && part.questions[index]?.sub === true;

/** Where the group of the question at `index` starts: its head's index (its own when it is no sub-question). */
export function groupStart(part: ExamPaperPart, index: number) {
  let at = index;
  while (isSubQuestion(part, at)) at -= 1;
  return at;
}

/** Where the group of the question at `index` ends: its last sub-question's index (its own when it has none). */
export function groupEnd(part: ExamPaperPart, index: number) {
  let at = groupStart(part, index);
  while (isSubQuestion(part, at + 1)) at += 1;
  return at;
}

/** The sub-questions under the question at `index`: none when it has none, or is itself one. */
export function subQuestionsOf(part: ExamPaperPart, index: number) {
  if (isSubQuestion(part, index)) return [];
  return part.questions.slice(index + 1, groupEnd(part, index) + 1);
}

/** Whether the question at `index` is a head whose title was erased, or never written: it prints its number, and its sub-questions right under it. */
export const isUntitledHead = (part: ExamPaperPart, index: number) => !part.questions[index]?.prompt.trim() && subQuestionsOf(part, index).length > 0;

/**
 * The language of the question at `index` of its part. One that says nothing
 * of it (an erased title, « 345 + 27 ») is in its group's, then in its part's:
 * « التمرين 6 » stays Arabic on a French paper.
 */
export const languageInPart = (part: ExamPaperPart, index: number, partLang: ExamPaperLanguage) =>
  questionLanguage(part.questions[index], groupLanguage(part, index, partLang));

/** The language of a head and its sub-questions together, as most of their words are. */
function groupLanguage(part: ExamPaperPart, index: number, partLang: ExamPaperLanguage) {
  return textLanguage(part.questions.slice(groupStart(part, index), groupEnd(part, index) + 1).map(({ prompt }) => prompt).join(' '), partLang);
}

/** Every sub-question's label, from the first for each head: a b c… or أ ب ج… in its exercise's language, or what its teacher chose (`subLabels`). */
export function questionLetters(paper: ExamPaper) {
  const letters = new Map<string, string>();
  for (const part of paper.parts) {
    const partLang = partLanguage(part, paper.language);
    let alphabet: readonly string[] = [];
    let count = 0;
    part.questions.forEach((question, index) => {
      if (!isSubQuestion(part, index)) { count = 0; alphabet = question.subLabels ? SUB_LABELS[question.subLabels] : ORDER_LETTERS[languageInPart(part, index, partLang)]; return; }
      letters.set(question.id, alphabet[count] ?? String(count + 1));
      count += 1;
    });
  }
  return letters;
}

/** The side a sub-question's label reads from: « a) » keeps its bracket on its right in an Arabic exercise too; a number goes with its line. */
export const labelDirection = (label: string) => (/\p{Script=Arabic}/u.test(label) ? 'rtl' : /\p{L}/u.test(label) ? 'ltr' : undefined);

/** Each question as the editor names it: « 2 », or « 2b » for a sub-question, « 2.1 » where these are numbered. */
export function questionNames(paper: ExamPaper) {
  const numbers = questionNumbers(paper);
  const letters = questionLetters(paper);
  return new Map([...numbers].map(([id, number]) => {
    const label = letters.get(id) ?? '';
    return [id, `${number}${/^\d/u.test(label) ? '.' : ''}${label}`];
  }));
}

/** A head's points with its sub-questions', printed beside its number; a question's own otherwise. */
export function groupPoints(part: ExamPaperPart, index: number) {
  const question = part.questions[index];
  if (!question) return 0;
  return roundPoints(subQuestionsOf(part, index).reduce((total, sub) => total + sub.points, question.points));
}

/** Whether a question's marks are still to give: 0, unless it is worth nothing on purpose. */
/** A question's mark as it is given: null leaves it still to give, 0 says it is worth nothing on purpose. */
export const markOf = (value: number | null): Pick<ExamPaperQuestion, 'points' | 'ungraded'> => ({ points: value ?? 0, ungraded: value === 0 ? true : undefined });
export const pointsMissing = (question: Pick<ExamPaperQuestion, 'points' | 'ungraded'>) => !(question.points > 0) && !question.ungraded;

/** What an exercise's sub-questions should add up to, when its head says so (`planned`), as a part's does; null where nothing is said. */
export function groupTarget(part: ExamPaperPart, index: number): number | null {
  const planned = part.questions[index]?.planned ?? 0;
  return planned > 0 && !isSubQuestion(part, index) && subQuestionsOf(part, index).length ? roundPoints(planned) : null;
}

/** The marks printed beside a question's number: a head's target, else what its questions add up to; its own otherwise. Null where none prints: still to give. */
export function shownPoints(part: ExamPaperPart, index: number): number | null {
  const question = part.questions[index];
  if (!question) return null;
  if (isSubQuestion(part, index) || !subQuestionsOf(part, index).length) return pointsMissing(question) ? null : question.points;
  return groupTarget(part, index) ?? (groupPoints(part, index) || null);
}

/** "1,5" on a French paper, "1.5" on an Arabic one. */
export function formatPoints(value: number, language: ExamPaperLanguage) {
  const text = String(roundPoints(value));
  return language === 'fr' ? text.replace('.', ',') : text;
}

/** 90 → "1h30", 60 → "1h", 45 → "45 min". */
/** An exam's duration as the paper prints it; shared with the server. */
export { durationLabel } from '@sms/contracts';

export const wordCount = (text: string) => text.trim().split(/\s+/u).filter(Boolean).length;

/** The length a French reading text is advised to have. */
export const ADVISED_WORDS = { min: 100, max: 120 } as const;

/**
 * Where a pupil writes a missing word: three underscores or more, or four dots
 * or more; or a small box, □, for a missing punctuation mark or sign.
 */
const BLANK = /_{3,}|\.{4,}|…{2,}|□/u;
const BLANKS = /_{3,}|\.{4,}|…{2,}|□/gu;
/** A blank the paper prints as a small box: one punctuation mark or sign to write, « ؟ », « ! », « > ». */
export const BOX_BLANK = '□';
/** Whether a blank's answer is written in a box: one or two punctuation marks or signs, typed with no space around them. */
export const isBoxAnswer = (inner: string) => inner === inner.trim() && /^[\p{P}\p{S}]{1,2}$/u.test(inner);
/** A text's blanks as typed, in their order: ____, ...., □. */
export const blankMarks = (text: string) => text.match(BLANKS) ?? [];
export const hasBlank = (text: string) => BLANK.test(text);
/** The text around each blank: n blanks give n + 1 pieces. */
export const splitBlanks = (text: string) => text.split(BLANKS);

/** An Arabic letter, and the vowel marks after it, at the end or the start of a piece of text. */
const ENDS_ARABIC = /[ؠ-يٮ-ۓۺ-ۼݐ-ݿ][ً-ٰٟ]*$/u;
const STARTS_ARABIC = /^[ؠ-يٮ-ۓۺ-ۼݐ-ݿ]/u;
const JOINER = '‍';

/**
 * The text beside a blank inside an Arabic word, its letters kept in the
 * shapes they take in the word: « اقتن____ى » prints اقتنـ …… ـى, not اقتن …… ى.
 * A zero-width joiner on each side of the blank does it, and prints nothing.
 */
export function joinedToBlanks(text: string, blankBefore: boolean, blankAfter: boolean) {
  let joined = text;
  if (blankAfter && ENDS_ARABIC.test(joined)) joined += JOINER;
  if (blankBefore && STARTS_ARABIC.test(joined)) joined = JOINER + joined;
  return joined;
}
/** How much room each blank of a text leaves, in characters: its length as typed. */
export const blankRooms = (text: string) => (text.match(BLANKS) ?? []).map((blank) => blank.length);
/** How many blanks a text leaves to fill. */
export const countBlanks = (text: string) => text.match(BLANKS)?.length ?? 0;
/** What a blank is typed as by the « insert a blank » button. */
export const BLANK_MARK = '____';

/**
 * The room a blank typed between braces leaves, in characters: a plain
 * blank's, whatever its answer, so its length gives nothing away; longer only
 * when the teacher widens it with spaces, « {saute      } ».
 */
export const blankRoom = (inner: string) =>
  inner !== inner.trim() ? Math.max(inner.length, BLANK_MARK.length) : BLANK_MARK.length;

/** What separates the answers of an older key written on one line: a comma or a semicolon, Latin or Arabic. */
const KEY_SEPARATOR = /\s*[,،;؛]\s*/u;

/**
 * A fill-in question's answer key, one answer per blank, in their order: the
 * key keeps one answer per line, as many lines as blanks. An older key written
 * on one line, « saute, ى, جديدا », is split at its commas.
 */
export function blankAnswers(question: Pick<ExamPaperQuestion, 'prompt' | 'expected'>): string[] {
  const count = countBlanks(question.prompt);
  let lines = question.expected.split('\n');
  if (count > 1 && lines.length === 1) lines = lines[0].split(KEY_SEPARATOR);
  return Array.from({ length: count }, (_, index) => lines[index] ?? '');
}

/** A blank as the builder writes it, its answer between braces: {mot}, or {} for none yet; or a blank typed bare. */
const MARKED_BLANKS = /\{([^{}\n]*)\}|_{3,}|\.{4,}|…{2,}|□/gu;
/** What the builder types for a blank with no answer yet. */
export const EMPTY_MARK = '{}';

/**
 * A fill-in question's prompt as the builder shows it: each blank with its
 * answer between braces where it stands, « Le chat {saute} sur le mur ». A
 * blank longer than its answer and than a plain one keeps its extra room as
 * spaces: « {saute      } ».
 */
export function markBlanks(question: Pick<ExamPaperQuestion, 'prompt' | 'expected'>): string {
  const answers = blankAnswers(question);
  let index = 0;
  return question.prompt.replace(BLANKS, (blank) => {
    const answer = answers[index++] ?? '';
    return `{${blank.length > Math.max(answer.length, BLANK_MARK.length) ? answer.padEnd(blank.length) : answer}}`;
  });
}

/**
 * The prompt and key back from the builder's text: each {answer} becomes a
 * blank on the paper (see blankRoom: as long as a plain one unless widened
 * with spaces; a small box for a punctuation mark, see isBoxAnswer) and a
 * line of the key. A blank typed bare (___, ...., □) stays as typed, with no
 * answer.
 */
export function unmarkBlanks(text: string): Pick<ExamPaperQuestion, 'prompt' | 'expected'> {
  const answers: string[] = [];
  const prompt = text.replace(MARKED_BLANKS, (blank: string, answer: string | undefined) => {
    answers.push(answer?.trim() ?? '');
    if (answer === undefined) return blank;
    return isBoxAnswer(answer) ? BOX_BLANK : '_'.repeat(blankRoom(answer));
  });
  return { prompt, expected: answers.some(Boolean) ? answers.join('\n') : '' };
}

type Span = { start: number; end: number };
const spansOf = (text: string, pattern: RegExp): Span[] =>
  [...text.matchAll(pattern)].map((match) => ({ start: match.index, end: match.index + match[0].length }));

/**
 * A fill-in prompt's offsets as stored (its blanks, ____) and as the builder
 * shows it (each blank's answer between braces): the words between blanks
 * are the same in both, and a blank maps to the whole blank, its start to the
 * other's start and its end to the other's end. Null while the two do not
 * hold the same blanks (two blanks typed side by side read as one stored).
 */
export function blankOffsets(stored: string, shown: string) {
  const from = spansOf(stored, BLANKS);
  const to = spansOf(shown, MARKED_BLANKS);
  if (from.length !== to.length) return null;
  const map = (a: Span[], b: Span[]) => (at: number, edge: 'start' | 'end') => {
    let shift = 0;
    for (let index = 0; index < a.length; index++) {
      if (at <= a[index].start) return at + shift;
      if (at < a[index].end) return edge === 'start' ? b[index].start : b[index].end;
      shift = b[index].end - a[index].end;
    }
    return at + shift;
  };
  return { toShown: map(from, to), toStored: map(to, from) };
}

// ---------------------------------------------------------------------------
// « Mark » questions: words to underline or circle
// ---------------------------------------------------------------------------

/** A word to mark, between braces where it stands: « Le chat {mange} la souris ». */
const MARK = /\{([^{}\n]*)\}/u;
const MARKS = /\{([^{}\n]*)\}/gu;
/** The words a « mark » question asks for, as typed between braces, in order. */
export const markedWords = (prompt: string) => [...prompt.matchAll(MARKS)].map((match) => match[1]).filter((word) => word.trim());
/** A line of a « mark » question in pieces: its text, then each marked word and the text after it, so the odd pieces are marked. */
export const markPieces = (line: string) => line.split(MARK);
/** A question's instruction for another program: without the braces that say which words are the ones to mark. */
export const questionWords = ({ type, prompt }: Pick<ExamPaperQuestion, 'type' | 'prompt'>) => (type === 'mark' ? markPieces(prompt).join('') : prompt);

const wordSegments = new Intl.Segmenter(undefined, { granularity: 'word' });

/**
 * The prompt with the selection marked, or unmarked when it is marked
 * already: the selected words between braces, or the word the caret is in.
 * Returns what is then selected, the word inside its braces; null when the
 * caret is in no word.
 */
export function toggleMarkAt(value: string, start: number, end: number): { value: string; start: number; end: number } | null {
  for (const match of value.matchAll(MARKS)) {
    const open = match.index, close = match.index + match[0].length;
    if (open <= start && end <= close) {
      const word = match[1];
      return { value: `${value.slice(0, open)}${word}${value.slice(close)}`, start: open, end: open + word.length };
    }
  }
  let from = Math.min(start, end), to = Math.max(start, end);
  if (from === to) {
    const word = [...wordSegments.segment(value)].find((piece) => piece.isWordLike && piece.index <= from && from <= piece.index + piece.segment.length);
    if (!word) return null;
    from = word.index;
    to = word.index + word.segment.length;
  }
  while (from < to && /\s/u.test(value[from])) from += 1;
  while (to > from && /\s/u.test(value[to - 1])) to -= 1;
  const word = value.slice(from, to);
  if (!word || /[{}\n]/u.test(word)) return null;
  return { value: `${value.slice(0, from)}{${word}}${value.slice(to)}`, start: from + 1, end: to + 1 };
}

// ---------------------------------------------------------------------------
// « Classify » questions: words sorted into columns
// ---------------------------------------------------------------------------

export type ClassifyColumn = { title: string; words: string[] };

/**
 * A « classify » question's columns, read from its table: each column's name
 * is its heading, and its words go down it, one to a cell.
 */
export function classifyColumns(table: ExamPaperQuestion['table']): ClassifyColumn[] {
  return table.columns.map((title, column) => ({
    title,
    words: table.rows.map((row) => (row[column] ?? '').trim()).filter(Boolean),
  }));
}

/** The table that holds the columns: as many rows as the longest column has words. */
export function classifyTable(columns: readonly ClassifyColumn[]): ExamPaperQuestion['table'] {
  const height = Math.min(EXAM_PAPER_LIMITS.tableRows, Math.max(0, ...columns.map((column) => column.words.length)));
  return {
    columns: columns.map((column) => column.title),
    rows: Array.from({ length: height }, (_, row) => columns.map((column) => column.words[row] ?? '')),
  };
}

/** Every word to sort, in one bank above the columns, mixed the same way at every print. */
export const classifyBank = (question: Pick<ExamPaperQuestion, 'id' | 'table' | 'order'>): string[] => classifyBankCells(question).map(({ word }) => word);

/** The same, each word with the cell it is kept in: typed in the bank, it changes there. */
export function classifyBankCells({ id, table, order }: Pick<ExamPaperQuestion, 'id' | 'table' | 'order'>): { word: string; row: number; column: number }[] {
  const words = table.columns.flatMap((_, column) => table.rows.flatMap((cells, row) => {
    const word = (cells[column] ?? '').trim();
    return word ? [{ word, row, column }] : [];
  }));
  return printOrder({ order }, `${id}:bank`, words.length).map((index) => words[index]);
}

/** A blank in a table cell, its answer between braces: « {المدير} », or a part of a word, « ال{مدير} ». */
const CELL_BLANKS = /\{([^{}\n]*)\}/u;

/**
 * A table cell in pieces: its text, then each blank's answer and the text
 * after it, so the odd pieces are answers.
 */
export const cellPieces = (cell: string) => cell.split(CELL_BLANKS);

/** Whether a whole table cell is to be filled: empty, or nothing but a blank with its answer. */
export const isBlankCell = (cell: string) => {
  const pieces = cellPieces(cell.trim());
  return pieces.length === 1 ? !pieces[0] : pieces.length === 3 && !pieces[0] && !pieces[2];
};

/** The answer a whole cell holds when the pupil fills it in, « {المدير} » → « المدير »; null for a printed cell. */
export const cellAnswer = (cell: string) => /^\s*\{([^{}\n]*)\}\s*$/u.exec(cell)?.[1] ?? null;

/** A cell made one the pupil fills in, what it held kept as its answer; dots typed to show a gap are no answer. */
export const toAnswerCell = (cell: string) => {
  const text = (cellAnswer(cell) ?? cell).replace(/[{}\n]/g, '').trim();
  return `{${/^[.…_\s]*$/u.test(text) ? '' : text}}`;
};

/** A cell printed as it is, its answer, if it had one, kept as its text. */
export const toTextCell = (cell: string) => cellAnswer(cell) ?? cell;

/** A cell left for the pupil: an answer cell, or empty, or dots typed to show the gap. */
const isOpenCell = (cell: string) => cellAnswer(cell) !== null || /^[.…_\s]*$/u.test(cell);

/** A word without its vowel marks and tatweel, in lower case, for « المُدِيرُ » to find « مدير ». */
const bareWord = (text: string) => text.replace(/[ـً-ٰٟ]/gu, '').toLowerCase().trim();

/**
 * A table's answer key, written apart before answers went in their cells,
 * put in its cells: one group per row, separated by commas or lines, its
 * answers by slashes, « المُدِيرُ / لِلمُدير ، الصُّورَةُ / لِلصُّورَةِ ». A
 * group goes to the row whose printed words it contains, else to the row in
 * its place when the key has as many groups as the table has rows; its
 * answers fill the row's open cells in order. `rest` is the key's groups no
 * row took. Null when no group finds a row.
 */
export function spreadTableKey(table: ExamPaperQuestion['table'], expected: string): { table: ExamPaperQuestion['table']; rest: string } | null {
  const groups = expected.split(/\s*[,،;؛\n]\s*/u).map((group) => group.split(/\s*\/\s*/u).map((answer) => answer.trim()).filter(Boolean)).filter((group) => group.length > 0);
  const byPlace = groups.length === table.rows.length;
  const used = new Set<number>();
  let placed = false;
  const rows = table.rows.map((row, rowIndex) => {
    const printed = row.filter((cell) => !isOpenCell(cell)).map(bareWord).filter(Boolean);
    let match = printed.length > 0
      ? groups.findIndex((group, index) => !used.has(index) && printed.some((word) => group.some((answer) => bareWord(answer).includes(word))))
      : -1;
    if (match < 0 && byPlace && !used.has(rowIndex)) match = rowIndex;
    if (match < 0) return row;
    used.add(match);
    const answers = [...groups[match]];
    return table.columns.map((_, cell) => {
      const value = row[cell] ?? '';
      if (!isOpenCell(value) || answers.length === 0) return value;
      placed = true;
      return `{${answers.shift()}}`;
    });
  });
  if (!placed) return null;
  const rest = groups.filter((_, index) => !used.has(index)).map((group) => group.join(' / ')).join('\n');
  return { table: { ...table, rows }, rest };
}

/** A table's blanks, the whole-cell and in-word ones, and how many have an answer. */
export function tableBlanks(table: ExamPaperQuestion['table']) {
  const answers = table.rows.flatMap((row) => row.flatMap((cell) => cellPieces(cell).filter((_, index) => index % 2 === 1)));
  return { count: answers.length, filled: answers.filter((answer) => answer.trim()).length };
}

/** The key with blank `index` answered `answer`. */
export function withBlankAnswer(question: Pick<ExamPaperQuestion, 'prompt' | 'expected'>, index: number, answer: string): string {
  const answers = blankAnswers(question);
  answers[index] = answer.replace(/\n/g, ' ');
  return answers.some(Boolean) ? answers.join('\n') : '';
}

/**
 * A question's instruction, its first line, which the paper prints in bold,
 * and the text under it: a sentence to complete, a passage, a calculation.
 */
export const promptHead = (prompt: string) => prompt.split('\n')[0];
export const promptBody = (prompt: string) => {
  const end = prompt.indexOf('\n');
  return end < 0 ? '' : prompt.slice(end + 1);
};
export const joinPrompt = (head: string, body: string) => (body ? `${head}\n${body}` : head);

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

/**
 * The order a question's items print in: the order an imported paper printed
 * them in (`question.order`) while it still holds one place per item, else
 * mixed by `shuffledOrder` under `seed`.
 */
export function printOrder(question: Pick<ExamPaperQuestion, 'order'>, seed: string, count: number): number[] {
  const order = question.order;
  if (order && order.length === count && new Set(order).size === count && order.every((at) => Number.isInteger(at) && at >= 0 && at < count)) return order;
  return shuffledOrder(seed, count);
}


/** The letters printed before the shuffled sentences: a, b, c… or أ، ب، ج… */
export const ORDER_LETTERS: Record<ExamPaperLanguage, readonly string[]> = {
  fr: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'],
  ar: ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي', 'ك', 'ل'],
};

/** The labels a teacher chooses for an exercise's sub-questions. */
const SUB_LABELS: Record<ExamPaperSubLabels, readonly string[]> = {
  latin: ORDER_LETTERS.fr, arabic: ORDER_LETTERS.ar, digits: ORDER_LETTERS.fr.map((_, index) => String(index + 1)),
};

/** The answer key: the printed letters, read in the correct order. */
export function orderKey(order: number[], language: ExamPaperLanguage) {
  const letters = ORDER_LETTERS[language];
  return order.map((_, sentence) => letters[order.indexOf(sentence)] ?? '?');
}

// ---------------------------------------------------------------------------
// Problems and pictures
// ---------------------------------------------------------------------------

/** An answer box among a problem's questions (Opérations beside Réponse). */
export const problemBox = (): ExamPaperPair => ({ id: newPaperId(), left: '', right: '', box: true });

/** Whether a problem is set as its teacher built it, questions and boxes in their order, rather than a box under each question. */
export const problemFlows = (question: Pick<ExamPaperQuestion, 'pairs'>) => question.pairs.some((pair) => pair.box);

/**
 * A problem's rows as the paper prints them. Built of questions and boxes
 * (problemFlows): all of them, in their order, a question still to type
 * included. Saved before boxes were rows: its questions, each above its own
 * box, the rows with something written, or one box with no question of its
 * own when the statement asks it.
 */
export function problemRows(question: Pick<ExamPaperQuestion, 'id' | 'pairs'>): ExamPaperPair[] {
  if (problemFlows(question)) return question.pairs;
  const rows = question.pairs.filter((pair) => pair.left.trim() || pair.right.trim());
  return rows.length ? rows : [{ id: `${question.id}:only`, left: '', right: '' }];
}

/** Whether a choice prints: its words, its picture, or both. */
export const choiceShown = (choice: ExamPaperChoice) => Boolean(choice.text.trim() || choice.picture);

/** Whether one side of a matching row prints: its words, its picture, or both. */
export const matchSide = (pair: ExamPaperPair, side: 'left' | 'right') =>
  Boolean(pair[side].trim() || pair[side === 'left' ? 'leftPicture' : 'rightPicture']);

/** Whether a matching row prints at all. */
export const matchRowShown = (pair: ExamPaperPair) => matchSide(pair, 'left') || matchSide(pair, 'right');

/** Whether a transform row or a true/false statement prints: its words, or its picture alone. */
export const rowShown = (pair: ExamPaperPair) => matchSide(pair, 'left');

/** Whether a problem's questions are numbered a), b)…: when it has more than one written (its boxes are not questions). */
export const problemLettered = (rows: readonly ExamPaperPair[]) => rows.filter((row) => !row.box && row.left.trim()).length > 1;

/** A picture's width when it is added, in per cent of the writing width. */
export const DEFAULT_IMAGE_WIDTH = 70;

/** A place on a picture, in per cent, kept to one decimal and inside it. */
export const labelPlace = (value: number) => Math.round(Math.min(100, Math.max(0, value)) * 10) / 10;

/** A numbered point added at a place on the picture, after the others. */
export function addLabel(question: ExamPaperQuestion, x: number, y: number): { question: ExamPaperQuestion; id: string } | null {
  const labels = question.labels ?? [];
  if (labels.length >= EXAM_PAPER_LIMITS.labels) return null;
  const id = newPaperId();
  return { question: { ...question, labels: [...labels, { id, x: labelPlace(x), y: labelPlace(y), text: '' }] }, id };
}

// ---------------------------------------------------------------------------
// Warnings
// ---------------------------------------------------------------------------

export type QuestionIssue = 'prompt' | 'points' | 'choices' | 'correct' | 'blank' | 'sentences' | 'pairs' | 'table' | 'operations' | 'bars' | 'shapes' | 'marks' | 'classify' | 'image' | 'labels' | 'result' | 'review';

/** « Je coche les bonnes réponses », « أختار الأجوبة الصحيحة »: a question that asks for several answers. */
const ASKS_SEVERAL = /(?:les|toutes les|des)\s+(?:bonnes\s+(?:r[ée]ponses|propositions|cases)|(?:r[ée]ponses|propositions|affirmations|phrases)\s+(?:correctes|justes|exactes|vraies))|plusieurs\s+(?:bonnes\s+)?r[ée]ponses|(?:correct|right)\s+answers|all\s+that\s+apply|respuestas\s+correctas|(?:الأجوبة|الاجوبة|الإجابات|الاجابات|العبارات|الجمل)\s+(?:الصحيحة|المناسبة)/iu;
export const asksSeveral = (prompt: string) => ASKS_SEVERAL.test(prompt);

/** Whether the right answer is said, each one said being an answer printed. */
function hasCorrectChoice(question: ExamPaperQuestion) {
  const right = correctChoicesOf(question);
  return right.length > 0 && right.every((id) => question.choices.some((choice) => choice.id === id && choiceShown(choice)));
}

/**
 * The answers marked right as a question keeps them: one, or several. One alone
 * where the words ask for several is not the whole answer: none is kept, and
 * the question is flagged until its teacher ticks them.
 */
export function correctChoicesAmong(choices: readonly { id: string; correct?: boolean }[], prompt: string): Pick<ExamPaperQuestion, 'correctChoiceId' | 'correctChoiceIds'> {
  const right = choices.filter((choice) => choice.correct).map(({ id }) => id);
  if (right.length === 1 && asksSeveral(prompt)) return { correctChoiceId: null, correctChoiceIds: [] };
  return right.length > 1 ? { correctChoiceId: null, correctChoiceIds: right } : { correctChoiceId: right[0] ?? null };
}

/** What a question still lacks; none when it is complete. Points count only on a paper that shows them, and a title over sub-questions may be left out (`prompt`). */
export function questionIssues(question: ExamPaperQuestion, options: { points?: boolean; prompt?: boolean } = {}): QuestionIssue[] {
  const issues: QuestionIssue[] = [];
  if ((options.prompt ?? true) && !question.prompt.trim()) issues.push('prompt');
  if ((options.points ?? true) && pointsMissing(question)) issues.push('points');
  if (question.type === 'mcq') {
    if (question.choices.filter(choiceShown).length < 2) issues.push('choices');
    if (!hasCorrectChoice(question)) issues.push('correct');
  }
  if (question.type === 'fill_blank' && question.prompt.trim() && !hasBlank(question.prompt)) issues.push('blank');
  if (question.type === 'reorder' && question.sentences.filter((sentence) => sentence.trim()).length < 2) issues.push('sentences');
  if (question.type === 'matching' && question.pairs.filter((pair) => matchSide(pair, 'left') && matchSide(pair, 'right')).length < 2) issues.push('pairs');
  // A transform needs two rows to do, besides its example.
  if (question.type === 'transform' && question.pairs.slice(question.example ? 1 : 0).filter(rowShown).length < 2) issues.push('pairs');
  // Headers may stay empty (the paper then prints none): a table needs only something written in it.
  if (question.type === 'table' && (question.table.rows.length === 0 || ![...question.table.columns, ...question.table.rows.flat()].some((cell) => cell.trim()))) issues.push('table');
  if (question.type === 'operations' && !question.pairs.some((pair) => pair.left.trim())) issues.push('operations');
  if (question.type === 'chart' && question.pairs.filter((pair) => pair.left.trim() && chartValue(pair.right) !== null).length < 2) issues.push('bars');
  if (question.type === 'figure') {
    const { errors, keyErrors } = figureShapes(question.figure);
    if (errors.length || keyErrors.length) issues.push('shapes');
  }
  if (question.type === 'mark' && question.prompt.trim() && !markedWords(question.prompt).length) issues.push('marks');
  if (question.type === 'classify') {
    const columns = classifyColumns(question.table);
    if (columns.filter((column) => column.title.trim()).length < 2 || columns.reduce((total, column) => total + column.words.length, 0) < 2) issues.push('classify');
  }
  if (question.type === 'label') {
    if (!question.image) issues.push('image');
    // A point without its name leaves the answer key a line short.
    else if (question.labels?.some((label) => !label.text.trim())) issues.push('labels');
  }
  // Read by the AI import and not yet marked checked.
  if (hasWrongResult(question)) issues.push('result');
  if (question.review !== undefined) issues.push('review');
  return issues;
}

/**
 * How much of the question the answer key answers: all of it, a part (two of
 * three operations, some blanks), or nothing. The expected answer typed in its
 * form answers it all, as does the one its type holds (the right choice,
 * a table's {answers}, the results of its operations...). Matching,
 * ordering, sorting, marking and labelling questions always do: the paper
 * is printed from their answer.
 */
export type KeyState = 'complete' | 'partial' | 'missing';

/** How much of a question's answer key is written: `answered` of its `rows` (operations, statements, blanks). */
export type KeyCount = { state: KeyState; answered: number; rows: number };

const byRows = (answered: number, rows: number): KeyCount => ({
  state: rows > 0 && answered >= rows ? 'complete' : answered > 0 ? 'partial' : 'missing',
  answered,
  rows,
});
const whole = (answered: boolean): KeyCount => byRows(answered ? 1 : 0, 1);

export function questionKey(question: ExamPaperQuestion): KeyCount {
  // A fill-in question's expected answer is its blanks' answers, one a line: each blank counts.
  if (question.type === 'fill_blank') {
    const blanks = countBlanks(question.prompt);
    return blanks > 0 ? byRows(blankAnswers(question).filter((answer) => answer.trim()).length, blanks) : whole(Boolean(question.expected.trim()));
  }
  // A solution or an expected answer typed for the whole question answers all of it.
  if (question.expected.trim()) return whole(true);
  const rowsOf = (rows: ExamPaperQuestion['pairs'], answered: (pair: ExamPaperPair) => boolean) => {
    const shown = rows.filter(rowShown);
    return byRows(shown.filter(answered).length, shown.length);
  };
  switch (question.type) {
    case 'mcq': return whole(hasCorrectChoice(question));
    case 'true_false': return question.pairs.length === 0
      ? whole(question.answer !== null)
      : rowsOf(question.pairs, (pair) => pair.right === 'true' || pair.right === 'false');
    case 'matching': case 'reorder': case 'classify': case 'mark': case 'label': return whole(true);
    case 'chart': return whole(question.chart === 'draw');
    case 'table': {
      const { count, filled } = tableBlanks(question.table);
      return byRows(filled, count);
    }
    case 'operations': case 'problem': return rowsOf(question.pairs, (pair) => Boolean(pair.right.trim()));
    case 'transform': return rowsOf(question.pairs.slice(question.example ? 1 : 0), (pair) => Boolean(pair.right.trim()));
    case 'figure': return whole(Boolean(question.figure.mirror) || figureShapes(question.figure).keyShapes.length > 0);
    default: return whole(false);
  }
}

export const questionKeyState = (question: ExamPaperQuestion): KeyState => questionKey(question).state;

/**
 * The exam a paper is for, as the builder's header names it: its subject (in
 * Arabic on an Arabic screen, where it has an Arabic name), its title where it
 * says more than the subject (« Lexique » of « Français »), and its class and
 * sections: « Français · Lexique · CE2 - A ».
 */
export function paperExamLabel(exam: Pick<ExamPaperState['exam'], 'title' | 'subject'>, targets: string, language: string) {
  const subject = (language === 'ar' && exam.subject?.nameAr?.trim()) || exam.subject?.name.trim() || '';
  const title = exam.title.trim();
  const same = (name: string | null | undefined) => Boolean(name) && name!.trim().toLocaleLowerCase() === title.toLocaleLowerCase();
  const titleSaysMore = title && !same(exam.subject?.name) && !same(exam.subject?.nameAr);
  return [subject, titleSaysMore ? title : '', targets.trim()].filter(Boolean).join(' · ');
}

/** How many of the paper's questions the answer key answers whole (`keyed`), and in part, of all of them. */
export function paperKeyCount(paper: Pick<ExamPaper, 'parts'>): { keyed: number; partial: number; total: number } {
  const states = paper.parts.flatMap((part) => part.questions.map(questionKeyState));
  return {
    keyed: states.filter((state) => state === 'complete').length,
    partial: states.filter((state) => state === 'partial').length,
    total: states.length,
  };
}

export type PaperIssue =
  /** The paper is a correction, by its heading: its answers would be printed for the pupils. */
  | ({ kind: 'correction'; text: string } & CorrectionPlace)
  | { kind: 'text' }
  | { kind: 'empty' }
  | { kind: 'total'; points: number; expected: number }
  | { kind: 'part'; partId: string; title: string; index: number; points: number; planned: number }
  /** An exercise whose sub-questions do not add up to what it should carry. */
  | { kind: 'group'; partId: string; questionId: string; number: number; points: number; planned: number }
  /** An instruction whose marks are those written in its words, which give none any more. */
  | { kind: 'mark'; partId: string | null; beforeQuestionId: string | null; blockId: string; start: number; text: string }
  /** A mark left to write in the paper's own words, out of another number than the exam's: the pupils would read two. */
  | { kind: 'scale'; partId: string | null; beforeQuestionId: string | null; blockId: string; start: number; text: string; written: number; expected: number }
  | { kind: 'question'; partId: string; questionId: string; number: number; issues: QuestionIssue[] }
  /** A question the answer key answers in part only: `answered` of its `rows`. */
  | { kind: 'key'; partId: string; questionId: string; number: number; answered: number; rows: number };

/** What a warning is about, the same while it lasts: its question, its part, or its kind. */
export function paperIssueKey(issue: PaperIssue): string {
  if (issue.kind === 'question') return `question:${issue.questionId}`;
  if (issue.kind === 'key') return `key:${issue.questionId}`;
  if (issue.kind === 'part') return `part:${issue.partId}`;
  if (issue.kind === 'group') return `group:${issue.questionId}`;
  if (issue.kind === 'mark' || issue.kind === 'scale') return `${issue.kind}:${issue.blockId}:${issue.start}`;
  return issue.kind;
}

/** A warning gone to, and where it stood in the list. */
export type IssuePlace = { key: string; index: number };

/**
 * The warning « next to check » goes to: the one after `from` (the open
 * question's, or the last one gone to), or, once that one is fixed and gone
 * from the list, the one that took its place; the first with none, and round
 * to the first after the last. A warning not about a question (the total, a
 * part, the reading text) opens no question, so `from` is what moves on
 * from it: without it, the first of those would be gone to every time.
 */
export function nextPaperIssue(issues: readonly PaperIssue[], from: IssuePlace | null): { issue: PaperIssue; place: IssuePlace } | null {
  if (!issues.length) return null;
  let index = 0;
  if (from) {
    const at = issues.findIndex((issue) => paperIssueKey(issue) === from.key);
    index = at >= 0 ? (at + 1) % issues.length : from.index % issues.length;
  }
  const issue = issues[index];
  return { issue, place: { key: paperIssueKey(issue), index } };
}

/**
 * Papers set without a reading text: dictation, writing, handwriting and
 * mathematics. Read from the paper's component (its exam's name on a class
 * test, الإملاء) and its subject.
 */
const WITHOUT_TEXT = /إملاء|املاء|تعبير|إنشاء|انشاء|الخط|رياضيات|الحساب|dict[ée]e|production|expression|[ée]criture|calligraph|math|calcul/iu;
/**
 * Papers set with one: a language's (reading, grammar, vocabulary…). Science,
 * history or Islamic education papers seldom are, so their empty text is not
 * flagged; the Text tab still takes one.
 */
const LANGUAGE_PAPER = /عربي|العربية|أمازيغ|امازيغ|تمازيغت|قراءة|المقروء|arab|fran[cç]ais|french|anglais|english|espa[nñ]ol|spanish|amazigh|lecture|reading|lang/iu;
export const paperTakesText = (header: Pick<ExamPaperHeader, 'subject' | 'component'>) => {
  const names = `${header.component} ${header.subject}`;
  return LANGUAGE_PAPER.test(names) && !WITHOUT_TEXT.test(names);
};

/** How many blocks the top of a paper is: a header's own table, and what is over or under it. */
const TOP_BLOCKS = 2;
/**
 * The exam's mark the paper's writing leaves to fill (« Note : …… / 20 »),
 * when it is not out of the exam's total. Those of its parts and exercises,
 * smaller or adding up to the total, are not that mark.
 */
function writtenScales(paper: ExamPaper): PaperIssue[] {
  // Parts marked apart each have their own.
  if (scoresParts(paper)) return [];
  const expected = roundPoints(paper.header.totalPoints);
  const found = (paper.freeBlocks ?? []).flatMap((block) => {
    const { partId, beforeQuestionId } = block;
    const marksIn = (text: string, blockId: string, labelled = false) => {
      const lines = text.split(/[\n\u2028]/u);
      const named = labelled || namesMark(text);
      let at = 0;
      return lines.flatMap((line) => {
        const start = at;
        at += line.length + 1;
        const written = scaleOf(line) ?? (named ? bareScaleOf(line) : null);
        return written ? [{ kind: 'scale' as const, partId, beforeQuestionId, blockId, start, text: line.trim(), written, expected }] : [];
      });
    };
    if (block.kind === 'text') return marksIn(freeValue(block), block.id);
    if (block.kind !== 'table') return [];
    // « …… / 20 » in a table that says « Note » or « Nom » in another cell.
    const named = namesMark(block.rows.flat().join('\n')) || block.rows.flat().some((cell) => fieldsOf(cell).length > 0);
    return block.rows.flatMap((cells, row) => cells.flatMap((cell, column) => marksIn(cell, cellId(block.id, { row, column }), named)));
  });
  if (roundPoints(found.reduce((sum, { written }) => sum + written, 0)) === expected) return [];
  // No part is out of more than the exam. Out of less, only the mark at the top is the exam's: a part further down has its own.
  const top = (paper.freeBlocks ?? []).filter((block) => block.partId === null && block.beforeQuestionId === null).slice(0, TOP_BLOCKS).map(({ id }) => id);
  return found.filter((issue, index) => issue.written > expected
    || (issue.written < expected && index === 0 && isExamScale(issue.written) && top.some((id) => issue.blockId === id || issue.blockId.startsWith(`${id}:`))));
}

/** Everything the builder warns about, in the order of the paper. */
export function paperIssues(paper: ExamPaper): PaperIssue[] {
  const issues: PaperIssue[] = [];
  const correction = paperCorrection(paper);
  if (correction) { const { label, ...place } = correction; issues.push({ kind: 'correction', ...place, text: label }); }
  // A missing reading text is a problem only on a paper that is set with one.
  if (!paper.text.none && !paper.text.body.trim() && paperTakesText(paper.header)) issues.push({ kind: 'text' });
  const count = questionCount(paper);
  if (!count && !hasWriting(paper)) issues.push({ kind: 'empty' });
  const pointed = showsPoints(paper);
  const points = scoredPoints(paper);
  // Marked: a guided question, or an instruction given points. A worksheet with neither has no total to check.
  const scored = count > 0 || writingPoints(paper.freeBlocks) > 0;
  // The questions' points add up to the exam's total marks, which the paper prints (« / 100 »): also on a
  // class test that prints no points per question, once its questions have some.
  if ((pointed || points > 0) && scored && points !== roundPoints(paper.header.totalPoints)) issues.push({ kind: 'total', points, expected: paper.header.totalPoints });
  for (const block of paper.freeBlocks ?? []) {
    if (block.kind !== 'text') continue;
    for (const { index } of (block.layout ?? []).filter((item) => item.pointsWritten && !item.points)) {
      const start = block.paragraphs.slice(0, index).reduce((at, paragraph) => at + paragraph.length + 1, 0);
      issues.push({ kind: 'mark', partId: block.partId, beforeQuestionId: block.beforeQuestionId, blockId: block.id, start, text: block.paragraphs[index].trim() });
    }
  }
  issues.push(...writtenScales(paper));
  const numbers = questionNumbers(paper);
  paper.parts.forEach((part, index) => {
    const planned = roundPoints(part.planned);
    const actual = partScore(paper, part);
    if (pointed && planned > 0 && actual !== planned) issues.push({ kind: 'part', partId: part.id, title: part.title, index, points: actual, planned });
    for (const [at, question] of part.questions.entries()) {
      // A head over sub-questions may carry none of its own: its points are theirs, and it needs no title.
      const head = subQuestionsOf(part, at).length > 0;
      const target = head && pointed ? groupTarget(part, at) : null;
      if (target !== null && target !== groupPoints(part, at)) {
        issues.push({ kind: 'group', partId: part.id, questionId: question.id, number: numbers.get(question.id) ?? 0, points: groupPoints(part, at), planned: target });
      }
      const missing = questionIssues(question, { points: pointed && !head, prompt: !head });
      if (missing.length) issues.push({ kind: 'question', partId: part.id, questionId: question.id, number: numbers.get(question.id) ?? 0, issues: missing });
    }
  });
  return issues;
}

/**
 * The questions the answer key answers in part only (one operation of three
 * answered): an answer forgotten, which the key would print blank. A question
 * with no answer at all is not one: many papers have no key.
 */
export function paperKeyIssues(paper: ExamPaper): PaperIssue[] {
  const numbers = questionNumbers(paper);
  return paper.parts.flatMap((part) => part.questions.flatMap((question) => {
    const key = questionKey(question);
    return key.state === 'partial'
      ? [{ kind: 'key' as const, partId: part.id, questionId: question.id, number: numbers.get(question.id) ?? 0, answered: key.answered, rows: key.rows }]
      : [];
  }));
}

/** A line of the checklist: a warning, with the codes of a question's that its group shows. */
export type CheckRow = { issue: PaperIssue; codes?: QuestionIssue[] };

/**
 * The checklist's groups: what to correct, what the AI import read and the
 * teacher has yet to read again, and the answer key's questions answered in
 * part. A question both incomplete and read by the AI is in both groups, each
 * with its own codes.
 */
export function checkGroups(checks: readonly PaperIssue[]) {
  const fix: CheckRow[] = [];
  const reread: CheckRow[] = [];
  const key: CheckRow[] = [];
  for (const issue of checks) {
    if (issue.kind === 'key') { key.push({ issue }); continue; }
    if (issue.kind !== 'question') { fix.push({ issue }); continue; }
    const others = issue.issues.filter((code) => code !== 'review');
    if (others.length) fix.push({ issue, codes: others });
    if (others.length < issue.issues.length) reread.push({ issue, codes: ['review'] });
  }
  return { fix, reread, key };
}

/** The editor's tabs: the reading text is a card among the questions, not a tab of its own. */
export type EditorTab = 'infos' | 'questions';
/** The reading text card's key among the folded parts' ids (a part's id is never this short word). */
export const TEXT_FOLD = 'text';

/** The tab each warning sends the teacher to: the total marks are set in Infos, beside the questions' sum. */
export const issueTab = (issue: PaperIssue): EditorTab => (issue.kind === 'total' ? 'infos' : 'questions');

export function tabIssueCounts(issues: PaperIssue[]): Record<EditorTab, number> {
  const counts: Record<EditorTab, number> = { infos: 0, questions: 0 };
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
 * A total shared evenly among questions, adding up to it exactly: 1 among 4 is
 * 0.25 each, 10 among 3 is 3, 3.5, 3.5 (`unitsIn`). What is left over goes to
 * the last questions, one step each. Null when there are no questions, fewer
 * quarters than questions (a question would get nothing), or more than they may carry.
 */
export function spreadPoints(total: number, count: number): number[] | null {
  if (count <= 0) return null;
  const cut = unitsIn(total, Array.from({ length: count }, () => total / count));
  const units = Math.round(total * cut);
  if (units < count || total > count * EXAM_PAPER_LIMITS.points) return null;
  const base = Math.floor(units / count);
  const extra = units - base * count;
  return Array.from({ length: count }, (_, index) => (base + (index >= count - extra ? 1 : 0)) / cut);
}

/** The part's planned points shared among its questions (`spreadPoints`), or null when they cannot be. */
export function spreadPartPoints(paper: ExamPaper, partId: string): ExamPaper | null {
  const part = paper.parts.find((item) => item.id === partId);
  if (!part || !(part.planned > 0)) return null;
  // What its instructions were given stays theirs; the questions share the rest.
  const points = spreadPoints(roundPoints(part.planned - writingPoints(paper.freeBlocks, part.id)), part.questions.length);
  if (!points) return null;
  return mapPart(paper, partId, (current) => ({
    ...current,
    questions: current.questions.map((question, index) => ({ ...question, points: points[index] })),
  }));
}

/**
 * A new question's points: 1, whatever the questions before it carry (a copy
 * of one is « Dupliquer »); but never more than the points still to give
 * (`left`), so adding a question does not pass the total.
 */
export function nextQuestionPoints(left?: number): number {
  return left !== undefined && left > 0 ? Math.min(1, left) : 1;
}

/**
 * The points still to give in a part: what its plan leaves, or, in a part
 * without one, what the paper's total leaves. Undefined on a paper that
 * prints no points.
 */
export function pointsLeft(paper: ExamPaper, partId: string | null): number | undefined {
  if (!showsPoints(paper)) return undefined;
  const part = paper.parts.find((item) => item.id === partId);
  if (part && part.planned > 0) return roundPoints(part.planned - partScore(paper, part));
  // A part with a score of its own, and no plan: the exam's total says nothing of it.
  if (scoresParts(paper) && part && !scoreSections(paper)[0].includes(part)) return undefined;
  return roundPoints(paper.header.totalPoints - scoredPoints(paper));
}

/** The types only a mathematics paper uses: operations to set out, a figure, a bar chart, a problem. */
export const MATH_QUESTION_TYPES: readonly ExamQuestionType[] = ['operations', 'figure', 'chart', 'problem'];

/** Whether the paper's subject is mathematics, whose papers use every type. */
export const isMathSubject = (subject: string) => /math|calcul|رياضيات|الحساب/iu.test(subject);

export function updatePart(paper: ExamPaper, partId: string, patch: Partial<Omit<ExamPaperPart, 'id' | 'questions'>>) {
  const next = mapPart(paper, partId, (part) => ({ ...part, ...patch }));
  return patch.title === undefined ? next : withScoreGroups(next, paper);
}

export function addPart(paper: ExamPaper, part: ExamPaperPart = createPart()) {
  return withParts(paper, [...paper.parts, part]);
}

/**
 * The paper with the part a question goes into: `partId`'s, or a new one at its end when there is
 * none (an empty paper's first question brings its part with it, never before it is chosen).
 */
export function ensurePart(paper: ExamPaper, partId: string | null): { paper: ExamPaper; partId: string } {
  if (partId && paper.parts.some((part) => part.id === partId)) return { paper, partId };
  const next = addPart(paper);
  return { paper: next, partId: next.parts[next.parts.length - 1].id };
}

/** A part put after another, or at the paper's end. */
export function addPartAfter(paper: ExamPaper, part: ExamPaperPart, afterPartId?: string) {
  const parts = [...paper.parts];
  const after = afterPartId ? parts.findIndex((item) => item.id === afterPartId) : -1;
  parts.splice(after >= 0 ? after + 1 : parts.length, 0, part);
  return withParts(paper, parts);
}

export function removePart(paper: ExamPaper, partId: string) {
  const next = withParts(paper, paper.parts.filter((part) => part.id !== partId));
  return paper.freeBlocks ? { ...next, freeBlocks: paper.freeBlocks.filter((block) => block.partId !== partId) } : next;
}

export function movePart(paper: ExamPaper, partId: string, toIndex: number) {
  const parts = [...paper.parts];
  const from = parts.findIndex((part) => part.id === partId);
  if (from < 0) return paper;
  const [moved] = parts.splice(from, 1);
  parts.splice(Math.max(0, Math.min(toIndex, parts.length)), 0, moved);
  return withScoreGroups(withParts(paper, parts), paper);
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

/** Whether the caret is in an empty paragraph that begins a page: the question that takes its place begins it. */
function beginsPage(paper: ExamPaper, at: FreeSelection) {
  const host = at.id ? paper.freeBlocks?.find((block) => block.id === at.id) : undefined;
  if (host?.kind !== 'text') return false;
  const index = freeValue(host).slice(0, at.start).split('\n').length - 1;
  return !host.paragraphs[index] && Boolean(host.layout?.some((item) => item.index === index && item.pageBreak && !item.points));
}

/**
 * The chooser commits the new part, question and any split text as one history
 * step. As a move does, it never comes between a question and what that one is
 * answered on.
 */
export function insertPaperQuestion(paper: ExamPaper, partId: string | null, question: ExamPaperQuestion, afterId?: string, caret?: FreeSelection) {
  if (!caret) {
    const into = ensurePart(paper, partId);
    const part = into.paper.parts.find((item) => item.id === into.partId)!;
    const after = afterId ? part.questions.findIndex((item) => item.id === afterId) : -1;
    const index = after >= 0 ? after + 1 : part.questions.length;
    // Put between a head and its sub-questions, or between two of them, it is one of them.
    const joins = isSubQuestion(part, index);
    return putQuestions(into.paper, part.id, index, [joins ? { ...question, sub: true } : question], { held: belowQuestion(into.paper, part, index - 1) });
  }
  const at = pastBelow(paper, caret);
  const before = paper.parts.find((item) => item.id === at.partId);
  const beforeIndex = before ? before.questions.findIndex((item) => item.id === at.beforeQuestionId) : -1;
  if (before && beforeIndex > 0 && isSubQuestion(before, beforeIndex)) question = { ...question, sub: true };
  if (beginsPage(paper, at)) question = { ...question, pageBreak: true };
  const part = paper.parts.find((item) => item.id === at.partId) ?? createPart();
  const base = at.partId === null ? withParts(paper, [part, ...paper.parts]) : paper;
  const next = mapPart(base, part.id, (item) => {
    const questions = [...item.questions];
    const index = questions.findIndex((q) => q.id === at.beforeQuestionId);
    questions.splice(index < 0 ? questions.length : index, 0, question);
    return { ...item, questions };
  });
  return splitWriting(next, at, part.id, question.id, newPaperId());
}

export function addQuestions(paper: ExamPaper, partId: string, added: ExamPaperQuestion[]) {
  return mapPart(paper, partId, (part) => ({ ...part, questions: [...part.questions, ...added] }));
}

/** A question given points is worth something again, whatever it was. */
function markedAgain(question: ExamPaperQuestion): ExamPaperQuestion {
  if (question.ungraded === undefined || !(question.points > 0)) return question;
  const { ungraded: _ungraded, ...rest } = question;
  return rest;
}

export function updateQuestion(paper: ExamPaper, questionId: string, change: Partial<ExamPaperQuestion> | ((question: ExamPaperQuestion) => ExamPaperQuestion)) {
  const place = findQuestion(paper, questionId);
  if (!place) return paper;
  return mapPart(paper, place.part.id, (part) => ({
    ...part,
    questions: part.questions.map((question) => (question.id === questionId
      ? markedAgain(withPictureKept(question, withLinePicturesMoved(question, withLooksMoved(question, withStylesMoved(question, typeof change === 'function' ? change(question) : { ...question, ...change })))))
      : question)),
  }));
}

/**
 * The question once changed, its bold, italic and underlined words moved with
 * the prompt's words: typing, a spelling correction or a fill-in's blanks
 * change the prompt and leave each style's runs to follow, unless the change
 * set that style's runs itself.
 */
function withStylesMoved(before: ExamPaperQuestion, after: ExamPaperQuestion): ExamPaperQuestion {
  if (after.prompt === before.prompt) return after;
  let next = after;
  for (const style of EXAM_PAPER_TEXT_STYLES) {
    if (after[style] !== before[style] || !before[style]?.length) continue;
    const runs = rebaseBold(before.prompt, after.prompt, before[style]);
    if (runs.length) next = { ...next, [style]: runs };
    else {
      const { [style]: _gone, ...plain } = next;
      next = plain;
    }
  }
  return next;
}

/** The pictures beside a prompt's lines with no "" after the last; none when no line has one. */
function tidyLinePictures(pictures: readonly string[]): string[] | undefined {
  let end = pictures.length;
  while (end > 0 && !pictures[end - 1]) end -= 1;
  return end ? pictures.slice(0, end) : undefined;
}

/**
 * The pictures beside a prompt's lines once the prompt has changed: a line
 * changed in place keeps its picture, a line typed in or taken out moves the
 * ones after it. With as many lines as before, each keeps its place; else the
 * lines that still read the same are matched first, in order, and the lines
 * between them by their order (Enter in a line leaves its picture on the
 * first half).
 */
export function moveLinePictures(before: string, after: string, pictures: readonly string[]): string[] | undefined {
  const old = before.split('\n');
  const next = after.split('\n');
  if (old.length === next.length) return tidyLinePictures(pictures.slice(0, next.length));
  // shared[i][j]: how many lines old from i and next from j have in common, in order.
  const shared = Array.from({ length: old.length + 1 }, () => new Array<number>(next.length + 1).fill(0));
  for (let i = old.length - 1; i >= 0; i -= 1) {
    for (let j = next.length - 1; j >= 0; j -= 1) {
      shared[i][j] = old[i] === next[j] ? shared[i + 1][j + 1] + 1 : Math.max(shared[i + 1][j], shared[i][j + 1]);
    }
  }
  const moved = new Array<string>(next.length).fill('');
  let gapOld = 0;
  let gapNew = 0;
  // The lines changed between two that read the same: paired in order, the extra ones on either side with none.
  const closeGap = (toOld: number, toNew: number) => {
    for (let k = 0; gapOld + k < toOld && gapNew + k < toNew; k += 1) moved[gapNew + k] = pictures[gapOld + k] ?? '';
  };
  let i = 0;
  let j = 0;
  while (i < old.length && j < next.length) {
    if (old[i] === next[j] && shared[i][j] === shared[i + 1][j + 1] + 1) {
      closeGap(i, j);
      moved[j] = pictures[i] ?? '';
      i += 1;
      j += 1;
      gapOld = i;
      gapNew = j;
    } else if (shared[i + 1][j] >= shared[i][j + 1]) i += 1;
    else j += 1;
  }
  closeGap(old.length, next.length);
  return tidyLinePictures(moved);
}

/** The question once changed, its lines' pictures moved with its lines, unless the change set them itself. */
function withLinePicturesMoved(before: ExamPaperQuestion, after: ExamPaperQuestion): ExamPaperQuestion {
  if (after.prompt === before.prompt || after.linePictures !== before.linePictures || !before.linePictures?.length) return after;
  const linePictures = moveLinePictures(before.prompt, after.prompt, before.linePictures);
  if (linePictures) return { ...after, linePictures };
  const { linePictures: _gone, ...rest } = after;
  return rest;
}

/** The change that sets, or with none takes away, the picture beside one line of the prompt. */
export function withLinePicture(question: Pick<ExamPaperQuestion, 'linePictures'>, line: number, picture: string | undefined): Pick<ExamPaperQuestion, 'linePictures'> {
  const pictures = [...(question.linePictures ?? [])];
  while (pictures.length <= line) pictures.push('');
  pictures[line] = picture ?? '';
  return { linePictures: tidyLinePictures(pictures) };
}

/** How many more pictures the paper takes: under questions, and on choices and matching rows. */
const imageRoom = (paper: ExamPaper) => ({
  images: Math.max(0, EXAM_PAPER_LIMITS.images - paperImageCount(paper)),
  items: Math.max(0, EXAM_PAPER_LIMITS.itemPictures - paperItemPictureCount(paper)),
});

/**
 * Copies with their pictures while the paper has room for them; past it, a
 * copy goes without its picture (the builder then says it has none) rather
 * than a save the server refuses.
 */
function withinImageRoom(questions: ExamPaperQuestion[], room: { images: number; items: number }): ExamPaperQuestion[] {
  let images = room.images;
  let items = room.items;
  return questions.map((question) => {
    let kept = question;
    if (kept.image) {
      if (images > 0) images -= 1;
      else { const { image: _dropped, pictureLine: _line, ...rest } = kept; kept = rest; }
    }
    const pictures = questionItemPictures(kept).length;
    if (pictures <= items) { items -= pictures; return kept; }
    return withoutItemPictures(kept);
  });
}

/** A copy of a question with new ids for itself and its answers. */
export function copyQuestion(question: ExamPaperQuestion): ExamPaperQuestion {
  const choiceIds = new Map(question.choices.map((choice) => [choice.id, newPaperId()]));
  // Its rows and points too: their looks name them.
  const ids = new Map([...choiceIds, ...[...question.pairs, ...(question.labels ?? [])].map((item) => [item.id, newPaperId()] as const)]);
  return {
    ...question,
    id: newPaperId(),
    choices: question.choices.map((choice) => ({ ...choice, id: choiceIds.get(choice.id)! })),
    correctChoiceId: question.correctChoiceId ? choiceIds.get(question.correctChoiceId) ?? null : null,
    ...(question.correctChoiceIds ? { correctChoiceIds: question.correctChoiceIds.flatMap((id) => choiceIds.get(id) ?? []) } : {}),
    sentences: [...question.sentences],
    pairs: question.pairs.map((pair) => ({ ...pair, id: ids.get(pair.id)! })),
    ...(question.looks ? { looks: copiedLooks(question.looks, ids) } : {}),
    table: { columns: [...question.table.columns], rows: question.table.rows.map((row) => [...row]) },
    figure: { ...question.figure },
    ...Object.fromEntries(EXAM_PAPER_TEXT_STYLES.flatMap((style) => (question[style] ? [[style, question[style].map((run) => ({ ...run }))]] : []))),
    ...(question.image ? { image: { ...question.image } } : {}),
    ...(question.shape ? { shape: { ...question.shape, measures: { ...question.shape.measures }, pieces: question.shape.pieces.map((piece) => ({ ...piece })) } } : {}),
    ...(question.labels ? { labels: question.labels.map((label) => ({ ...label, id: ids.get(label.id)! })) } : {}),
  };
}

/**
 * A copy of a part right after it, its questions copied with new ids: the
 * same exercise set again for another text or another set of words. Null when
 * the paper holds as many parts, or questions, as it may. The copy of an
 * exercise is in its score: the same number twice would begin another.
 */
export function duplicatePart(given: ExamPaper, partId: string): { paper: ExamPaper; id: string | null } {
  const sections = given.header.scoring === 'part' ? scoreSections(given) : [];
  const shared = sections.some((section) => section.length > 1 && section.some((part) => part.id === partId));
  const paper = shared ? keepScores(given, sections, new Set(given.parts.map((part) => part.id))) : given;
  const index = paper.parts.findIndex((part) => part.id === partId);
  const part = paper.parts[index];
  if (!part || paper.parts.length >= EXAM_PAPER_LIMITS.parts || questionCount(paper) + part.questions.length > EXAM_PAPER_LIMITS.questions) {
    return { paper: given, id: null };
  }
  const copy: ExamPaperPart = { ...part, id: newPaperId(), questions: withinImageRoom(part.questions.map(copyQuestion), imageRoom(paper)) };
  const parts = [...paper.parts];
  parts.splice(index + 1, 0, copy);
  const next = withParts(paper, parts);
  const writing = paper.freeBlocks?.filter((b) => b.partId === partId);
  if (writing?.length) {
    const ids = new Map(part.questions.map((q, i) => [q.id, copy.questions[i].id]));
    next.freeBlocks = [...(paper.freeBlocks ?? []), ...writing.map((b) => ({
      ...b, id: newPaperId(), partId: copy.id, beforeQuestionId: ids.get(b.beforeQuestionId ?? '') ?? null,
    }))];
    // Its writing's pictures past what a paper takes: nothing is copied, rather than a save the server refuses.
    if (!freeTextFits(next.freeBlocks) || paperImageCount(next) > EXAM_PAPER_LIMITS.images || paperItemPictureCount(next) > EXAM_PAPER_LIMITS.itemPictures) return { paper: given, id: null };
  }
  return { paper: next, id: copy.id };
}

export function removeQuestion(paper: ExamPaper, questionId: string) {
  const place = findQuestion(paper, questionId);
  if (!place) return paper;
  // A head taken away: its first sub-question heads the others, never joining the question before.
  const heir = subQuestionsOf(place.part, place.index)[0];
  const next = leaveWriting(paper, place.part.id, questionId, place.part.questions[place.index + 1]?.id ?? null);
  return mapPart(next, place.part.id, (part) => ({
    ...part,
    questions: part.questions.filter((question) => question.id !== questionId).map((question) => (question.id === heir?.id ? headAfter(place.question, question) : question)),
  }));
}

/** The sub-question that heads the others once their head is gone: it labels them as that one did. */
export const headAfter = (head: ExamPaperQuestion, heir: ExamPaperQuestion): ExamPaperQuestion => ({ ...withoutSub(heir), ...(head.subLabels ? { subLabels: head.subLabels } : {}) });

/** A question no longer a sub-question. */
export function withoutSub(question: ExamPaperQuestion): ExamPaperQuestion {
  const { sub: _sub, ...rest } = question;
  return rest;
}

/**
 * Questions put in a part, before the one at `at`, with the writing that goes
 * with them: `inside`, before the ones it stands before, and `below`, right
 * under the last. What the question before them is answered on (`held`) stays
 * right under it, and the rest of the writing there comes after them.
 */
function putQuestions(paper: ExamPaper, partId: string, at: number, questions: ExamPaperQuestion[], { held = [], inside = [], below = [] }: Partial<Record<'held' | 'inside' | 'below', FreeBlock[]>>): ExamPaper {
  const next = paper.parts.find((part) => part.id === partId)?.questions[at]?.id ?? null;
  const put = mapPart(paper, partId, (part) => ({ ...part, questions: part.questions.toSpliced(at, 0, ...questions) }));
  if (!held.length && !inside.length && !below.length) return put;
  return { ...put, freeBlocks: [
    ...inside.map((block) => ({ ...block, partId })),
    ...below.map((block) => ({ ...block, partId, beforeQuestionId: next })),
    ...(paper.freeBlocks ?? []).map((block) => (held.some(({ id }) => id === block.id) ? { ...block, beforeQuestionId: questions[0].id } : block)),
  ] };
}

/**
 * A copy right after the question, with new ids for itself and its answers,
 * and what it is answered on copied under it. Past what a paper holds, the
 * copy goes without, as it does without its own picture.
 */
export function duplicateQuestion(paper: ExamPaper, questionId: string): { paper: ExamPaper; id: string | null } {
  const place = findQuestion(paper, questionId);
  if (!place) return { paper, id: null };
  const [copy] = withinImageRoom([copyQuestion(place.question)], imageRoom(paper));
  // A head's copy goes after its sub-questions, which stay its own.
  const last = place.index + subQuestionsOf(place.part, place.index).length;
  const held = belowQuestion(paper, place.part, last);
  const below = belowQuestion(paper, place.part, place.index).map((block) => ({ ...structuredClone(block), id: newPaperId() }));
  const whole = putQuestions(paper, place.part.id, last + 1, [copy], { held, below });
  const fits = !below.length || (freeTextFits(whole.freeBlocks ?? []) && writingRequestFits(whole) &&
    paperImageCount(whole) <= EXAM_PAPER_LIMITS.images && paperItemPictureCount(whole) <= EXAM_PAPER_LIMITS.itemPictures);
  return { paper: fits ? whole : putQuestions(paper, place.part.id, last + 1, [copy], { held }), id: copy.id };
}

/**
 * A question from the bank, ready for this paper: a copy with new ids, read
 * as a question saved long ago is, its pictures kept while the paper has
 * room for them. `lostPictures` says the paper had none left, so the teacher
 * is told. The copy goes on the paper with addQuestion.
 */
export function copySavedQuestion(paper: ExamPaper, saved: ExamPaperQuestion) {
  const copy = copyQuestion(normalizeQuestion(saved));
  const [kept] = withinImageRoom([copy], imageRoom(paper));
  const lostPictures = Boolean(copy.image && !kept.image) || questionItemPictures(kept).length < questionItemPictures(copy).length;
  return { question: kept, lostPictures };
}

/** Whether an exercise from the bank brings a reading text the paper has one of already: the teacher chooses which stays. */
export function exerciseTextClash(paper: Pick<ExamPaper, 'text'>, exercise: ExamBankExercise | null) {
  return Boolean(exercise?.text?.body.trim()) && !paper.text.none && Boolean(paper.text.body.trim());
}

/** Free writing copied with new ids, each block in the same place among the copies `parts` made of `from`'s. */
function copyWriting(blocks: readonly FreeBlock[], from: readonly ExamPaperPart[], parts: readonly ExamPaperPart[]): FreeBlock[] {
  const partIds = new Map(from.map((part, index) => [part.id, parts[index].id]));
  const questionIds = new Map(from.flatMap((part, at) => part.questions.map((question, index) => [question.id, parts[at].questions[index].id] as const)));
  return blocks.map((block) => ({
    ...structuredClone(block), id: newPaperId(),
    partId: block.partId === null ? null : partIds.get(block.partId) ?? null,
    beforeQuestionId: block.beforeQuestionId === null ? null : questionIds.get(block.beforeQuestionId) ?? null,
  }));
}

/** What a saved paper holds, copied with new ids: its parts, their questions and the free writing in its places. */
export function copySavedContent(saved: ExamPaper): Pick<ExamPaper, 'text' | 'parts' | 'freeBlocks'> {
  const { text, parts, freeBlocks } = normalizePaper(saved);
  const copies = parts.map((part) => ({ ...part, id: newPaperId(), questions: part.questions.map(copyQuestion) }));
  return { text: structuredClone(text), parts: copies, ...(freeBlocks?.length ? { freeBlocks: copyWriting(freeBlocks, parts, copies) } : {}) };
}

/**
 * The pictures an exercise from the bank brings, when the paper has no room
 * for all of them: « Observe la figure » is nothing without its figure, so the
 * exercise is then refused whole. Null when they fit.
 */
export function exercisePictureExcess(paper: ExamPaper, { part, blocks }: ExamBankExercise): { count: number; room: number } | null {
  const room = imageRoom(paper);
  const brought = { parts: [part], freeBlocks: blocks };
  const images = paperImageCount(brought);
  if (images > room.images) return { count: images, room: room.images };
  const items = paperItemPictureCount(brought);
  return items > room.items ? { count: items, room: room.items } : null;
}

/**
 * An exercise from the bank, ready for this paper: its part and the part's
 * free writing, copied with new ids; and its reading text, which the paper
 * takes when it has none. A paper that has one keeps it (`textKept`), unless the teacher
 * chose the exercise's (`text: 'replace'`), which then takes its place. Null
 * when the paper has no room for another part, for its questions, or for all
 * its pictures. It goes on the paper with addSavedExercise.
 */
export function copySavedExercise(paper: ExamPaper, exercise: ExamBankExercise, options: { text?: 'keep' | 'replace' } = {}) {
  // Which score it was in is the paper's it comes from.
  const { scoreGroup: _group, ...saved } = exercise.part;
  if (paper.parts.length >= EXAM_PAPER_LIMITS.parts || questionCount(paper) + saved.questions.length > EXAM_PAPER_LIMITS.questions) return null;
  if (exercisePictureExcess(paper, exercise)) return null;
  const brings = Boolean(exercise.text?.body.trim());
  const clash = exerciseTextClash(paper, exercise);
  const takes = brings && (!clash || options.text === 'replace');
  const part = { ...saved, id: newPaperId(), questions: saved.questions.map((question) => copyQuestion(normalizeQuestion(question))) };
  return {
    part,
    blocks: copyWriting(exercise.blocks ?? [], [saved], [part]),
    text: takes ? { ...exercise.text!, none: false } : null,
    textKept: clash && !takes,
    textReplaced: clash && takes,
  };
}

/** The paper with a copied exercise after `afterPartId`, or at its end; null when its writing is more than a paper holds. */
export function addSavedExercise(paper: ExamPaper, copy: NonNullable<ReturnType<typeof copySavedExercise>>, afterPartId?: string): ExamPaper | null {
  const added = addPartAfter(paper, copy.part, afterPartId);
  const next: ExamPaper = {
    ...added,
    ...(copy.text ? { text: copy.text } : {}),
    ...(copy.blocks.length ? { freeBlocks: [...(paper.freeBlocks ?? []), ...copy.blocks] } : {}),
  };
  return !copy.blocks.length || (freeTextFits(next.freeBlocks ?? []) && writingRequestFits(next)) ? next : null;
}

/**
 * Moves a question to a place in a part (that part's index, counted without
 * the question), with what it is answered on under it. A head's group goes
 * whole, with the writing inside it; what stands before it stays.
 */
export function moveQuestion(paper: ExamPaper, questionId: string, toPartId: string, toIndex: number) {
  const place = findQuestion(paper, questionId);
  if (!place || !paper.parts.some((part) => part.id === toPartId)) return paper;
  // A head takes its sub-questions along; a sub-question goes alone.
  const sub = isSubQuestion(place.part, place.index);
  const moving = sub ? [place.question] : place.part.questions.slice(place.index, groupEnd(place.part, place.index) + 1);
  const { inside, below } = writingOf(paper, place.part, place.index, place.index + moving.length - 1);
  const taken = new Set([...inside, ...below]);
  const left = taken.size ? { ...paper, freeBlocks: paper.freeBlocks?.filter((block) => !taken.has(block)) } : paper;
  const without = moving.reduce((current, question) => removeQuestion(current, question.id), left);
  const part = without.parts.find((item) => item.id === toPartId)!;
  let at = Math.max(0, Math.min(toIndex, part.questions.length));
  // A question or a group never lands between a head and its sub-questions: it goes after them.
  if (!sub && isSubQuestion(part, at)) at = groupEnd(part, at) + 1;
  // Nor between a question and what it is answered on, as the paper had them before the move.
  const previous = at > 0 ? findQuestion(paper, part.questions[at - 1].id) : null;
  const held = previous ? belowQuestion(paper, previous.part, previous.index) : [];
  return putQuestions(without, toPartId, at, moving, { held, inside, below });
}

/**
 * One step up or down (Alt + ↑ / ↓). Past a part's first or last question it
 * goes to the end of the part before or the start of the part after. A head
 * moves with its sub-questions, past a whole group at a time; a sub-question
 * moves among its group's sub-questions only.
 */
export function moveQuestionBy(paper: ExamPaper, questionId: string, delta: -1 | 1) {
  const place = findQuestion(paper, questionId);
  if (!place) return paper;
  const { part, index } = place;
  if (isSubQuestion(part, index)) {
    const target = index + delta;
    if (target <= groupStart(part, index) || target > groupEnd(part, index)) return paper;
    return moveQuestion(paper, questionId, part.id, target);
  }
  const end = groupEnd(part, index);
  if (delta < 0 && index > 0) return moveQuestion(paper, questionId, part.id, groupStart(part, index - 1));
  // Past the next group: where its end falls once this group is taken out.
  if (delta > 0 && end + 1 < part.questions.length) return moveQuestion(paper, questionId, part.id, groupEnd(part, end + 1) - (end - index));
  const neighbour = paper.parts[place.partIndex + delta];
  if (!neighbour) return paper;
  return moveQuestion(paper, questionId, neighbour.id, delta < 0 ? neighbour.questions.length : 0);
}

// ---------------------------------------------------------------------------
// Mixed papers: each part and question in its own language
// ---------------------------------------------------------------------------

const ARABIC_LETTERS = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/gu;
const LATIN_LETTERS = /[A-Za-zÀ-ɏ]/gu;

/**
 * The language a text is written in, by its letters: Arabic when Arabic
 * letters outnumber Latin ones, French when Latin ones do, and `fallback`
 * when it has none (numbers, a formula, nothing yet).
 */
export function textLanguage(text: string, fallback: ExamPaperLanguage): ExamPaperLanguage {
  const arabic = text.match(ARABIC_LETTERS)?.length ?? 0;
  const latin = text.match(LATIN_LETTERS)?.length ?? 0;
  if (arabic === latin) return fallback;
  return arabic > latin ? 'ar' : 'fr';
}

/**
 * The language a question prints in: its instruction's, else that of what
 * the pupil answers (choices, statements); else its part's. An Arabic
 * question on a French paper prints right to left, with صحيح / خطأ.
 */
export function questionLanguage(question: ExamPaperQuestion, fallback: ExamPaperLanguage): ExamPaperLanguage {
  const answers = [...question.choices.map((choice) => choice.text), ...question.pairs.map((pair) => pair.left), ...(question.labels ?? []).map((label) => label.text)].join(' ');
  return textLanguage(question.prompt, textLanguage(answers, fallback));
}

/** The language a part prints in: its title's, else most of its questions'; else the paper's. */
export function partLanguage(part: ExamPaperPart, fallback: ExamPaperLanguage): ExamPaperLanguage {
  return textLanguage(part.title, textLanguage(part.questions.map((question) => question.prompt).join(' '), fallback));
}

/** The language a part's heading prints in: a part whose exercises all stay as they were written says it in their words. */
export function headingLanguage(paper: ExamPaper, part: ExamPaperPart): ExamPaperLanguage {
  if (part.title.trim() || part.questions.length) return partLanguage(part, paper.language);
  return textLanguage(blocksOf(paper, part).flatMap((block) => (block.kind === 'text' ? block.paragraphs : block.kind === 'table' ? block.rows.flat() : [])).join(' '), paper.language);
}

export const languageDirection = (language: ExamPaperLanguage) => (language === 'ar' ? 'rtl' : 'ltr');

/**
 * The direction to type a text in, from its letters as `textLanguage` reads
 * them. A text box marked `dir="auto"` gives every line its own direction, so
 * the empty line Enter opens under Arabic starts on the left; one direction
 * for the whole text keeps it on the right. `auto` until letters decide.
 */
export function typedDirection(text: string): 'rtl' | 'ltr' | 'auto' {
  const arabic = text.match(ARABIC_LETTERS)?.length ?? 0;
  const latin = text.match(LATIN_LETTERS)?.length ?? 0;
  if (arabic === latin) return 'auto';
  return arabic > latin ? 'rtl' : 'ltr';
}
