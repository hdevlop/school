import type { DocumentSelection } from 'najm-editor';
import { ASKED_TEXT } from '../adapter/nativeWords';
import { BLOCK } from '../config/paperPages';

/**
 * The arrows from one text of najm-editor's sheet to the next, as in one
 * document: out of a question's words, a choice, a row, a cell or a part's
 * title by their first or last line, or their edge, into what is written
 * before or after. Each text is a field of its own,
 * which the browser's own arrows never leave, and najm-editor knows its own
 * fields alone. Everything here is read from the sheet as it is drawn, so
 * wrapped lines, the zoom and the page breaks need nothing of their own.
 */

/** The words written in the document, a table's cell and the empty places between blocks (`ne-gap`) among them. */
const WRITING = '[data-ne-field]';
/** A text of School's own, printed or being typed: a question's, a part's title, the reading text. */
const FIELD = '[data-field]';
const TYPED = '.ed.is-editing';
/** What stands in a field without being typed in it: a blank, a fraction's stroke. */
const PIECE = '[data-raw], .ed-stroke';
/** Put where a look was chosen with no word selected; never in the text. */
const HELD = /\u200b/gu;
const FROM_RIGHT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/u;

type Point = [node: Node, offset: number];

const isGap = (element: Element) => element.classList.contains('ne-gap');
const isWriting = (element: Element) => element.matches(WRITING);
/** A question's words, where they are the document's own text (`nativeWords`): its answer lines stand between them and what comes next. */
const isAsked = (element: Element) => element.matches(ASKED_TEXT);

/** The nodes whose characters are typed, in order; the element itself when it is empty. */
function typedNodes(element: HTMLElement): Node[] {
  // najm-editor names where each of its words starts: what else it draws (a list's number) is no text.
  if (isWriting(element)) return Array.from(element.querySelectorAll('[data-offset]'), (span) => span.firstChild ?? span);
  const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const nodes: Node[] = [];
  while (walker.nextNode()) if (!walker.currentNode.parentElement?.closest(PIECE)) nodes.push(walker.currentNode);
  return nodes.length ? nodes : [element];
}
/** The fraction a character is written in, in the document's own text: one piece of its line, its two numbers over and under it. */
const fractionOf = (node: Node) => (node instanceof Element ? node : node.parentElement)?.closest('.ne-frac') ?? null;
const lengthOf = (node: Node) => (node.nodeType === Node.TEXT_NODE ? node.textContent!.length : 0);

function boxAt([node, offset]: Point, to = offset): DOMRect {
  const range = node.ownerDocument!.createRange();
  range.setStart(node, offset);
  range.setEnd(node, to);
  return range.getClientRects()[0] ?? (node instanceof Element ? node : node.parentElement!).getBoundingClientRect();
}

/** The caret in a text; null when some of it is selected, or it is elsewhere. */
function caretIn(element: HTMLElement): Point | null {
  const selection = element.ownerDocument.getSelection();
  return selection?.isCollapsed && selection.focusNode && element.contains(selection.focusNode) ? [selection.focusNode, selection.focusOffset] : null;
}

/** Whether nothing typed stands before a point of a text, or after it. */
function atEnd(element: HTMLElement, [node, offset]: Point, after: boolean) {
  const range = element.ownerDocument.createRange();
  range.selectNodeContents(element);
  if (after) range.setStart(node, offset); else range.setEnd(node, offset);
  const rest = range.cloneContents();
  // Another paragraph, even an empty one, is somewhere to go.
  return !rest.textContent!.replace(HELD, '') && !rest.querySelector('[data-raw]') && rest.querySelectorAll('[data-paragraph]').length < 2;
}

/** The caret a little further across the page as the browser would take it, then put back: false when it has nowhere to go. */
function moves(element: HTMLElement, side: 'left' | 'right') {
  const selection = element.ownerDocument.getSelection()!;
  const { focusNode, focusOffset } = selection;
  selection.modify('move', side, 'character');
  const moved = selection.focusNode !== focusNode || selection.focusOffset !== focusOffset;
  if (moved && focusNode) selection.collapse(focusNode, focusOffset);
  return moved;
}

/** How far across the screen the caret of a text is. */
export function caretAcross(element: HTMLElement): number | null {
  const caret = caretIn(element);
  return caret && boxAt(caret).left;
}

