import { displayWriting } from '../config/paperFreeText';
import { spanPieces, unitLength, unitText, type SpanPoint, type SpanRange, type SpanUnit } from '../config/paperSpan';
import { cellWriting } from '../config/tableWriting';
import { escaped, writingBody } from '../config/writingCopy';
import { freeValue, sliceWriting } from '../config/writingFormat';
import { pointRange } from './clickToWrite';
import { readWritingRange } from './writingSelection';

/**
 * A selection over several things of the paper (paperSpan), on the sheets:
 * the place under the pointer, its colours and what it gives other programs.
 * Nothing is added to the paper's markup but a mark on what is chosen whole,
 * which the screen alone shows.
 */

const NAME = 'paper-span';
export const SPAN_CSS = `
::highlight(${NAME}){background-color:#b3d4fc;color:#111}
.exam-pages [data-spanned]{background-color:rgb(70 117 169 / .2);outline:2px solid #4675a9;outline-offset:1px;border-radius:2px}
.exam-pages h4[data-spanned],.exam-pages [data-spanned] th{box-shadow:inset 0 0 0 9999px rgb(70 117 169 / .2)}
.exam-pages [data-spanned] :is(img,svg){opacity:.75}
.exam-pages[data-spanning] [data-writing]{opacity:0!important}
.exam-pages[data-spanning] :is(h4,[data-question],.free-table){user-select:none}
`;

const unitsOf = (units: readonly SpanUnit[]) => new Map(units.map((unit) => [unit.key, unit]));
const distance = (at: number, from: number, to: number) => (at < from ? from - at : at > to ? at - to : 0);

/** The place of the paper at a point of the screen: in the text there, on the thing there, else beside the nearest one. */
export function pointAt(pages: HTMLElement, units: readonly SpanUnit[], x: number, y: number): SpanPoint | null {
  const known = unitsOf(units);
  const hit = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-block]');
  let element = hit && pages.contains(hit) && known.has(hit.dataset.block!) ? hit : null;
  if (!element) {
    let nearest = { down: Infinity, across: Infinity };
    for (const block of pages.querySelectorAll<HTMLElement>('[data-block]')) {
      if (!known.has(block.dataset.block!)) continue;
      const box = block.getBoundingClientRect();
      const now = { down: distance(y, box.top, box.bottom), across: distance(x, box.left, box.right) };
      if (now.down < nearest.down || (now.down === nearest.down && now.across < nearest.across)) { nearest = now; element = block; }
    }
  }
  if (!element) return null;
  const key = element.dataset.block!;
  const unit = known.get(key)!;
  const box = element.getBoundingClientRect();
  const field = element.querySelector<HTMLElement>('[data-writing]');
  if (unitText(unit) && field) {
    const end = field.dataset.end ? Number(field.dataset.end) : unitLength(unit);
    if (y < box.top) return { key, offset: Number(field.dataset.start) };
    if (y > box.bottom) return { key, offset: end };
    const range = pointRange(Math.min(Math.max(x, box.left + 1), box.right - 1), y);
    const at = range && readWritingRange(field, range);
    return { key, offset: at ? at.start : y < (box.top + box.bottom) / 2 ? Number(field.dataset.start) : end };
  }
  if (y < box.top) return { key, offset: 0 };
  if (y > box.bottom) return { key, offset: 1 };
  return unit.kind === 'title' ? { key, offset: y < (box.top + box.bottom) / 2 ? 0 : 1 } : { key, whole: true };
}

/** The words of a text from `start` to `end`, on each sheet that has some. */
function wordRanges(blocks: readonly HTMLElement[], start: number, end: number): Range[] {
  return blocks.flatMap((block) => {
    const spans = Array.from(block.querySelectorAll<HTMLElement>('.free-copy span[data-offset]')).flatMap((span) => {
      const node = span.firstChild;
      const at = Number(span.dataset.offset);
      return node instanceof Text && at < end && at + node.length > start ? [{ node, at }] : [];
    });
    const [first, last] = [spans[0], spans.at(-1)];
    if (!first || !last) return [];
    const range = document.createRange();
    range.setStart(first.node, Math.max(0, start - first.at));
    range.setEnd(last.node, Math.min(last.node.length, end - last.at));
    return [range];
  });
}

function blocksByKey(pages: HTMLElement) {
  const blocks = new Map<string, HTMLElement[]>();
  for (const block of pages.querySelectorAll<HTMLElement>('[data-block]')) {
    const key = block.dataset.block!;
    const own = blocks.get(key);
    if (own) own.push(block); else blocks.set(key, [block]);
  }
  return blocks;
}

const coloured = () => typeof CSS !== 'undefined' && 'highlights' in CSS;

export function clearSpan(pages: HTMLElement | null) {
  if (coloured()) CSS.highlights.delete(NAME);
  pages?.querySelectorAll('[data-spanned]').forEach((node) => node.removeAttribute('data-spanned'));
}

