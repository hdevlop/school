import type { ExamPaper } from '@sms/contracts';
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

type Stored = { version: string; at: number; steps: readonly ExamPaper[] };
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
    return stored.steps.map(normalizePaper);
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
        storage.setItem(key, JSON.stringify({ version, at: now, steps: kept } satisfies Stored));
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

/** The browser's storage, or null where the page may not use it. */
export function browserUndoStorage(): UndoStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}