/** Which way an arrow leaves a text from where its caret is; null while the text has more on that side. */
export function leaving(element: HTMLElement, key: string): 'before' | 'after' | null {
  const caret = caretIn(element);
  if (!caret) return null;
  if (key === 'ArrowUp' || key === 'ArrowDown') {
    const down = key === 'ArrowDown';
    if (atEnd(element, caret, down)) return down ? 'after' : 'before';
    const nodes = typedNodes(element);
    const edge = down ? nodes.at(-1)! : nodes[0];
    const whole = fractionOf(caret[0]) ? null : fractionOf(edge);
    const [own, last] = [boxAt(caret), whole?.getBoundingClientRect() ?? boxAt([edge, down ? lengthOf(edge) : 0])];
    const middle = (own.top + own.bottom) / 2;
    return (down ? last.top >= middle : last.bottom <= middle) ? null : down ? 'after' : 'before';
  }
  const left = key === 'ArrowLeft';
  const line = (caret[0] instanceof Element ? caret[0] : caret[0].parentElement)?.closest('[data-paragraph]') ?? element;
  const forward = left === (getComputedStyle(line).direction === 'rtl');
  const words = element.textContent ?? '';
  const twoWays = FROM_RIGHT.test(words) && /\p{Script=Latin}|\d/u.test(words);
  // In words that read both ways, the edge seen may be anywhere in the text: the browser's to tell.
  if (twoWays ? moves(element, left ? 'left' : 'right') : !atEnd(element, caret, forward)) return null;
  return forward ? 'after' : 'before';
}

/** The place in a text's first or last line nearest to a point across the screen. */
export function nearestPoint(element: HTMLElement, across: number, line: 'first' | 'last'): Point {
  const nodes = typedNodes(element);
  if (line === 'last') nodes.reverse();
  const start: Point = [nodes[0], line === 'last' ? lengthOf(nodes[0]) : 0];
  const row = fractionOf(nodes[0])?.getBoundingClientRect() ?? boxAt(start);
  const onRow = (box: DOMRect) => Math.min(box.bottom, row.bottom) > Math.max(box.top, row.top) + 1;
  let best = { point: start, apart: Math.abs(boxAt(start).left - across) };
  const see = (point: Point, x: number) => { const apart = Math.abs(x - across); if (apart < best.apart) best = { point, apart }; };
  for (const node of nodes) {
    // Beside it: its upper or its lower number is no place to come to from another line.
    if (fractionOf(node)) continue;
    const length = lengthOf(node);
    for (let step = 0; step <= length; step++) {
      const at = line === 'last' ? length - step : step;
      const box = boxAt([node, at]);
      if (onRow(box)) { see([node, at], box.left); continue; }
      // Where the browser wrapped, the caret's box is the line before's: the character begins this one.
      const letter = at < length ? boxAt([node, at], at + 1) : null;
      if (letter && onRow(letter)) see([node, at], FROM_RIGHT.test(node.textContent![at]) ? letter.right : letter.left);
      return best.point;
    }
  }
  return best.point;
}

/** The caret put at the start or the end of a text, or in its first or last line nearest to a point. */
export function placeAtEdge(element: HTMLElement, side: 'start' | 'end', across?: number) {
  const nodes = typedNodes(element);
  const edge = side === 'start' ? nodes[0] : nodes.at(-1)!;
  let point: Point = [edge, side === 'start' ? 0 : lengthOf(edge)];
  // A blank at the very edge has no words of its own beside it.
  if (!atEnd(element, point, side === 'end')) point = [element, side === 'start' ? 0 : element.childNodes.length];
  if (across !== undefined) point = nearestPoint(element, across, side === 'start' ? 'first' : 'last');
  element.ownerDocument.getSelection()?.collapse(...point);
}

