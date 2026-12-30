/**
 * What the teacher said of the exercises proposed (writingSuggestions), kept
 * in this browser: those put away on each paper, by the short name of their
 * words, never the words; and whether any are proposed at all. The paper has
 * nothing of it: putting them all away saves nothing.
 */

export type SuggestionStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const PUT_AWAY = 'sms.examPaper.suggestions.putAway';
const OFF = 'sms.examPaper.suggestions.off';
/** The papers remembered, the last written on first; and what is kept of each. */
export const PAPERS_KEPT = 60;
export const KEYS_KEPT = 200;

type Kept = [paper: string, keys: string[]][];

const isKept = (value: unknown): value is Kept => Array.isArray(value) && value.every((row) => Array.isArray(row) && row.length === 2
  && typeof row[0] === 'string' && Array.isArray(row[1]) && row[1].every((key) => typeof key === 'string'));

function read(storage: SuggestionStorage): Kept {
  try {
    const value: unknown = JSON.parse(storage.getItem(PUT_AWAY) ?? '[]');
    return isKept(value) ? value : [];
  } catch { return []; }
}

/** What was put away on a paper. */
export const readPutAway = (storage: SuggestionStorage, paper: string): string[] => read(storage).find(([id]) => id === paper)?.[1] ?? [];

/** Puts these away on a paper too, and gives all of its own. Storage refused, they are for this visit. */
export function putAway(storage: SuggestionStorage | null, paper: string, now: readonly string[], keys: readonly string[]): string[] {
  const kept = storage ? read(storage) : [];
  // Another tab may have put some away since.
  const all = [...new Set([...(kept.find(([id]) => id === paper)?.[1] ?? []), ...now, ...keys])].slice(-KEYS_KEPT);
  try { storage?.setItem(PUT_AWAY, JSON.stringify([[paper, all], ...kept.filter(([id]) => id !== paper)].slice(0, PAPERS_KEPT))); } catch { /* Not kept: for this visit. */ }
  return all;
}

export function readSuggesting(storage: SuggestionStorage | null) {
  try { return storage?.getItem(OFF) !== '1'; } catch { return true; }
}
export function writeSuggesting(storage: SuggestionStorage | null, on: boolean) {
  try { if (on) storage?.removeItem(OFF); else storage?.setItem(OFF, '1'); } catch { /* Not kept: for this visit. */ }
}

/** The parts of the page that show whether any are proposed: the paper, and the window that turns it on again. */
const listeners = new Set<() => void>();
export function onSuggesting(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export const tellSuggesting = () => { for (const listener of listeners) listener(); };
