import {
  FREE_LINES, freeTextFits, type ExamPaper, type FreeBlock, type FreeLinesBlock, type FreeLinesRuling, type FreeTextBlock,
} from '@sms/contracts';
import { newPaperId } from './examPaperModel';
import { insertFreeBlock } from './freeTable';
import { mergeText } from './freeImage';
import { gaps, writingAt, writingRequestFits, type FreeSelection } from './paperFreeText';
import { freeValue, joinWriting, sliceWriting } from './writingFormat';

/**
 * Answer areas in the paper's flow: lines, a Seyès ruling or an empty box
 * under an instruction. The instruction is the paragraph just before the
 * area; moving paragraphs carries the areas under them.
 */
/** `keep`: the whole area kept on its instruction's page, or let flow again. */
export type LinesAction = 'more' | 'fewer' | 'keep' | FreeLinesRuling;
type Gap = Pick<FreeBlock, 'partId' | 'beforeQuestionId'>;

export const paperFits = (paper: ExamPaper) => (freeTextFits(paper.freeBlocks ?? []) && writingRequestFits(paper) ? paper : null);

export const clampLines = (count: number) => Math.max(FREE_LINES.min, Math.min(FREE_LINES.max, Math.round(count)));

export function newFreeLines(): Omit<FreeLinesBlock, 'partId' | 'beforeQuestionId'> {
  return { id: newPaperId(), kind: 'lines', count: FREE_LINES.initial, ruling: 'dotted' };
}

/**
 * The area under the caret's paragraph, its instruction, wherever the caret
 * is in it: the paragraph stays whole. Typed in an empty paragraph, the area
 * takes that paragraph's place.
 */
export function insertFreeLines(paper: ExamPaper, at: FreeSelection, lines = newFreeLines()) {
  const current = at.id ? writingAt(paper, at.partId, at.beforeQuestionId).find((block) => block.id === at.id) : undefined;
  let end = Math.max(at.start, at.end);
  if (current?.kind === 'text') {
    const value = freeValue(current);
    const next = value.indexOf('\n', end);
    end = next < 0 ? value.length : next;
  }
  const next = insertFreeBlock(paper, { ...at, start: end, end }, lines);
  return next && paperFits(next);
}

export function editLines<T extends Pick<FreeLinesBlock, 'count' | 'ruling' | 'keep'>>(lines: T, action: LinesAction): T {
  if (action === 'more' || action === 'fewer') return { ...lines, count: clampLines(lines.count + (action === 'more' ? 1 : -1)) };
  if (action === 'keep') {
    const { keep, ...rest } = lines;
    return (keep ? rest : { ...rest, keep: true }) as T;
  }
  return { ...lines, ruling: action };
}

/** The area changed, or removed (`null`): the texts it stood between become one again. */
export function updateFreeLines(paper: ExamPaper, id: string, next: FreeLinesBlock | null) {
  const blocks = paper.freeBlocks ?? [];
  const index = blocks.findIndex((block) => block.id === id && block.kind === 'lines');
  if (index < 0) return null;
  if (next) return paperFits({ ...paper, freeBlocks: blocks.toSpliced(index, 1, { ...next, count: clampLines(next.count) }) });
  const block = blocks[index];
  const siblings = writingAt(paper, block.partId, block.beforeQuestionId);
  const here = mergeText(siblings.filter((item) => item !== block));
  return paperFits({ ...paper, freeBlocks: [...here, ...blocks.filter((item) => !siblings.includes(item))] });
}

/** A gap's content one paragraph or one block at a time. */
type Item = { kind: 'para'; text: FreeTextBlock; source: string; index: number; start: number } | { kind: 'block'; block: FreeBlock };

export function explode(siblings: readonly FreeBlock[]) {
  const items: Item[] = [];
  for (const block of siblings) {
    if (block.kind !== 'text') { items.push({ kind: 'block', block }); continue; }
    const value = freeValue(block);
    let start = 0;
    value.split('\n').forEach((paragraph, index) => {
      items.push({ kind: 'para', text: sliceWriting(block, start, start + paragraph.length), source: block.id, index, start });
      start += paragraph.length + 1;
    });
  }
  return items;
}

const isLines = (item: Item | undefined) => item?.kind === 'block' && item.block.kind === 'lines';

/** Past the unit that starts at `start`: a paragraph with the areas under it, a run of areas, or one block. */
function unitEnd(items: readonly Item[], start: number) {
  let end = start + 1;
  if (items[start].kind === 'para' || isLines(items[start])) while (isLines(items[end])) end += 1;
  return end;
}

/** Where the unit that ends at `end` starts. */
function unitStart(items: readonly Item[], end: number) {
  let start = end - 1;
  if (!isLines(items[start])) return start;
  while (start > 0 && isLines(items[start - 1])) start -= 1;
  return start > 0 && items[start - 1].kind === 'para' ? start - 1 : start;
}

