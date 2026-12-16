import type { TextRange } from '../config/writingFormat';

function offset(field: HTMLElement, node: Node, index: number) {
  if (node === field) {
    const child = field.children[index] as HTMLElement | undefined;
    if (child) return Number(child.dataset.paragraph);
    const last = field.lastElementChild as HTMLElement | null;
    return last ? Number(last.dataset.paragraph) + last.textContent.length : 0;
  }
  const paragraph = (node instanceof HTMLElement ? node : node.parentElement)?.closest<HTMLElement>('[data-paragraph]');
  if (!paragraph || !field.contains(paragraph)) return 0;
  const range = document.createRange();
  range.selectNodeContents(paragraph);
  range.setEnd(node, index);
  return Number(paragraph.dataset.paragraph) + range.toString().length;
}

export function readWritingRange(field: HTMLElement, range?: AbstractRange): TextRange | null {
  const selection = document.getSelection();
  const actual = range ?? (selection?.rangeCount ? selection.getRangeAt(0) : null);
  if (!actual || !field.contains(actual.startContainer) || !field.contains(actual.endContainer)) return null;
  return { start: offset(field, actual.startContainer, actual.startOffset), end: offset(field, actual.endContainer, actual.endOffset) };
}

function point(field: HTMLElement, pos: number): [Node, number] {
  const nodes = field.querySelectorAll<HTMLElement>('[data-offset]');
  let low = 0;
  let high = nodes.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (Number(nodes[mid].dataset.offset) <= pos) low = mid;
    else high = mid - 1;
  }
  const node = nodes[low];
  if (!node) return [field, 0];
  if (!node.firstChild) return [node.parentNode!, Array.from(node.parentNode!.childNodes).indexOf(node)];
  return [node.firstChild, Math.max(0, Math.min(node.textContent.length, pos - Number(node.dataset.offset)))];
}

export function placeWritingRange(field: HTMLElement, { start, end }: TextRange) {
  const selection = document.getSelection();
  if (!selection) return;
  const range = document.createRange();
  range.setStart(...point(field, start));
  range.setEnd(...point(field, end));
  selection.removeAllRanges();
  selection.addRange(range);
}

export function writingFields(field: HTMLElement) {
  return Array.from(field.closest('.exam-pages')?.querySelectorAll<HTMLElement>('[data-writing]') ?? []);
}

export function containsOffset(field: HTMLElement, offset: number) {
  return offset >= Number(field.dataset.start) && (!field.dataset.end || offset < Number(field.dataset.end));
}

export function moveToSheet(field: HTMLElement, range: TextRange) {
  if (!field.dataset.writing || containsOffset(field, range.start) || range.start !== range.end) return;
  const next = writingFields(field).find((item) => item.dataset.writing === field.dataset.writing && containsOffset(item, range.start));
  if (next) {
    next.focus({ preventScroll: true });
    placeWritingRange(next, range);
    next.scrollIntoView({ block: 'nearest' });
  }
}
