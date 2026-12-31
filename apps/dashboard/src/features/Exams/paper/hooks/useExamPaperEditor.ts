'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { examPaperPieces, type ExamPaper, type ExamPaperReplacement, type ExamPaperRevision, type ExamPaperState } from '@sms/contracts';
import { isConflictError } from '@/services/apiError';
import { alike } from '../adapter/alike';
import { staysOpenable } from '../adapter/opensInEditor';
import { normalizePaper, questionCount, withScoreGroups } from '../config/examPaperModel';
import { withoutWrittenLook } from '../config/linesBeside';
import { revisionOver, type NewerCopy, type PaperConflict } from '../config/paperConflict';
import { withWrittenMarks } from '../config/paperFreeText';
import { browserUndoStorage, keepAside, readUndoSteps, writeUndoSteps } from '../config/paperUndoStore';

/** How long typing must pause before the paper is saved. */
export const AUTOSAVE_DELAY_MS = 500;
/** The longest a change waits while typing goes on: it is saved by then anyway. */
export const AUTOSAVE_MAX_WAIT_MS = 3000;
/** The undo steps kept, and the redo ones. */
export const UNDO_LIMIT = 40;
/** Typing is one undo step while each change follows the one before within this long. */
export const TYPING_STEP_MS = 1000;

/** The saves whose answer was lost that are remembered, to know them again. */
const UNSURE_LIMIT = 20;
/** How often a refused save is sent again when what is newer is the page's own. */
const OWN_RETRIES = 3;

/** `conflict`: a newer copy was saved elsewhere, and nothing more is saved until the writer chooses. */
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'failed' | 'conflict';
type Outcome = 'saved' | 'failed' | 'conflict' | 'own';

type Options = {
  initial: ExamPaper;
  /** Saves a paper over the save `revision` names and answers with its new state; null when the reader may not write. */
  save: ((paper: ExamPaper, revision: ExamPaperRevision) => Promise<ExamPaperState>) | null;
  /** What was saved elsewhere since a revision, once a save over it is refused. */
  newer?: (revision: ExamPaperRevision) => Promise<PaperConflict | null>;
  /** The paper as the server keeps it, with its exam's own name, level and total: a page knows its own saves by it. */
  asSaved?: (paper: ExamPaper) => ExamPaper;
  /** A newer copy was found: the writer is asked. */
  onConflict?: () => void;
  /** This page is from a build too old for the paper: nothing it writes is saved until it is loaded again. */
  onOutdated?: () => void;
  /** Set while the newer pieces of the format are paused (`newEditing`): told of a change refused for bringing one. */
  onPaused?: () => void;
  /** Told of a change refused because the editor could not open the paper it makes. */
  onUnreadable?: () => void;
  onSaved?: (state: ExamPaperState) => void;
  /** Keeps the undo steps in this browser across reloads: the exam, and the save `initial` is (its `updatedAt`). */
  keep?: { examId: string; version: string | null; /** Names the draft put aside when the page closes on a conflict (see paperUndoStore). */ asideKey?: string };
};

/** Whether a paper has the newer writing the server can pause. The scores kept through a change of headings are no writing: refused, that change would move marks. */
const hasNewer = (paper: ExamPaper) => [...examPaperPieces(paper)].some((piece) => piece !== 'scoreGroup');

/**
 * The paper being edited, its undo history and its autosave. Every change is
 * a step Ctrl+Z takes back: an insert, a delete or a move one of its own,
 * typing one while it goes on without a pause, so an undo never takes away
 * more than the last thing done. Every change is saved half a second after the last one, and at least every three seconds
 * while typing goes on, so there is never an unsaved state
 * to ask about; a failed save is kept and retried by the next change or the
 * Save button. With `keep`, the undo steps outlive a reload (see paperUndoStore).
 * A paper saved elsewhere meanwhile is never written over: saving stops, the
 * draft and its steps stay, and the writer chooses (`takeNewer`, `replaceNewer`).
 */
