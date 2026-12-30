import { findInText, type FindMatch, type FindOptions } from '../config/paperFind';
import { BLOCK } from '../config/paperPages';
import { askId } from '../adapter/nativeWords';
import { documentBlockId } from '../adapter/schoolHost';
import type { SuggestionSource } from '../config/writingSuggestions';

/**
 * Where what was found stands on the sheets, coloured by the browser's own
 * highlights: nothing is added to the paper's markup, which the print copies.
 * An older browser without them has the question, or the cell, framed.
 */

const ALL = 'paper-find';
const NOW = 'paper-find-now';
/** Coloured at once, around the current one: a letter found thousands of times is not worth a slow page. */
const MOST = 400;

export const FIND_CSS = `
::highlight(${ALL}){background-color:#fde68a;color:#111}
::highlight(${NOW}){background-color:#f97316;color:#fff}
:is(.exam-pages,.ne-sheet) [data-found]{outline:2px solid #f97316;outline-offset:2px;border-radius:2px}
`;

/** Answers and what the paper writes itself (points, numbers), which are not the words of a text. */
const NOT_COPY = '.pts,.num-box,.blank,.key,.key-inline,.key-cell';
/** Where the answer key writes. */
const KEY = '.key,.key-inline,.key-cell,.blank.filled,.line,.srow-text,.write,.pb-line';

/** A block's words as they read, a line break between its lines, and the text nodes they are in. */
function wordsOf(root: Element, accepts: (node: Element) => boolean) {
  let text = '';
  let line: Element | null = null;
  const nodes: { node: Text; at: number }[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const parent = node.parentElement;
    if (!parent || !accepts(parent)) { text += '\n'; continue; }
    const own = parent.closest('.pl,li,td,th,p,div');
    if (line && own !== line) text += '\n';
    line = own;
    nodes.push({ node, at: text.length });
    text += node.data;
  }
  return { text, nodes };
}

function rangeIn({ nodes }: ReturnType<typeof wordsOf>, start: number, end: number): Range | null {
  const first = nodes.findLast((item) => item.at <= start);
  const last = nodes.findLast((item) => item.at < end);
  if (!first || !last) return null;
  const range = document.createRange();
  range.setStart(first.node, Math.min(start - first.at, first.node.length));
  range.setEnd(last.node, Math.min(end - last.at, last.node.length));
  return range;
}

/** The words of free writing on the paper, each piece with its place in the text; a fraction's or a root's among them. */
const piecesIn = (root: HTMLElement, copy: string) => Array.from(root.querySelectorAll<HTMLElement>(`${copy} span[data-offset]`))
  .flatMap((span) => (span.firstChild instanceof Text ? [{ node: span.firstChild, at: Number(span.dataset.offset), block: span.closest<HTMLElement>('[data-block]') }] : []));
function rangeOf(pieces: ReturnType<typeof piecesIn>, start: number, end: number) {
  const first = pieces.findLast((piece) => piece.at <= start);
  // Words a page cuts in two are shown where they begin.
  const last = pieces.findLast((piece) => piece.at < end && piece.block === first?.block);
  if (!first || !last) return null;
  const range = document.createRange();
  range.setStart(first.node, Math.min(start - first.at, first.node.length));
  range.setEnd(last.node, Math.min(end - last.at, last.node.length));
  return { range, block: first.block };
}

export type Search = { query: string; options: FindOptions };

