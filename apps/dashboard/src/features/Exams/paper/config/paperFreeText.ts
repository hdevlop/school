import { EXAM_PAPER_LIMITS, freeTextFits, type ExamPaper, type FreeBlock, type FreeTextBlock } from '@sms/contracts';

import { cellOfId, withCellWriting } from './tableWriting';
import { fitWritingFragment, freeValue, replaceWriting, sliceWriting, withParagraphMark, withWrittenPoints, type WritingFragment } from './writingFormat';
import { writtenPoints } from './writtenPoints';

export { freeValue };
export type FreeGap = Pick<FreeTextBlock, 'partId' | 'beforeQuestionId'> & { beforeBlockId?: string };
export type FreeSelection = FreeGap & { id?: string; start: number; end: number };

// One UTF-16 unit per break keeps browser selection offsets identical to model offsets.
export function displayWriting(value: string) {
  return value.replaceAll('\u2028', '\n');
}

/** The native field represents both breaks as LF. Preserve soft breaks outside the edited range. */
export function reconcileWriting(previous: string, input: string, caret: number) {
  if (!previous.includes('\u2028')) return input;
  const shown = displayWriting(previous);
  let end = input.length;
  let oldEnd = shown.length;
  while (end > caret && oldEnd > 0 && input[end - 1] === shown[oldEnd - 1]) { end--; oldEnd--; }
  let start = 0;
  while (start < oldEnd && start < end && shown[start] === input[start]) start++;
  return previous.slice(0, start) + input.slice(start, end) + previous.slice(oldEnd);
}

export const freeParagraphs = (value: string) => value.split('\n').map((p) => p.replaceAll('\u2028', '\n'));
export const freeGapKey = (gap: FreeGap) => JSON.stringify([gap.partId, gap.beforeQuestionId, gap.beforeBlockId]);
export const hasWriting = (paper: ExamPaper) => paper.freeBlocks?.some((b) => b.kind !== 'text' || b.paragraphs.some((p) => p.trim())) ?? false;
/** Whether an empty paragraph says something of its own: points it carries, or the page it begins. Nothing to read, and the teacher's work all the same. */
export const hasMarkedParagraph = (paper: ExamPaper) =>
  paper.freeBlocks?.some((b) => b.kind === 'text' && b.layout?.some((item) => item.points || item.pointsWritten || item.pageBreak)) ?? false;

/** The paper a change made, each instruction whose own words give its marks worth what they say now (`withWrittenPoints`). */
export function withWrittenMarks(before: ExamPaper, after: ExamPaper): ExamPaper {
  if (after.freeBlocks === before.freeBlocks || !after.freeBlocks) return after;
  const old = new Map(before.freeBlocks?.map((block) => [block.id, block]));
  const freeBlocks = after.freeBlocks.map((block) => {
    const was = old.get(block.id);
    return block.kind !== 'text' || block === was ? block : withWrittenPoints(block, was?.kind === 'text' ? was : undefined);
  });
  return freeBlocks.some((block, index) => block !== after.freeBlocks![index]) ? { ...after, freeBlocks } : after;
}

export function writingAt(paper: ExamPaper, partId: string | null, beforeQuestionId: string | null = null) {
  return paper.freeBlocks?.filter((b) => b.partId === partId && b.beforeQuestionId === beforeQuestionId) ?? [];
}

/** Every place free writing can stand, in reading order: the opening, then each part's gaps before its questions and at its end. */
export function gaps(paper: ExamPaper) {
  const list: Pick<FreeBlock, 'partId' | 'beforeQuestionId'>[] = [{ partId: null, beforeQuestionId: null }];
  for (const part of paper.parts) {
    for (const question of part.questions) list.push({ partId: part.id, beforeQuestionId: question.id });
    list.push({ partId: part.id, beforeQuestionId: null });
  }
  return list;
}

/**
 * The number each text block's first numbered paragraph takes, when it is not
 * 1. A numbered list cut by a question, answer lines, a picture or a table goes
 * on counting after it, as Word's lists continue past what interrupts them. A
 * paragraph that is not numbered ends the list, and so does a part's end.
 */
