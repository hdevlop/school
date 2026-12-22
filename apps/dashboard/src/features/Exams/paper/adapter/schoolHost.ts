import { EXAM_PAPER_LIMITS, FREE_LINES, FREE_LINES_RULING_VALUES } from '@sms/contracts';
import type { EditorHost, Json, PayloadProblem } from 'najm-editor';
import { newPaperId } from '@/features/Exams/paper/config/examPaperModel';

/**
 * What School adds to `najm-editor`'s documents (step E10b of the reusable
 * editor plan). A part, a question and an answer area are blocks of School's
 * own; a paragraph's marks are its `school.points` annotation.
 *
 * A part or a question is a reference to the paper, never a copy: its block
 * holds its id alone, so no prompt, answer or mark of it enters the document,
 * its history, its clipboard or a file made of it. A copied one names the one
 * it was copied from (`from`), for the paper to copy with new ids.
 */
export const SCHOOL_TYPES = { part: 'school.part', question: 'school.question', answerArea: 'school.answerArea', points: 'school.points' } as const;

/** A block's id names its kind: the paper's ids are unique among blocks and among questions, not between the two. */
export const BLOCK_ID = { free: 'free:', part: 'part:', question: 'q:' } as const;

const isObject = (value: Json): value is { [key: string]: Json } => typeof value === 'object' && value !== null && !Array.isArray(value);
const ID = /^[\w-]{1,64}$/u;

/** A payload of exactly these fields, the optional ones checked when there. */
function fields(data: Json, needed: Record<string, (value: Json) => boolean>, optional: Record<string, (value: Json) => boolean> = {}): PayloadProblem[] {
  if (!isObject(data)) return [{ path: '', message: 'must be an object' }];
  const problems: PayloadProblem[] = [];
  for (const [key, fits] of Object.entries(needed)) if (!(key in data) || !fits(data[key])) problems.push({ path: key, message: 'is missing or not right' });
  for (const [key, value] of Object.entries(data)) {
    const fits = needed[key] ?? optional[key];
    if (!fits) problems.push({ path: key, message: 'is not a field' });
    else if (key in optional && !fits(value)) problems.push({ path: key, message: 'is not right' });
  }
  return problems;
}
const anId = (value: Json) => typeof value === 'string' && ID.test(value);

/** A reference's copy: a new id of its own, and the one it was copied from. */
const copied = (field: 'partId' | 'questionId') => (data: Json): Json => {
  const own = isObject(data) ? data[field] : null;
  // A copy of a copy is of the same original: the paper has no other.
  const from = isObject(data) && typeof data.from === 'string' ? data.from : own;
  return { [field]: newPaperId(), ...(typeof from === 'string' ? { from } : {}) };
};

export const schoolHost: EditorHost = {
  extensions: {
    [SCHOOL_TYPES.part]: {
      version: 1,
      check: (data) => fields(data, { partId: anId }, { from: anId }),
      copy: copied('partId'),
      // A part's title is a heading: never the last line of a page.
      layout: () => ({ keepNext: true }),
    },
    [SCHOOL_TYPES.question]: {
      version: 1,
      check: (data) => fields(data, { questionId: anId }, { from: anId }),
      copy: copied('questionId'),
    },
    [SCHOOL_TYPES.answerArea]: {
      version: 1,
      check: (data) => fields(data, {
        count: (value) => typeof value === 'number' && Number.isInteger(value) && value >= FREE_LINES.min && value <= FREE_LINES.max,
        ruling: (value) => typeof value === 'string' && (FREE_LINES_RULING_VALUES as readonly string[]).includes(value),
      }, { keep: (value) => value === true }),
    },
  },
  annotations: {
    [SCHOOL_TYPES.points]: (value) => (typeof value === 'number' && value > 0 && value <= EXAM_PAPER_LIMITS.points && Number.isInteger(value * 2)
      ? [] : [{ path: '', message: `must be half points, more than 0, at most ${EXAM_PAPER_LIMITS.points}` }]),
  },
  newId: () => `${BLOCK_ID.free}${newPaperId()}`,
};
