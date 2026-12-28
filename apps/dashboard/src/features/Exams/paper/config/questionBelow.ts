import type { ExamPaper, ExamPaperPart, ExamPaperQuestion, FreeBlock } from '@sms/contracts';
import { exerciseNumber } from './exerciseNames';
import { writingAt, type FreeSelection } from './paperFreeText';

/**
 * What stands under a question and is answered on there: a drawing to label, a
 * table to fill in. A paper keeps it as writing before the next question, so
 * the question it belongs to is known by what it is, here and only here.
 */

/** Whether a question has nowhere of its own to answer: what is under it is for that. */
const answeredElsewhere = (question: ExamPaperQuestion) =>
  ['short_answer', 'label', 'writing'].includes(question.type) && !question.lines && !question.image;

/** Whether a question is answered on this block, which stands right under it: a drawing or a table, which is no other exercise. */
export function answeredOn(question: ExamPaperQuestion, block: FreeBlock): boolean {
  if (!answeredElsewhere(question)) return false;
  if (block.kind === 'table') return exerciseNumber(block.rows.flat().find((cell) => cell.trim()) ?? '') === null;
  return block.kind === 'image' && !('over' in block) && !block.foot;
}

/** The writing that is the question's at `index`: the drawing or the table right under it, and the answer lines under that, or under it. */
export function belowQuestion(paper: ExamPaper, part: ExamPaperPart, index: number): FreeBlock[] {
  const question = part.questions[index];
  if (!question || !answeredElsewhere(question)) return [];
  const under = writingAt(paper, part.id, part.questions[index + 1]?.id ?? null);
  let end = under[0] && answeredOn(question, under[0]) ? 1 : 0;
  while (under[end]?.kind === 'lines') end += 1;
  return under.slice(0, end);
}

/**
 * A place on the paper for a question or saved writing, never between a
 * question and what it is answered on: a caret there goes under it.
 */
export function pastBelow(paper: ExamPaper, at: FreeSelection): FreeSelection {
  const part = paper.parts.find((item) => item.id === at.partId);
  if (!part) return at;
  const next = at.beforeQuestionId === null ? part.questions.length : part.questions.findIndex((question) => question.id === at.beforeQuestionId);
  const held = belowQuestion(paper, part, next - 1);
  const block = held.findIndex(({ id }) => id === (at.id ?? at.beforeBlockId));
  // On its last block, the place is under it already.
  if (block < 0 || (at.id && block === held.length - 1)) return at;
  const after = writingAt(paper, at.partId, at.beforeQuestionId)[held.length];
  return { partId: at.partId, beforeQuestionId: at.beforeQuestionId, ...(after ? { beforeBlockId: after.id } : {}), start: 0, end: 0 };
}

/** The writing that goes with the questions from `first` to `last`, moved together: what stands between them, and what is the last one's. */
export const writingOf = (paper: ExamPaper, part: ExamPaperPart, first: number, last: number) => ({
  inside: part.questions.slice(first + 1, last + 1).flatMap((question) => writingAt(paper, part.id, question.id)),
  below: belowQuestion(paper, part, last),
});