const starts = new WeakMap<ExamPaper, Map<string, number>>();
export function listStarts(paper: ExamPaper) {
  const known = starts.get(paper);
  if (known) return known;
  const found = new Map<string, number>();
  let counted = 0;
  let part: string | null | undefined;
  for (const gap of gaps(paper)) {
    if (gap.partId !== part) { counted = 0; part = gap.partId; }
    for (const block of writingAt(paper, gap.partId, gap.beforeQuestionId)) {
      if (block.kind !== 'text') continue;
      const numbered = new Set(block.layout?.filter((item) => item.list === 'number').map((item) => item.index));
      if (counted && numbered.has(0)) found.set(block.id, counted);
      block.paragraphs.forEach((_, index) => { counted = numbered.has(index) ? counted + 1 : 0; });
    }
  }
  starts.set(paper, found);
  return found;
}

// A question can contain megabytes of inline images. The immutable parts array
// stays the same while typing, so count those bytes only once per revision.
const partBytes = new WeakMap<ExamPaper['parts'], number>();
const bytes = (data: unknown) => new TextEncoder().encode(JSON.stringify(data)).byteLength;
export function writingRequestFits(paper: ExamPaper) {
  let size = partBytes.get(paper.parts);
  if (size === undefined) {
    size = bytes(paper.parts) - 2; // The empty brackets are included below.
    partBytes.set(paper.parts, size);
  }
  return size + bytes({ paper: { ...paper, parts: [] } }) <= EXAM_PAPER_LIMITS.requestBytes;
}

export function withWritingBlock(paper: ExamPaper, block: FreeTextBlock, beforeBlockId?: string): ExamPaper | null {
  const blocks = paper.freeBlocks ?? [];
  const cell = cellOfId(block.id);
  if (cell) {
    // A table's cell: it stays when it is emptied.
    const next = blocks.map((item) => (item.id === cell.tableId && item.kind === 'table' ? withCellWriting(item, cell, block) : item));
    return freeTextFits(next) ? { ...paper, freeBlocks: next } : null;
  }
  const existing = blocks.find((item) => item.id === block.id);
  const remove = block.paragraphs.length === 1 && !block.paragraphs[0] && !block.layout?.length;
  if (remove && !existing) return paper;
  const index = beforeBlockId ? blocks.findIndex((b) => b.id === beforeBlockId) : -1;
  const freeBlocks = remove ? blocks.filter((item) => item !== existing)
    : existing ? blocks.map((item) => item === existing ? block : item)
    : index < 0 ? [...blocks, block] : [...blocks.slice(0, index), block, ...blocks.slice(index)];
  return freeTextFits(freeBlocks) ? { ...paper, freeBlocks } : null;
}

/** Words put at a caret, in the text there or in one of their own (`newId`), and the caret after them; null when the paper cannot hold them. */
export function putWriting(paper: ExamPaper, at: FreeSelection, content: WritingFragment | string, newId: string): { paper: ExamPaper; at: FreeSelection } | null {
  const { id, partId, beforeQuestionId, beforeBlockId } = at;
  const host = paper.freeBlocks?.find((block) => block.kind === 'text' && block.id === id);
  const text: FreeTextBlock = host?.kind === 'text' ? host : { id: newId, kind: 'text', partId, beforeQuestionId, paragraphs: [''] };
  const words = typeof content === 'string' ? content : fitWritingFragment(freeValue(text), at, content);
  const block = replaceWriting(text, at, words);
  if (block.paragraphs.some((paragraph) => paragraph.includes('\0'))) return null;
  const next = withWritingBlock(paper, block, beforeBlockId);
  const end = at.start + (typeof words === 'string' ? words : freeValue(words)).length;
  return next && writingRequestFits(next) ? { paper: next, at: { partId, beforeQuestionId, id: block.id, start: end, end } } : null;
}

