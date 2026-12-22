import type { ExamPaper } from '@sms/contracts';
import type { Block, DocumentSelection, EditorDocument } from 'najm-editor';
import { writingAt, type FreeSelection } from '@/features/Exams/paper/config/paperFreeText';
import { cellOfId } from '@/features/Exams/paper/config/tableWriting';
import { BLOCK_ID, SCHOOL_TYPES } from './schoolHost';

/** What a School block of the document refers to in the paper; null for another block. */
const refersTo = (block: Block | undefined, type: typeof SCHOOL_TYPES.part | typeof SCHOOL_TYPES.question, field: 'partId' | 'questionId') => {
  if (block?.kind !== 'extension' || block.type !== type) return null;
  const id = (block.data as Record<string, unknown>)[field];
  return typeof id === 'string' ? id : null;
};
const writingId = (block: Block | undefined) => (block?.id.startsWith(BLOCK_ID.free) ? block.id.slice(BLOCK_ID.free.length) : null);

/**
 * Where a selection of the document is in the paper, as School's own
 * insertions take a place (a question from its types, the bank, a Word file):
 * the words it is in, else the place right after the thing it holds. Words
 * the paper does not have, as an empty paragraph just begun, are the place
 * they stand at. Null for a selection of nothing the document has.
 */
export function placeOf({ blocks }: EditorDocument, paper: ExamPaper, at: DocumentSelection | null): FreeSelection | null {
  if (!at) return null;
  // The end of a range, in reading order, whichever way it was made.
  const id = 'before' in at ? at.before : 'anchor' in at
    ? [at.anchor.blockId, at.focus.blockId].sort((one, other) => blocks.findIndex((block) => block.id === one) - blocks.findIndex((block) => block.id === other))[1] : at.blockId;
  const index = id === null ? blocks.length : blocks.findIndex((block) => block.id === id);
  if (index < 0) return null;
  const words = 'start' in at && !at.cell ? writingId(blocks[index]) : null;
  const kept = words ? paper.freeBlocks?.find((block) => block.id === words) : undefined;
  if (kept?.kind === 'text' && 'start' in at) return { partId: kept.partId, beforeQuestionId: kept.beforeQuestionId, id: kept.id, start: at.start, end: at.end };

  const from = 'before' in at ? index : index + 1;
  let partId: string | null = null;
  for (const block of blocks.slice(0, from)) partId = refersTo(block, SCHOOL_TYPES.part, 'partId') ?? partId;
  let beforeBlockId: string | undefined;
  let beforeQuestionId: string | null = null;
  for (const block of blocks.slice(from)) {
    if (refersTo(block, SCHOOL_TYPES.part, 'partId')) break;
    beforeQuestionId = refersTo(block, SCHOOL_TYPES.question, 'questionId');
    if (beforeQuestionId) break;
    const own = writingId(block);
    if (!beforeBlockId && own && paper.freeBlocks?.some((item) => item.id === own)) beforeBlockId = own;
  }
  return { partId, beforeQuestionId, ...(beforeBlockId ? { beforeBlockId } : {}), start: 0, end: 0 };
}

/** A place of the paper as the document's selection: where writing goes on after School put something there. Null when the document does not have it. */
export function selectionOf(document: EditorDocument, paper: ExamPaper, at: FreeSelection): DocumentSelection | null {
  const has = (id: string) => document.blocks.some((block) => block.id === id);
  const cell = cellOfId(at.id);
  if (cell) {
    const blockId = `${BLOCK_ID.free}${cell.tableId}`;
    return has(blockId) ? { blockId, cell: { row: cell.row, column: cell.column }, start: at.start, end: at.end } : null;
  }
  if (at.id) {
    const blockId = `${BLOCK_ID.free}${at.id}`;
    const block = document.blocks.find((item) => item.id === blockId);
    if (block) return block.kind === 'text' ? { blockId, start: at.start, end: at.end } : wholeBlock(blockId);
  }
  if (at.beforeBlockId && has(`${BLOCK_ID.free}${at.beforeBlockId}`)) return { before: `${BLOCK_ID.free}${at.beforeBlockId}` };
  if (at.beforeQuestionId) return has(`${BLOCK_ID.question}${at.beforeQuestionId}`) ? { before: `${BLOCK_ID.question}${at.beforeQuestionId}` } : null;
  // A part's end is where the next one begins; the writing before the parts ends at the first.
  const index = at.partId === null ? -1 : paper.parts.findIndex((part) => part.id === at.partId);
  if (at.partId !== null && index < 0) return null;
  // At the end of words already there, they go on.
  const last = writingAt(paper, at.partId, null).at(-1);
  if (last?.kind === 'text' && has(`${BLOCK_ID.free}${last.id}`)) {
    const end = last.paragraphs.join('\n').length;
    return { blockId: `${BLOCK_ID.free}${last.id}`, start: end, end };
  }
  const next = paper.parts[index + 1];
  return { before: next ? `${BLOCK_ID.part}${next.id}` : null };
}

/** A block taken whole. */
export const wholeBlock = (blockId: string): DocumentSelection => ({ anchor: { blockId, whole: true }, focus: { blockId, whole: true } });
