import { EXAM_PAPER_LIMITS, freeTextFits, type ExamPaper, type FreeTextBlock } from '@sms/contracts';
import { exerciseNumber, framedHeading } from './exerciseNames';
import {
  findQuestion, groupPoints, groupTarget, isSubQuestion, partScore, pointsMissing, scoredPoints, scoreSections, scoresParts, questionLetters, roundHalf, subQuestionsOf, updatePart, updateQuestion,
} from './examPaperModel';
import { withWritingBlock } from './paperFreeText';
import { cellWriting, withCellWriting } from './tableWriting';
import { formatWriting, freeValue, paragraphStyle, replaceWriting } from './writingFormat';
import { DIGITS, digitsOf, writtenAmount, writtenPoints } from './writtenPoints';

/**
 * A mark changed where it is printed. Each has one place it is kept: a
 * question's points, an exercise's or a part's target, an instruction's points,
 * or the words of a table that frames an exercise (« Exercice 2 : … (3 pts) »).
 */
export type MarkTarget =
  | { kind: 'question'; questionId: string }
  | { kind: 'part'; partId: string }
  | { kind: 'writing'; blockId: string; paragraph: number }
  | { kind: 'framed'; blockId: string };

export type MarkRefusal = 'number' | 'half' | 'max' | 'zero' | 'required';

export type PaperMark = {
  /** Null: still to give, or for a target, none set. */
  value: number | null;
  max: number;
  /** Set on an exercise or a part: what its questions add up to, beside the target `value` is. `of`: each one's, by its letter. */
  sum?: number;
  of?: { label: string; points: number }[];
  /** 0 is a mark of its own, not one still to give. */
  zero: boolean;
  /** Printed in the paper's own words: it cannot be left without one. */
  required: boolean;
};

const NUMBER = new RegExp(`^(?:${DIGITS}+(?:[.,٫]${DIGITS}+)?|[.,٫]${DIGITS}+)$`, 'u');

/** A mark as typed: « 1,5 », « 1.5 », « ١٫٥ »; nothing typed is no mark, which is not 0. What is not a mark yet, « 1, », is refused and changes nothing. */
export function readMark(text: string, mark: Pick<PaperMark, 'max' | 'zero' | 'required'>): { value: number | null } | { refused: MarkRefusal } {
  const typed = text.trim();
  if (!typed) return mark.required ? { refused: 'required' } : { value: null };
  if (!NUMBER.test(typed)) return { refused: 'number' };
  const value = digitsOf(typed);
  if (!Number.isInteger(value * 2)) return { refused: 'half' };
  if (value > mark.max) return { refused: 'max' };
  if (value === 0 && !mark.zero) return { refused: 'zero' };
  return { value };
}

/** The cell and the line of a framed exercise's heading, with the marks written there; null where it gives none. */
function framedMark(paper: ExamPaper, blockId: string) {
  const block = paper.freeBlocks?.find((item) => item.id === blockId);
  const heading = block && framedHeading(block);
  if (!heading || block.kind !== 'table' || exerciseNumber(heading) === null || !writtenPoints(heading)) return null;
  for (const [row, cells] of block.rows.entries()) {
    const column = cells.findIndex((cell) => cell.split('\n').includes(heading));
    if (column < 0) continue;
    const lines = cells[column].split('\n');
    const start = lines.slice(0, lines.indexOf(heading)).reduce((at, line) => at + line.length + 1, 0);
    return { block, heading, cell: { row, column }, start, mark: writtenPoints(heading)! };
  }
  return null;
}

const textBlock = (paper: ExamPaper, blockId: string) => paper.freeBlocks?.find((block): block is FreeTextBlock => block.id === blockId && block.kind === 'text');

/** What a mark is now; null when it is gone, or was never one. */
export function markAt(paper: ExamPaper, target: MarkTarget): PaperMark | null {
  const { points: max, totalPoints } = EXAM_PAPER_LIMITS;
  if (target.kind === 'question') {
    const place = findQuestion(paper, target.questionId);
    if (!place) return null;
    const { part, index, question } = place;
    const subs = isSubQuestion(part, index) ? [] : subQuestionsOf(part, index);
    if (!subs.length) return { value: pointsMissing(question) ? null : question.points, max, zero: true, required: false };
    const letters = questionLetters(paper);
    return {
      value: groupTarget(part, index), max, zero: false, required: false, sum: groupPoints(part, index),
      of: [...(question.points > 0 ? [{ label: '', points: question.points }] : []), ...subs.map(({ id, points }) => ({ label: letters.get(id) ?? '', points }))],
    };
  }
  if (target.kind === 'part') {
    const part = paper.parts.find(({ id }) => id === target.partId);
    return part ? { value: part.planned > 0 ? roundHalf(part.planned) : null, max: totalPoints, zero: false, required: false, sum: partScore(paper, part) } : null;
  }
  if (target.kind === 'framed') {
    const found = framedMark(paper, target.blockId);
    return found && { value: found.mark.value, max, zero: false, required: true };
  }
  const block = textBlock(paper, target.blockId);
  if (!block || target.paragraph >= freeValue(block).split('\n').length) return null;
  return { value: paragraphStyle(block, target.paragraph).points ?? null, max, zero: false, required: false };
}