export function useExamPaperEditor({ initial, save, newer, asSaved = normalizePaper, onSaved, onConflict, onOutdated, onPaused, onUnreadable, keep }: Options) {
  const [paper, setPaper] = useState(initial);
  const current = useRef(initial);
  const history = useRef<ExamPaper[]>([]);
  // The steps undone, taken back by redo until the next change; kept in this page only.
  const future = useRef<ExamPaper[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  // When the last change was typed, while its step is the last one: typing that follows goes into that step.
  const typedAt = useRef<number | null>(null);
  const typedField = useRef<string | undefined>(undefined);
  const [canRedo, setCanRedo] = useState(false);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const waitingSince = useRef<number | null>(null);
  const request = useRef<Promise<Outcome> | null>(null);
  // The save the paper came from, what it held, and what was sent since without an answer.
  const revision = useRef<ExamPaperRevision>({ updatedAt: keep?.version ?? null });
  const base = useRef(initial);
  const unsure = useRef<ExamPaper[]>([]);
  const held = useRef<PaperConflict | null>(null);
  // What a change not saved yet does to the paper as a whole, told with its save; and the paper as it stood
  // before it, saved first when typing was still waiting: the version the server keeps is exactly that one.
  const whole = useRef<{ before: ExamPaperReplacement } | null>(null);
  const ahead = useRef<ExamPaper | null>(null);
  const [conflict, setConflict] = useState<PaperConflict | null>(null);
  const saveRef = useRef(save);
  const calls = useRef({ newer, asSaved, onSaved, onConflict, onOutdated, onPaused, onUnreadable });
  useEffect(() => { saveRef.current = save; calls.current = { newer, asSaved, onSaved, onConflict, onOutdated, onPaused, onUnreadable }; });
  // Refused, and nothing newer to show for it: this page is the one behind.
  const outdated = useRef(false);

  // The steps kept from before a reload; written again after every save, with the save they lead to.
  const examId = keep?.examId ?? null;
  const asideKey = keep?.asideKey ?? null;
  const remember = useCallback(() => {
    const storage = browserUndoStorage();
    if (storage && examId) writeUndoSteps(storage, examId, revision.current.updatedAt ?? null, history.current);
  }, [examId]);
  /** The page closes with the writer's choice still to make, or too old to save: their draft is put aside for the next opening. */
  const putAside = useCallback(() => {
    const storage = browserUndoStorage();
    if (!storage || !asideKey || !dirty.current || !(held.current || outdated.current)) return false;
    return keepAside(storage, asideKey, current.current);
  }, [asideKey]);
  useEffect(() => {
    const storage = browserUndoStorage();
    if (!storage || !examId) return;
    const steps = readUndoSteps(storage, examId, revision.current.updatedAt ?? null);
    if (steps.length === 0 || history.current.length > 0) return;
    history.current = steps;
    setCanUndo(true);
  }, [examId]);

  /** The server's answer is the paper's new state: what follows is saved over it. */
  const settled = useCallback((next: ExamPaperRevision, saved: ExamPaper) => {
    revision.current = next;
    base.current = saved;
    unsure.current = [];
    remember();
  }, [remember]);

  /**
   * A save or a publishing refused for a newer copy. The page's own (its answer
   * was lost, or it was published or saved again unchanged) is taken as the
   * one it came from: 'own', to send again. Another one is the writer's to see.
   */
  const settle = useCallback(async (sent?: ExamPaper): Promise<Exclude<Outcome, 'saved'>> => {
    const { newer: read, asSaved: saved } = calls.current;
    const found = await read?.(revision.current).catch(() => undefined);
    if (!found) {
      if (found === null) { outdated.current = true; calls.current.onOutdated?.(); }
      return 'failed';
    }
    const own = [base.current, ...unsure.current, ...(sent ? [sent] : [])].map(saved);
    const last = found.copies[0];
    if (last && found.copies.every((copy) => { const theirs = saved(copy.paper); return own.some((paper) => alike(paper, theirs)); })) {
      settled(revisionOver(found), last.paper);
      calls.current.onSaved?.(found.state);
      return 'own';
    }
    held.current = found;
    setConflict(found);
    setStatus('conflict');
    calls.current.onConflict?.();
    return 'conflict';
  }, [settled]);

  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    waitingSince.current = null;
    const write = saveRef.current;
    if (!write) return true;
    // One request at a time: a change made meanwhile is saved right after it.
    while (request.current) await request.current;
    if (held.current) return false;
    let wrote = false;
    let retries = 0;
    while (dirty.current) {
      dirty.current = false;
      setStatus('saving');
      const first = ahead.current;
      const sent = first ?? current.current;
      const told = first ? null : whole.current;
      request.current = write(sent, told ? { ...revision.current, before: told.before } : revision.current)
        .then((state): Outcome => {
          if (first) { ahead.current = null; dirty.current = true; }
          else if (whole.current === told) whole.current = null;
          outdated.current = false;
          settled({ updatedAt: state.updatedAt }, state.draft ?? sent);
          calls.current.onSaved?.(state);
          return 'saved';
        })
        .catch((error: unknown): Outcome | Promise<Outcome> => {
          dirty.current = true;
          if (isConflictError(error)) return settle(sent);
          unsure.current = [...unsure.current, sent].slice(-UNSURE_LIMIT);
          return 'failed';
        })
        .finally(() => { request.current = null; });
      const outcome = await request.current;
      if (outcome === 'own' && ++retries <= OWN_RETRIES) continue;
      if (outcome !== 'saved') { setStatus(outcome === 'conflict' ? 'conflict' : 'failed'); return false; }
      wrote = true;
    }
    if (wrote) { setStatus('saved'); setSavedAt(new Date()); }
    // Another call saved this change already: the status still must not stay on "saving".
    else if (!dirty.current && !timer.current) setStatus((status) => (status === 'saving' ? 'saved' : status));
    return true;
  }, [settle, settled]);

  const schedule = useCallback(() => {
    if (!saveRef.current) return;
    dirty.current = true;
    // Kept on the page until the writer chooses between the two copies.
    if (held.current) return;
    setStatus('saving');
    if (timer.current) clearTimeout(timer.current);
    const now = Date.now();
    waitingSince.current ??= now;
    const wait = Math.max(0, Math.min(AUTOSAVE_DELAY_MS, waitingSince.current + AUTOSAVE_MAX_WAIT_MS - now));
    timer.current = setTimeout(() => { void flush(); }, wait);
  }, [flush]);

  // Removing the last newer field does not downgrade this open editing session.
  const newerDraft = useRef(false);
  const commit = useCallback((next: ExamPaper) => {
    if (calls.current.onPaused && !newerDraft.current) {
      newerDraft.current = hasNewer(current.current) || hasNewer(next);
    }
    current.current = next;
    setPaper(next);
    schedule();
  }, [schedule]);

  /** While rollout is paused only papers still on the original format are restricted. */
  const accepts = useCallback((next: ExamPaper, from = current.current) => {
    const { onPaused: refuse } = calls.current;
    if (!refuse) return true;
    if (newerDraft.current || hasNewer(from) || !hasNewer(next)) return true;
    refuse();
    return false;
  }, []);

  /**
   * Applies a change, a step Ctrl+Z takes back. `undoable` makes it a step of its own (an insert, a delete, a
   * move, a template); without it, a change made while typing goes on joins the typing's step.
   * `before`: it replaces the paper, or much of it, and the server keeps the one before as a version.
   */
  const change = useCallback((update: (paper: ExamPaper) => ExamPaper, options: { undoable?: boolean; typingId?: string; before?: ExamPaperReplacement } = {}) => {
    const before = current.current;
    const updated = withWrittenMarks(before, update(before));
    // A paper replaced as a whole says its own scores.
    const scored = updated.parts !== before.parts && !options.before ? withScoreGroups(updated, before) : updated;
    // While newer pieces are paused, exercises are still recognised: in the look there was before.
    const next = calls.current.onPaused && options.before === 'convert' && !newerDraft.current && questionCount(scored) > questionCount(before) && !hasNewer(before) ? withoutWrittenLook(scored) : scored;
    if (next === before) return false;
    // What was already saved comes back whole: a version restored, a copy chosen between two.
    if (options.before !== 'restore' && options.before !== 'replace' && !accepts(next, before)) return false;
    // Typing is checked by the editor itself; what comes in whole (a Word file, a template, a version) is checked here.
    if ((options.undoable || options.before) && !staysOpenable(next, before)) { calls.current.onUnreadable?.(); return false; }
    if (options.before && saveRef.current) {
      if (dirty.current) ahead.current ??= before;
      whole.current = { before: options.before };
    }
    // Any change, typing included, starts a new branch: what was undone cannot come back over it.
    if (future.current.length > 0) { future.current = []; setCanRedo(false); }
    const now = Date.now();
    // A drag has a name of its own: however long it rests on the way, it is one step.
    const typing = !options.undoable && typedField.current === options.typingId && typedAt.current !== null
      && (options.typingId?.startsWith('drag:') || now - typedAt.current < TYPING_STEP_MS);
    if (!typing) {
      history.current = [...history.current, before].slice(-UNDO_LIMIT);
      setCanUndo(true);
    }
    typedField.current = options.typingId;
    typedAt.current = options.undoable ? null : now;
    commit(next);
    return true;
  }, [accepts, commit]);

  const undo = useCallback(() => {
    typedAt.current = null;
    let previous = history.current.pop();
    // Typed, then taken back as it was typed: that step leads to the paper as it is, and the one before is meant.
    while (previous && history.current.length > 0 && alike(previous, current.current)) previous = history.current.pop();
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
    window.addEventListener('pagehide', putAside);
    return () => {
      window.removeEventListener('beforeunload', warn);
      window.removeEventListener('pagehide', putAside);
    };
  }, [flush, putAside]);

  // A change still waiting when the builder closes is sent on the way out.
  useEffect(() => () => {
    putAside();
    if (dirty.current) void flush();
  }, [flush, putAside]);

  /** The paper was published, its words unchanged: the kept steps now lead to that save. */
  const adopt = useCallback((updatedAt: string | null) => settled({ updatedAt }, base.current), [settled]);

  /** The conflict is over: what the writer saw, and nothing saved after it, may be replaced. */
  const choose = useCallback(() => {
    const found = held.current;
    if (!found) return;
    held.current = null;
    setConflict(null);
    settled(revisionOver(found), found.copies[0]?.paper ?? base.current);
    ahead.current = null;
    whole.current = null;
    dirty.current = true;
  }, [settled]);

  /** The newer copy in place of the draft, which Ctrl+Z gives back. */
  const takeNewer = useCallback((copy: NewerCopy) => {
    choose();
    change(() => normalizePaper(copy.paper), { undoable: true, before: 'replace' });
    // The server has that copy already: nothing of it is replaced.
    whole.current = null;
    ahead.current = null;
    return flush();
  }, [change, choose, flush]);

  /** The draft in place of the newer copy, which the paper's versions keep. */
  const replaceNewer = useCallback(() => { choose(); whole.current = { before: 'replace' }; return flush(); }, [choose, flush]);

  /** The page loaded again, the draft it could not save kept for its next opening. */
  const reload = useCallback(() => {
    if (request.current || (dirty.current && !putAside())) return false;
    dirty.current = false;
    window.location.reload();
    return true;
  }, [putAside]);

  return {
    accepts, reload,
    paper, change, undo, redo, canUndo, canRedo, status, savedAt, flush, adopt, latest: () => current.current,
    conflict, takeNewer, replaceNewer, settle, revision: () => revision.current, isConflicting: () => held.current !== null,
  };
}
