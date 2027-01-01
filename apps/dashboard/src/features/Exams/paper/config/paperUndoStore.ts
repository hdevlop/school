import { questionItemPictures, type ExamPaper, type ExamPaperQuestion, type FreeBlock } from '@sms/contracts';
import { normalizePaper } from './examPaperModel';

/**
 * The builder's undo steps, kept in this browser so Ctrl Z still works after
 * the page reloads. Each exam's steps are stored with the save they lead up
 * to (the paper's `updatedAt`): opened again, the steps come back only if the
 * paper is still that save, so a change made since on another device or tab is
 * never overwritten by an old step.
 */

/** Steps not saved over for this long are dropped. */
export const UNDO_KEEP_DAYS = 14;
const PREFIX = 'sms.examPaper.undo.';
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * `images` holds each picture once, by the reference its questions keep in
 * place of it: forty steps of a paper with pictures would otherwise store
 * every picture forty times.
 */
type Stored = { version: string; at: number; steps: readonly ExamPaper[]; images?: Record<string, string> };

/** What a stored step's question keeps in place of its picture. */
const IMAGE_REF = '@image:';

/** Each step's pictures given by reference, and the pictures. */
function packImages(steps: readonly ExamPaper[]) {
  const ids = new Map<string, string>();
  const packed = steps.map((step) => mapImages(step, (src) => {
    let id = ids.get(src);
    if (!id) { id = `${IMAGE_REF}${ids.size}`; ids.set(src, id); }
    return id;
  }));
  return { steps: packed, images: Object.fromEntries([...ids].map(([src, id]) => [id, src])) };
}

/** The step with its pictures back; a reference that names none drops the picture. */
function unpackImages(step: ExamPaper, images: Record<string, string> | undefined): ExamPaper {
  return mapImages(step, (src) => (src.startsWith(IMAGE_REF) ? images?.[src] ?? null : src));
}

const mapBlocks = (blocks: readonly FreeBlock[], change: (src: string) => string | null) => blocks.flatMap((block): FreeBlock[] => {
  if (block.kind === 'image') {
    const src = change(block.src);
    return src === null ? [] : [{ ...block, src }];
  }
  if (block.kind !== 'table' || !block.pictures) return [block];
  const pictures = block.pictures.flatMap((picture) => { const src = change(picture.src); return src === null ? [] : [{ ...picture, src }]; });
  const { pictures: _had, ...table } = block;
  return [pictures.length ? { ...table, pictures } : table];
});

/**
 * The paper with each picture changed, a question's, its choices' and
 * matching rows', and the free writing's: null drops it. A paper without pictures is returned as it is.
 */
function mapImages(paper: ExamPaper, change: (src: string) => string | null): ExamPaper {
  const pictured = (blocks: readonly FreeBlock[] | undefined) => blocks?.some((block) => block.kind === 'image' || (block.kind === 'table' && block.pictures?.length));
  const written = pictured(paper.freeBlocks), aside = pictured(paper.wordHeader);
  if (!written && !aside && !paper.parts?.some((part) => part.questions?.some((question) => question.image || questionItemPictures(question).length))) return paper;
  return {
    ...paper,
    ...(written && { freeBlocks: mapBlocks(paper.freeBlocks!, change) }),
    ...(aside && { wordHeader: mapBlocks(paper.wordHeader!, change) }),
    parts: paper.parts.map((part) => ({
      ...part,
      questions: part.questions.map((question) => mapItemPictures(mapQuestionImage(question, change), change)),
    })),
  };
}

function mapQuestionImage(question: ExamPaperQuestion, change: (src: string) => string | null): ExamPaperQuestion {
  if (!question.image) return question;
  const src = change(question.image.src);
  if (src !== null) return { ...question, image: { ...question.image, src } };
  const { image: _dropped, pictureLine: _line, ...rest } = question;
  return rest;
}

/** One picture of a choice or a matching row changed, or the key taken away when it is dropped. */
function mapPicture<T extends object, K extends keyof T & string>(item: T, key: K, change: (src: string) => string | null): T {
  const src = item[key];
  if (typeof src !== 'string') return item;
  const changed = change(src);
  if (changed !== null) return { ...item, [key]: changed };
  const { [key]: _dropped, ...rest } = item;
  return rest as T;
}

