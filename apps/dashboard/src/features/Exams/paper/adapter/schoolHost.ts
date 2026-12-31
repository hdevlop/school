import { isPointStep, EXAM_PAPER_LIMITS, FREE_LINES, FREE_LINES_RULING_VALUES } from '@sms/contracts';
import type { EditorDocument, EditorHost, Json, PayloadProblem } from 'najm-editor';
import { newPaperId } from '@/features/Exams/paper/config/examPaperModel';
import { copiedWords } from './copied';

/**
 * What School adds to `najm-editor`'s documents (step E10b of the reusable
 * editor plan). A part, a question and an answer area are blocks of School's
 * own; a paragraph's marks are its `school.points` annotation.
 *
 * A part or a question is a reference to the paper, never a copy: its block
 * holds its id alone, so no prompt, answer or mark of it enters the document,
 * its history, its clipboard or a file made of it. A copied one names the one
 * it was copied from (`from`), for the paper to copy with new ids, from what
 * it was then (`copied.ts`).
 */
export const SCHOOL_TYPES = {
  header: 'school.header', text: 'school.text', part: 'school.part', question: 'school.question', answerArea: 'school.answerArea', points: 'school.points', written: 'school.written',
} as const;

/** A block's id names its kind: the paper's ids are unique among blocks and among questions, not between the two. */
export const BLOCK_ID = { header: 'header', text: 'text', free: 'free:', part: 'part:', question: 'q:' } as const;

/**
 * The paper's header and its reading text stand first, in this order, as on
 * the paper: blocks with nothing in them, drawn from the paper, never
 * deleted, written over or copied anywhere else.
 */
const FIXED = [SCHOOL_TYPES.header, SCHOOL_TYPES.text] as const;
const fixedAt = (type: typeof FIXED[number]) => (document: EditorDocument, index: number) => {
  const before = document.blocks.slice(0, index);
  return type === SCHOOL_TYPES.header ? index === 0 : before.length === 1 && before[0].kind === 'extension' && before[0].type === SCHOOL_TYPES.header;
};

const isObject = (value: Json): value is { [key: string]: Json } => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * School keeps the original part and question IDs in the extension data. Only
 * the editor's block names need ASCII. The separate prefix cannot collide with
 * q: or part:, and 24 UTF-16 units fit under the editor's 128-character limit.
 */
export function documentBlockId(key: string): string {
  if (/^[a-zA-Z0-9_.:-]+$/u.test(key)) return key;
  return 'encoded:' + key.split('').map((unit) => unit.charCodeAt(0).toString(16).padStart(4, '0')).join('');
}

/** Restore the paper's key when the editor reports the blocks on a page. */
export function paperBlockId(id: string): string {
  if (!id.startsWith('encoded:')) return id;
  return id.slice('encoded:'.length).replace(/[0-9a-f]{4}/gu, (unit) => String.fromCharCode(parseInt(unit, 16)));
}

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
const anId = (value: Json) => typeof value === 'string' && value.length > 0 && value.length <= EXAM_PAPER_LIMITS.id && value.trim() === value;

/** A reference's copy: a new id of its own, and the one it was copied from. */
const copied = (field: 'partId' | 'questionId') => (data: Json): Json => {
  const own = isObject(data) ? data[field] : null;
  // A copy of a copy is of that copy: it may have been changed since.
  return { [field]: newPaperId(), ...(typeof own === 'string' ? { from: own } : {}) };
};

export const schoolHost: EditorHost = {
  extensions: {
    ...Object.fromEntries(FIXED.map((type) => [type, {
      version: 1,
      check: (data: Json) => fields(data, {}),
      removable: () => false,
      place: fixedAt(type),
      // What follows the header or the reading text starts after it, never on a page of its own before it.
      layout: () => ({ keepNext: true }),
    }])),
    [SCHOOL_TYPES.part]: {
      version: 1,
      check: (data) => fields(data, { partId: anId }, { from: anId }),
      copy: copied('partId'),
      text: (data) => copiedWords.part((data as { partId: string }).partId),
      // A part's title is a heading: never the last line of a page.
      layout: () => ({ keepNext: true }),
    },
    [SCHOOL_TYPES.question]: {
      version: 1,
      check: (data) => fields(data, { questionId: anId }, { from: anId, keep: (value) => value === true }),
      copy: copied('questionId'),
      text: (data) => copiedWords.question((data as { questionId: string }).questionId),
      // Answered on what is under it (`toDocument`): never cut from it by the end of a page.
      layout: (data) => ((data as { keep?: boolean }).keep ? { keepNext: true } : {}),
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
    [SCHOOL_TYPES.points]: (value) => (typeof value === 'number' && value >= 0 && value <= EXAM_PAPER_LIMITS.points && isPointStep(value)
      ? [] : [{ path: '', message: `must be quarter points, at most ${EXAM_PAPER_LIMITS.points}` }]),
    // The paragraph's words give its marks: they are not drawn a second time.
    [SCHOOL_TYPES.written]: (value) => (value === true ? [] : [{ path: '', message: 'must be true' }]),
  },
  newId: () => `${BLOCK_ID.free}${newPaperId()}`,
  // The first page has the school's header: the page's running header starts on the second, as on the paper.
  firstPageHeader: false,
};
