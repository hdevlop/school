'use client';

import {
  createContext, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore,
  type ClipboardEvent, type KeyboardEvent, type MouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject,
} from 'react';
import { ArrowDown, ArrowUp, BetweenHorizontalEnd, BetweenVerticalEnd, BookmarkPlus, CircleCheck, Columns2, Copy, Eraser, PenLine, Rows2, Trash2, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { cn, SimpleTooltip } from 'najm-kit';
import { usePartTranslation } from './partLanguage';
import {
  EXAM_PAPER_TEXT_STYLES, lookPieces, styledPieces, WRITING_FONT_VALUES,
  type ExamPaper, type ExamPaperPart, type ExamPaperQuestion, type ExamPaperStyles, type ExamPaperTextStyle, type WritingRun, type WritingStyle,
} from '@sms/contracts';
import { blankRoom, cellAnswer, isBoxAnswer, toAnswerCell, toggleMarkAt, toTextCell } from '../config/examPaperModel';
import { fieldRuns, toggleBlankAt, typedText, withFieldRuns, type QuestionEdit } from '../config/paperEdits';
import { formattedLook, lookRange, lookState } from '../config/questionLooks';
import { changeStyle, isCharacterCommand, type WritingCommand } from '../config/writingFormat';
import { lineAtCaret, movedPictureLine } from '../config/pictureLine';
import { BLOCK } from '../config/paperPages';
import { FigureSettings, PointsBadge, TableSizePicker } from './QuestionRow';
import { FigureCanvas, FloatingBar, type FigureLayer } from './FigureCanvas';
import { figureSquare, mathPieces } from '../config/paperMath';
import { printedSigns } from '../config/paperCalc';
import { shortcutKey } from '../config/shortcutKey';
import { copiedPictures } from '../config/writingPaste';
import { STYLE_ICONS, STYLE_KEYS } from './BoldTextArea';
import { AUTOSAVE_DELAY_MS, AUTOSAVE_MAX_WAIT_MS } from '../hooks/useExamPaperEditor';
import { placeAtEdge } from './paperArrows';
import { useTellSheetTools } from './sheetTools';
import { holdStyleTarget, useFieldStyleTarget, useStyleTarget, type TargetState } from './styleTarget';
import { lookCss, useQuestionWords } from './Words';

/**
 * What a writer changes on the paper itself: a question, a part's title, the
 * reading text. A text typed on the paper is one change, made when its field
 * is left, so Ctrl+Z takes it back whole.
 */
export type FieldPlace = number | 'all' | { start: number; end: number }
  /** Its start or its end, as an arrow comes into it; `across`: in that line, the place nearest to this one across the screen. */
  | {
    edge: 'start' | 'end'; across?: number;
    /** From outside its question: its first or its last text as it is drawn once chosen, whose rows may stand in another order. */
    outside?: boolean;
  };
export type PaperEdit = {
  writing?: import('./FreeWriting').FreeWritingEdit;
  /** `drag` names a drag whose changes are one, or the time a text is typed in. */
  question: (questionId: string, update: QuestionEdit, drag?: string) => void;
  part: (partId: string, patch: Pick<ExamPaperPart, 'title'>) => void;
  text: (body: string, drag?: string) => void;
  /** A picture pasted in a question's words, made the question's; `line`: the paragraph it stands under. */
  picture?: (questionId: string, picture: Blob, line?: number) => void;
  /** A picture pasted where the text takes words alone. */
  pictureRefused?: () => void;
  /** The reading text as typed (`body`), with `style` toggled on its words from `start` to `end`. */
  textStyle: (body: string, style: ExamPaperTextStyle, start: number, end: number) => void;
  /** The text to type in at once, by its block (paperPages' BLOCK): a part or a reading text just added. */
  focus?: string | null;
  /** Where the cursor goes in it: after so many characters, `all` for its words selected, some of them selected, else its end. */
  focusAt?: FieldPlace;
  /** A question's text to type in at once (fieldKey), its question chosen: what is shown while it is comes first. */
  open?: (field: string, at?: FieldPlace) => void;
  /** The same from anywhere, a part's title or the reading text too (their block): an arrow comes to it, or an undo changed it. Its question is chosen first. */
  enter?: (field: string, at: FieldPlace) => void;
  /** A question's picture chosen from the device's files, in place of the one it has. */
  pickPicture?: (questionId: string) => void;
  /** A picture given to a question, dropped in its place. */
  setPicture?: (questionId: string, picture: Blob) => void;
  /** The settings of a question's shape, asked for by name. */
  shape?: (questionId: string) => void;
  /** Takes back the paper's last change, or brings it back: Ctrl+Z where nothing is typed yet. `field`: the text being typed in, which stays so. */
  history?: (redo: boolean, field?: string) => void;
  /** The caret to the words that differ from this paper's, after an undo or a redo made on najm-editor's sheet. */
  follow?: (before: ExamPaper) => void;
  /** The text `focus` names is open to type in. */
  onFocused?: () => void;
  /** The open question let go, from those tools. */
  letGo?: () => void;
  /** The whole question taken off the paper, from the tools of one set on it (a figure, a table). */
  remove?: (questionId: string) => void;
};

/**
 * A text on the paper whose words can be bold, italic or underlined: a
 * question's words, the reading text. While it is typed in, Ctrl/Cmd+B, I
 * and U and the bar's buttons toggle a style on the selected words.
 */
export type FieldStyling = {
  /** Its styled runs, where its field shows them (a fill-in question's with its braces). */
  runs: ExamPaperStyles;
  /** Which styles every word from `start` to `end` of the text as typed has. */
  at: (text: string, start: number, end: number) => Record<ExamPaperTextStyle, boolean>;
  /** Keeps the text as typed, with `style` toggled on its words from `start` to `end`. */
  toggle: (edit: PaperEdit, text: string, style: ExamPaperTextStyle, start: number, end: number) => void;
};

const NO_STYLES: Record<ExamPaperTextStyle, boolean> = { bold: false, italic: false, underline: false };

const PaperEditContext = createContext<PaperEdit | null>(null);

/** Around the sheets shown on screen only: the measured flow and a reader's paper print their texts as they are. */
export const PaperEditing = PaperEditContext.Provider;
export const usePaperEdit = () => useContext(PaperEditContext);

/** A question's text on the paper, for `PaperEdit.open`: its name in its block, as paperTexts keys it. */
export const fieldKey = (questionId: string, at: string) => `${BLOCK.question(questionId)}:${at}`;

/** Around a question on najm-editor's sheet: whose texts these are, and whether it is the one chosen. */
const QuestionFieldsContext = createContext<{ questionId: string; chosen: boolean } | null>(null);
export const QuestionFields = QuestionFieldsContext.Provider;

/** A text that is a row of a list: Enter adds one after it, Backspace in an empty one takes it away, Alt+↑ and Alt+↓ move it. */
export type FieldRow = {
  add?: (edit: PaperEdit, typed: string) => void; remove?: (edit: PaperEdit) => void;
  /** One place earlier (-1) or later: null where there is none. `at`: the text's own name once moved, where it is named by its place. */
  move?: (delta: -1 | 1) => { run: (edit: PaperEdit, typed: string) => void; at?: string } | null;
  /** An answer to choose from, called so by the ribbon; any other is a line. */
  choice?: true;
};

/** While a row is typed in, the ribbon moves it: a phone has no Alt key. */
function RowTools({ choice, onMove }: { choice?: true; onMove: (delta: -1 | 1) => void }) {
  useTellSheetTools([
    { name: choice ? 'examPaper.question.choiceUp' : 'examPaper.question.rowUp', plain: true, run: () => onMove(-1) },
    { name: choice ? 'examPaper.question.choiceDown' : 'examPaper.question.rowDown', plain: true, run: () => onMove(1) },
  ], usePaperEdit());
  return null;
}

type CaretDocument = Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null };

/** How many characters of `element`'s text stand before the point clicked; null when the browser cannot tell. */
function offsetAt(element: Element, x: number, y: number): number | null {
  const point = pointAt(element, x, y);
  return point && printedOffset(element, ...point);
}

/** The place in an element's words at a point of the screen; null outside them. */
function pointAt(element: Element, x: number, y: number): [Node, number] | null {
  const doc = element.ownerDocument as CaretDocument;
  let node: Node | null = null;
  let offset = 0;
  if (doc.caretPositionFromPoint) {
    const at = doc.caretPositionFromPoint(x, y);
    if (at) { node = at.offsetNode; offset = at.offset; }
  } else if (doc.caretRangeFromPoint) {
    const at = doc.caretRangeFromPoint(x, y);
    if (at) { node = at.startContainer; offset = at.startOffset; }
  }
  return node && element.contains(node) ? [node, offset] : null;
}

/**
 * Words selected by dragging over a question's text: the sheet keeps the
 * press for its blocks, so the browser selects nothing there by itself, and
 * puts the selection away as it chooses the question: the words are told as
 * they are let go of, over the text (`inside`, a click then comes to it) or
 * past it.
 */
function dragWords(event: ReactPointerEvent<HTMLElement | SVGElement>, done: (words: { start: number; end: number }, inside: boolean) => void) {
  if (event.button !== 0 || event.pointerType !== 'mouse' || event.shiftKey) return;
  const element = event.currentTarget;
  const doc = element.ownerDocument;
  const from = pointAt(element, event.clientX, event.clientY);
  if (!from) return;
  const { clientX, clientY } = event;
  let selecting = false;
  let words: { start: number; end: number } | null = null;
  const move = (to: PointerEvent) => {
    if (!selecting && Math.hypot(to.clientX - clientX, to.clientY - clientY) < 4) return;
    const point = pointAt(element, to.clientX, to.clientY);
    if (!point || !element.isConnected) return;
    selecting = true;
    doc.getSelection()?.setBaseAndExtent(...from, ...point);
    words = printedSelection(element);
  };
  const end = (up: PointerEvent) => {
    doc.removeEventListener('pointermove', move, true);
    doc.removeEventListener('pointerup', end, true);
    doc.removeEventListener('pointercancel', end, true);
    if (words && up.type === 'pointerup') done(words, up.target instanceof Node && element.contains(up.target));
  };
  doc.addEventListener('pointermove', move, true);
  doc.addEventListener('pointerup', end, true);
  doc.addEventListener('pointercancel', end, true);
}

