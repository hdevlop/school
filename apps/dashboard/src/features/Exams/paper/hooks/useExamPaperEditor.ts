'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExamPaper, ExamPaperState } from '@sms/contracts';

/** How long typing must pause before the paper is saved. */
export const AUTOSAVE_DELAY_MS = 500;
/** The undoable steps kept: deletes, templates, imports and moves. */
export const UNDO_LIMIT = 40;

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'failed';

type Options = {
  initial: ExamPaper;
  /** Saves a paper and answers with its new state; null when the reader may not write. */
  save: ((paper: ExamPaper) => Promise<ExamPaperState>) | null;
  onSaved?: (state: ExamPaperState) => void;
};

/**
 * The paper being edited, its undo history and its autosave. Every change is
 * saved half a second after the last one, so there is never an unsaved state
 * to ask about; a failed save is kept and retried by the next change or the
 * Save button.
 */
export function useExamPaperEditor({ initial, save, onSaved }: Options) {
  const [paper, setPaper] = useState(initial);
  const current = useRef(initial);
  const history = useRef<ExamPaper[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const request = useRef<Promise<boolean> | null>(null);
  const saveRef = useRef(save);
  const onSavedRef = useRef(onSaved);
  useEffect(() => { saveRef.current = save; onSavedRef.current = onSaved; });

  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const write = saveRef.current;
    if (!write) return true;
    // One request at a time: a change made meanwhile is saved right after it.
    while (request.current) await request.current;
    let wrote = false;
    while (dirty.current) {
      dirty.current = false;
      setStatus('saving');
      request.current = write(current.current)
        .then((state) => { onSavedRef.current?.(state); return true; })
        .catch(() => { dirty.current = true; return false; })
        .finally(() => { request.current = null; });
      if (!(await request.current)) { setStatus('failed'); return false; }
      wrote = true;
    }
    if (wrote) { setStatus('saved'); setSavedAt(new Date()); }
    return true;
  }, []);

  const schedule = useCallback(() => {
    if (!saveRef.current) return;
    dirty.current = true;
    setStatus('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void flush(); }, AUTOSAVE_DELAY_MS);
  }, [flush]);

  const commit = useCallback((next: ExamPaper) => {
    current.current = next;
    setPaper(next);
    schedule();
  }, [schedule]);

  /** Applies a change; an undoable one (delete, template, import, move) can be taken back. */
  const change = useCallback((update: (paper: ExamPaper) => ExamPaper, options: { undoable?: boolean } = {}) => {
    const before = current.current;
    const next = update(before);
    if (next === before) return false;
    if (options.undoable) {
      history.current = [...history.current, before].slice(-UNDO_LIMIT);
      setCanUndo(true);
    }
    commit(next);
    return true;
  }, [commit]);

  const undo = useCallback(() => {
    const previous = history.current.pop();
    setCanUndo(history.current.length > 0);
    if (!previous) return false;
    commit(previous);
    return true;
  }, [commit]);

  // Leaving with a change not yet saved asks first; saved, the page closes freely.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!dirty.current && !request.current) return;
      void flush();
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [flush]);

  // A change still waiting when the builder closes is sent on the way out.
  useEffect(() => () => {
    if (dirty.current) void flush();
  }, [flush]);

  return { paper, change, undo, canUndo, status, savedAt, flush, latest: () => current.current };
}
