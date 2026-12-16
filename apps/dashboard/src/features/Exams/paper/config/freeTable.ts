import { freeTextFits, type ExamPaper, type FreeBlock, type FreeTableBlock } from '@sms/contracts';
import { newPaperId } from './examPaperModel';
import { splitBlocks, writingAt, writingRequestFits, type FreeSelection } from './paperFreeText';
import { freeValue, sliceWriting, type WritingFragment } from './writingFormat';

export type TableContent = Pick<FreeTableBlock, 'rows' | 'align' | 'header'>;
export type TablePaste = { table: TableContent; before?: WritingFragment; after?: WritingFragment };
export type TableCell = { id: string; row: number; column: number };
export type TableAction = 'row' | 'column' | 'deleteRow' | 'deleteColumn' | 'header' | 'left' | 'center' | 'right';

export function blankTable(rows = 3, columns = 3): TableContent {
  return {
    rows: Array.from({ length: rows }, () => Array<string>(columns).fill('')),
    align: Array(columns).fill('center'), header: true,
  };
}

function checked(paper: ExamPaper) {
  return freeTextFits(paper.freeBlocks ?? []) && writingRequestFits(paper) ? paper : null;
}

/** A table or a picture at the caret: the text around the caret is split, and
 * pasted text before and after it goes on either side. */
export function insertFreeBlock(paper: ExamPaper, at: FreeSelection, block: DistributiveOmit<FreeBlock, 'partId' | 'beforeQuestionId'>,
  around: Pick<TablePaste, 'before' | 'after'> = {}) {
  const { partId, beforeQuestionId } = at;
  const part = paper.parts.find((item) => item.id === partId);
  if ((partId !== null && !part) || (beforeQuestionId && !part?.questions.some((q) => q.id === beforeQuestionId))) return null;
  const siblings = writingAt(paper, partId, beforeQuestionId);
  const split = splitBlocks(siblings, at, newPaperId());
  if (!split) return null;
  // At a paragraph's edge, the table or picture takes the place of that break, as in Word: no blank line beside it.
  const current = siblings.find((block) => block.id === at.id);
  if (current?.kind === 'text') {
    const trim = (piece: FreeBlock | undefined, end: boolean) => {
      if (piece?.kind !== 'text') return [piece];
      const value = freeValue(piece);
      if (value[end ? value.length - 1 : 0] !== '\n') return [piece];
      const rest = sliceWriting(piece, end ? 0 : 1, end ? value.length - 1 : value.length);
      return rest.paragraphs.length === 1 && !rest.paragraphs[0] && !rest.layout?.length ? [] : [rest];
    };
    if (at.start > 0) split.left.splice(-1, 1, ...trim(split.left.at(-1), true) as FreeBlock[]);
    if (at.end < freeValue(current).length) split.right.splice(0, 1, ...trim(split.right[0], false) as FreeBlock[]);
  }
  const gap = { partId, beforeQuestionId };
  const text = (fragment: WritingFragment) => ({ ...gap, ...fragment, id: newPaperId(), kind: 'text' as const });
  return checked({ ...paper, freeBlocks: [
    ...split.left,
    ...(around.before ? [text(around.before)] : []),
    { ...block, ...gap } as FreeBlock,
    ...(around.after ? [text(around.after)] : []),
    ...split.right,
    ...(paper.freeBlocks ?? []).filter((item) => !siblings.includes(item)),
  ] });
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export function insertFreeTable(paper: ExamPaper, at: FreeSelection, content: TablePaste, id: string) {
  return insertFreeBlock(paper, at, { ...content.table, id, kind: 'table' }, content);
}

export function updateFreeTable(paper: ExamPaper, id: string, next: FreeTableBlock | null) {
  const blocks = paper.freeBlocks ?? [];
  const index = blocks.findIndex((block) => block.id === id && block.kind === 'table');
  if (index < 0) return null;
  return checked({ ...paper, freeBlocks: blocks.toSpliced(index, 1, ...(next ? [next] : [])) });
}

export function editTable(table: FreeTableBlock, { row, column }: TableCell, action: TableAction) {
  const rows = table.rows;
  const align = table.align;
  switch (action) {
    case 'row':
      return { ...table, rows: rows.toSpliced(row + 1, 0, align.map(() => '')) };
    case 'column':
      return { ...table, align: align.toSpliced(column + 1, 0, align[column]), rows: rows.map((r) => r.toSpliced(column + 1, 0, '')) };
    case 'deleteRow':
      return { ...table, rows: rows.toSpliced(row, 1) };
    case 'deleteColumn':
      return { ...table, align: align.toSpliced(column, 1), rows: rows.map((r) => r.toSpliced(column, 1)) };
    case 'header':
      return { ...table, header: !table.header };
    default:
      return { ...table, align: align.toSpliced(column, 1, action) };
  }
}

export function setCell(table: FreeTableBlock, row: number, column: number, value: string) {
  return { ...table, rows: table.rows.toSpliced(row, 1, table.rows[row].toSpliced(column, 1, value)) };
}