/**
 * Where what is printed after a field's first line goes (EDITABLE_CSS): by
 * itself at the end of a text of one line, else measured at the end of the
 * first. It is drawn by the style sheet: nothing is put among the words typed.
 */
function placeAfter(element: HTMLElement) {
  const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let end: { node: Node; at: number } | null = null;
  let last: { node: Node; at: number } | null = null;
  while (!end && walker.nextNode()) {
    const node = walker.currentNode;
    const at = node.textContent?.indexOf('\n') ?? -1;
    if (at > 0) last = { node, at };
    else if (at < 0 && node.textContent) last = { node, at: node.textContent.length };
    if (at >= 0) end = last ?? { node, at: 0 };
  }
  element.toggleAttribute('data-after-first', Boolean(end));
  element.style.removeProperty('--after-room');
  if (!end) return;
  const field = element.getBoundingClientRect();
  const scale = field.width / element.offsetWidth || 1;
  const range = element.ownerDocument.createRange();
  range.setStart(end.node, Math.max(0, end.at - 1));
  range.setEnd(end.node, end.at);
  const rtl = getComputedStyle(element).direction === 'rtl';
  const measure = () => {
    const box = end.at ? Array.from(range.getClientRects()).at(-1) : undefined;
    return {
      start: box ? (rtl ? field.right - box.left : box.right - field.left) / scale : 0,
      top: box ? (box.top - field.top) / scale : 0,
    };
  };
  // An absolute label takes no room in the line. Only when it would cross
  // the edge, let the words wrap and measure their new end before painting.
  const label = getComputedStyle(element, '::after');
  const room = Math.ceil(parseFloat(label.width) + parseFloat(label.marginInlineStart));
  let position = measure();
  if (position.start + room > element.clientWidth) {
    element.style.setProperty('--after-room', `${room}px`);
    position = measure();
  }
  element.style.setProperty('--after-start', `${Math.max(0, Math.min(position.start, element.clientWidth - room))}px`);
  element.style.setProperty('--after-top', `${position.top}px`);
}

/** How many characters of the text as typed stand before a point of it as printed: its points are no part of it, and each line after the first follows a break. */
function printedOffset(element: Element, node: Node, offset: number) {
  const range = element.ownerDocument.createRange();
  range.setStart(element, 0);
  range.setEnd(node, offset);
  const before = range.cloneContents();
  before.querySelectorAll('.pts').forEach((points) => points.remove());
  // A stacked fraction prints no stroke between its numbers, where one is typed.
  const strokes = Array.from(before.querySelectorAll('.frac')).filter((fraction) => fraction.children.length > 1).length;
  return (before.textContent?.length ?? 0) + strokes + Math.max(0, before.querySelectorAll('.pl').length - 1);
}

/** The words selected in a text as printed, as offsets into it; null when the selection is not all in it. */
function printedSelection(element: Element): { start: number; end: number } | null {
  const selection = element.ownerDocument.getSelection();
  if (!selection?.rangeCount) return null;
  const range = selection.getRangeAt(0);
  if (!element.contains(range.startContainer) || !element.contains(range.endContainer)) return null;
  const [start, end] = [printedOffset(element, range.startContainer, range.startOffset), printedOffset(element, range.endContainer, range.endOffset)];
  return start < end ? { start, end } : null;
}

/**
 * What a text holds between braces, shown in its field as the paper prints
 * it: a fill-in question's (or a table cell's) blanks as blanks, with their
 * answers; a « mark » question's words marked. Each is one piece, deleted
 * whole and never typed inside, so no brace shows; braces typed make a new one.
 * `-asked`: as the pupils' copy prints it, its answers kept and not shown.
 */
export type FieldPieces = 'blanks' | 'marks' | 'blanks-asked' | 'marks-asked';

const BRACED = /(\{[^{}\n]*\})/u;

function piece(doc: Document, raw: string, kind: FieldPieces) {
  const inner = raw.slice(1, -1);
  const span = doc.createElement('span');
  span.contentEditable = 'false';
  span.dataset.raw = raw;
  const asked = kind.endsWith('-asked');
  if (kind.startsWith('marks')) {
    span.className = asked ? 'ed-piece' : 'marked under ed-piece';
    span.textContent = inner;
    return span;
  }
  const answer = asked ? '' : inner.trim();
  span.className = ['blank', isBoxAnswer(inner) && 'box', answer && 'filled', 'ed-piece'].filter(Boolean).join(' ');
  span.style.setProperty('--room', String(blankRoom(inner)));
  span.textContent = answer;
  return span;
}

/** Typed in where a format was chosen with no word selected, for the words typed next to take it; never in the text. */
const HOLD = '\u200b';