/** Paragraphs joined back into text blocks, which take the gap's text ids in order. Also where `track` landed. */
export function rebuild(items: readonly Item[], gap: Gap, ids: readonly string[], track?: Item) {
  const blocks: FreeBlock[] = [];
  let text: FreeTextBlock | null = null;
  let tracked: { index: number; offset: number } | null = null;
  for (const item of items) {
    if (item.kind === 'para') {
      const offset = text ? freeValue(text).length + 1 : 0;
      if (item === track) tracked = { index: blocks.length, offset };
      text = text ? joinWriting(text, item.text) : { ...item.text, ...gap };
      continue;
    }
    if (text) { blocks.push(text); text = null; }
    blocks.push({ ...item.block, ...gap });
  }
  if (text) blocks.push(text);
  const queue = [...ids];
  const result = blocks.map((block) => (block.kind === 'text' ? { ...block, id: queue.shift() ?? newPaperId() } : block));
  return { blocks: result, tracked: tracked && { id: result[tracked.index].id, offset: tracked.offset } };
}

export const textIds = (blocks: readonly FreeBlock[]) => blocks.filter((block) => block.kind === 'text').map((block) => block.id);

/**
 * Items `start` to `end` of a gap one unit up or down; `trackIndex` names the item whose new place is returned. At the gap's edge they
 * go over the question beside it into the next gap. Null at the paper's edge.
 */
function moveItems(paper: ExamPaper, gap: Gap, start: number, end: number, direction: 'up' | 'down', trackIndex?: number) {
  const siblings = writingAt(paper, gap.partId, gap.beforeQuestionId);
  const items = explode(siblings);
  const track = trackIndex === undefined ? undefined : items[trackIndex];
  const moving = items.slice(start, end);
  const others = (paper.freeBlocks ?? []).filter((block) => !siblings.includes(block));
  const up = direction === 'up';
  if (up ? start > 0 : end < items.length) {
    const order = up
      ? (() => { const from = unitStart(items, start); return [...items.slice(0, from), ...moving, ...items.slice(from, start), ...items.slice(end)]; })()
      : (() => { const to = unitEnd(items, end); return [...items.slice(0, start), ...items.slice(end, to), ...moving, ...items.slice(to)]; })();
    const { blocks, tracked } = rebuild(order, gap, textIds(siblings), track);
    const next = paperFits({ ...paper, freeBlocks: [...blocks, ...others] });
    return next && { paper: next, gap, tracked };
  }
  const list = gaps(paper);
  const place = list.findIndex((item) => item.partId === gap.partId && item.beforeQuestionId === gap.beforeQuestionId);
  const target = list[place + (up ? -1 : 1)];
  if (!target) return null;
  const there = writingAt(paper, target.partId, target.beforeQuestionId);
  const here = rebuild([...items.slice(0, start), ...items.slice(end)], gap, textIds(siblings)).blocks;
  const arrived = explode(there);
  const moved = rebuild(up ? [...arrived, ...moving] : [...moving, ...arrived], target, textIds(there), track);
  const next = paperFits({ ...paper, freeBlocks: [...here, ...moved.blocks, ...others.filter((block) => !there.includes(block))] });
  return next && { paper: next, gap: target, tracked: moved.tracked };
}

/**
 * The selected paragraphs (the caret's one) a paragraph up or down, as Word's
 * Alt+Shift+↑/↓, the answer areas under the last of them going along. Returns
 * the paper and the selection on the moved text; null when nothing can move.
 */
export function moveFreeParagraphs(paper: ExamPaper, at: FreeSelection, direction: 'up' | 'down') {
  if (!at.id) return null;
  const gap = { partId: at.partId, beforeQuestionId: at.beforeQuestionId };
  const items = explode(writingAt(paper, gap.partId, gap.beforeQuestionId));
  const paragraphs = items.filter((item): item is Extract<Item, { kind: 'para' }> => item.kind === 'para' && item.source === at.id);
  if (!paragraphs.length) return null;
  const low = Math.min(at.start, at.end);
  const high = Math.max(at.start, at.end);
  const containing = (offset: number) => paragraphs.findLast((item) => item.start <= offset) ?? paragraphs[0];
  const first = containing(low);
  let last = containing(high);
  // A selection ending at a paragraph's very start leaves that paragraph where it is, as in Word.
  if (high > low && last !== first && last.start === high) last = paragraphs[paragraphs.indexOf(last) - 1];
  const start = items.indexOf(first);
  const moved = moveItems(paper, gap, start, unitEnd(items, items.indexOf(last)), direction, start);
  if (!moved?.tracked) return null;
  const { offset, id } = moved.tracked;
  const selection: FreeSelection = { ...moved.gap, id, start: offset + low - first.start, end: offset + high - first.start };
  return { paper: moved.paper, at: selection };
}

/** The area with its instruction a paragraph up or down; on its own when no paragraph stands before it. */
export function moveFreeLines(paper: ExamPaper, id: string, direction: 'up' | 'down') {
  const lines = paper.freeBlocks?.find((block) => block.id === id);
  if (lines?.kind !== 'lines') return null;
  const gap = { partId: lines.partId, beforeQuestionId: lines.beforeQuestionId };
  const items = explode(writingAt(paper, gap.partId, gap.beforeQuestionId));
  let start = items.findIndex((item) => item.kind === 'block' && item.block === lines);
  while (start > 0 && isLines(items[start - 1])) start -= 1;
  if (start > 0 && items[start - 1].kind === 'para') start -= 1;
  return moveItems(paper, gap, start, unitEnd(items, start), direction)?.paper ?? null;
}