/** A place of a text of the document, as its selection. */
function placeIn(element: HTMLElement, [node, offset]: Point): DocumentSelection | null {
  if (isGap(element)) {
    let next = element.nextElementSibling;
    while (next && !(next as HTMLElement).dataset.block) next = next.nextElementSibling;
    return { before: (next as HTMLElement | null)?.dataset.block ?? null };
  }
  const span = (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>('[data-offset]');
  const start = Number(span?.dataset.offset ?? 0) + offset;
  const blockId = element.closest<HTMLElement>('[data-block]')?.dataset.block;
  if (!blockId) return null;
  const cell = element.closest<HTMLElement>('[data-cell]')?.dataset.cell?.split(':').map(Number);
  return { blockId, ...(cell ? { cell: { row: cell[0], column: cell[1] } } : {}), start, end: start };
}

export type NextText =
  /** `outside`: of another question than the one left, or of none. */
  | { kind: 'field'; field: string; outside: boolean }
  /** Where the caret goes in the document, told once it is drawn as it will be. */
  | { kind: 'writing'; place: () => DocumentSelection | null };

const questionOf = (element: Element) => element.closest<HTMLElement>('[data-question]')?.dataset.question;
/** A field that shows: a bar's value is there only while it is typed, an answer not written yet over what follows. */
const shows = (element: Element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden';
/** Side by side on the page: two choices on one line, the cells of a row. */
function abreast(one: Element, other: Element) {
  const [a, b] = [one.getBoundingClientRect(), other.getBoundingClientRect()];
  return Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > Math.min(a.height, b.height) / 2;
}
/** The one of several texts nearest to a point across the page. */
function nearestAcross<T extends Element>(texts: readonly T[], across: number): T {
  const off = (text: T) => { const { left, right } = text.getBoundingClientRect(); return Math.max(left - across, across - right, 0); };
  return texts.reduce((best, text) => (off(text) < off(best) ? text : best), texts[0]);
}

/** The sheet's texts in reading order: a question is drawn there once, whole, whatever pages it is on. */
const textsOf = (sheet: HTMLElement, from?: HTMLElement) => Array.from(sheet.querySelectorAll<HTMLElement>(`${WRITING}, ${FIELD}`))
  .filter((text) => text === from || isWriting(text) || shows(text));

/** A question's first text, or its last one, as it is drawn now; going up or down, the nearest across on that line. */
export function edgeField(sheet: HTMLElement, questionId: string, side: 'start' | 'end', across?: number): string | null {
  const texts = textsOf(sheet).filter((text) => !isWriting(text) && questionOf(text) === questionId);
  const edge = side === 'start' ? texts[0] : texts.at(-1);
  if (!edge) return null;
  return (across === undefined ? edge : nearestAcross(texts.filter((text) => abreast(edge, text)), across)).dataset.field!;
}

/** Whether a text of School's own is on the sheet. */
export const isDrawn = (sheet: HTMLElement, field: string) => Boolean(sheet.querySelector(`[data-field="${CSS.escape(field)}"]`));

/**
 * The text an arrow goes to from the one it leaves: the nearest with words,
 * over the pictures, the answer lines and the empty places between; past the
 * last one, the place to write there. Up and down go from line to line as
 * they are drawn, past what stands beside the text left. Null when the arrow is najm-editor's
 * (from its own words to its own words), or there is nothing that way.
 */
export function nextText(sheet: HTMLElement, from: HTMLElement, way: 'before' | 'after', across?: number): NextText | null {
  const texts = textsOf(sheet, from);
  const at = texts.indexOf(from);
  if (at < 0) return null;
  const rest = way === 'after' ? texts.slice(at + 1) : texts.slice(0, at).reverse();
  const question = questionOf(from);
  const middle = (text: HTMLElement) => { const { top, bottom } = text.getBoundingClientRect(); return top + bottom; };
  // Beside it in its question, or behind: the name of a bar stands under every value.
  const aside = (text: HTMLElement) => across !== undefined && question !== undefined && questionOf(text) === question && !isWriting(text)
    && (abreast(from, text) || (middle(text) < middle(from)) === (way === 'after'));
  const next = rest.find((text) => !isGap(text) && !aside(text));
  const own = isWriting(from);
  if (next && !isWriting(next)) {
    const into = questionOf(next);
    const line = across === undefined || !into ? [next] : rest.filter((text) => !isWriting(text) && questionOf(text) === into && (text === next || abreast(next, text)));
    return { kind: 'field', field: nearestAcross(line, across ?? 0).dataset.field!, outside: into !== question };
  }
  if (own && !isAsked(from) && !(next && isAsked(next))) return null;
  // Nothing is written above the reading text; above the first part, the place nearest to it, under the header.
  const text = next ?? (way === 'after' ? rest.at(-1) : from.dataset.field === BLOCK.text ? undefined : rest[0]);
  if (!text) return null;
  // A table's row is entered by the cell nearest to the caret.
  const row = across === undefined ? null : text.closest('[data-cell]')?.parentElement;
  const cells = row ? Array.from(row.querySelectorAll<HTMLElement>(WRITING)) : [];
  const target = cells.length ? nearestAcross(cells, across!) : text;
  return {
    kind: 'writing',
    place: () => {
      if (!target.isConnected) return null;
      const nodes = typedNodes(target);
      const edge = way === 'after' ? nodes[0] : nodes.at(-1)!;
      return placeIn(target, across === undefined ? [edge, way === 'after' ? 0 : lengthOf(edge)] : nearestPoint(target, across, way === 'after' ? 'first' : 'last'));
    },
  };
}

/** The text of the sheet the keyboard is in, when its arrows may lead out of it: words of the document outside a table, or a text of School's own. */
export function textTyped(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof HTMLElement) || !target.closest('.ne-sheet')) return null;
  return (isWriting(target) && !target.closest('[data-cell]')) || (target.matches(FIELD) && target.matches(TYPED)) ? target : null;
}

/** Whether a click fell on what is drawn before a text, a question's number or its exercise's name: no words are there. */
export function onNumber({ target, clientX, clientY }: { target: EventTarget; clientX: number; clientY: number }): boolean {
  if (!(target instanceof HTMLElement) || !target.matches('.ne-sheet .ne-text')) return false;
  const first = target.querySelector('[data-paragraph]')?.getBoundingClientRect();
  if (!first) return false;
  // Beside the first line, or on a line of its own over it: more than the room every question has above.
  const over = first.top - target.getBoundingClientRect().top > first.height / 3 && clientY < first.top;
  return over || (getComputedStyle(target).direction === 'rtl' ? clientX > first.right : clientX < first.left);
}