/** An element's words in this look, which it also names (readWords). */
function wear(element: HTMLElement, style: WritingStyle) {
  element.dataset.look = JSON.stringify(style);
  for (const [name, value] of Object.entries(lookCss(style))) if (value !== undefined) element.style.setProperty(name.replace(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`), String(value));
}

/** The bold, italic and underlined runs of a text as one list of looks. */
function runsOf(text: string, styles: ExamPaperStyles): WritingRun[] {
  let at = 0;
  return styledPieces(text, styles).flatMap((piece) => {
    const start = at;
    at += piece.text.length;
    const on = EXAM_PAPER_TEXT_STYLES.filter((style) => piece[style]);
    return on.length ? [{ ...Object.fromEntries(on.map((style) => [style, true])), start, end: at }] : [];
  });
}

/** What a field draws of its mathematics, as the paper prints the text (MathText): an operation's signs too, or a sentence's. */
export type FieldMath = 'text' | 'operation';

/**
 * Text with its mathematics drawn as printed (MathText), every character of
 * it still there to type among: a fraction's numbers one over the other, its
 * stroke hidden between them; a power raised; an x between numbers shown ×.
 */
function mathNodes(doc: Document, text: string, math: FieldMath | undefined): Node[] {
  if (!math) return [doc.createTextNode(text)];
  const holding = (tag: string, words: string, name?: string) => {
    const element = doc.createElement(tag);
    if (name) element.className = name;
    element.textContent = words;
    return element;
  };
  let at = 0;
  return mathPieces(printedSigns(text, math === 'operation')).flatMap((piece): Node[] => {
    if (typeof piece !== 'string') {
      if ('fraction' in piece) {
        at += piece.fraction[0].length + 1 + piece.fraction[1].length;
        const fraction = holding('span', '', 'frac');
        fraction.dir = 'ltr';
        fraction.append(holding('span', piece.fraction[0]), holding('span', '/', 'ed-stroke'), holding('span', piece.fraction[1]));
        return [fraction];
      }
      at += piece.unit.length + piece.power.length;
      return [doc.createTextNode(piece.unit), holding('sup', piece.power)];
    }
    const nodes: Node[] = [];
    let plain = '';
    for (const shown of piece.split('')) {
      const typed = text[at];
      at += 1;
      if (typed === shown) { plain += shown; continue; }
      if (plain) nodes.push(doc.createTextNode(plain));
      plain = '';
      const sign = holding('span', shown);
      sign.dataset.sign = typed;
      sign.dataset.shown = shown;
      nodes.push(sign);
    }
    if (plain) nodes.push(doc.createTextNode(plain));
    return nodes;
  });
}

const MATH_DRAWN = '.frac, sup, [data-sign]';
/** Which mathematics a field draws, and where: told apart from what its text now asks for. */
const mathDrawn = (element: HTMLElement) => Array.from(element.querySelectorAll<HTMLElement>(MATH_DRAWN), (drawn) => `${drawn.className}${drawn.tagName}${keptOffset(element, drawn, 0)}:${drawn.textContent}`).join('|');

/** A run of text, in its looks. */
const styledNodes = (doc: Document, text: string, from: number, runs: readonly WritingRun[], math?: FieldMath): Node[] => lookPieces(text, from, runs).flatMap((part) => {
  const nodes = mathNodes(doc, part.text, math);
  if (!part.style) return nodes;
  const span = doc.createElement('span');
  wear(span, part.style);
  span.append(...nodes);
  return [span];
});

/** The field's text and pieces, from the text as kept, its styled words in their styles. */
function fillField(element: HTMLElement, text: string, kind: FieldPieces | undefined, runs: readonly WritingRun[] = [], math?: FieldMath) {
  const doc = element.ownerDocument;
  let at = 0;
  element.replaceChildren(...(kind ? text.split(BRACED) : [text]).flatMap((part, index): Node[] => {
    const from = at;
    at += part.length;
    if (index % 2 === 1 && kind) {
      const drawn = piece(doc, part, kind);
      const { start: _start, end: _end, ...style } = runs.find((run) => run.start <= from + 1 && from + 1 < run.end) ?? { start: 0, end: 0 };
      if (Object.keys(style).length) wear(drawn, style);
      return [drawn];
    }
    return part ? styledNodes(doc, part, from, runs, math) : [];
  }));
}

/** A picture under one of the field's lines: in it to be seen, and nothing of its text. */
export type FieldPicture = { line: number; src: string; width: number };
function putPicture(element: HTMLElement, text: string, { line, src, width }: FieldPicture) {
  const doc = element.ownerDocument;
  const [frame, sized, image] = [doc.createElement('span'), doc.createElement('span'), doc.createElement('img')];
  frame.className = 'ed-picture';
  frame.contentEditable = 'false';
  frame.dataset.raw = '';
  sized.style.width = `${width}%`;
  image.src = src;
  image.alt = '';
  sized.append(image);
  frame.append(sized);
  const range = doc.createRange();
  range.setStart(...keptPoint(element, text.split('\n').slice(0, line + 1).join('\n').length));
  range.insertNode(frame);
}

const lookOf = (element: HTMLElement): WritingStyle | null => (element.dataset.look ? JSON.parse(element.dataset.look) as WritingStyle : null);

/**
 * The text as kept and how its words look, from the field: each piece as it
 * was typed, a line the browser started (a <br>, a <div>) as "\n". What is
 * typed among styled words is in their span, so what shows is what is kept.
 */
function readWords(node: Node): { text: string; runs: WritingRun[] } {
  let text = '';
  const runs: WritingRun[] = [];
  const put = (words: string, look: WritingStyle | null) => {
    const kept = words.replaceAll(HOLD, '');
    if (!kept) return;
    if (look && Object.keys(look).length) {
      // Side by side in one look, they are one run: a fraction typed in coloured words is whole.
      const { start = 0, end = -1, ...worn } = runs.at(-1) ?? {};
      if (end === text.length && JSON.stringify(worn) === JSON.stringify(look)) runs[runs.length - 1] = { ...look, start, end: end + kept.length };
      else runs.push({ ...look, start: text.length, end: text.length + kept.length });
    }
    text += kept;
  };
  const visit = (parent: Node, look: WritingStyle | null) => parent.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) { put(child.textContent ?? '', look); return; }
    if (!(child instanceof HTMLElement)) return;
    const own = lookOf(child) ?? look;
    if (child.dataset.raw !== undefined) { put(child.dataset.raw, own); return; }
    // An x shown ×, and anything typed beside it in the same place.
    if (child.dataset.sign) { put((child.textContent ?? '').replace(child.dataset.shown!, child.dataset.sign), own); return; }
    if (child.tagName === 'BR') { put('\n', null); return; }
    if ((child.tagName === 'DIV' || child.tagName === 'P') && text) put('\n', null);
    visit(child, own);
  });
  visit(node, null);
  return { text, runs };
}
const readField = (node: Node) => readWords(node).text;

/** Where a point of the field falls in its text as kept (readField's): a piece counts as its braces and all. */
function keptOffset(element: HTMLElement, node: Node, offset: number) {
  const range = element.ownerDocument.createRange();
  range.setStart(element, 0);
  range.setEnd(node, offset);
  return readField(range.cloneContents()).length;
}

/** The selection in the field, in its text as kept; null when it is elsewhere. */
export function keptSelection(element: HTMLElement) {
  const selection = element.ownerDocument.getSelection();
  if (!selection?.rangeCount) return null;
  const range = selection.getRangeAt(0);
  if (!element.contains(range.startContainer) || !element.contains(range.endContainer)) return null;
  return { start: keptOffset(element, range.startContainer, range.startOffset), end: keptOffset(element, range.endContainer, range.endOffset) };
}

/** A fraction's hidden stroke: the cursor stands in the number after it, where it can be seen. */
const isStroke = (node: Node) => node instanceof HTMLElement && node.classList.contains('ed-stroke');

/** The point `offset` characters into the text as kept, in a field fillField filled: before or after a piece, never in it. */
function keptPoint(element: HTMLElement, offset: number): [Node, number] {
  let left = offset;
  const walk = (parent: Node): [Node, number] | null => {
    const children = Array.from(parent.childNodes);
    for (const [index, child] of children.entries()) {
      if (child.nodeType === Node.TEXT_NODE) {
        const length = child.textContent?.length ?? 0;
        if (left <= length && !isStroke(parent)) return [child, left];
        left -= length;
        continue;
      }
      const raw = child instanceof HTMLElement ? child.dataset.raw : undefined;
      if (raw === undefined && child instanceof HTMLElement && child.tagName !== 'BR') {
        const found = walk(child);
        if (found) return found;
        continue;
      }
      const length = raw?.length ?? 1;
      if (left < length) return [parent, left === 0 ? index : index + 1];
      left -= length;
    }
    return null;
  };
  return walk(element) ?? [element, element.childNodes.length];
}

/** The words from `start` to `end` of the text as kept, selected. */
function selectKept(element: HTMLElement, start: number, end: number) {
  const selection = element.ownerDocument.getSelection();
  if (!selection) return;
  const range = element.ownerDocument.createRange();
  range.setStart(...keptPoint(element, start));
  range.setEnd(...keptPoint(element, end));
  selection.removeAllRanges();
  selection.addRange(range);
}

/** The point after `offset` characters of what the field shows, inside styled words but never inside a piece. */
function shownPoint(element: HTMLElement, offset: number): [Node, number] {
  let left = offset;
  const walk = (parent: Node): [Node, number] | null => {
    for (const [index, child] of Array.from(parent.childNodes).entries()) {
      const length = child.textContent?.length ?? 0;
      if (child.nodeType === Node.TEXT_NODE) {
        if (left <= length && !isStroke(parent)) return [child, left];
        left -= length;
      } else if (child instanceof HTMLElement && child.dataset.raw === undefined) {
        const found = walk(child);
        if (found) return found;
      } else {
        left -= length;
        if (left <= 0) return [parent, index + 1];
      }
    }
    return null;
  };
  return walk(element) ?? [element, element.childNodes.length];
}

/** What the field shows from `start` to `end` selected, or the cursor there. */
function selectShown(element: HTMLElement, start: number, end = start) {
  const selection = element.ownerDocument.getSelection();
  if (!selection) return;
  const range = element.ownerDocument.createRange();
  range.setStart(...shownPoint(element, start));
  range.setEnd(...shownPoint(element, end));
  selection.removeAllRanges();
  selection.addRange(range);
}

/** The look of the words the cursor is among: what is typed there takes it. */
function lookAtCaret(element: HTMLElement): WritingStyle {
  const node = element.ownerDocument.getSelection()?.anchorNode;
  const worn = (node instanceof HTMLElement ? node : node?.parentElement)?.closest<HTMLElement>('[data-look]');
  return worn && element.contains(worn) ? lookOf(worn) ?? {} : {};
}

/** The words typed next at the cursor in this look: a place of their own for it, out of the styled words around. */
function holdLook(element: HTMLElement, style: WritingStyle) {
  const doc = element.ownerDocument;
  const selection = doc.getSelection();
  if (!selection?.rangeCount || !element.contains(selection.anchorNode)) return;
  const range = selection.getRangeAt(0);
  const at = range.startContainer;
  const around = (at instanceof HTMLElement ? at : at.parentElement)?.closest<HTMLElement>('[data-look]');
  if (around && around !== element && element.contains(around)) {
    const rest = doc.createRange();
    rest.setStart(range.startContainer, range.startOffset);
    rest.setEndAfter(around);
    const after = rest.extractContents();
    if (after.textContent) around.after(after);
    range.setStartAfter(around);
    range.collapse(true);
    if (!around.textContent) around.remove();
  }
  const span = doc.createElement('span');
  wear(span, style);
  span.textContent = HOLD;
  range.insertNode(span);
  range.setStart(span.firstChild!, 1);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
}

/** A field's text as it was, the cursor after `at` characters of it, and what is before and after it. */
type TypedStep = { text: string; runs: readonly WritingRun[]; at: number };
type TypedSteps = { back: TypedStep[]; ahead: TypedStep[]; now: TypedStep; since: number };

/** Told apart, each time a text is typed in: what is kept of it on the way is one step to undo. */
let visits = 0;
const newVisit = () => `drag:typed:${++visits}`;

/** najm-editor's tools: the keyboard goes to one of them (a font's list, a phone's sizes) and comes back to the words. */
const RIBBON = '.ne-ribbon, .ne-dock, .ne-toolbar';
const inRibbon = (target: EventTarget | null) => target instanceof Element && Boolean(target.closest(RIBBON));

/** Puts plain text where the cursor is, in place of what is selected. */
function insertPlain(element: HTMLElement, text: string) {
  const selection = element.ownerDocument.getSelection();
  if (!selection?.rangeCount) return;
  const range = selection.getRangeAt(0);
  range.deleteContents();
  const node = element.ownerDocument.createTextNode(text);
  range.insertNode(node);
  range.setStartAfter(node);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
  element.normalize();
}

/**
 * A text the paper prints, changed where it stands: a click turns it into a
 * field holding the text as the editor's field does (a fill-in question's
 * answers in braces), the cursor where the click fell. Leaving the field,
 * Enter in a field of one line, saving or printing keep what was typed, and
 * so does a pause in a question's or the reading text's; Escape puts the text
 * back as the field opened on it. Without PaperEditing around it, the text alone.
 *
 * `block` for a text of several printed lines (a question's words, the
 * reading text), which then frames as a whole. `fill` for a text that is
 * the whole of its box (a table's cell): it takes the box, to click and to
 * type in, empty or not. `styled` for a text whose words can be bold,
 * italic or underlined (FieldStyling): its field shows them, and a style
 * toggled keeps what was typed with it, the field staying open on the
 * same words. A question's texts on najm-editor's sheet take all of the
 * ribbon's formats for words instead (questionLooks), by their name (`at`):
 * the field is written in its looks, and what it shows is what is kept.
 */
export function EditableText({ value, picture, onCommit, onPicture, multiline = false, block = false, fill = false, plain = false, drawn = false, pieces, styled, row, math, focusId, at, after, children }: {
  value: string;
  /** The picture it prints between two of its lines. */
  picture?: FieldPicture;
  /** Printed with no look of its own (a bank's word): typed as plain text. */
  plain?: boolean;
  /** Printed in a drawing (SVG). */
  drawn?: boolean;
  /** Printed at the end of its first line and no part of it (a question's points): it stays there while the text is typed. */
  after?: string;
  /** Its name in its block, as paperTexts keys it: where Find and replace shows what it found. */
  at?: string;
  /** Its block (paperPages' BLOCK), for the builder to open it once added (PaperEdit.focus). */
  focusId?: string;
  onCommit: (edit: PaperEdit, text: string) => void;
  /** What a picture pasted in it becomes; absent, the teacher is told where to paste one. */
  onPicture?: (edit: PaperEdit, picture: Blob, line: number) => void;
  multiline?: boolean;
  block?: boolean;
  fill?: boolean;
  /** What its braces hold, shown as the paper prints it (FieldPieces); absent, the text is plain. */
  pieces?: FieldPieces;
  styled?: FieldStyling;
  row?: FieldRow;
  /** Its mathematics is printed drawn: on najm-editor's sheet, it stays so while it is typed in. */
  math?: FieldMath;
  children: ReactNode;
}) {
  const edit = useContext(PaperEditContext);
  const own = useContext(QuestionFieldsContext);
  const question = useQuestionWords();
  // The question whose words these are, to format as the ribbon does.
  const worded = own && at && !plain && question?.id === own.questionId ? question : null;
  /** The field filled with this text, its picture still between the same lines. */
  const show = (element: HTMLElement, text: string, kind: FieldPieces | undefined, runs: readonly WritingRun[]) => {
    fillField(element, text, kind, runs, worded ? math : undefined);
    const line = picture && movedPictureLine(value, text, picture.line);
    if (line !== undefined && line < text.split('\n').length - 1) putPicture(element, text, { ...picture!, line });
  };
  const looks = worded ? fieldRuns(worded, at!) : styled ? runsOf(value, styled.runs) : [];
  const name = focusId ?? (own && at ? fieldKey(own.questionId, at) : undefined);
  const [editing, setEditing] = useState(false);
  const field = useRef<HTMLSpanElement>(null);
  const started = useRef('');
  const caret = useRef(0);
  const done = useRef(false);
  const piecesKind = useRef<FieldPieces | undefined>(undefined);
  /** The words selected when a style was toggled: selected again once the field shows it. */
  const restyled = useRef<{ start: number; end: number } | null>(null);
  const drawing = worded ? math : undefined;
  /** What was typed since the field opened, to take back: drawing the mathematics anew makes the browser forget it. */
  const steps = useRef<TypedSteps>({ back: [], ahead: [], now: { text: '', runs: [], at: 0 }, since: 0 });
  const runsKey = looks.length ? JSON.stringify(looks) : '';
  /** The looks the field was last filled with, and the words selected in it when the keyboard went to a tool. */
  const startedRuns = useRef('');
  const last = useRef<{ start: number; end: number } | null>(null);
  const lent = useRef(false);
  /** The words just dragged over, for the click that ends the drag. */
  const dragged = useRef<{ start: number; end: number } | null>(null);
  /** Where the press fell in the words: by the click, choosing the question may have scrolled them from under the pointer. */
  const pressed = useRef<number | null>(null);
  // Opened by the builder, not a click: brought into view.
  const reveal = useRef(false);
  // Opened on its words selected, all or some: what is typed takes their place.
  const all = useRef<boolean | { start: number; end: number }>(false);
  // Opened by an arrow from the text beside it.
  const edge = useRef<{ edge: 'start' | 'end'; across?: number } | null>(null);
  /** What the field opened on, for Escape; whether some of what was typed since is the paper's already, and under which name. */
  const opened = useRef<{ text: string; runs: readonly WritingRun[] }>({ text: '', runs: [] });
  const visit = useRef('');
  const kept = useRef(false);
  /** The change of the text about to show is what is typed here. */
  const mine = useRef(false);
  const waiting = useRef<{ timer: number; since: number } | null>(null);
  const composing = useRef(false);
  const keepNow = useRef<() => void>(() => undefined);
  const begin = (text: string, runs: readonly WritingRun[]) => { opened.current = { text, runs }; visit.current = newVisit(); kept.current = false; };

  // Just added (a part, a reading text): open to type in, the cursor at its end, as a new paragraph in a word processor.
  const asked = Boolean(name) && edit?.focus === name;
  useEffect(() => {
    if (!asked || !edit) return;
    edit.onFocused?.();
    if (editing) return;
    started.current = value;
    piecesKind.current = pieces;
    caret.current = typeof edit.focusAt === 'number' ? edit.focusAt : value.length;
    all.current = edit.focusAt === 'all' || (typeof edit.focusAt === 'object' && 'start' in edit.focusAt && edit.focusAt);
    edge.current = typeof edit.focusAt === 'object' && 'edge' in edit.focusAt ? edit.focusAt : null;
    reveal.current = edit.focusAt === undefined || edit.focusAt === 'all';
    setEditing(true);
    // Only when asked: the text and the field then are this render's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);

  // The answer key shown or hidden while it is typed: its answers with it, the cursor where it was.
  useLayoutEffect(() => {
    const element = field.current;
    if (!editing || !element || !pieces || piecesKind.current === pieces) return;
    piecesKind.current = pieces;
    const { text, runs } = readWords(element);
    const words = keptSelection(element);
    show(element, text, pieces, runs);
    if (words) selectKept(element, words.start, words.end);
    // Its picture is this render's: `show` alone changes nothing here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawing, editing, pieces]);

  // What is printed after its first line follows that line as it is typed.
  useLayoutEffect(() => {
    const element = field.current;
    if (!editing || !element || !after) return;
    const place = () => placeAfter(element);
    place();
    const observer = new MutationObserver(place);
    observer.observe(element, { childList: true, characterData: true, subtree: true });
    const resize = new ResizeObserver(place);
    resize.observe(element, { box: 'border-box' });
    return () => { observer.disconnect(); resize.disconnect(); };
  }, [after, editing]);

  // When the field opens: the text as typed, and the cursor where the click fell.
  useLayoutEffect(() => {
    const element = field.current;
    if (!editing || !element) return;
    done.current = false;
    lent.current = false;
    last.current = null;
    startedRuns.current = runsKey;
    begin(started.current, looks);
    show(element, started.current, piecesKind.current, looks);
    steps.current = { back: [], ahead: [], now: { text: started.current, runs: looks, at: started.current.length }, since: 0 };
    element.focus({ preventScroll: true });
    if (edge.current) placeAtEdge(element, edge.current.edge, edge.current.across);
    else if (typeof all.current === 'object') selectShown(element, all.current.start, all.current.end);
    else if (all.current) selectKept(element, 0, started.current.length); else selectShown(element, caret.current);
    all.current = false;
    edge.current = null;
    if (reveal.current) {
      reveal.current = false;
      element.scrollIntoView(focusId ? { block: 'center', behavior: 'smooth' } : { block: 'nearest' });
    }
    // Only when the field opens: what is typed then is the browser's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  // A style toggled kept the text as typed: the field shows it again, in its new styles, the same words selected.
  useLayoutEffect(() => {
    const element = field.current;
    const words = restyled.current;
    if (!editing || !element || (!name && !styled)) return;
    // Kept while it is typed: the field says it already, the cursor and the steps to take back with it.
    if (mine.current) { started.current = value; startedRuns.current = runsKey; return; }
    if (!words) {
      // Taken back, or changed elsewhere, while nothing was typed here since: shown as it is now.
      if (!name || done.current || (value === started.current && runsKey === startedRuns.current) || read(element) !== typedText(started.current, multiline)) return;
      const at = keptSelection(element);
      begin(value, looks);
      started.current = value;
      startedRuns.current = runsKey;
      show(element, value, piecesKind.current, looks);
      steps.current = { back: [], ahead: [], now: { text: value, runs: looks, at: at?.end ?? value.length }, since: 0 };
      if (at) selectKept(element, Math.min(at.start, value.length), Math.min(at.end, value.length));
      return;
    }
    restyled.current = null;
    begin(value, looks);
    started.current = value;
    startedRuns.current = runsKey;
    show(element, value, piecesKind.current, looks);
    steps.current = { back: [], ahead: [], now: { text: value, runs: looks, at: words.end }, since: 0 };
    selectKept(element, Math.min(words.start, value.length), Math.min(words.end, value.length));
    // The runs are compared by what they hold (runsKey), not by the object a render made.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, value, runsKey]);
  useLayoutEffect(() => { mine.current = false; });
  // The picture made wider, moved or taken away from the ribbon, the field still open.
  const pictureKey = picture ? `${picture.width} ${picture.src.length} ${picture.src.slice(-40)}` : '';
  const pictureLine = picture?.line;
  useLayoutEffect(() => {
    const element = field.current;
    if (!editing || !element || (!picture && !element.querySelector('.ed-picture'))) return;
    const { text, runs } = readWords(element);
    const words = keptSelection(element);
    show(element, text, piecesKind.current, runs);
    if (words) selectKept(element, words.start, words.end);
    // Only when it changes: the words are the browser's while they are typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pictureKey, pictureLine]);

  const read = (element: HTMLElement) => typedText(pieces || styled || worded ? readField(element) : element.innerText, multiline);
  /** The field's text and looks, both as kept. */
  const readLooks = (element: HTMLElement) => {
    const { text, runs } = readWords(element);
    const lead = multiline ? 0 : text.length - text.trimStart().length;
    return { text: typedText(text, multiline), runs: lead ? runs.map((run) => ({ ...run, start: Math.max(0, run.start - lead), end: Math.max(0, run.end - lead) })) : runs };
  };
  /** What a change of the question makes, and these looks on the text as typed with it: one step. */
  const wearing = (target: PaperEdit, text: string, runs: readonly WritingRun[], as = at): PaperEdit => (!worded || (!runs.length && !startedRuns.current) ? target : {
    ...target, question: (id, update, drag) => target.question(id, id === worded.id ? (current) => withFieldRuns(update(current), as!, text, runs) : update, drag),
  });
  /** The same change under this field's name: all that is typed in it until it is left is one step to undo. */
  const lasting = (target: PaperEdit): PaperEdit => ({
    ...target, question: (id, update, drag) => target.question(id, update, drag ?? visit.current), text: (body) => target.text(body, visit.current),
  });
  /** Where a tool acts: the words selected, or those that were when the keyboard went to it. */
  const chosen = (element: HTMLElement, length: number) => {
    const words = keptSelection(element);
    if (words && element.ownerDocument.activeElement === element) last.current = words;
    const { start, end } = last.current ?? words ?? { start: length, end: length };
    return { start: Math.min(start, end, length), end: Math.min(Math.max(start, end), length) };
  };
  const looking = (): TargetState | undefined => {
    const element = field.current;
    if (!element || !worded) return undefined;
    const { text, runs } = readLooks(element);
    const words = chosen(element, text.length);
    if (words.start < words.end) return { ...lookState(text, runs, words), question: true, ranged: true };
    return { style: lent.current ? {} : lookAtCaret(element), paragraph: {}, question: true };
  };
  const format = (command: WritingCommand): boolean => {
    const element = field.current;
    if (!element || !worded || !edit || !isCharacterCommand(command)) return false;
    // A font the paper has none of would be lost once kept.
    if ('font' in command && command.font && !WRITING_FONT_VALUES.includes(command.font)) return false;
    const { text, runs } = readLooks(element);
    const words = chosen(element, text.length);
    const range = lookRange(text, words, command);
    if (!range) {
      if (lent.current) { element.focus({ preventScroll: true }); selectKept(element, words.start, words.end); }
      holdLook(element, changeStyle(lookAtCaret(element), command));
      return true;
    }
    const next = formattedLook(text, runs, range, command);
    restyled.current = words;
    if (text === typedText(value, multiline)) edit.question(worded.id, (current) => withFieldRuns(current, at!, text, next));
    else {
      const kept: PaperEdit = { ...edit, question: (id, update, drag) => edit.question(id, id === worded.id ? (current) => withFieldRuns(update(current), at!, text, next) : update, drag) };
      onCommit(kept, text);
    }
    return true;
  };

  const target = useFieldStyleTarget({
    writing: looking,
    format: (command) => { format(command); },
    restore: () => {
      const element = field.current;
      if (!element) return;
      const words = last.current;
      lent.current = false;
      element.focus({ preventScroll: true });
      if (words) selectKept(element, words.start, words.end);
    },
    insert: (text) => {
      if (!field.current) return;
      insertPlain(field.current, multiline ? text.replace(/\r\n?/gu, '\n') : text.replace(/\s*[\r\n]+\s*/gu, ' '));
      onTyped(field.current, true);
    },
    active: () => {
      if (worded && field.current) {
        const { text, runs } = readLooks(field.current);
        const range = lookRange(text, chosen(field.current, text.length), { toggle: 'bold' });
        const { style } = range ? lookState(text, runs, range) : { style: lookAtCaret(field.current) };
        return { bold: Boolean(style.bold), italic: Boolean(style.italic), underline: Boolean(style.underline) };
      }
      const element = field.current;
      const words = element && keptSelection(element);
      if (!element || !words || !styled) return NO_STYLES;
      const text = read(element);
      return styled.at(text, Math.min(words.start, text.length), Math.min(words.end, text.length));
    },
    toggle: (style) => {
      if (worded) { format({ toggle: style }); return; }
      const element = field.current;
      const words = element && keptSelection(element);
      if (!element || !words || !styled || !edit) return;
      const text = read(element);
      const start = Math.min(words.start, text.length), end = Math.min(words.end, text.length);
      restyled.current = { start, end };
      styled.toggle(edit, text, style, start, end);
    },
    piece: () => {
      const element = field.current;
      const words = element && keptSelection(element);
      if (!element || !words || !pieces || !edit) return;
      const text = read(element);
      const [start, end] = [Math.min(words.start, words.end, text.length), Math.min(Math.max(words.start, words.end), text.length)];
      const next = (pieces?.startsWith('marks') ? toggleMarkAt : toggleBlankAt)(text, start, end);
      if (!next) return;
      restyled.current = { start: next.start, end: next.end };
      // The looks follow the words as any change of them moves them.
      onCommit(edit, next.value);
    },
  });

  // The page left or put away with words still in the field: they are kept first, for the paper to be saved with them.
  const leave = useRef<() => void>(() => undefined);
  useEffect(() => {
    if (!editing) return;
    const away = () => leave.current();
    const hidden = () => { if (document.visibilityState === 'hidden') away(); };
    window.addEventListener('beforeunload', away, true);
    window.addEventListener('pagehide', away, true);
    document.addEventListener('visibilitychange', hidden, true);
    return () => {
      window.removeEventListener('beforeunload', away, true);
      window.removeEventListener('pagehide', away, true);
      document.removeEventListener('visibilitychange', hidden, true);
    };
  }, [editing]);
  useLayoutEffect(() => { leave.current = () => finish(true); keepNow.current = keepTyped; });
  useEffect(() => () => { if (waiting.current) window.clearTimeout(waiting.current.timer); }, []);

  // The keyboard in one of the ribbon's tools: the field waits, until it comes back or goes anywhere else.
  useEffect(() => {
    if (!editing || !worded) return;
    const doc = field.current?.ownerDocument;
    const away = ({ target: on }: Event) => {
      if (!lent.current || inRibbon(on) || (on instanceof Node && field.current?.contains(on))) return;
      lent.current = false;
      target.onBlur();
      leave.current();
    };
    doc?.addEventListener('focusin', away, true);
    doc?.addEventListener('pointerdown', away, true);
    return () => { doc?.removeEventListener('focusin', away, true); doc?.removeEventListener('pointerdown', away, true); };
    // The target is the same for the field's life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, Boolean(worded)]);

  if (!edit) return <>{children}</>;

  function finish(keep: boolean) {
    const element = field.current;
    if (done.current || !element || !edit) return;
    done.current = true;
    forget();
    const typed = read(element);
    const { runs } = worded ? readLooks(element) : { runs: [] };
    setEditing(false);
    if (keep) { if (typed !== typedText(started.current, multiline)) onCommit(wearing(lasting(edit), typed, runs), typed); return; }
    if (kept.current) onCommit(wearing(lasting(edit), opened.current.text, opened.current.runs), opened.current.text);
  }

  function forget() {
    if (waiting.current) window.clearTimeout(waiting.current.timer);
    waiting.current = null;
  }
  /** What is typed goes to the paper after a pause, and before long while typing goes on, as the writing around does: the field stays as it is. */
  function keepSoon() {
    if (!worded && !plain && at !== 'body') return;
    const since = waiting.current?.since ?? Date.now();
    forget();
    waiting.current = { since, timer: window.setTimeout(() => keepNow.current(), Math.max(0, Math.min(AUTOSAVE_DELAY_MS, since + AUTOSAVE_MAX_WAIT_MS - Date.now()))) };
  }
  function keepTyped() {
    const element = field.current;
    forget();
    if (done.current || composing.current || !element || !edit) return;
    const typed = read(element);
    // Emptied, a row of the paper may go: it waits until the field is left.
    if (!typed || typed === typedText(started.current, multiline)) return;
    const { runs } = worded ? readLooks(element) : { runs: [] };
    mine.current = true;
    kept.current = true;
    const target = wearing(lasting(edit), typed, runs);
    started.current = typed;
    onCommit(target, typed);
  }

  /** After a change of the field: its mathematics drawn as it now reads, the cursor where it was, and the change one to take back. */
  function onTyped(element: HTMLElement, apart = false) {
    keepSoon();
    if (!name) return;
    const { text, runs } = readWords(element);
    const words = keptSelection(element);
    if (drawing) {
      const fresh = element.ownerDocument.createElement('span');
      show(fresh, text, piecesKind.current, runs);
      if (mathDrawn(fresh) !== mathDrawn(element)) {
        element.replaceChildren(...Array.from(fresh.childNodes));
        if (words) selectKept(element, words.start, words.end);
        apart = true;
      }
    }
    const kept = steps.current;
    if (kept.now.text === text && JSON.stringify(kept.now.runs) === JSON.stringify(runs)) return;
    // A stretch of typing is one step, until a pause.
    if (apart || !kept.back.length || Date.now() - kept.since > 1000) kept.back.push(kept.now);
    steps.current = { back: kept.back, ahead: [], now: { text, runs, at: words?.end ?? text.length }, since: Date.now() };
  }
  /** One step of the typing taken back, or done again; false when there is none. */
  const takeStep = (element: HTMLElement, again: boolean) => {
    const { back, ahead, now } = steps.current;
    const next = (again ? ahead : back).pop();
    if (!next) return false;
    (again ? back : ahead).push(now);
    steps.current = { back, ahead, now: next, since: 0 };
    show(element, next.text, piecesKind.current, next.runs);
    selectKept(element, next.at, next.at);
    keepSoon();
    return true;
  };

  /** Copied, a fraction is « 1/2 » as it is typed, not a number under another. */
  const onCopy = (event: ClipboardEvent<HTMLSpanElement>, cut: boolean) => {
    const selection = event.currentTarget.ownerDocument.getSelection();
    const copied = selection?.rangeCount && !selection.isCollapsed ? selection.getRangeAt(0).cloneContents() : null;
    if (!copied?.querySelector(MATH_DRAWN)) return;
    event.preventDefault();
    event.clipboardData.setData('text/plain', readField(copied));
    if (!cut) return;
    selection!.getRangeAt(0).deleteContents();
    onTyped(event.currentTarget, true);
  };

  /** The row moved with what was typed in it, one change; the caret stays where it is in its words. */
  const moveRow = (element: HTMLElement, delta: -1 | 1) => {
    const move = row?.move?.(delta);
    if (!move || !name || done.current) return;
    const selection = element.ownerDocument.getSelection();
    const caret = selection?.focusNode && element.contains(selection.focusNode) ? printedOffset(element, selection.focusNode, selection.focusOffset) : null;
    done.current = true;
    holdStyleTarget();
    setEditing(false);
    const { text, runs } = worded ? readLooks(element) : { text: read(element), runs: [] };
    move.run(wearing(lasting(edit), text, runs, move.at), text);
    edit.open?.(move.at && worded ? fieldKey(worded.id, move.at) : name, caret ?? 'all');
  };

  const onKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    const mod = event.ctrlKey || event.metaKey;
    const key = shortcutKey(event);
    if (event.key === 'Escape') {
      // Handled here: the builder's Escape would close the question.
      event.preventDefault();
      finish(false);
      return;
    }
    const element = event.currentTarget;
    // The line's end and start, not those of a fraction's number the cursor is in: out of it, then the browser's own.
    if (drawing && (event.key === 'End' || event.key === 'Home')) {
      const selection = element.ownerDocument.getSelection();
      const within = selection?.focusNode;
      const fraction = (within instanceof HTMLElement ? within : within?.parentElement)?.closest('.frac');
      if (selection && fraction && element.contains(fraction)) {
        const point: [Node, number] = [fraction.parentNode!, Array.from(fraction.parentNode!.childNodes).indexOf(fraction) + (event.key === 'End' ? 1 : 0)];
        if (event.shiftKey) selection.extend(...point); else selection.collapse(...point);
      }
    }
    if (name && mod && !event.altKey && (key === 'z' || key === 'y') && takeStep(element, key === 'y' || event.shiftKey)) {
      event.preventDefault();
      return;
    }
    // Nothing typed in it to take back: what was done before is, as anywhere on the paper, and the cursor stays.
    if (name && edit.history && mod && !event.altKey && (key === 'z' || key === 'y')) {
      event.preventDefault();
      keepTyped();
      // What comes back shows, whatever was just kept.
      mine.current = false;
      edit.history(key === 'y' || event.shiftKey, name);
      return;
    }
    if (event.key === 'Enter' && !multiline && !mod && !event.altKey) {
      event.preventDefault();
      if (row?.add && !event.nativeEvent.isComposing && !done.current) {
        done.current = true;
        setEditing(false);
        const { text, runs } = worded ? readLooks(element) : { text: read(element), runs: [] };
        row.add(wearing(lasting(edit), text, runs), text);
        return;
      }
      finish(true);
      return;
    }
    if (event.key === 'Backspace' && row?.remove && !element.textContent) {
      event.preventDefault();
      done.current = true;
      setEditing(false);
      row.remove(lasting(edit));
      return;
    }
    // From one text of the question to the next, as between a table's cells.
    if (event.key === 'Tab' && own && edit.open && !mod && !event.altKey) {
      const names = [...new Set(Array.from(element.closest('[data-question]')?.querySelectorAll<HTMLElement>('[data-field]') ?? [], (item) => item.dataset.field!))];
      const next = names[names.indexOf(name ?? '') + (event.shiftKey ? -1 : 1)];
      if (!next) return;
      event.preventDefault();
      finish(true);
      edit.open(next, 'all');
      return;
    }
    // Bold, italic, underline: toggled on a text that takes them, and never the browser's own (Ctrl+U opens the page's source).
    if (mod && !event.altKey && !event.shiftKey && STYLE_KEYS[key]) {
      event.preventDefault();
      if (styled || worded) target.toggle(STYLE_KEYS[key]);
      return;
    }
    // Word's own keys for a size up or down, and for the words' formatting taken away.
    if (worded && mod && !event.altKey && (event.key === ']' || event.key === '[' || event.key === ' ')) {
      event.preventDefault();
      format(event.key === ' ' ? { clear: true } : { size: event.key === ']' ? 1 : -1 });
      return;
    }
    if (row?.move && event.altKey && !mod && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      // Not the question's: at the list's edge the row stays.
      event.stopPropagation();
      if (!event.nativeEvent.isComposing) moveRow(element, event.key === 'ArrowUp' ? -1 : 1);
      return;
    }
    // Saving, printing, adding a question after it or moving it take what was typed first, then go on to the builder.
    if ((mod && ['s', 'p', 'enter'].includes(key)) || (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown'))) finish(true);
  };

  const onPaste = (event: ClipboardEvent<HTMLSpanElement>) => {
    event.preventDefault();
    const pictures = copiedPictures(event.clipboardData);
    if (pictures.length === 1 && onPicture) {
      // The words as they are now first: its place is among them.
      keepNow.current();
      const { currentTarget: element } = event;
      const text = readField(element);
      onPicture(edit, pictures[0], lineAtCaret(text, keptSelection(element)?.start ?? text.length));
    }
    else if (pictures.length) edit.pictureRefused?.();
    const text = event.clipboardData.getData('text/plain');
    if (pictures.length && !text.trim()) return;
    insertPlain(event.currentTarget, multiline ? text.replace(/\r\n?/gu, '\n') : text.replace(/\s*[\r\n]+\s*/gu, ' '));
    onTyped(event.currentTarget, true);
  };

  // Keyed apart: the field's text is the browser's, so it is never reused for the printed text, or that would follow it.
  if (editing) {
    return (<>
      {row?.move && <RowTools choice={row.choice} onMove={(delta) => { if (field.current) moveRow(field.current, delta); }} />}
      <span
        key="field"
        ref={field}
        data-find={at}
        data-field={name}
        data-after={after}
        className={cn('ed is-editing', block && 'ed-block', fill && 'ed-fill')}
        // With pieces in it, a field of text and pieces: its own keys and paste keep it plain.
        contentEditable={pieces ? 'true' : 'plaintext-only'}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline={multiline}
        spellCheck
        onFocus={styled || worded ? (event) => { lent.current = false; target.onFocus(event); } : undefined}
        onBlur={(event) => {
          if (worded && inRibbon(event.relatedTarget)) { lent.current = true; return; }
          target.onBlur();
          finish(true);
        }}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onInput={(event) => { if (!(event.nativeEvent as InputEvent).isComposing) onTyped(event.currentTarget); }}
        onCompositionStart={() => { composing.current = true; }}
        onCompositionEnd={(event) => { composing.current = false; onTyped(event.currentTarget); }}
        onCopy={drawing ? (event) => onCopy(event, false) : undefined}
        onCut={drawing ? (event) => onCopy(event, true) : undefined}
        onDrop={(event) => event.preventDefault()}
        // A click inside the field moves the cursor; the question is already the one open.
        onClick={(event) => event.stopPropagation()}
      />
    </>);
  }

  const onPointerDown = (event: ReactPointerEvent<HTMLElement | SVGElement>) => {
    dragged.current = null;
    pressed.current = offsetAt(event.currentTarget, event.clientX, event.clientY);
    if (!own || !name || !edit.open) return;
    dragWords(event, (words, inside) => {
      if (inside) dragged.current = words;
      // After the click the release makes elsewhere.
      else setTimeout(() => edit.open!(name, words));
    });
  };
  const start = (event: MouseEvent<HTMLElement | SVGElement>) => {
    if (dragged.current && name && edit.open) {
      // Selected in the field, for the ribbon to format them, and Ctrl+C to copy them, as anywhere in the writing.
      edit.open(name, dragged.current);
      dragged.current = null;
      return;
    }
    // Words selected to copy are left selected; the space najm-editor holds the keyboard with is no word.
    if (event.currentTarget.ownerDocument.getSelection()?.toString().trim()) return;
    const place = pressed.current ?? offsetAt(event.currentTarget, event.clientX, event.clientY) ?? value.length;
    pressed.current = null;
    // Its question is chosen first: what shows only then would move the text from under the field.
    if (own && !own.chosen && name && edit.open) { edit.open(name, place); return; }
    started.current = value;
    piecesKind.current = pieces;
    caret.current = place;
    setEditing(true);
  };
  const Printed = drawn ? 'tspan' : 'span';
  return <Printed key="text" data-find={at} data-field={name} className={cn('ed', block && 'ed-block', fill && 'ed-fill')}
    onPointerDown={onPointerDown} onClick={start}>{children}</Printed>;
}

/**
 * A question's text typed while it is chosen alone (an operation, an answer),
 * as it prints until then: a click on it chooses the question and opens the
 * text where it fell, all in one, and the arrows come to it.
 */
export function OpenedText({ at, value, drawn, children }: { at: string; value: string; drawn?: boolean; children: ReactNode }) {
  const own = useContext(QuestionFieldsContext);
  if (!own || own.chosen) return <>{children}</>;
  return <EditableText at={at} value={value} drawn={drawn} onCommit={() => undefined}>{children}</EditableText>;
}

/** The screen's look of a text that changes where it stands: framed on hover, and while it is typed in. */
export const EDITABLE_CSS = `
html[data-writing-painter] .exam-pages [data-writing]{cursor:copy}
.exam-pages .ed-piece{cursor:default;user-select:all}
.exam-pages .ed-picture{display:inline-flex;width:100%;justify-content:center;margin:2mm 0 1mm;vertical-align:top;cursor:default;user-select:none}
.exam-pages .ed-picture>span{display:block;max-width:100%}
.exam-pages .ed-picture img{display:block;width:100%;height:auto;max-height:var(--picture-h,250mm);object-fit:contain}
.exam-pages .ed-stroke{font-size:0;line-height:0;height:0}
.exam-pages .ed{border-radius:1mm;cursor:text;transition:box-shadow .15s}
.exam-pages .ed-block{display:block}
.exam-pages .ed:hover{box-shadow:0 0 0 1px color-mix(in oklab,var(--primary) 45%,transparent)}
.exam-pages .ed.is-editing{outline:none;white-space:pre-wrap;background:#fff;box-shadow:0 0 0 1.5px var(--primary)}
.exam-pages .ed.is-editing:empty{padding-inline-end:4em}
.exam-pages .ed[data-after]::after{content:attr(data-after);display:inline-block;margin-inline-start:1.5mm;font-weight:700;white-space:nowrap;pointer-events:none}
.exam-pages .ed[data-after-first]{position:relative;box-sizing:border-box;padding-inline-end:var(--after-room,0)}
.exam-pages .ed[data-after-first]::after{position:absolute;width:max-content;line-height:normal;inset-inline-start:var(--after-start);top:var(--after-top)}
/* A table's cell: the field is the cell, to click anywhere in it and to type across it. */
.exam-pages .ed-fill{display:block;width:100%;min-height:1.4em;line-height:1.4em}
.exam-pages .ed-fill.is-editing:empty{padding-inline-end:0}
/* A question's words frame the whole question, its number in it: the field is the question's head. */
.exam-pages .q-head .ed:hover,.exam-pages .q-head .ed.is-editing{box-shadow:none}
.exam-pages .q:has(.q-head .ed:hover){box-shadow:0 0 0 1px color-mix(in oklab,var(--primary) 45%,transparent)}
.exam-pages .q:has(.q-head .ed.is-editing){box-shadow:0 0 0 1.5px var(--primary)}
.exam-pages .q-head .ed.is-editing{background:none}
/* An open table's cell clicked: its tools act on it. */
.exam-pages .fill-table .is-picked{outline:2px solid var(--primary);outline-offset:-2px}
/* The printed figure kept beside one drawn on the paper: for the print, not the screen. */
.exam-pages [data-print-only]{display:none}
/* What is not there yet, where it is typed: a reading text added, a new part's title. Never printed. */
.exam-pages .ph{color:#9ca3af;font-style:italic}
/* A question left to check, marked in its margin: amber to correct, blue for its answer key. */
.exam-pages .q[data-flag]{position:relative}
.exam-pages .q[data-flag]::before{content:'';position:absolute;inset-block:1.2mm;inset-inline-start:0;width:.9mm;border-radius:1mm;background:#f59e0b}
.exam-pages .q[data-flag="key"]::before{background:#0ea5e9}
/* A question's picture or shape, a click away from its own panel. */
.exam-pages [data-media]{cursor:pointer;border-radius:1mm;transition:box-shadow .15s}
.exam-pages [data-media]:hover{box-shadow:0 0 0 1px color-mix(in oklab,var(--primary) 45%,transparent)}
/* The header, a click away from the exam's details it prints. */
.exam-pages .pick-header{cursor:pointer;border-radius:1mm;transition:box-shadow .15s}
.exam-pages .pick-header:hover{box-shadow:0 0 0 1px color-mix(in oklab,var(--primary) 45%,transparent)}
`;

/** A tool on the dark bar over the open question: a full touch target on a phone. */
const TOOL = 'flex size-8 shrink-0 items-center justify-center rounded-md text-white/80 hover:bg-white/15 hover:text-white data-[state=open]:bg-white/15 data-[state=open]:text-white disabled:pointer-events-none disabled:opacity-35';

export function ToolButton({ label, onClick, disabled, pressed, keepFocus, className, children }: {
  label: string; onClick: () => void; disabled?: boolean; pressed?: boolean;
  /** A tap leaves the focus, and the selection, in the text typed in. */
  keepFocus?: boolean;
  className?: string; children: ReactNode;
}) {
  return (
    <SimpleTooltip content={label} side="top">
      <button type="button" aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}
        onMouseDown={keepFocus ? (event) => event.preventDefault() : undefined}
        className={cn(TOOL, 'aria-pressed:bg-white/20 aria-pressed:text-white', className)}>
        {children}
      </button>
    </SimpleTooltip>
  );
}

export const Divider = () => <span className="mx-0.5 h-5 w-px shrink-0 bg-white/20" aria-hidden />;

/** The side of the paper its end is on: the right of a French paper, the left of an Arabic one. */
export type ToolSide = 'left' | 'right';

/**
 * The open question's tools, in a dark bar over it, as a word processor's: its
 * number (its type in its tooltip), its points, its size and layout, up and
 * down, duplicate, delete, then Edit, which opens its form (beside the paper,
 * or in a sheet on a phone), and close. In the question's own language, as
 * its form is. What is not typed on the paper (the answer key, the type, a
 * picture, a table's size) is in that form. On a phone, while the question's
 * words are typed in, bold, italic and underline take the place of moving,
 * copying and deleting: the bar keeps to the page's width, and the bar at the
 * screen's bottom is under the keyboard.
 */
export function QuestionTools({ question, number, canMoveUp, canMoveDown, onPoints, onMove, onDuplicate, onSaveToBank, onDelete, onEdit, onClose }: {
  question: ExamPaperQuestion;
  number: number | string | undefined;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onPoints: (mark: Pick<ExamPaperQuestion, 'points' | 'ungraded'>) => void;
  onMove: (delta: -1 | 1) => void;
  onDuplicate: () => void;
  /** Saves the question to the bank, to put on another paper: here only, on a computer as on a phone. */
  onSaveToBank: () => void;
  onDelete: () => void;
  onEdit: () => void;
  onClose: () => void;
}) {
  const { t, words } = usePartTranslation();
  const name = t('examPaper.onPaper.toolbar', { number: number ?? '' });
  const { target, active } = useStyleTarget();
  const typing = target !== null;
  return (
    <div role="toolbar" aria-label={name} {...words}
      className="flex items-center gap-0.5 rounded-lg bg-neutral-900 p-1 text-white shadow-lg ring-1 ring-black/10 dark:bg-neutral-800">
      <SimpleTooltip content={`${name} · ${t(`examPaper.typeShort.${question.type}`)}`} side="top">
        <span className="mx-0.5 flex size-6 shrink-0 max-sm:hidden items-center justify-center rounded-full bg-primary text-xs font-semibold tabular-nums text-primary-foreground">{number}</span>
      </SimpleTooltip>
      <PointsBadge points={question.points} ungraded={question.ungraded} onPoints={onPoints} compact
        className="h-8 px-1.5 text-xs text-white/90 hover:border-transparent hover:bg-white/15 hover:text-white" />
      <Divider />
      {typing && EXAM_PAPER_TEXT_STYLES.map((style) => {
        const Icon = STYLE_ICONS[style];
        return (
          <ToolButton key={style} label={t(`examPaper.toolbar.${style}`)} keepFocus pressed={active[style]} onClick={() => target?.toggle(style)} className="sm:hidden">
            <Icon className="size-4" aria-hidden />
          </ToolButton>
        );
      })}
      <span className={cn('contents', typing && 'max-sm:hidden')}>
        <ToolButton label={t('examPaper.onPaper.moveUp')} disabled={!canMoveUp} onClick={() => onMove(-1)}><ArrowUp className="size-4" aria-hidden /></ToolButton>
        <ToolButton label={t('examPaper.onPaper.moveDown')} disabled={!canMoveDown} onClick={() => onMove(1)}><ArrowDown className="size-4" aria-hidden /></ToolButton>
        <ToolButton label={t('examPaper.actions.duplicate')} onClick={onDuplicate}><Copy className="size-4" aria-hidden /></ToolButton>
        <ToolButton label={t('examPaper.bank.save')} onClick={onSaveToBank}><BookmarkPlus className="size-4" aria-hidden /></ToolButton>
        <ToolButton label={t('examPaper.actions.deleteQuestion')} onClick={onDelete} className="hover:text-red-300"><Trash2 className="size-4" aria-hidden /></ToolButton>
      </span>
      <Divider />
      <button type="button" onClick={onEdit}
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-white/10 px-2.5 text-xs font-semibold hover:bg-white/20">
        <PenLine className="size-3.5" aria-hidden />{t('examPaper.onPaper.edit')}
      </button>
      <ToolButton label={t('examPaper.onPaper.close')} onClick={onClose}><X className="size-4" aria-hidden /></ToolButton>
    </div>
  );
}

/** The whole question deleted, as from a question's dark bar, which a figure's and a table's own tools replace: red, unlike what acts on the drawing or the cells. */
function RemoveQuestion({ id }: { id: string }) {
  const edit = useContext(PaperEditContext);
  const { t } = usePartTranslation();
  if (!edit?.remove) return null;
  return (
    <SimpleTooltip content={t('examPaper.actions.deleteQuestion')}>
      <button type="button" aria-label={t('examPaper.actions.deleteQuestion')} onClick={() => edit.remove?.(id)}
        className="flex size-7 shrink-0 items-center justify-center rounded-md text-destructive hover:bg-destructive/10">
        <Trash2 className="size-4" aria-hidden />
      </button>
    </SimpleTooltip>
  );
}

/**
 * The open figure question drawn on the paper itself, where it prints and at
 * its size, rather than in the narrow side panel: its tools float just above
 * it in place of the question's dark bar, with its settings behind ⚙, a shape
 * picked with « Déplacer » its own actions, and its points and its letting
 * go at their end. Each change is a step Undo takes back.
 */
export function FigureOnPaper({ question, showKey }: { question: ExamPaperQuestion; showKey: boolean }) {
  const edit = useContext(PaperEditContext);
  const { t } = usePartTranslation();
  // What is drawn goes where it is seen: on the pupils' paper, or, with the answer key shown, on the key alone.
  const layer: FigureLayer = showKey ? 'key' : 'paper';
  if (!edit) return null;
  const onChange = (update: Partial<ExamPaperQuestion> | ((current: ExamPaperQuestion) => ExamPaperQuestion)) =>
    edit.question(question.id, typeof update === 'function' ? update : (current) => ({ ...current, ...update }));
  // Its points, set here as on a question's dark bar: the figure is set on the paper, with no form to open.
  const extra = (
    <>
      <span className="mx-0.5 h-5 w-px shrink-0 bg-border" aria-hidden />
      <PointsBadge points={question.points} ungraded={question.ungraded} compact onPoints={(mark) => onChange(mark)}
        className="h-7 px-1.5 text-xs" />
      <RemoveQuestion id={question.id} />
      {edit.letGo && (
        <SimpleTooltip content={t('examPaper.onPaper.close')}>
          <button type="button" aria-label={t('examPaper.onPaper.close')} onClick={edit.letGo}
            className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
            <X className="size-4" aria-hidden />
          </button>
        </SimpleTooltip>
      )}
    </>
  );
  return (
    // Started afresh on the other layer: a shape left open on one is not continued on the other.
    <FigureCanvas key={layer} figure={question.figure} layer={layer} onLayer={() => undefined}
      onShapes={(change) => onChange((current) => ({ ...current, figure: { ...current.figure, ...change } }))}
      settings={<FigureSettings question={question} onChange={onChange} />}
      paper={{ square: figureSquare(question.figure), extra }} />
  );
}

/** The cell last clicked in each open table on the paper (row -1: its header), shared by the pieces of a table split across pages. */
const tableCells = new Map<string, TableCellPlace>();
const tableCellListeners = new Set<() => void>();
export type TableCellPlace = { row: number; cell: number };
const subscribeTableCells = (listener: () => void) => { tableCellListeners.add(listener); return () => { tableCellListeners.delete(listener); }; };
export function pickTableCell(questionId: string, place: TableCellPlace | null) {
  if (place) tableCells.set(questionId, place); else tableCells.delete(questionId);
  tableCellListeners.forEach((listener) => listener());
}
/** The cell clicked in a table on the paper, for its tools and its highlight. */
export function useTableCell(questionId: string) {
  return useSyncExternalStore(subscribeTableCells, () => tableCells.get(questionId) ?? null, () => null);
}

/**
 * The open table question's tools on the paper, floating above it in place of
 * the question's dark bar, as a figure's: its size, a row or a column more,
 * the clicked cell's row or column taken off, the table emptied, and the
 * clicked cell (or, from its header, its whole column) made the pupil's to
 * fill, its words kept as the key's answer. Its cells are typed in where they
 * stand; no « Modifier »: the table is set here, on the paper. `bar`: the piece of the table that carries the tools (its first page).
 */
export function TableOnPaper({ question, bar, sorting = false, children }: {
  question: ExamPaperQuestion; bar: boolean;
  /** A table to sort words into: its every word an answer, no cell to make one. */
  sorting?: boolean;
  children: ReactNode;
}) {
  const edit = useContext(PaperEditContext);
  const { t } = usePartTranslation();
  const frame = useRef<HTMLDivElement>(null);
  const picked = useTableCell(question.id);
  if (!edit) return <>{children}</>;
  const { columns, rows } = question.table;
  const at = picked && picked.cell < columns.length && picked.row < rows.length ? picked : null;
  const inHeader = at?.row === -1;
  const setTable = (change: (table: ExamPaperQuestion['table']) => ExamPaperQuestion['table']) =>
    edit.question(question.id, (current) => ({ ...current, table: change(current.table) }));
  const columnAnswers = (cell: number) => rows.length > 0 && rows.every((row) => cellAnswer(row[cell] ?? '') !== null);
  const value = at && !inHeader ? rows[at.row]?.[at.cell] ?? '' : '';
  const answerOn = at ? (inHeader ? columnAnswers(at.cell) : cellAnswer(value) !== null) : false;
  const toggleAnswer = () => {
    if (!at) return;
    setTable((table) => ({
      ...table,
      rows: table.rows.map((row, r) => table.columns.map((_, c) => {
        const cell = row[c] ?? '';
        if (c !== at.cell || (!inHeader && r !== at.row)) return cell;
        return answerOn ? toTextCell(cell) : toAnswerCell(cell);
      })),
    }));
  };
  const button = (label: string, onClick: () => void, icon: ReactNode, options: { disabled?: boolean; pressed?: boolean; words?: string } = {}) => (
    <SimpleTooltip content={label}>
      <button type="button" aria-label={label} aria-pressed={options.pressed} disabled={options.disabled} onClick={onClick}
        className={cn('flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40',
          options.pressed && 'bg-muted text-foreground')}>
        {icon}{options.words}
      </button>
    </SimpleTooltip>
  );
  const divider = <span className="mx-0.5 h-5 w-px shrink-0 bg-border" aria-hidden />;
  const tools = (
    <div className="flex flex-wrap items-center gap-0.5">
      {/* Its points, as on a question's dark bar: the table is set on the paper, with no form to open. */}
      <PointsBadge points={question.points} ungraded={question.ungraded} compact onPoints={(mark) => edit.question(question.id, (current) => ({ ...current, ...mark }))}
        className="h-7 px-1.5 text-xs" />
      {divider}
      <TableSizePicker columns={columns.length} rows={rows.length} onSize={(width, height) => setTable((table) => ({
        columns: Array.from({ length: width }, (_, c) => table.columns[c] ?? ''),
        rows: Array.from({ length: height }, (_, r) => Array.from({ length: width }, (_, c) => table.rows[r]?.[c] ?? '')),
      }))} />
      {button(t('examPaper.question.addRow'), () => setTable((table) => ({ ...table, rows: [...table.rows, table.columns.map(() => '')] })),
        <BetweenHorizontalEnd className="size-4" aria-hidden />, { disabled: rows.length >= 20 })}
      {button(t('examPaper.question.addColumn'), () => setTable((table) => ({ columns: [...table.columns, ''], rows: table.rows.map((row) => [...row, '']) })),
        <BetweenVerticalEnd className="size-4" aria-hidden />, { disabled: columns.length >= 8 })}
      {button(t('examPaper.question.removeRow'), () => { if (at && !inHeader) { setTable((table) => ({ ...table, rows: table.rows.filter((_, r) => r !== at.row) })); pickTableCell(question.id, null); } },
        <Rows2 className="size-4 text-destructive" aria-hidden />, { disabled: !at || inHeader || rows.length <= 1 })}
      {button(t('examPaper.question.removeColumn'), () => {
        if (!at) return;
        setTable((table) => ({ columns: table.columns.filter((_, c) => c !== at.cell), rows: table.rows.map((row) => row.filter((_, c) => c !== at.cell)) }));
        pickTableCell(question.id, null);
      }, <Columns2 className="size-4 text-destructive" aria-hidden />, { disabled: !at || columns.length <= 1 })}
      {button(t('examPaper.question.clearTable'), () => setTable((table) => ({
        columns: table.columns.map(() => ''),
        rows: table.rows.map((row) => row.map((cell) => (cellAnswer(cell) !== null ? '{}' : ''))),
      })), <Eraser className="size-4" aria-hidden />, { disabled: ![...columns, ...rows.flat()].some((cell) => (cellAnswer(cell) ?? cell).trim()) })}
      {!sorting && divider}
      {!sorting && button(
        !at ? t('examPaper.question.answerPick') : inHeader ? t(answerOn ? 'examPaper.question.answerColumnOff' : 'examPaper.question.answerColumn') : t(answerOn ? 'examPaper.question.answerCellOff' : 'examPaper.question.answerCell'),
        toggleAnswer, <CircleCheck className="size-4" aria-hidden />,
        { disabled: !at || (inHeader && rows.length === 0), pressed: answerOn, words: t('examPaper.question.answerPlaceholder') },
      )}
      {divider}
      <RemoveQuestion id={question.id} />
      {edit.letGo && button(t('examPaper.onPaper.close'), () => edit.letGo?.(), <X className="size-4" aria-hidden />)}
    </div>
  );
  return (
    <div ref={frame} onPointerDownCapture={(event) => {
      // Not `data-cell`: inside najm-editor, that names a cell of the editor's own tables.
      const place = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-table-cell]')?.dataset.tableCell : undefined;
      if (!place) return;
      const [row, column] = place.split(':').map(Number);
      pickTableCell(question.id, { row, cell: column });
    }}>
      {children}
      {bar && typeof document !== 'undefined' && createPortal(<FloatingBar frame={frame}>{tools}</FloatingBar>, document.body)}
    </div>
  );
}

/** Room left between the question and what floats by it. */
const GAP_PX = 6;

/** The box the sheets scroll in. */
function scrollView(node: HTMLElement): HTMLElement | null {
  for (let at = node.parentElement; at; at = at.parentElement) if (/auto|scroll/u.test(getComputedStyle(at).overflowY)) return at;
  return null;
}

/** The handles at a chosen block's lower edge. */
const HANDLES = '.free-pic-handle, .lines-grip, [data-active] > .row-grip';

/**
 * `children` floating by the open question, outside the sheets, so they are
 * never printed and unscaled by the paper's zoom: `above` its top, at the
 * paper's end side (the right of a French paper, the left of an Arabic one);
 * `below` just under its foot, at the same side, clear of it. Kept inside `frame`,
 * the positioned box around the sheets; `layout` changes whenever the sheets
 * may have moved.
 */
export function FloatingTools({ frame, questionId, anchor, side, place: where, layout, children }: {
  frame: RefObject<HTMLDivElement | null>;
  questionId: string | null;
  /** What it floats by in place of a question: a block on the paper (a picture, a table, answer lines), by its key. */
  anchor?: string | null;
  side: ToolSide;
  place: 'above' | 'below';
  layout: unknown;
  children: ReactNode;
}) {
  const own = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  useLayoutEffect(() => {
    const container = frame.current;
    const selector = anchor ? `.exam-pages [data-block="${CSS.escape(anchor)}"]`
      : questionId ? `.exam-pages [data-question="${CSS.escape(questionId)}"]` : null;
    if (!container || !selector) { setPlace(null); return; }
    const update = () => {
      // A question (or a block) continued on the next page: its first piece for what goes above it, its last for what goes below.
      const pieces = container.querySelectorAll(selector);
      const target = where === 'above' ? pieces[0] : pieces[pieces.length - 1];
      if (!target) { setPlace(null); return; }
      const box = target.getBoundingClientRect();
      // Under it, clear of its handles too: a finger's reach past its edge (blockDrag).
      const foot = Math.max(box.bottom, ...Array.from(target.querySelectorAll(HANDLES), (handle) => { const own = handle.getBoundingClientRect(); return own.height ? own.bottom : 0; }));
      const base = container.getBoundingClientRect();
      const width = own.current?.offsetWidth ?? 0;
      const height = own.current?.offsetHeight ?? 0;
      // Below: clear of the question, its last line (an answer, its boxes) left to read and click.
      const top = where === 'above' ? box.top - base.top - height - GAP_PX : foot - base.top + GAP_PX / 2;
      // Both at the paper's end side: a question's number and words start at the other, the next one's too.
      const x = side === 'left' ? box.left - base.left : box.right - base.left - width;
      // Under a block longer than the screen: at the foot of what is shown of it, never out of sight.
      const view = where === 'below' && anchor ? scrollView(container) : null;
      const shown = view ? Math.max(pieces[0].getBoundingClientRect().top, Math.min(foot + GAP_PX / 2, view.getBoundingClientRect().bottom - height - GAP_PX)) - base.top : top;
      const next = {
        top: Math.max(0, Math.min(shown, base.height - height)),
        left: Math.max(0, Math.min(x, base.width - width)),
      };
      setPlace((current) => (current && Math.abs(current.top - next.top) < 0.5 && Math.abs(current.left - next.left) < 0.5 ? current : next));
    };
    update();
    // The sheets are dealt again after a change, in the paint after it.
    const frameId = requestAnimationFrame(update);
    const observer = new ResizeObserver(update);
    observer.observe(container);
    if (own.current) observer.observe(own.current);
    const view = where === 'below' && anchor ? scrollView(container) : null;
    view?.addEventListener('scroll', update, { passive: true });
    return () => { cancelAnimationFrame(frameId); observer.disconnect(); view?.removeEventListener('scroll', update); };
  }, [frame, questionId, anchor, side, where, layout]);

  if (!questionId && !anchor) return null;
  return (
    // Its clicks belong to the open question: they leave the builder's panel open (PreviewPanel).
    <div ref={own} data-keep-panel="" data-floating-tools="" className={cn('absolute z-10 w-max max-w-full overflow-x-auto rounded-lg [scrollbar-width:none]', !place && 'invisible')} style={{ top: place?.top ?? 0, left: place?.left ?? 0 }}>
      {children}
    </div>
  );
}
