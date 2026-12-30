import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ExamPaper } from '@sms/contracts';
import { browserUndoStorage } from '../config/paperUndoStore';
import { onSuggesting, putAway, readPutAway, readSuggesting, tellSuggesting, writeSuggesting } from '../config/suggestionStore';
import { broughtBy, readSuggestions, type SuggestionReading } from '../config/writingSuggestions';

/** How long the writing must rest before it is read; a paper long to read waits longer, so that reading never shows in the typing. */
export const SUGGEST_PAUSE_MS = 1200;
const REST_PER_READING = 10;

/** Whether exercises are proposed in this browser, and how to change it. */
export function useSuggesting(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(onSuggesting, () => readSuggesting(browserUndoStorage()), () => true);
  const set = useCallback((next: boolean) => { writeSuggesting(browserUndoStorage(), next); tellSuggesting(); }, []);
  return [on, set];
}

/** Run when the page has nothing better to do; gives how not to. */
function whenIdle(run: () => void) {
  if (typeof window.requestIdleCallback !== 'function') { run(); return () => {}; }
  const id = window.requestIdleCallback(run, { timeout: 1000 });
  return () => window.cancelIdleCallback(id);
}

/**
 * The exercises proposed on the paper being written: read after a pause, on
 * this device, from the paper as it is then. Reading changes nothing: not the
 * paper, its undo steps, its saves nor the caret.
 */
export function useWritingSuggestions({ paperId, paper, latest, enabled }: { paperId: string; paper: ExamPaper; latest: () => ExamPaper; enabled: boolean }) {
  const [on, setOn] = useSuggesting();
  const active = enabled && on;
  const [found, setFound] = useState<SuggestionReading | null>(null);
  const [away, setAway] = useState<readonly string[]>(() => { const storage = browserUndoStorage(); return storage ? readPutAway(storage, paperId) : []; });
  const spent = useRef(0);
  // The paper before a question of it was made ordinary writing again: what that brings is not proposed.
  const before = useRef<ExamPaper | null>(null);

  const ignore = useCallback((keys: readonly string[]) => {
    if (keys.length) setAway((now) => putAway(browserUndoStorage(), paperId, now, keys));
  }, [paperId]);
  const read = useCallback(() => {
    const now = latest();
    const started = performance.now();
    if (before.current) { ignore(broughtBy(before.current, now)); before.current = null; }
    setFound(readSuggestions(now));
    spent.current = performance.now() - started;
  }, [ignore, latest]);

  // Only the writing and the questions are read: a change of the page's look or of the header asks for nothing.
  const { freeBlocks, parts } = paper;
  useEffect(() => {
    if (!active) return;
    let cancel = () => {};
    const timer = window.setTimeout(() => { cancel = whenIdle(read); }, Math.max(SUGGEST_PAUSE_MS, spent.current * REST_PER_READING));
    return () => { window.clearTimeout(timer); cancel(); };
  }, [active, freeBlocks, parts, read]);

  const suggestions = useMemo(() => (active && found ? found.suggestions.filter(({ key }) => !away.includes(key)) : []), [active, away, found]);
  return {
    reading: found, suggestions, ignore, read, setOn,
    /** Told of the paper just before a question is made writing. */
    detaching: useCallback((paper: ExamPaper) => { before.current ??= paper; }, []),
  };
}