/** The paper with that mark changed, null leaving none; the same paper when nothing changes, or it no longer fits. */
export function withMark(paper: ExamPaper, target: MarkTarget, value: number | null): ExamPaper {
  const now = markAt(paper, target);
  if (!now || now.value === value) return paper;
  if (target.kind === 'question') {
    if (now.sum !== undefined) {
      return updateQuestion(paper, target.questionId, ({ planned: _planned, ...question }) => (value === null ? question : { ...question, planned: value }));
    }
    return updateQuestion(paper, target.questionId, ({ ungraded: _ungraded, ...question }) => ({ ...question, points: value ?? 0, ...(value === 0 ? { ungraded: true } : {}) }));
  }
  if (target.kind === 'part') return updatePart(paper, target.partId, { planned: value ?? 0 });
  if (target.kind === 'framed') {
    const { block, heading, cell, start } = framedMark(paper, target.blockId)!;
    const amount = value === null ? null : writtenAmount(heading, value);
    if (!amount) return paper;
    const next = withCellWriting(block, cell, replaceWriting(cellWriting(block, cell), { start: start + amount.start, end: start + amount.end }, amount.text));
    const freeBlocks = paper.freeBlocks!.map((item) => (item === block ? next : item));
    return freeTextFits(freeBlocks) ? { ...paper, freeBlocks } : paper;
  }
  const block = textBlock(paper, target.blockId)!;
  const start = freeValue(block).split('\n').slice(0, target.paragraph).reduce((at, line) => at + line.length + 1, 0);
  return withWritingBlock(paper, formatWriting(block, { start, end: start }, { points: value })) ?? paper;
}

/**
 * The mark written where a click went in the paper's words: an instruction's
 * that its own words give, or a framed exercise's. One nobody linked, « (2 pts) »
 * typed in a sentence, is words.
 */
export function writtenMarkAt(paper: ExamPaper, at: { blockId: string; start: number; cell?: { row: number; column: number } }): MarkTarget | null {
  if (at.cell) {
    const found = framedMark(paper, at.blockId);
    const on = found && found.cell.row === at.cell.row && found.cell.column === at.cell.column && at.start >= found.start + found.mark.start && at.start <= found.start + found.mark.end;
    return on ? { kind: 'framed', blockId: at.blockId } : null;
  }
  const block = textBlock(paper, at.blockId);
  if (!block) return null;
  const text = freeValue(block);
  const paragraph = text.slice(0, at.start).split('\n').length - 1;
  if (!paragraphStyle(block, paragraph).pointsWritten) return null;
  const base = text.lastIndexOf('\n', at.start - 1) + 1;
  const mark = writtenPoints(text.split('\n')[paragraph]);
  return mark && at.start >= base + mark.start && at.start <= base + mark.end ? { kind: 'writing', blockId: at.blockId, paragraph } : null;
}

/** Each question whose marks another total changes, before and after, and whether its share had to be rounded to a half point. */
export function rescaledMarks(before: ExamPaper, after: ExamPaper, total: number) {
  const now = new Map(after.parts.flatMap((part) => part.questions.map((question) => [question.id, question.points] as const)));
  const scored = scoresParts(before) ? scoreSections(before)[0] : before.parts;
  const rows = scored.flatMap((part) => part.questions.filter((question) => question.points > 0)
    .map((question) => ({ partIndex: before.parts.indexOf(part), questionId: question.id, before: question.points, after: now.get(question.id) ?? question.points })));
  const changed = rows.filter((row) => row.before !== row.after);
  const from = rows.reduce((sum, row) => sum + row.before, 0);
  const to = roundHalf(total - (scoredPoints(before) - from));
  return changed.map((row) => ({ ...row, rounded: total > 0 && from > 0 && Math.abs(row.before * (to / from) - row.after) > 1e-9 }));
}
