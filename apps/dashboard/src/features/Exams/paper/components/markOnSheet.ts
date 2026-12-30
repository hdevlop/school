import type { ExamPaper } from '@sms/contracts';
import type { EditorDocument } from 'najm-editor';
import { askedIn } from '../adapter/places';
import { paperBlockId } from '../adapter/schoolHost';
import { writtenMarkAt, type MarkTarget } from '../config/paperMarks';
import { BLOCK } from '../config/paperPages';
import { freeValue } from '../config/writingFormat';

/** A mark of the sheet a click fell on, and where it is drawn. */
export type MarkOnSheet = { target: MarkTarget; at: DOMRect };

const [FREE, PART] = [BLOCK.free(''), BLOCK.part('')];
const holds = (box: DOMRect, x: number, y: number) => x >= box.left - 2 && x <= box.right + 2 && y >= box.top - 2 && y <= box.bottom + 2;

/** The last box of an element's own words. */
function lastWords(element: HTMLElement): DOMRect | undefined {
  const range = element.ownerDocument.createRange();
  range.selectNodeContents(element);
  return Array.from(range.getClientRects()).filter((box) => box.width > 0).at(-1);
}

/**
 * Where a mark drawn by CSS after a text (`::after`) stands, which no element
 * tells: at the end of its first line (`data-note`), or right after its words.
 */
function drawnAfter(element: HTMLElement): DOMRect | null {
  const style = getComputedStyle(element, '::after');
  const box = element.getBoundingClientRect();
  const scale = box.width / element.offsetWidth || 1;
  const [wide, gap] = [parseFloat(style.width) * scale, (parseFloat(style.marginInlineStart) || 0) * scale];
  if (!(wide > 0)) return null;
  const rtl = getComputedStyle(element).direction === 'rtl';
  const high = (parseFloat(style.height) || parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.4) * scale;
  if (style.position === 'absolute') {
    const [start, top] = [element.style.getPropertyValue('--after-start'), parseFloat(element.style.getPropertyValue('--after-top')) || 0];
    const from = start ? parseFloat(start) * scale + gap : box.width - wide;
    return new DOMRect(rtl ? box.right - from - wide : box.left + from, box.top + top * scale, wide, high);
  }
  const words = lastWords(element);
  if (!words) {
    // Without words, what CSS draws in their place comes first: a title still to write says where it goes.
    const hint = getComputedStyle(element, '::before');
    const from = gap + (hint.content !== 'none' && hint.position !== 'absolute' ? (parseFloat(hint.width) || 0) * scale : 0);
    return new DOMRect(rtl ? box.right - from - wide : box.left + from, box.top, wide, high);
  }
  const after = rtl ? words.left - gap - wide : words.right + gap;
  // No room left on that line: the mark is alone on the next one, from its start.
  const taking = !(parseFloat(style.marginInlineEnd) < 0);
  if (taking && (rtl ? after < box.left - 2 : after + wide > box.right + 2)) return new DOMRect(rtl ? box.right - gap - wide : box.left + gap, words.bottom, wide, high);
  return new DOMRect(after, words.top, wide, Math.max(high, words.height));
}

/** The mark drawn where the pointer is, beside a question, a part's title or an instruction; null for anything else on the sheet. */
export function drawnMarkAt({ target, clientX: x, clientY: y }: { target: EventTarget | null; clientX: number; clientY: number }, document: EditorDocument, paper: ExamPaper): MarkOnSheet | null {
  if (!(target instanceof Element) || !target.closest('.ne-sheet')) return null;
  const question = target.closest<HTMLElement>('[data-question]')?.dataset.question;
  const printed = target.closest<HTMLElement>('.pts');
  if (printed) return question ? { target: { kind: 'question', questionId: question }, at: printed.getBoundingClientRect() } : null;
  const titled = target.closest<HTMLElement>('[data-part-points]');
  if (titled) {
    const block = titled.closest<HTMLElement>(`[data-block^="${PART}"]`)?.dataset.block;
    return block ? { target: { kind: 'part', partId: block.slice(PART.length) }, at: titled.getBoundingClientRect() } : null;
  }
  // A question's words being typed: its mark follows them.
  const typed = question && target.closest<HTMLElement>('[data-question]')!.querySelector<HTMLElement>('.ed[data-after]');
  if (typed) {
    const at = drawnAfter(typed);
    return at && holds(at, x, y) ? { target: { kind: 'question', questionId: question }, at } : null;
  }
  const noted = target.closest<HTMLElement>('.ne-text [data-paragraph]');
  const at = noted && drawnAfter(noted);
  if (!noted || !at || !holds(at, x, y)) return null;
  const block = noted.closest<HTMLElement>('.ne-text')?.dataset.block ?? '';
  const asked = askedIn(document, block);
  if (asked) return { target: { kind: 'question', questionId: asked }, at };
  const id = paperBlockId(block);
  const writing = id.startsWith(FREE) ? paper.freeBlocks?.find((item) => item.id === id.slice(FREE.length)) : undefined;
  if (writing?.kind !== 'text') return null;
  return { target: { kind: 'writing', blockId: writing.id, paragraph: freeValue(writing).slice(0, Number(noted.dataset.paragraph) || 0).split('\n').length - 1 }, at };
}

/** The mark written in the words the caret was just put in, « (2 pts) », once it is one (`writtenMarkAt`). */
export function writtenMark(paper: ExamPaper, selection: { blockId: string; start: number; end: number; cell?: { row: number; column: number } }): MarkOnSheet | null {
  if (selection.start !== selection.end) return null;
  const id = paperBlockId(selection.blockId);
  const target = id.startsWith(FREE) ? writtenMarkAt(paper, { blockId: id.slice(FREE.length), start: selection.start, cell: selection.cell }) : null;
  const range = window.getSelection()?.rangeCount ? window.getSelection()!.getRangeAt(0) : null;
  const at = range && (range.getClientRects()[0] ?? (range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement)?.getBoundingClientRect());
  return target && at ? { target, at } : null;
}

/** A caret in a text one change made longer or shorter: by the same words as before. */
export function caretAfter(before: string, after: string, offset: number): number {
  let same = 0;
  while (same < Math.min(before.length, after.length) && before[same] === after[same]) same++;
  return offset <= same ? offset : Math.max(same, Math.min(after.length, offset + after.length - before.length));
}
