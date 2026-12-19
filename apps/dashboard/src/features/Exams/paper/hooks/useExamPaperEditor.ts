'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExamPaper, ExamPaperState } from '@sms/contracts';
import { browserUndoStorage, readUndoSteps, writeUndoSteps } from '../config/paperUndoStore';

/** How long typing must pause before the paper is saved. */
export const AUTOSAVE_DELAY_MS = 500;
/** The longest a change waits while typing goes on: it is saved by then anyway. */
export const AUTOSAVE_MAX_WAIT_MS = 3000;
/** The undo steps kept, and the redo ones. */
export const UNDO_LIMIT = 40;
/** How long a change waits for the one that finishes it (a paste over a selection), both one undo step. */
const JOIN_MS = 10_000;
/** Typing is one undo step while each change follows the one before within this long. */
export const TYPING_STEP_MS = 1000;

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'failed';

type Options = {
  initial: ExamPaper;
  /** Saves a paper and answers with its new state; null when the reader may not write. */
  save: ((paper: ExamPaper) => Promise<ExamPaperState>) | null;
  onSaved?: (state: ExamPaperState) => void;
  /** Keeps the undo steps in this browser across reloads: the exam, and the save `initial` is (its `updatedAt`). */
  keep?: { examId: string; version: string | null };
};

/**
 * The paper being edited, its undo history and its autosave. Every change is
 * a step Ctrl+Z takes back: an insert, a delete or a move one of its own,
 * typing one while it goes on without a pause, so an undo never takes away
 * more than the last thing done. Every change is saved half a second after the last one, and at least every three seconds
 * while typing goes on, so there is never an unsaved state
 * to ask about; a failed save is kept and retried by the next change or the
 * Save button. With `keep`, the undo steps outlive a reload (see paperUndoStore).
 */
export function useExamPaperEditor({ initial, save, onSaved, keep }: Options) {
  const [paper, setPaper] = useState(initial);
  const current = useRef(initial);
  const history = useRef<ExamPaper[]>([]);
  // The steps undone, taken back by redo until the next change; kept in this page only.
  const future = useRef<ExamPaper[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  // When the last change was typed, while its step is the last one: typing that follows goes into that step.
  const typedAt = useRef<number | null>(null);
  const typedField = useRef<string | undefined>(undefined);
  // A change only half of what the teacher did: the next one, made on it, goes into its step.
  const joins = useRef<{ paper: ExamPaper; at: number } | null>(null);
  const [canRedo, setCanRedo] = useState(false);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const waitingSince = useRef<number | null>(null);
  const request = useRef<Promise<boolean> | null>(null);
  const saveRef = useRef(save);
  const onSavedRef = useRef(onSaved);
  useEffect(() => { saveRef.current = save; onSavedRef.current = onSaved; });

  // The steps kept from before a reload; written again after every save, with the save they lead to.
  const examId = keep?.examId ?? null;
  const version = useRef(keep?.version ?? null);
  const remember = useCallback(() => {
    const storage = browserUndoStorage();
    if (storage && examId) writeUndoSteps(storage, examId, version.current, history.current);
  }, [examId]);
  useEffect(() => {
    const storage = browserUndoStorage();
    if (!storage || !examId) return;
    const steps = readUndoSteps(storage, examId, version.current);
    if (steps.length === 0 || history.current.length > 0) return;
    history.current = steps;
    setCanUndo(true);
  }, [examId]);

  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    waitingSince.current = null;
    const write = saveRef.current;
    if (!write) return true;
    // One request at a time: a change made meanwhile is saved right after it.
    while (request.current) await request.current;
    let wrote = false;
    while (dirty.current) {
      dirty.current = false;
      setStatus('saving');
      request.current = write(current.current)
        .then((state) => { version.current = state.updatedAt; remember(); onSavedRef.current?.(state); return true; })
        .catch(() => { dirty.current = true; return false; })
        .finally(() => { request.current = null; });
      if (!(await request.current)) { setStatus('failed'); return false; }
      wrote = true;
    }
    if (wrote) { setStatus('saved'); setSavedAt(new Date()); }
    // Another call saved this change already: the status still must not stay on "saving".
    else if (!dirty.current && !timer.current) setStatus((status) => (status === 'saving' ? 'saved' : status));
    return true;
  }, [remember]);

  const schedule = useCallback(() => {
    if (!saveRef.current) return;
    dirty.current = true;
    setStatus('saving');
    if (timer.current) clearTimeout(timer.current);
    const now = Date.now();
    waitingSince.current ??= now;
    const wait = Math.max(0, Math.min(AUTOSAVE_DELAY_MS, waitingSince.current + AUTOSAVE_MAX_WAIT_MS - now));
    timer.current = setTimeout(() => { void flush(); }, wait);
  }, [flush]);

  const commit = useCallback((next: ExamPaper) => {
    current.current = next;
    setPaper(next);
    schedule();
  }, [schedule]);

  /**
   * Applies a change, a step Ctrl+Z takes back. `undoable` makes it a step of its own (an insert, a delete, a
   * move, a template); without it, a change made while typing goes on joins the typing's step. `joined` has the
   * change after it join its step.
   */
  const change = useCallback((update: (paper: ExamPaper) => ExamPaper, options: { undoable?: boolean; typingId?: string; joined?: boolean } = {}) => {
    const before = current.current;
    const next = update(before);
    if (next === before) return false;
    // Any change, typing included, starts a new branch: what was undone cannot come back over it.
    if (future.current.length > 0) { future.current = []; setCanRedo(false); }
    const now = Date.now();
    const half = joins.current;
    joins.current = options.joined ? { paper: next, at: now } : null;
    const finishes = half?.paper === before && now - half.at < JOIN_MS;
    const typing = !options.undoable && typedField.current === options.typingId && typedAt.current !== null && now - typedAt.current < TYPING_STEP_MS;
    if (!typing && !finishes) {
      history.current = [...history.current, before].slice(-UNDO_LIMIT);
      setCanUndo(true);
    }
    typedField.current = options.typingId;
    typedAt.current = options.undoable ? null : now;
    commit(next);
    return true;
  }, [commit]);

  const undo = useCallback(() => {
    typedAt.current = null;
    const previous = history.current.pop();
    setCanUndo(history.current.length > 0);
    if (!previous) return false;
    future.current = [...future.current, current.current].slice(-UNDO_LIMIT);
    setCanRedo(true);
    commit(previous);
    return true;
  }, [commit]);

  /** Takes back the last undo, while no change was made since. */
  const redo = useCallback(() => {
    typedAt.current = null;
    const next = future.current.pop();
    setCanRedo(future.current.length > 0);
    if (!next) return false;
    history.current = [...history.current, current.current].slice(-UNDO_LIMIT);
    setCanUndo(true);
    commit(next);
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

  /** The paper was saved elsewhere unchanged (a publish): the kept steps now lead to that save. */
  const adopt = useCallback((nextVersion: string | null) => {
    version.current = nextVersion;
    remember();
  }, [remember]);

  return { paper, change, undo, redo, canUndo, canRedo, status, savedAt, flush, adopt, latest: () => current.current };
}
