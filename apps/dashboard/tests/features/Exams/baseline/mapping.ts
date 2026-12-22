import type { ExamPaper, FreeBlock } from '@sms/contracts';
import { duplicatePart, duplicateQuestion, moveQuestion, paperPoints, partTotal, removeQuestion } from '@/features/Exams/paper/config/examPaperModel';
import { gaps, withWritingBlock, writingAt } from '@/features/Exams/paper/config/paperFreeText';
import { freeValue } from '@/features/Exams/paper/config/writingFormat';
import { placeFreeBlock } from '@/features/Exams/paper/config/paperMove';
import { pageSetup } from '@/features/Exams/paper/config/paperPage';
import { copySpan, paperUnits, pasteSpan, spanRange } from '@/features/Exams/paper/config/paperSpan';
import { BASELINE } from './papers';

/**
 * What School's adapter to `najm-editor` must give (the plan's E2, built in
 * E10): a paper as a document, and where everything stands in the paper after a
 * change. This records it from today's code. It is not the adapter: nothing of
 * the app imports it, and it goes one way only.
 *
 * The decisions it fixes:
 * - A block's id names its kind (`free:`, `part:`, `q:`): the paper's own ids
 *   are unique among blocks and among questions, not between the two.
 * - A part or a question is a reference to the paper, never a copy: no prompt,
 *   answer or mark of it enters the document, its history or its clipboard.
 * - A paragraph's points are its `school.points` annotation.
 * - The paper's margins are written out: the package's own are others.
 */
type Mapped = { id: string; kind: string; [field: string]: unknown };

const without = <T extends object, K extends keyof T>(item: T, ...keys: K[]): Omit<T, K> => {
  const rest = { ...item };
  for (const key of keys) delete rest[key];
  return rest;
};

function mapped(block: FreeBlock): Mapped {
  const id = `free:${block.id}`;
  if (block.kind === 'lines') {
    const { count, ruling, keep } = block;
    return { id, kind: 'extension', type: 'school.answerArea', version: 1, data: { count, ruling, ...(keep ? { keep } : {}) } };
  }
  if (block.kind !== 'text') return { ...without(block, 'partId', 'beforeQuestionId'), id };
  const { layout, ...rest } = without(block, 'partId', 'beforeQuestionId');
  return {
    ...rest, id,
    ...(layout ? { layout: layout.map(({ points, ...item }) => ({ ...item, ...(points ? { annotations: { 'school.points': points } } : {}) })) } : {}),
  };
}

export function expectedDocument(paper: ExamPaper) {
  const { orientation, margins, header, footer, numbers } = pageSetup(paper.header);
  return {
    schemaVersion: 1,
    language: paper.language,
    page: { size: 'A4', orientation, margins, ...(header ? { header } : {}), ...(footer ? { footer } : {}), ...(numbers === 'auto' ? {} : { numbers }) },
    blocks: [
      { id: 'header', kind: 'extension', type: 'school.header', version: 1, data: {} },
      ...(paper.text.none ? [] : [{ id: 'text', kind: 'extension', type: 'school.text', version: 1, data: {} }]),
      ...paperUnits(paper).map((unit): Mapped => {
      if (unit.kind === 'title') return { id: `part:${unit.part.id}`, kind: 'extension', type: 'school.part', version: 1, data: { partId: unit.part.id } };
      if (unit.kind === 'question') return { id: `q:${unit.question.id}`, kind: 'extension', type: 'school.question', version: 1, data: { questionId: unit.question.id } };
      return mapped(unit.block);
      }),
    ],
  };
}

/** Each gap that holds something, in reading order, by what it stands before. */
export const expectedGaps = (paper: ExamPaper) => gaps(paper).flatMap(({ partId, beforeQuestionId }) => {
  const blocks = writingAt(paper, partId, beforeQuestionId).map((block) => block.id);
  return blocks.length ? [{ partId, beforeQuestionId, blocks }] : [];
});

export const expectedScores = (paper: ExamPaper) => ({
  total: paperPoints(paper),
  parts: paper.parts.map((part) => ({ id: part.id, points: partTotal(paper, part) })),
  questions: paper.parts.flatMap((part) => part.questions.map(({ id, points, sub }) => ({ id, points, ...(sub ? { sub } : {}) }))),
  paragraphs: (paper.freeBlocks ?? []).flatMap((block) => (block.kind === 'text' ? (block.layout ?? []).flatMap(({ index, points }) => (points ? [{ block: block.id, index, points }] : [])) : [])),
});

