import type { ExamPaper } from '@sms/contracts';
import type { Block, DocumentSelection, EditorDocument } from 'najm-editor';
import { writingAt, type FreeSelection } from '@/features/Exams/paper/config/paperFreeText';
import { paperUnits, unitLength, type PaperSpan, type SpanPoint } from '@/features/Exams/paper/config/paperSpan';
import { cellId, cellOfId } from '@/features/Exams/paper/config/tableWriting';
import { askId, idOf, isRest } from './nativeWords';
import { BLOCK_ID, documentBlockId, SCHOOL_TYPES } from './schoolHost';

/** What a School block of the document refers to in the paper; null for another block. */
const refersTo = (block: Block | undefined, type: typeof SCHOOL_TYPES.part | typeof SCHOOL_TYPES.question, field: 'partId' | 'questionId') => {
  if (block?.kind !== 'extension' || block.type !== type) return null;
  const id = (block.data as Record<string, unknown>)[field];
  return typeof id === 'string' ? id : null;
};
const writingId = (block: Block | undefined) => (block?.id.startsWith(BLOCK_ID.free) ? block.id.slice(BLOCK_ID.free.length) : null);

/** The question whose words a block of the document is; null for any other block. */
export function askedIn({ blocks }: Pick<EditorDocument, 'blocks'>, blockId: string): string | null {
  const rest = blocks[blocks.findIndex((block) => block.id === blockId) + 1];
  return isRest(rest) && askId(idOf(rest)) === blockId ? idOf(rest) : null;
}

/** Whether a selection over several things ends within the words of a question: some of it is taken, not the question. */
export function splitsQuestion(document: EditorDocument, at: DocumentSelection | null): boolean {
  if (!at || !('anchor' in at)) return false;
  const index = (point: typeof at.anchor) => document.blocks.findIndex((block) => block.id === point.blockId);
  const [first, last] = index(at.anchor) <= index(at.focus) ? [at.anchor, at.focus] : [at.focus, at.anchor];
  return [first, last].some((point) => !point.whole && point.offset > 0 && askedIn(document, point.blockId) !== null);
}

/**
 * Where a selection of the document is in the paper, as School's own
 * insertions take a place (a question from its types, the bank, a Word file):
 * the words it is in, else the place right after the thing it holds. Words
 * the paper does not have, as an empty paragraph just begun, are the place
 * they stand at. Null for a selection of nothing the document has.
 */
export function placeOf(document: EditorDocument, paper: ExamPaper, at: DocumentSelection | null): FreeSelection | null {
  const { blocks } = document;
  if (!at) return null;
  // The end of a range, in reading order, whichever way it was made.
  const id = 'before' in at ? at.before : 'anchor' in at
    ? [at.anchor.blockId, at.focus.blockId].sort((one, other) => blocks.findIndex((block) => block.id === one) - blocks.findIndex((block) => block.id === other))[1] : at.blockId;
  const found = id === null ? blocks.length : blocks.findIndex((block) => block.id === id);
  if (found < 0) return null;
  // In a question's words: at the question, whose answer lines come after them.
  const index = !('before' in at) && id !== null && askedIn(document, id) ? found + 1 : found;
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

/** Where words are written, as `placeOf`, but in a table the cell itself: an equation goes there, a question or a file never does. */
export function writingPlaceOf(document: EditorDocument, paper: ExamPaper, at: DocumentSelection | null): FreeSelection | null {
  const id = at && 'start' in at && at.cell ? writingId(document.blocks.find((block) => block.id === at.blockId)) : null;
  const table = id ? paper.freeBlocks?.find((block) => block.id === id) : undefined;
  if (table?.kind !== 'table' || !at || !('start' in at) || !at.cell || table.rows[at.cell.row]?.[at.cell.column] === undefined) return placeOf(document, paper, at);
  return { partId: table.partId, beforeQuestionId: table.beforeQuestionId, id: cellId(table.id, at.cell), start: at.start, end: at.end };
}

/**
 * What a selection of the document takes, as School's own selection over the
 * paper: null for words of one text, or a place with nothing taken. In a
 * table, whichever of its cells, the table. The header, the reading text and
 * an empty paragraph just begun are no part of it: it begins or ends beside
 * them. A question only some of whose words are taken is no part of it either
 * (`splitsQuestion`).
 */
export function spanOf(document: EditorDocument, paper: ExamPaper, at: DocumentSelection | null): PaperSpan | null {
  if (!at || 'before' in at || ('start' in at && !at.cell)) return null;
  const { blocks } = document;
  const units = new Map(paperUnits(paper).map((unit) => ['block' in unit ? `${BLOCK_ID.free}${unit.block.id}` : documentBlockId(unit.key), unit]));
  if (!('anchor' in at)) { const unit = units.get(at.blockId); return unit ? { anchor: { key: unit.key, whole: true }, focus: { key: unit.key, whole: true } } : null; }
  const place = (point: typeof at.anchor) => ({ index: blocks.findIndex((block) => block.id === point.blockId), point });
  const [a, b] = [place(at.anchor), place(at.focus)];
  if (a.index < 0 || b.index < 0) return null;
  const offset = ({ point }: typeof a) => (point.whole ? 0.5 : point.offset);
  const [first, last] = a.index < b.index || (a.index === b.index && offset(a) <= offset(b)) ? [a, b] : [b, a];
  const cut = !first.point.whole && first.point.offset > 0 && askedIn(document, first.point.blockId) !== null;
  const known = blocks.slice(first.index + (cut ? 2 : 0), last.index + 1).flatMap((block) => units.get(block.id) ?? []);
  if (!known.length) return null;
  const end = ({ point }: typeof a, unit: (typeof known)[number], beside: number): SpanPoint => (units.get(point.blockId) !== unit ? { key: unit.key, offset: beside }
    : point.whole ? { key: unit.key, whole: true } : { key: unit.key, offset: point.offset });
  return { anchor: end(first, known[0], 0), focus: end(last, known.at(-1)!, unitLength(known.at(-1)!)) };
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
  if (at.beforeQuestionId) {
    const before = documentBlockId(`${BLOCK_ID.question}${at.beforeQuestionId}`);
    const words = askId(at.beforeQuestionId);
    return has(before) ? { before: askedIn(document, words) ? words : before } : null;
  }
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
  return { before: next ? documentBlockId(`${BLOCK_ID.part}${next.id}`) : null };
}

/** A question's words in the document, where they are its own text: all of them, some, or a caret. Null where they are a field of School's. */
export function wordsAt(document: EditorDocument, questionId: string, at: 'all' | number | { start: number; end: number }): DocumentSelection | null {
  const blockId = askId(questionId);
  const block = document.blocks.find((item) => item.id === blockId);
  if (block?.kind !== 'text' || !askedIn(document, blockId)) return null;
  const length = block.paragraphs.join('\n').length;
  const [start, end] = at === 'all' ? [0, length] : typeof at === 'number' ? [at, at] : [at.start, at.end];
  return { blockId, start: Math.min(start, length), end: Math.min(end, length) };
}

/** Whether everything a selection stands on is in the document. */
export function standsIn({ blocks }: EditorDocument, at: DocumentSelection): boolean {
  const ids = 'before' in at ? (at.before === null ? [] : [at.before]) : 'anchor' in at ? [at.anchor.blockId, at.focus.blockId] : [at.blockId];
  return ids.every((id) => blocks.some((block) => block.id === id));
}

/** A block taken whole. */
export const wholeBlock = (blockId: string): DocumentSelection => ({ anchor: { blockId, whole: true }, focus: { blockId, whole: true } });