/** Finds each match on the sheets, reading each block once. */
function locator(pages: HTMLElement, matches: readonly FindMatch[], { query, options }: Search, answers: boolean) {
  const known = new Map<string, unknown>();
  const once = <T,>(key: string, read: () => T): T => {
    if (!known.has(key)) known.set(key, read());
    return known.get(key) as T;
  };
  // On the shared sheet the extension wraps School's own block, often with the same id.
  // Read it once, away from the hidden measuring and print copies.
  const sheet = pages.querySelector<HTMLElement>('.ne-desk .ne-sheet');
  const blocks = (key: string) => once(`b|${key}`, () => {
    const id = sheet ? documentBlockId(key) : key;
    return Array.from((sheet ?? pages).querySelectorAll<HTMLElement>(`[data-block="${CSS.escape(id)}"]`))
      .filter((item) => !sheet || !item.parentElement?.closest('.ne-extension'));
  });
  // A match's rank among its question's, for a text the paper shows without saying which one it is.
  const ranks = new Map<FindMatch, number>();
  const counted = new Map<string, number>();
  for (const match of matches) {
    const block = match.key.split(':').slice(0, 2).join(':');
    ranks.set(match, counted.get(block) ?? 0);
    counted.set(block, (counted.get(block) ?? 0) + 1);
  }

  return (match: FindMatch): { range: Range | null; block: HTMLElement | null } => {
    const { place } = match;
    if (place.kind === 'writing') {
      const pieces = once(match.key, () => blocks(match.key).flatMap((block) => piecesIn(block, sheet ? '.ne-text' : '.free-copy')));
      return rangeOf(pieces, match.start, match.end) ?? { range: null, block: blocks(match.key)[0] ?? null };
    }
    if (place.kind === 'grid') {
      const table = sheet ? BLOCK.free(place.blockId) : BLOCK.table(place.blockId);
      const [block] = blocks(table).flatMap((item) => Array.from(item.querySelectorAll<HTMLElement>(`[data-${sheet ? 'cell' : 'at'}="${place.row}:${place.column}"]`)));
      const found = block && rangeOf(once(match.key, () => piecesIn(block, sheet ? '[data-cell]' : '.cell-copy')), match.start, match.end);
      return { range: found?.range ?? null, block: block ?? null };
    }
    const key = place.kind === 'text' ? BLOCK.text : place.kind === 'part' ? BLOCK.part(place.partId) : BLOCK.question(place.questionId);
    const name = match.key.slice(key.length + 1);
    // A question's words that are the document's own text.
    const asked = place.kind === 'question' && name === 'prompt' ? blocks(askId(place.questionId)) : [];
    if (asked.length) return rangeOf(once(match.key, () => asked.flatMap((block) => piecesIn(block, '.ne-text'))), match.start, match.end) ?? { range: null, block: asked[0] };
    const own = blocks(key).flatMap((block) => Array.from(block.querySelectorAll<HTMLElement>(`[data-find="${CSS.escape(name)}"]`)));
    const roots = own.length ? own : blocks(key);
    const spans = once(`s|${own.length ? match.key : key}`, () => roots.flatMap((root) => {
      const words = wordsOf(root, (node) => {
        // A field of answers alone has no mark on them; beside printed words, only what the key writes.
        if (answers) return node.closest(KEY) !== null || (own.length > 0 && !root.querySelector(KEY));
        const refused = node.closest(NOT_COPY);
        return !refused || !root.contains(refused);
      });
      return findInText(words.text, query, options).map((span) => ({ ...span, words }));
    }));
    const span = spans[own.length ? match.nth : ranks.get(match) ?? 0];
    return { range: span ? rangeIn(span.words, span.start, span.end) : null, block: roots[0] ?? null };
  };
}

/** What scrolls the sheets. */
export function scrollerOf(node: HTMLElement) {
  const desk = node.querySelector<HTMLElement>('.ne-desk');
  if (desk) return desk;
  for (let at = node.parentElement; at; at = at.parentElement) if (/auto|scroll/u.test(getComputedStyle(at).overflowY)) return at;
  return null;
}

/**
 * Room above the sheets as high as the bar, scrolled past at once so that
 * nothing moves on screen: words at the paper's very top can then come out
 * from under it. Gives how to take it back.
 */
export function roomAbove(pages: HTMLElement, bar: HTMLElement): () => void {
  const view = scrollerOf(pages);
  const frame = pages.querySelector<HTMLElement>('.ne-desk .ne-seen') ?? pages.parentElement;
  if (!view || !frame) return () => {};
  const height = bar.offsetHeight + 8;
  frame.style.marginTop = `${height}px`;
  // A paper shorter than the screen has nothing to scroll: as much room under it.
  frame.style.marginBottom = `${Math.max(0, height - (view.scrollHeight - view.clientHeight))}px`;
  view.scrollTop += height;
  return () => {
    const top = view.scrollTop;
    frame.style.marginTop = '';
    frame.style.marginBottom = '';
    view.scrollTop = Math.max(0, top - height);
  };
}

