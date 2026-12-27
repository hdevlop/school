import type { ExamPaper, FreeCellFormat, FreeTableBlock, FreeTextBlock, WritingLayout } from '@sms/contracts';
import { freeValue, type WritingFragment } from './writingFormat';

/**
 * A table's cell as a piece of free writing, so the paper's own editor, its
 * formatting, equations, search and Word files treat its words as any others.
 * The words stay in the table's `rows`, where a paper without formatting has
 * always kept them; how they look is beside them, in `formats`.
 */

export type CellPlace = { row: number; column: number };
/** One cell named as a block of writing is: what an editor, a selection or a change is about. */
export const cellId = (tableId: string, { row, column }: CellPlace) => `${tableId}:${row}:${column}`;
export function cellOfId(id: string | undefined): (CellPlace & { tableId: string }) | null {
  const found = /^([^:]+):(\d+):(\d+)$/u.exec(id ?? '');
  return found && { tableId: found[1], row: Number(found[2]), column: Number(found[3]) };
}

type Table = Pick<FreeTableBlock, 'rows' | 'formats'>;
export const cellFormat = (table: Table, { row, column }: CellPlace) => table.formats?.find((item) => item.row === row && item.column === column);

/** The cell's words and formatting, each of its lines a paragraph. */
export function cellWriting(table: Table & Pick<FreeTableBlock, 'id' | 'partId' | 'beforeQuestionId'>, at: CellPlace): FreeTextBlock {
  const { id, partId, beforeQuestionId } = table;
  return cellText({ id: cellId(id, at), partId, beforeQuestionId }, table.rows[at.row][at.column], cellFormat(table, at));
}
export function cellText(block: Pick<FreeTextBlock, 'id' | 'partId' | 'beforeQuestionId'>, words: string, format?: FreeCellFormat): FreeTextBlock {
  return {
    ...block, kind: 'text', paragraphs: words.split('\n'),
    ...(format?.runs?.length ? { runs: format.runs } : {}), ...(format?.layout?.length ? { layout: format.layout } : {}),
  };
}

/** A cell's words and formatting as the table keeps them: a soft break ends a paragraph there, and points and page breaks stay out. */
function keptCell(fragment: WritingFragment): { words: string } & Omit<FreeCellFormat, 'row' | 'column'> {
  const layouts = new Map(fragment.layout?.map(({ index, ...item }) => [index, item]));
  const layout: NonNullable<FreeCellFormat['layout']> = [];
  let line = 0;
  fragment.paragraphs.forEach((paragraph, index) => {
    const { points: _points, pageBreak: _break, keepNext: _keep, ...own }: WritingLayout = layouts.get(index) ?? {};
    const { list: _list, ...next } = own;
    paragraph.split('\n').forEach((_, soft) => {
      const props = soft ? next : own;
      if (Object.keys(props).length) layout.push({ index: line, ...props });
      line += 1;
    });
  });
  return {
    words: freeValue(fragment).replaceAll('\u2028', '\n'),
    ...(fragment.runs?.length ? { runs: fragment.runs } : {}), ...(layout.length ? { layout } : {}),
  };
}

const inOrder = (a: CellPlace, b: CellPlace) => a.row - b.row || a.column - b.column;

/** The table with these words and this formatting in a cell. */
export function withCellWriting<T extends Table>(table: T, { row, column }: CellPlace, fragment: WritingFragment): T {
  const { words, ...format } = keptCell(fragment);
  const others = (table.formats ?? []).filter((item) => item.row !== row || item.column !== column);
  const formats = format.runs || format.layout ? [...others, { row, column, ...format }].sort(inOrder) : others;
  const next = { ...table, rows: table.rows.map((cells, index) => (index === row ? cells.with(column, words) : cells)), formats };
  if (!formats.length) delete (next as Table).formats;
  return next;
}

/** The writing an id names on the paper: a text, or a table's cell. */
export function writingOf(paper: ExamPaper, id: string | undefined): FreeTextBlock | undefined {
  const cell = cellOfId(id);
  const block = paper.freeBlocks?.find((item) => item.id === (cell?.tableId ?? id));
  if (block?.kind === 'text') return block;
  return cell && block?.kind === 'table' && block.rows[cell.row]?.[cell.column] !== undefined ? cellWriting(block, cell) : undefined;
}

/**
 * What a cell read from elsewhere says of its own: its alignment only where
 * it is not its column's, and a direction only where its words alone would
 * not take it (Word writes both on every line of an Arabic table). `rtl`: the
 * way a line goes there without any words yet.
 */
export function ownCellLayout({ align, direction, points: _points, pageBreak: _break, keepNext: _keep, ...layout }: WritingLayout, words: string, column: FreeTableBlock['align'][number], rtl?: boolean): WritingLayout {
  const first = /\p{L}/u.exec(words)?.[0];
  const usual = first ? /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(first) : rtl;
  const natural = usual === undefined || (usual ? 'rtl' : 'ltr') === direction;
  return { ...layout, ...(align && align !== column ? { align } : {}), ...(direction && !natural ? { direction } : {}) };
}