/** Colours what is selected: the words themselves, and each thing chosen whole. */
export function paintSpan(pages: HTMLElement, range: SpanRange | null) {
  clearSpan(pages);
  if (!range) return;
  const blocks = blocksByKey(pages);
  const words: Range[] = [];
  for (const { unit, start, end } of spanPieces(range)) {
    const own = blocks.get(unit.key) ?? [];
    if (unitText(unit) && coloured()) words.push(...wordRanges(own, start, end));
    else own.forEach((block) => block.setAttribute('data-spanned', ''));
  }
  if (words.length) CSS.highlights.set(NAME, new Highlight(...words));
}

/** What shows a place of the paper, and the way its line reads. */
function shownAt(pages: HTMLElement, { key, offset }: SpanPoint) {
  const blocks = Array.from(pages.querySelectorAll<HTMLElement>(`[data-block="${CSS.escape(key)}"]`));
  if (offset !== undefined) {
    const [range] = wordRanges(blocks, Math.max(0, offset - 1), Math.max(1, offset));
    if (range) return { box: range.getBoundingClientRect(), element: range.startContainer.parentElement };
  }
  const element = blocks[0] ?? null;
  return { box: element?.getBoundingClientRect() ?? null, element };
}

/** Whether the line at a place reads from the right. */
export function readsFromRight(pages: HTMLElement, point: SpanPoint) {
  const { element } = shownAt(pages, point);
  return Boolean(element && getComputedStyle(element.closest('[data-paragraph]') ?? element).direction === 'rtl');
}

/** Brings the end being moved into view, no more than needed. */
export function showPoint(pages: HTMLElement, view: HTMLElement | null, point: SpanPoint) {
  const { box } = shownAt(pages, point);
  if (!box || !view) return;
  const room = view.getBoundingClientRect();
  const over = box.top - room.top - 12;
  const under = box.bottom - room.bottom + 12;
  if (over < 0) view.scrollBy({ top: over });
  else if (under > 0) view.scrollBy({ top: Math.min(under, over) });
}

// ---------------------------------------------------------------------------
// For another program: plain words and HTML
// ---------------------------------------------------------------------------

/**
 * A question as the pupils read it, from its sheet. With the answer key
 * shown, the sheet says more than that: its instruction alone is copied.
 */
function questionCopy(element: HTMLElement | undefined, prompt: string, showKey: boolean) {
  if (!element || showKey) return { plain: prompt, html: `<p dir="auto">${escaped(prompt)}</p>` };
  const copy = element.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('[data-screen-only], button, input, select, textarea').forEach((node) => node.remove());
  for (const node of copy.querySelectorAll('*')) for (const { name } of Array.from(node.attributes)) {
    if (/^(?:class|id|role|tabindex|contenteditable|data-.*|aria-.*|on.*)$/u.test(name)) node.removeAttribute(name);
  }
  return { plain: element.innerText.trim(), html: `<div dir="auto">${copy.innerHTML}</div>` };
}

export function spanCopies(pages: HTMLElement, range: SpanRange, showKey: boolean): { plain: string; html: string } {
  const blocks = blocksByKey(pages);
  const plain: string[] = [];
  const html: string[] = [];
  const put = (words: string, markup: string) => { if (words) plain.push(words); html.push(markup); };
  for (const { unit, start, end } of spanPieces(range)) {
    if (unit.kind === 'title') put(unit.part.title, `<h2 dir="auto">${escaped(unit.part.title)}</h2>`);
    else if (unit.kind === 'question') {
      const copy = questionCopy(blocks.get(unit.key)?.[0], unit.question.prompt, showKey);
      put(copy.plain, copy.html);
    } else if ('block' in unit) {
      const { block } = unit;
      if (block.kind === 'text') put(displayWriting(freeValue(block).slice(start, end)), `<div style="white-space:pre-wrap">${writingBody(sliceWriting(block, start, end))}</div>`);
      else if (block.kind === 'image') put('', `<p><img src="${escaped(block.src)}" alt=""></p>`);
      else if (block.kind === 'lines') put('', '<p><br></p>'.repeat(block.count));
      else {
        const covered = (row: number, column: number) => block.merges?.find((item) => row >= item.row && row < item.row + item.rows && column >= item.column && column < item.column + item.columns);
        const rows = block.rows.map((cells, row) => `<tr>${cells.map((_, column) => {
          const merge = covered(row, column);
          if (merge && (merge.row !== row || merge.column !== column)) return '';
          const tag = block.header && row === 0 ? 'th' : 'td';
          return `<${tag}${merge ? ` rowspan="${merge.rows}" colspan="${merge.columns}"` : ''} style="text-align:${block.align[column]}">${writingBody(cellWriting(block, { row, column }))}</${tag}>`;
        }).join('')}</tr>`).join('');
        put(block.rows.map((cells) => cells.map((cell) => cell.replace(/[\n\u2028]/gu, ' ')).join('\t')).join('\n'), `<table border="1" style="border-collapse:collapse">${rows}</table>`);
      }
    }
  }
  return { plain: plain.join('\n'), html: html.join('') };
}
