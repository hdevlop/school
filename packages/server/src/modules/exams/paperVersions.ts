import { createHash } from 'node:crypto';
import type { ExamPaper } from '@sms/contracts';

/** How long a paper is left before writing on it again is a new sitting, whose start is kept. */
export const SITTING_GAP_MS = 30 * 60_000;
/** The longest a sitting goes on before the paper is kept again, as it then is. */
export const SITTING_MAX_MS = 60 * 60_000;
/** Saved by hand again within this long, by the same person: the copy kept is the last one. */
export const SAVE_AGAIN_MS = 10 * 60_000;

/** A picture shorter than this, in characters, stays in the paper: its name would save nothing worth a row. */
const PICTURE_MIN = 1_000;
const PICTURE = /^data:image\//u;
const PICTURE_NAME = 'paper-picture:';

/** A time as the database keeps it, UTC without saying so. */
export const paperTime = (at: string) => Date.parse(/Z|[+-]\d\d(?::?\d\d)?$/u.test(at) ? at : `${at.replace(' ', 'T')}Z`);

export type PaperSitting = { paperUpdatedAt: string | null; paperSavedBy: string | null; paperSittingAt: string | null };

/** Whether a save begins a new sitting: another person's, one after a pause, or one that has gone on long enough. */
export function beginsSitting(last: PaperSitting, writer: string, now = Date.now()): boolean {
  if (!last.paperUpdatedAt || !last.paperSittingAt || last.paperSavedBy !== writer) return true;
  return now - paperTime(last.paperUpdatedAt) >= SITTING_GAP_MS || now - paperTime(last.paperSittingAt) >= SITTING_MAX_MS;
}

/** Whether anything is written on a paper, as `paperHasContent` asks the database: opening the builder saves one with nothing on it. */
export function hasPaperContent(paper: ExamPaper): boolean {
  return paper.parts.some((part) => part.questions.length > 0)
    || Boolean(paper.text?.body?.trim())
    || Boolean(paper.freeBlocks?.some((block) => block.kind !== 'text' || block.paragraphs.some((words) => words.trim())));
}

/** Every text of a value changed by `change`, the value itself left as it is. */
function mapTexts(value: unknown, change: (text: string) => string): unknown {
  if (typeof value === 'string') return change(value);
  if (Array.isArray(value)) return value.map((item) => mapTexts(item, change));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapTexts(item, change)]));
  return value;
}

/** The value written the same way whatever the order of its keys, which the database changes. */
function ordered(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(ordered);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)
      .sort(([one], [other]) => (one < other ? -1 : 1)).map(([key, item]) => [key, ordered(item)]));
  }
  return value;
}

const sum = (text: string) => createHash('sha256').update(text).digest('hex');

/** A paper as a version keeps it: its large pictures apart, each once, in the order of their names. */
export function packPaper(paper: ExamPaper) {
  const pictures = new Map<string, string>();
  const document = mapTexts(paper, (text) => {
    if (text.length < PICTURE_MIN || !PICTURE.test(text)) return text;
    const id = sum(text);
    pictures.set(id, text);
    return `${PICTURE_NAME}${id}`;
  }) as ExamPaper;
  return {
    document,
    digest: sum(JSON.stringify(ordered(document))),
    pictures: [...pictures].map(([id, data]) => ({ id, data })).sort((one, other) => (one.id < other.id ? -1 : 1)),
  };
}

/** The paper a version kept, its pictures back in their places. */
export function unpackPaper(document: ExamPaper, pictures: readonly { id: string; data: string }[]): ExamPaper {
  const byName = new Map(pictures.map(({ id, data }) => [`${PICTURE_NAME}${id}`, data]));
  return mapTexts(document, (text) => byName.get(text) ?? text) as ExamPaper;
}