export function writeFreeText(paper: ExamPaper, gap: FreeGap, id: string, value: string): ExamPaper | null {
  const blocks = paper.freeBlocks ?? [];
  const existing = blocks.find((block) => block.id === id);
  if (!existing) return withWritingBlock(paper, { kind: 'text', id, partId: gap.partId, beforeQuestionId: gap.beforeQuestionId, paragraphs: freeParagraphs(value) });
  if (existing.kind !== 'text') return null;
  const before = freeValue(existing);
  let start = 0;
  let tail = 0;
  while (start < before.length && before[start] === value[start]) start++;
  while (tail < Math.min(before.length, value.length) - start && before.at(-tail - 1) === value.at(-tail - 1)) tail++;
  return withWritingBlock(paper, replaceWriting(existing, { start, end: before.length - tail }, value.slice(start, value.length - tail)));
}

/** Keep text in the vacated gap, ahead of anything already before the next question. */
export function leaveWriting(paper: ExamPaper, partId: string, questionId: string, next: string | null) {
  const left = writingAt(paper, partId, questionId);
  if (!left.length) return paper;
  return { ...paper, freeBlocks: [
    ...left.map((block) => ({ ...block, beforeQuestionId: next })),
    ...(paper.freeBlocks ?? []).filter((block) => !left.includes(block)),
  ] };
}

/** The caret at a selection's end: what is put on the paper goes after the words selected, and replaces none of them. */
export const afterSelection = (at: FreeSelection): FreeSelection => (at.start === at.end ? at : { ...at, start: at.end });

/** Split once, after inserting the question. Adjacent blocks in the same gap retain their order. */
export function splitWriting(paper: ExamPaper, selection: FreeSelection, partId: string, questionId: string, newId: string) {
  const siblings = writingAt(paper, selection.partId, selection.beforeQuestionId);
  const split = openBlocks(siblings, { ...selection, end: selection.start }, newId);
  if (!split) return paper;
  const before = selection.partId === null ? { partId: null, beforeQuestionId: null } : { partId, beforeQuestionId: questionId };
  const after = { partId, beforeQuestionId: selection.beforeQuestionId };
  return { ...paper, freeBlocks: [
    ...split.left.map((b) => ({ ...b, ...before })),
    ...split.right.map((b) => ({ ...b, ...after })),
    ...(paper.freeBlocks ?? []).filter((b) => !siblings.includes(b)),
  ] };
}

/** Where the words that give a paragraph its own marks stand in its text, when it has some at `offset`. */
function linkedMark(block: FreeTextBlock, offset: number) {
  const value = freeValue(block);
  const index = value.slice(0, offset).split('\n').length - 1;
  const own = block.layout?.find((item) => item.index === index && item.pointsWritten && item.points);
  const base = offset ? value.lastIndexOf('\n', offset - 1) + 1 : 0;
  const mark = own && writtenPoints(value.slice(base).split('\n', 1)[0]);
  return mark ? { points: own.points, start: base + mark.start, end: base + mark.end } : null;
}

/** A caret inside « (2 pts) » goes after it: the marks a paragraph's words give are never cut in two. */
function pastMark(siblings: NonNullable<ExamPaper['freeBlocks']>, at: FreeSelection): FreeSelection {
  const host = at.id && at.start === at.end ? siblings.find((block) => block.id === at.id) : undefined;
  const mark = host?.kind === 'text' ? linkedMark(host, at.start) : null;
  return mark && mark.start < at.start && at.start < mark.end ? { ...at, start: mark.end, end: mark.end } : at;
}

