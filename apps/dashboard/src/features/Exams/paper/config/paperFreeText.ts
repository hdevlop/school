import { EXAM_PAPER_LIMITS, freeTextFits, type ExamPaper, type FreeTextBlock } from '@sms/contracts';

export type FreeGap = Pick<FreeTextBlock, 'partId' | 'beforeQuestionId'>;
export type FreeSelection = FreeGap & { id?: string; start: number; end: number };

// One UTF-16 unit per break keeps browser selection offsets identical to model offsets.
export const freeValue = (block: FreeTextBlock) => block.paragraphs.map((p) => p.replaceAll('\n', '\u2028')).join('\n');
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
export const freeGapKey = (gap: FreeGap) => JSON.stringify([gap.partId, gap.beforeQuestionId]);
export const hasWriting = (paper: ExamPaper) => paper.freeBlocks?.some((b) => b.paragraphs.some((p) => p.trim())) ?? false;

export function writingAt(paper: ExamPaper, partId: string | null, beforeQuestionId: string | null = null) {
  return paper.freeBlocks?.filter((b) => b.partId === partId && b.beforeQuestionId === beforeQuestionId) ?? [];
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

export function writeFreeText(paper: ExamPaper, gap: FreeGap, id: string, value: string): ExamPaper | null {
  const blocks = paper.freeBlocks ?? [];
  const existing = blocks.find((block) => block.id === id);
  if (!value && !existing) return paper;
  const block: FreeTextBlock = { kind: 'text', id, partId: gap.partId, beforeQuestionId: gap.beforeQuestionId, paragraphs: freeParagraphs(value) };
  const freeBlocks = !value ? blocks.filter((item) => item.id !== id)
    : existing ? blocks.map((item) => item === existing ? block : item) : [...blocks, block];
  return freeTextFits(freeBlocks) ? { ...paper, freeBlocks } : null;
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

/** Split once, after inserting the question. Adjacent blocks in the same gap retain their order. */
export function splitWriting(paper: ExamPaper, selection: FreeSelection, partId: string, questionId: string, newId: string) {
  const siblings = writingAt(paper, selection.partId, selection.beforeQuestionId);
  const index = siblings.findIndex((block) => block.id === selection.id);
  if (index < 0) return paper;
  const before = selection.partId === null ? { partId: null, beforeQuestionId: null } : { partId, beforeQuestionId: questionId };
  const after = { partId, beforeQuestionId: selection.beforeQuestionId };
  const current = siblings[index];
  const text = freeValue(current);
  const prefix = text.slice(0, selection.start);
  const suffix = text.slice(selection.start);
  const freeBlocks = [
    ...siblings.slice(0, index).map((b) => ({ ...b, ...before })),
    ...(prefix ? [{ ...current, ...before, paragraphs: freeParagraphs(prefix) }] : []),
    ...(suffix ? [{ ...current, ...after, id: prefix ? newId : current.id, paragraphs: freeParagraphs(suffix) }] : []),
    ...siblings.slice(index + 1).map((b) => ({ ...b, ...after })),
    ...(paper.freeBlocks ?? []).filter((b) => !siblings.includes(b)),
  ];
  return { ...paper, freeBlocks };
}
