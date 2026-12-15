import {
  EXAM_PAPER_LIMITS, EXAM_PAPER_SPACING_VALUES, EXAM_PAPER_TEXT_SIZE_VALUES,
  type ExamPaperHeader, type ExamPaperQuestion, type ExamPaperSpacing, type ExamPaperTextSize,
} from '@sms/contracts';
import { choiceShown, rowShown } from './examPaperModel';
import { printedSentences } from './paperEdits';

/** The paper's own text size: its header's, or normal. */
export const paperTextSize = (header: Pick<ExamPaperHeader, 'textSize'>): ExamPaperTextSize => header.textSize ?? 'normal';

/** The size a question prints at: its own, or the paper's. */
export const questionTextSize = (question: Pick<ExamPaperQuestion, 'textSize'>, header: Pick<ExamPaperHeader, 'textSize'>): ExamPaperTextSize =>
  question.textSize ?? paperTextSize(header);

/**
 * The question one size larger or smaller, as the change to make to it; null
 * at either end of the scale. Back at the paper's size it keeps none of its
 * own, so it follows the paper when the paper's size changes.
 */
export function textSizeStep(
  question: Pick<ExamPaperQuestion, 'textSize'>, header: Pick<ExamPaperHeader, 'textSize'>, delta: -1 | 1,
): Pick<ExamPaperQuestion, 'textSize'> | null {
  const next: ExamPaperTextSize | undefined = EXAM_PAPER_TEXT_SIZE_VALUES[EXAM_PAPER_TEXT_SIZE_VALUES.indexOf(questionTextSize(question, header)) + delta];
  if (!next) return null;
  return { textSize: next === paperTextSize(header) ? undefined : next };
}

/** The whole paper one size larger or smaller, from the bar with no question chosen; null at either end. */
export function paperTextSizeStep(header: Pick<ExamPaperHeader, 'textSize'>, delta: -1 | 1): Pick<ExamPaperHeader, 'textSize'> | null {
  const next: ExamPaperTextSize | undefined = EXAM_PAPER_TEXT_SIZE_VALUES[EXAM_PAPER_TEXT_SIZE_VALUES.indexOf(paperTextSize(header)) + delta];
  return next ? { textSize: next } : null;
}

/** The paper's room between questions, one step tighter or airier; null at either end. */
export function paperSpacingStep(header: Pick<ExamPaperHeader, 'spacing'>, delta: -1 | 1): Pick<ExamPaperHeader, 'spacing'> | null {
  const next: ExamPaperSpacing | undefined = EXAM_PAPER_SPACING_VALUES[EXAM_PAPER_SPACING_VALUES.indexOf(header.spacing ?? 'normal') + delta];
  return next ? { spacing: next } : null;
}

/** The room after a question, in writing lines, one more or one fewer; null past 0 or the limit. */
export function spaceAfterStep(question: Pick<ExamPaperQuestion, 'spaceAfter'>, delta: -1 | 1): Pick<ExamPaperQuestion, 'spaceAfter'> | null {
  const next = (question.spaceAfter ?? 0) + delta;
  if (next < 0 || next > EXAM_PAPER_LIMITS.spaceAfter) return null;
  return { spaceAfter: next === 0 ? undefined : next };
}

/**
 * How many items of the question can print several to a line: the fill-in or
 * mark lines under its instruction (the prompt's first line), the rows to
 * transform, the true/false statements, the sentences to order, the answers
 * to choose. 0 for a type whose items have a layout of their own (a table,
 * matching columns, a picture's names).
 */
export function lineItemCount(question: ExamPaperQuestion): number {
  switch (question.type) {
    case 'fill_blank':
    case 'mark':
      return question.prompt.split('\n').length - 1;
    case 'transform':
    case 'true_false':
      return question.pairs.filter(rowShown).length;
    case 'reorder':
      return printedSentences(question).length;
    case 'mcq':
      return question.choices.filter(choiceShown).length;
    default:
      return 0;
  }
}

/** Whether the paper lays out the question's items several to a line: two or more of them to place. */
export const takesPerLine = (question: ExamPaperQuestion) => lineItemCount(question) >= 2;

/** Items per line a teacher may choose; `auto` keeps none, and the type lays them out. */
export const PER_LINE_CHOICES = ['auto', ...Array.from({ length: EXAM_PAPER_LIMITS.perLine }, (_, index) => String(index + 1))] as const;

/** The question's choice, as PER_LINE_CHOICES name it. */
export const perLineChoice = (question: Pick<ExamPaperQuestion, 'perLine'>): string => (question.perLine ? String(question.perLine) : 'auto');

/** The change a choice makes: auto keeps none. */
export const perLineChange = (choice: string): Pick<ExamPaperQuestion, 'perLine'> => {
  const count = Number(choice);
  return { perLine: Number.isInteger(count) && count >= 1 && count <= EXAM_PAPER_LIMITS.perLine ? count : undefined };
};
