import type { ExamPaperQuestion } from '@sms/contracts';
import { matchSeed, movePair, pairBeside, printedMoved, together, withPair, withPrintedOrder, type QuestionEdit } from '../config/paperEdits';
import type { FieldRow } from './PaperEditing';

/** Alt+↑ and Alt+↓, or the ribbon, in a row typed on the sheet: what moves, with what was typed in it (`typedIn`), one step to undo. */
type Move = FieldRow['move'];

/** A statement, a pair, an operation, a bar or a problem's question: its answer goes with it. */
export const movePairRow = (question: ExamPaperQuestion, pairId: string, typedIn: (typed: string) => QuestionEdit): Move => (delta) => (pairBeside(question, pairId, delta) === null ? null
  : { run: (edit, typed) => edit.question(question.id, together(typedIn(typed), movePair(pairId, delta))) });

/** An item of the copy's mixed order: its place there changes, not what it goes with. `at`: where it is printed. */
export const movePrinted = (question: ExamPaperQuestion, seed: string, count: number, at: number, typedIn: (typed: string) => QuestionEdit): Move => (delta) => {
  const order = printedMoved(question, seed, count, at, delta);
  return order && { run: (edit, typed) => edit.question(question.id, together(typedIn(typed), withPrintedOrder(order))) };
};
/** A word of a second column, mixed. */
export const moveMatched = (question: ExamPaperQuestion, pairId: string, side: 'left' | 'right', at: number): Move =>
  movePrinted(question, matchSeed(question), question.pairs.length, at, (typed) => withPair(pairId, side, typed));
