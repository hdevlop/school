import type { ExamPaper, FreeBlock, FreeImageBlock } from '@sms/contracts';
import { cutParagraph, editImage, mergeText } from './freeImage';
import { explode, paperFits, rebuild, textIds } from './freeLines';
import { gaps, writingAt } from './paperFreeText';

/**
 * A table, a picture or an answer area taken to another place of the paper: by
 * dragging it there, or a paragraph at a time from the keyboard and the tools.
 */

/** Between the paragraphs and blocks of a gap: before the one at `index`, counted with the block still where it is. */
export type MovePlace = { partId: string | null; beforeQuestionId: string | null; index: number };
export type MoveSide = FreeImageBlock['align'];

const sameGap = (a: Omit<MovePlace, 'index'>, b: Omit<MovePlace, 'index'>) => a.partId === b.partId && a.beforeQuestionId === b.beforeQuestionId;

/** Where the block is now, among its gap's paragraphs and blocks; null for a text, which has its own ways to move. */
export function placeOfBlock(paper: ExamPaper, id: string): MovePlace | null {
  const block = paper.freeBlocks?.find((item) => item.id === id);
  if (!block || block.kind === 'text') return null;
  const { partId, beforeQuestionId } = block;
  const index = explode(writingAt(paper, partId, beforeQuestionId)).findIndex((item) => item.kind === 'block' && item.block === block);
  return { partId, beforeQuestionId, index };
}

/** Whether a place is where the block already stands: just before or just after itself. */
export const staysAt = (from: MovePlace, to: MovePlace) => sameGap(from, to) && (to.index === from.index || to.index === from.index + 1);

/**
 * The block at another place, a picture at another side with it. The texts it
 * leaves become one again, and the one it lands in is cut around it. Null when
 * nothing changes, or the place is not on this paper.
 */
export function placeFreeBlock(paper: ExamPaper, id: string, to: MovePlace, side?: MoveSide): ExamPaper | null {
  const from = placeOfBlock(paper, id);
  const block = paper.freeBlocks?.find((item) => item.id === id);
  if (!from || !block || !gaps(paper).some((gap) => sameGap(gap, to))) return null;
  const turned = side && block.kind === 'image' && block.align !== side ? editImage(block, side) : block;
  if (staysAt(from, to)) {
    return turned === block ? null : paperFits({ ...paper, freeBlocks: paper.freeBlocks!.map((item) => (item === block ? turned : item)) });
  }
  const gap = { partId: to.partId, beforeQuestionId: to.beforeQuestionId };
  const here = writingAt(paper, from.partId, from.beforeQuestionId);
  const there = writingAt(paper, gap.partId, gap.beforeQuestionId);
  const left = explode(here).toSpliced(from.index, 1);
  const moving = { kind: 'block' as const, block: turned };
  const others = (paper.freeBlocks ?? []).filter((item) => !here.includes(item) && !there.includes(item));
  if (sameGap(from, to)) {
    const items = left.toSpliced(to.index > from.index ? to.index - 1 : to.index, 0, moving);
    return paperFits({ ...paper, freeBlocks: [...rebuild(items, gap, textIds(here)).blocks, ...others] });
  }
  return paperFits({ ...paper, freeBlocks: [
    ...rebuild(left, from, textIds(here)).blocks,
    ...rebuild(explode(there).toSpliced(to.index, 0, moving), gap, textIds(there)).blocks,
    ...others,
  ] });
}

/**
 * A picture or a table a paragraph up or down. Past the first or last paragraph
 * of its gap, it goes over the question beside it into the next gap. Null when
 * it is already first or last on the paper.
 */
export function moveFreeBlock(paper: ExamPaper, id: string, direction: 'up' | 'down') {
  const block = paper.freeBlocks?.find((item) => item.id === id);
  if (block?.kind !== 'image' && block?.kind !== 'table') return null;
  const up = direction === 'up';
  const siblings = writingAt(paper, block.partId, block.beforeQuestionId);
  const index = siblings.indexOf(block);
  const neighbour = siblings[index + (up ? -1 : 1)];
  const others = (paper.freeBlocks ?? []).filter((item) => !siblings.includes(item));
  const rest = siblings.filter((item) => item !== block);
  if (neighbour) {
    const kept = rest.filter((item) => item !== neighbour);
    const cut = neighbour.kind === 'text' ? cutParagraph(neighbour, up) : null;
    const around: FreeBlock[] = cut ? [cut[0], block, cut[1]] : up ? [block, neighbour] : [neighbour, block];
    const at = Math.min(index, siblings.indexOf(neighbour));
    return paperFits({ ...paper, freeBlocks: [...mergeText([...kept.slice(0, at), ...around, ...kept.slice(at)]), ...others] });
  }
  const order = gaps(paper);
  const target = order[order.findIndex((gap) => sameGap(gap, block)) + (up ? -1 : 1)];
  if (!target) return null;
  const there = writingAt(paper, target.partId, target.beforeQuestionId);
  const placed = { ...block, ...target };
  const moved = mergeText(up ? [...there, placed] : [placed, ...there]);
  return paperFits({ ...paper, freeBlocks: [...mergeText(rest), ...moved, ...others.filter((item) => !there.includes(item))] });
}
