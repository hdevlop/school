'use client';

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type FocusEvent } from 'react';
import type { WritingCommand, WritingState } from '../config/writingFormat';
import { EXAM_PAPER_TEXT_STYLES, type ExamPaperTextStyle } from '@sms/contracts';

/**
 * The text being typed in whose words can be bold, italic or underlined: a
 * question's words or the reading text, in its form or on the paper. The
 * bar's B, I and U act on it, as a word processor's act on its cursor; the
 * field registers itself while it has the focus and leaves when it loses it.
 */
export type StyleTarget = {
  writing?: () => WritingState | undefined;
  pastePlain?: () => void;
  format?: (command: WritingCommand) => void;
  /** Free writing: answer lines under the caret's paragraph. */
  answerLines?: () => void;
  /** Free writing: the selected paragraphs up or down, their answer lines along. */
  move?: (direction: 'up' | 'down') => void;
  /** Free writing: the selection, or the caret's paragraph, turned into a question. */
  toQuestion?: () => void;
  /** Free writing: `text` typed over the selection, the caret then `caret` characters into it (else after it). */
  insert?: (text: string, caret?: number) => void;
  /** Which styles every word of the selection (or the word at the cursor) has. */
  active: () => Record<ExamPaperTextStyle, boolean>;
  /** The style on or off for the selection's words, the field keeping the focus. */
  toggle: (style: ExamPaperTextStyle) => void;
};

export type StyleState = { writing?: WritingState; target: StyleTarget | null; active: Record<ExamPaperTextStyle, boolean> };

const NONE: Record<ExamPaperTextStyle, boolean> = { bold: false, italic: false, underline: false };

let state: StyleState = { target: null, active: NONE };
const listeners = new Set<() => void>();

/** Reads the target's styles again; listeners hear of it only when something they show changed. */
function refresh() {
  const { target } = state;
  const active = target ? target.active() : NONE;
  const writing = target?.writing?.();
  if (target === state.target && JSON.stringify(writing) === JSON.stringify(state.writing) && EXAM_PAPER_TEXT_STYLES.every((style) => active[style] === state.active[style])) return;
  state = { target, active, writing };
  listeners.forEach((listener) => listener());
}

/** The field with the focus becomes the target. */
export function setStyleTarget(target: StyleTarget) {
  state = { target, active: target.active(), writing: target.writing?.() };
  listeners.forEach((listener) => listener());
}

/** A field losing the focus stops being the target; a field that already took its place stays. */
export function releaseStyleTarget(target: StyleTarget) {
  if (state.target !== target) return;
  state = { target: null, active: NONE };
  listeners.forEach((listener) => listener());
}

/** After a change the selection does not tell (a toggle, a field filled again). */
export const refreshStyleTarget = refresh;

// Captured: a text field's selection change is fired at the field, and does not bubble everywhere.
function subscribe(listener: () => void) {
  if (listeners.size === 0) document.addEventListener('selectionchange', refresh, true);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) document.removeEventListener('selectionchange', refresh, true);
  };
}

const SERVER: StyleState = { target: null, active: NONE };

/** The field typed in, if any, and the styles of its selection: what the bar's B, I and U show pressed. */
export function useStyleTarget(): StyleState {
  return useSyncExternalStore(subscribe, () => state, () => SERVER);
}

/**
 * A field's place as the target: the same target for the field's life, acting
 * through what the field last rendered. Its focus and blur handlers make it
 * the target and let it go; unmounted, it goes too.
 */
export function useFieldStyleTarget(current: StyleTarget) {
  const latest = useRef(current);
  const focused = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => { latest.current = current; });
  const [target] = useState<StyleTarget>(() => ({
    active: () => latest.current.active(),
    writing: () => latest.current.writing?.(),
    pastePlain: () => latest.current.pastePlain?.(),
    format: (command) => latest.current.format?.(command),
    answerLines: () => latest.current.answerLines?.(),
    move: (direction) => latest.current.move?.(direction),
    toQuestion: () => latest.current.toQuestion?.(),
    insert: (text, caret) => latest.current.insert?.(text, caret),
    toggle: (style) => latest.current.toggle(style),
  }));
  useEffect(() => {
    // Strict Mode replays setup after cleanup without firing another focus event.
    const field = focused.current;
    if (field && field.ownerDocument.activeElement === field && state.target !== target) setStyleTarget(target);
    return () => releaseStyleTarget(target);
  }, [target]);
  return {
    onFocus: (event: FocusEvent<HTMLElement>) => {
      focused.current = event.currentTarget;
      setStyleTarget(target);
    },
    onBlur: () => {
      focused.current = null;
      releaseStyleTarget(target);
    },
    toggle: target.toggle,
  };
}
