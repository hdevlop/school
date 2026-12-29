'use client';

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type FocusEvent } from 'react';
import type { WritingCommand } from '../config/writingFormat';
import type { LookState } from '../config/questionLooks';
import { EXAM_PAPER_TEXT_STYLES, type ExamPaperTextStyle, type WritingStyle } from '@sms/contracts';
import type { EquationStart } from '../config/equation';

/**
 * The text being typed in whose words can be bold, italic or underlined: a
 * question's words or the reading text, in its form or on the paper. The
 * bar's B, I and U act on it, as a word processor's act on its cursor; the
 * field registers itself while it has the focus and leaves when it loses it.
 */
export type StyleTarget = {
  /** How the words look, free writing's or a question's on najm-editor's sheet (`question`); there, whether some are selected (`ranged`). */
  writing?: () => TargetState | undefined;
  /** Free writing: the clipboard pasted as Ctrl+V does, or its words alone. */
  paste?: () => void;
  pastePlain?: () => void;
  format?: (command: WritingCommand) => void;
  /** Free writing: answer lines under the caret's paragraph. */
  answerLines?: () => void;
  /** Free writing: the selected paragraphs up or down, their answer lines along. */
  move?: (direction: 'up' | 'down') => void;
  /** Free writing: the selection, or the caret's paragraph, turned into a question. */
  toQuestion?: () => void;
  /** Free writing: the selection, or the exercise the caret is in, kept in the bank for another paper. */
  toBank?: () => void;
  /** Free writing: something kept in the bank, put at the caret. */
  fromBank?: () => void;
  /** Free writing: the selection taken past this text, to what is under or over it (a phone's way; a mouse drags). */
  selectMore?: () => void;
  /** Several things of the paper selected: what is done to them together. */
  span?: SpanTools;
  /** Free writing: the equation the caret is in, to change; else a new one there, starting with a structure when one is named. */
  equation?: (start?: EquationStart) => void;
  /** Free writing: the focus back in the text, its selection as it was when a tool took the focus. */
  restore?: () => void;
  /** Free writing: `text` typed over the selection, the caret then `caret` characters into it (else after it). */
  insert?: (text: string, caret?: number) => void;
  /** A question's words: a blank, or a word to mark, made of the selection or taken away. */
  piece?: () => void;
  /** Which styles every word of the selection (or the word at the cursor) has. */
  active: () => Record<ExamPaperTextStyle, boolean>;
  /** The style on or off for the selection's words, the field keeping the focus. */
  toggle: (style: ExamPaperTextStyle) => void;
};

export type SpanTools = {
  grow: (direction: 1 | -1) => void;
  copy: () => void;
  cut: () => void;
  remove: () => void;
  close: () => void;
};

export type TargetState = LookState & { question?: true; ranged?: true };
export type StyleState = { writing?: TargetState; target: StyleTarget | null; active: Record<ExamPaperTextStyle, boolean> };

const NONE: Record<ExamPaperTextStyle, boolean> = { bold: false, italic: false, underline: false };

let state: StyleState = { target: null, active: NONE };
const listeners = new Set<() => void>();

/** A field closed to open again at once, its row moved: it stays the target meanwhile, or the ribbon would leave the question's tab as if typing began. */
let held: { timer: ReturnType<typeof setTimeout>; left: StyleTarget | null } | null = null;
const HELD_MS = 600;
export function holdStyleTarget() {
  if (held) clearTimeout(held.timer);
  held = { left: null, timer: setTimeout(() => { const left = held?.left; held = null; if (left) releaseStyleTarget(left); }, HELD_MS) };
}

/** Reads the target's styles again; listeners hear of it only when something they show changed. */
function refresh() {
  if (held) return;
  const { target } = state;
  const active = target ? target.active() : NONE;
  const writing = target?.writing?.();
  if (target === state.target && JSON.stringify(writing) === JSON.stringify(state.writing) && EXAM_PAPER_TEXT_STYLES.every((style) => active[style] === state.active[style])) return;
  state = { target, active, writing };
  listeners.forEach((listener) => listener());
}

/** The question's words being typed, for a tool of the ribbon; null when none are. */
export const questionTarget = () => (state.target?.writing?.()?.question ? state.target : null);

/** The field with the focus becomes the target. */
export function setStyleTarget(target: StyleTarget) {
  if (held) { clearTimeout(held.timer); held = null; }
  state = { target, active: target.active(), writing: target.writing?.() };
  listeners.forEach((listener) => listener());
}

/**
 * The format painter, as Word's: the formatting copied, given to the next
 * words selected in a writing (`takePainter`), then put away. Escape, or the
 * brush again, puts it away unused.
 */
let painter: WritingStyle | null = null;
const painterListeners = new Set<() => void>();
function setPainter(next: WritingStyle | null) {
  painter = next;
  document.documentElement.toggleAttribute('data-writing-painter', Boolean(next));
  painterListeners.forEach((listener) => listener());
}
export const startPainter = (style: WritingStyle) => setPainter(style);
export const stopPainter = () => { if (painter) setPainter(null); };
/** The formatting to give the words just selected, if the brush holds one; it is used once. */
export function takePainter(): WritingStyle | null {
  const style = painter;
  if (style) setPainter(null);
  return style;
}
export function usePainter(): boolean {
  return useSyncExternalStore((listener) => { painterListeners.add(listener); return () => { painterListeners.delete(listener); }; },
    () => painter !== null, () => false);
}

/** A right click in a writing: where its menu opens, until it closes. */
export type WritingMenu = { x: number; y: number } | null;
let menu: WritingMenu = null;
const menuListeners = new Set<() => void>();
export function openWritingMenu(next: WritingMenu) {
  menu = next;
  menuListeners.forEach((listener) => listener());
}
export function useWritingMenu(): WritingMenu {
  return useSyncExternalStore((listener) => { menuListeners.add(listener); return () => { menuListeners.delete(listener); }; },
    () => menu, () => null);
}

/** A field losing the focus stops being the target; a field that already took its place stays. */
export function releaseStyleTarget(target: StyleTarget) {
  if (state.target !== target) return;
  if (held) { held.left = target; return; }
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
    paste: () => latest.current.paste?.(),
    pastePlain: () => latest.current.pastePlain?.(),
    format: (command) => latest.current.format?.(command),
    answerLines: () => latest.current.answerLines?.(),
    move: (direction) => latest.current.move?.(direction),
    toQuestion: () => latest.current.toQuestion?.(),
    toBank: () => latest.current.toBank?.(),
    fromBank: () => latest.current.fromBank?.(),
    equation: (start) => latest.current.equation?.(start),
    selectMore: () => latest.current.selectMore?.(),
    get span() { return latest.current.span; },
    insert: (text, caret) => latest.current.insert?.(text, caret),
    restore: () => latest.current.restore?.(),
    piece: () => latest.current.piece?.(),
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