function mapItemPictures(question: ExamPaperQuestion, change: (src: string) => string | null): ExamPaperQuestion {
  if (!questionItemPictures(question).length) return question;
  return {
    ...question,
    choices: question.choices.map((choice) => mapPicture(choice, 'picture', change)),
    pairs: question.pairs.map((pair) => mapPicture(mapPicture(pair, 'leftPicture', change), 'rightPicture', change)),
    // A line keeps its place in the list when its picture is dropped: the lines after it keep theirs.
    ...(question.linePictures && { linePictures: question.linePictures.map((src) => (src ? change(src) ?? '' : '')) }),
  };
}
type UndoStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

function parse(raw: string | null): Stored | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Stored>;
    if (typeof value.version !== 'string' || typeof value.at !== 'number' || !Array.isArray(value.steps)) return null;
    return value as Stored;
  } catch {
    return null;
  }
}

/** Drops every exam's steps older than `UNDO_KEEP_DAYS`, or unreadable. */
function prune(storage: UndoStorage, now: number) {
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (key?.startsWith(PREFIX)) keys.push(key);
  }
  for (const key of keys) {
    const stored = parse(storage.getItem(key));
    if (!stored || now - stored.at > UNDO_KEEP_DAYS * DAY_MS) storage.removeItem(key);
  }
}

/** The steps kept for this exam, if the paper is still the save they lead to. */
export function readUndoSteps(storage: UndoStorage, examId: string, version: string | null, now = Date.now()): ExamPaper[] {
  try {
    prune(storage, now);
    const stored = parse(storage.getItem(PREFIX + examId));
    if (!stored) return [];
    if (!version || stored.version !== version) {
      storage.removeItem(PREFIX + examId);
      return [];
    }
    return stored.steps.map((step) => normalizePaper(unpackImages(step, stored.images)));
  } catch {
    return [];
  }
}

/**
 * Keeps this exam's steps with the save they lead to. When the browser is out
 * of room, the oldest steps go first; none fitting, none are kept.
 */
export function writeUndoSteps(storage: UndoStorage, examId: string, version: string | null, steps: readonly ExamPaper[], now = Date.now()) {
  const key = PREFIX + examId;
  try {
    if (!version || steps.length === 0) {
      storage.removeItem(key);
      return;
    }
    let kept = steps;
    while (kept.length > 0) {
      try {
        const packed = packImages(kept);
        storage.setItem(key, JSON.stringify({ version, at: now, steps: packed.steps, ...(Object.keys(packed.images).length ? { images: packed.images } : {}) } satisfies Stored));
        return;
      } catch {
        kept = kept.slice(Math.ceil(kept.length / 2));
      }
    }
    storage.removeItem(key);
  } catch {
    // Storage turned off (private browsing, a policy): undo lasts until the page closes.
  }
}

const ASIDE = 'sms.examPaper.aside.';

/**
 * A draft its writer left without choosing between it and a newer copy (see
 * paperConflict): kept in this browser, and offered when the paper is opened
 * again. `key` names the writer and the exam: another account never sees it.
 */
export function keepAside(storage: UndoStorage, key: string, paper: ExamPaper, now = Date.now()): boolean {
  try {
    storage.setItem(ASIDE + key, JSON.stringify({ at: now, paper }));
    return true;
  } catch {
    // No room or no storage: the page asked before it closed.
    return false;
  }
}

/** The draft put aside, while it is not older than the undo steps may be. */
export function readAside(storage: UndoStorage, key: string, now = Date.now()): ExamPaper | null {
  try {
    const stored = JSON.parse(storage.getItem(ASIDE + key) ?? 'null') as { at?: unknown; paper?: ExamPaper } | null;
    if (typeof stored?.at === 'number' && now - stored.at <= UNDO_KEEP_DAYS * DAY_MS && Array.isArray(stored.paper?.parts)) return normalizePaper(stored.paper);
    dropAside(storage, key);
  } catch {
    dropAside(storage, key);
  }
  return null;
}

export function dropAside(storage: UndoStorage, key: string) {
  try { storage.removeItem(ASIDE + key); } catch { /* No storage, nothing kept. */ }
}

/** The browser's storage, or null where the page may not use it. */
export function browserUndoStorage(): UndoStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}