/** Takes the colours away. */
export function clearFound(pages: HTMLElement | null) {
  if (typeof CSS !== 'undefined' && 'highlights' in CSS) { CSS.highlights.delete(ALL); CSS.highlights.delete(NOW); }
  pages?.querySelectorAll('[data-found]').forEach((node) => node.removeAttribute('data-found'));
}

/** Colours the matches, the current one apart; gives where that one is, or null while the sheets do not show it. */
export function paintFound(pages: HTMLElement, matches: readonly FindMatch[], current: number, search: Search, answers: boolean): DOMRect | null {
  clearFound(pages);
  if (current < 0) return null;
  const locate = locator(pages, matches, search, answers);
  const now = locate(matches[current]);
  const coloured = 'highlights' in CSS;
  if (coloured) {
    const from = Math.max(0, Math.min(current - MOST / 2, matches.length - MOST));
    const ranges = matches.slice(from, from + MOST).flatMap((match, index) => (index + from === current ? [] : locate(match).range ?? []));
    CSS.highlights.set(ALL, new Highlight(...ranges));
    if (now.range) {
      const highlight = new Highlight(now.range);
      highlight.priority = 1;
      CSS.highlights.set(NOW, highlight);
    }
  }
  if (!coloured || !now.range) now.block?.setAttribute('data-found', '');
  return (now.range ?? now.block)?.getBoundingClientRect() ?? null;
}

const SUGGESTED = 'paper-suggested';
const SUGGESTED_NOW = 'paper-suggested-now';
export const SUGGESTED_CSS = `
::highlight(${SUGGESTED}){background-color:#e0f2fe}
::highlight(${SUGGESTED_NOW}){background-color:#bae6fd}
:is(.exam-pages,.ne-sheet) [data-suggested]{outline:2px solid #0284c7;outline-offset:2px;border-radius:2px}
`;

export function clearSuggested(pages: HTMLElement | null) {
  if (typeof CSS !== 'undefined' && 'highlights' in CSS) { CSS.highlights.delete(SUGGESTED); CSS.highlights.delete(SUGGESTED_NOW); }
  pages?.querySelectorAll('[data-suggested]').forEach((node) => node.removeAttribute('data-suggested'));
}

/** Colours the words exercises are proposed from, the one shown apart; gives where that one begins, or null while the sheets do not show it. */
export function paintSuggested(pages: HTMLElement, current: readonly SuggestionSource[], others: readonly SuggestionSource[]): DOMRect | null {
  clearSuggested(pages);
  const match = ({ blockId, start, end, text }: SuggestionSource): FindMatch => ({ key: BLOCK.free(blockId), place: { kind: 'writing', blockId }, start, end, text, order: 0, nth: 0 });
  const mine = current.map(match);
  const rest = others.slice(0, MOST).map(match);
  const locate = locator(pages, [...mine, ...rest], { query: '', options: {} }, false);
  const places = mine.map(locate);
  if ('highlights' in CSS) {
    CSS.highlights.set(SUGGESTED, new Highlight(...rest.flatMap((each) => locate(each).range ?? [])));
    const highlight = new Highlight(...places.flatMap(({ range }) => range ?? []));
    highlight.priority = 1;
    CSS.highlights.set(SUGGESTED_NOW, highlight);
  } else for (const { block } of places) block?.setAttribute('data-suggested', '');
  const first = places.find(({ range, block }) => range ?? block);
  return (first?.range ?? first?.block)?.getBoundingClientRect() ?? null;
}

/** Brings what was found into the room `bar` leaves, when it is not there already. */
export function showFound(pages: HTMLElement, box: DOMRect, bar: HTMLElement | null) {
  const view = scrollerOf(pages);
  if (!view) return;
  const room = view.getBoundingClientRect();
  const cover = bar?.getBoundingClientRect();
  // Under the bar is not seen: the room begins below it where the two meet.
  const top = cover && cover.left < box.right + 8 && cover.right > box.left - 8 ? Math.max(room.top, cover.bottom) : room.top;
  const down = box.top < top + 8 || box.bottom > room.bottom - 8 ? box.top - (Math.max(top, room.top + room.height * 0.3) + 8) : 0;
  const across = box.left < room.left + 8 || box.right > room.right - 8 ? box.left - room.left - room.width / 3 : 0;
  if (down || across) view.scrollBy({ top: down, left: across, behavior: 'smooth' });
}