/** Cut the selected gap once, retaining styles and all neighbouring blocks. */
export function splitBlocks(siblings: NonNullable<ExamPaper['freeBlocks']>, selection: FreeSelection, newId: string) {
  const at = pastMark(siblings, selection);
  const anchor = at.id ?? at.beforeBlockId;
  const index = anchor ? siblings.findIndex((block) => block.id === anchor) : siblings.length;
  if (index < 0) return null;
  const left = siblings.slice(0, index);
  if (!at.id) return { left, right: siblings.slice(index) };
  const current = siblings[index];
  const right = siblings.slice(index + 1);
  if (current.kind !== 'text') return { left: [...left, current], right };
  const value = freeValue(current);
  const length = value.length;
  if (at.start < 0 || at.end > length || at.end < at.start) return null;
  let head = at.start ? sliceWriting(current, 0, at.start) : null;
  let tail = at.end < length ? sliceWriting(current, at.end, length) : null;
  // One paragraph cut in two: what it has once (its points, its page break, its list number) stays with the half holding its start.
  const first = value.slice(0, at.start).split('\n').length - 1;
  if (head && tail && first === value.slice(0, at.end).split('\n').length - 1) {
    const paragraphStart = at.start ? value.lastIndexOf('\n', at.start - 1) + 1 : 0;
    const mark = linkedMark(current, at.start);
    if (at.start > paragraphStart) tail = withoutOnce(tail, 0);
    else head = withoutOnce(head, head.paragraphs.length - 1);
    // Marks its words give follow those words.
    if (mark && mark.start >= at.end && at.start > paragraphStart) {
      head = withParagraphMark(head, head.paragraphs.length - 1, {});
      tail = withParagraphMark(tail, 0, { points: mark.points, pointsWritten: true });
    }
  }
  if (head) left.push(head);
  if (tail) right.unshift({ ...tail, id: at.start ? newId : current.id });
  return { left, right };
}

/**
 * The place opened at the caret for a table, a picture or saved writing. At a
 * paragraph's edge it takes the place of that break, as in Word: no blank line
 * beside it. An empty paragraph is taken the same way, unless it carries
 * points: they are the teacher's, so it stays as it is, what is added after it.
 */
export function openBlocks(siblings: NonNullable<ExamPaper['freeBlocks']>, selection: FreeSelection, newId: string) {
  const at = pastMark(siblings, selection);
  const index = siblings.findIndex((block) => block.id === at.id);
  const host = siblings[index];
  if (host?.kind !== 'text') return splitBlocks(siblings, at, newId);
  const value = freeValue(host);
  const paragraph = value.slice(0, at.start).split('\n').length - 1;
  if (at.start === at.end && host.paragraphs[paragraph] === '' && host.layout?.some((item) => item.index === paragraph && item.points)) {
    const last = at.end === value.length;
    return {
      left: [...siblings.slice(0, index), last ? host : sliceWriting(host, 0, at.end)],
      right: [...(last ? [] : [{ ...sliceWriting(host, at.end + 1, value.length), id: newId }]), ...siblings.slice(index + 1)],
    };
  }
  const split = splitBlocks(siblings, at, newId);
  if (!split) return null;
  const edge = (piece: FreeBlock | undefined, end: boolean): FreeBlock[] => {
    if (piece?.kind !== 'text') return piece ? [piece] : [];
    const words = freeValue(piece);
    if (words[end ? words.length - 1 : 0] !== '\n') return [piece];
    const rest = sliceWriting(piece, end ? 0 : 1, end ? words.length - 1 : words.length);
    return rest.paragraphs.length === 1 && !rest.paragraphs[0] && !rest.layout?.length ? [] : [rest];
  };
  return {
    left: at.start > 0 ? [...split.left.slice(0, -1), ...edge(split.left.at(-1), true)] : split.left,
    right: at.end < value.length ? [...edge(split.right[0], false), ...split.right.slice(1)] : split.right,
  };
}

/** A paragraph's points, page break and list marker taken away: what a cut paragraph's other half must not repeat. */
export function withoutOnce(block: FreeTextBlock, index: number): FreeTextBlock {
  const layout = (block.layout ?? [])
    .map((item) => {
      if (item.index !== index) return item;
      const { points: _points, pointsWritten: _written, pageBreak: _break, list: _list, ...rest } = item;
      return rest;
    })
    .filter((item) => Object.keys(item).length > 1);
  const { layout: _layout, ...rest } = block;
  return layout.length ? { ...rest, layout } : rest;
}