/** A new id is drawn each time: named here by the order it is met in. */
export function named(paper: ExamPaper, before: ExamPaper) {
  const own = (item: ExamPaper) => [
    ...item.parts.flatMap((part) => [part.id, ...part.questions.flatMap((q) => [q.id, ...q.choices.map((choice) => choice.id), ...q.pairs.map((pair) => pair.id), ...(q.labels ?? []).map((label) => label.id)])]),
    ...(item.freeBlocks ?? []).map((block) => block.id),
  ];
  const known = new Set(own(before));
  const names = new Map<string, string>();
  for (const id of own(paper)) if (!known.has(id) && !names.has(id)) names.set(id, `new-${names.size + 1}`);
  return JSON.parse(JSON.stringify(paper, (_key, value: unknown) => (typeof value === 'string' ? names.get(value) ?? value : value))) as ExamPaper;
}

const { mixed, letters } = BASELINE;
const changed = (paper: ExamPaper | null) => { if (!paper) throw new Error('The paper refused the change'); return paper; };
const textIn = (paper: ExamPaper, id: string) => {
  const block = paper.freeBlocks?.find((item) => item.id === id);
  if (block?.kind !== 'text') throw new Error(`No text ${id}`);
  return block;
};
/** A text with all its words deleted: the editor takes it away. */
const unwritten = (paper: ExamPaper, id: string) => changed(withWritingBlock(paper, { ...without(textIn(paper, id), 'runs', 'layout'), paragraphs: [''] }));
/** A text block cut, then put after another's last word. */
function cutAfter(paper: ExamPaper, id: string, hostId: string) {
  const key = `free:${id}`;
  const range = spanRange(paper, { anchor: { key, offset: 0 }, focus: { key, offset: freeValue(textIn(paper, id)).length } });
  const content = copySpan(range!)!;
  const left = unwritten(paper, id);
  const host = textIn(left, hostId);
  const end = freeValue(host).length;
  const placed = pasteSpan(left, { id: hostId, partId: host.partId, beforeQuestionId: host.beforeQuestionId, start: end, end }, content);
  return changed(placed.outcome === 'placed' ? placed.paper : null);
}

/** Today's result of each change the adapter applies back: what moves, what is renamed, what keeps its place. */
export const CHANGES: Record<string, () => { before: ExamPaper; after: ExamPaper }> = Object.fromEntries(Object.entries({
  'an object goes from before a question to its part’s end': [mixed.paper, (paper: ExamPaper) => changed(placeFreeBlock(paper, 'm-picture', { partId: 'm-one', beforeQuestionId: null, index: 1 }))],
  'an answer area goes before every part': [mixed.paper, (paper: ExamPaper) => changed(placeFreeBlock(paper, 'm-lines', { partId: null, beforeQuestionId: null, index: 0 }))],
  'a question goes, what stood before it goes before the next': [mixed.paper, (paper: ExamPaper) => removeQuestion(paper, 'm-q1')],
  'a part’s last question goes, what stood before it goes to the part’s end': [mixed.paper, (paper: ExamPaper) => removeQuestion(paper, 'm-q2')],
  'a question goes to another part, its writing stays': [mixed.paper, (paper: ExamPaper) => moveQuestion(paper, 'm-q1', 'm-two', 1)],
  'a paragraph before a question goes to its part’s end': [mixed.paper, (paper: ExamPaper) => cutAfter(paper, 'm-before', 'm-end')],
  'a text is deleted, its neighbours stay': [mixed.paper, (paper: ExamPaper) => unwritten(paper, 'm-before')],
  'a part is copied with its writing': [mixed.paper, (paper: ExamPaper) => duplicatePart(paper, 'm-one').paper],
  'a question is copied with its choices and its key': [letters.paper, (paper: ExamPaper) => duplicateQuestion(paper, 's-b').paper],
  'a head question goes, its first letter heads the others': [letters.paper, (paper: ExamPaper) => removeQuestion(paper, 's-head')],
  'a head question moves with its letters': [letters.paper, (paper: ExamPaper) => moveQuestion(paper, 's-head', 's-two', 2)],
} satisfies Record<string, [ExamPaper, (paper: ExamPaper) => ExamPaper]>).map(([name, [before, change]]) => [name, () => ({ before, after: named(change(before), before) })]));

/** What a change leaves: the order of everything, the words, the gaps, the marks, and what points from one thing to another. */
export const expectedAfter = (paper: ExamPaper) => ({
  order: expectedDocument(paper).blocks.map((block) => block.id),
  words: Object.fromEntries((paper.freeBlocks ?? []).flatMap((block) => (block.kind === 'text' ? [[block.id, block.paragraphs]] : []))),
  gaps: expectedGaps(paper),
  scores: expectedScores(paper),
  keys: paper.parts.flatMap((part) => part.questions.flatMap((q) => (q.choices.length ? [{ question: q.id, choices: q.choices.map((choice) => choice.id), correct: q.correctChoiceId }] : []))),
});
