import { FREE_CELL_LINES, FREE_CELL_PICTURE, FREE_TABLE_SIZE, freeCellLength, freeTextFits, type ExamPaper, type FreeBlock, type FreeCellPicture, type FreeTableBlock, type FreeTableBorders, type FreeTableMerge, type FreeTextBlock } from '@sms/contracts';
import { turnedLines } from 'najm-editor';
import { newPaperId } from './examPaperModel';
import { openBlocks, writingAt, writingRequestFits, type FreeSelection } from './paperFreeText';
import { cellFormat, cellWriting, withCellWriting, type CellPlace } from './tableWriting';
import { formatWriting, freeValue, isCharacterCommand, joinWriting, writingState, WRITING_STYLE_KEYS, type WritingCommand, type WritingFragment, type WritingState } from './writingFormat';

export type TableContent = Pick<FreeTableBlock, 'rows' | 'align' | 'header' | 'formats' | 'pictures'>;
export type TablePaste = { table: TableContent; before?: WritingFragment; after?: WritingFragment };
/** The chosen cell; `to`, the other end of a selection of several cells; `picture`, which of its pictures is chosen. */
export type TableCell = { id: string; row: number; column: number; to?: { row: number; column: number }; picture?: number };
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
  const split = openBlocks(siblings, at, newPaperId());
  if (!split) return null;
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

/** A rectangle of a table's cells, its corners included. */
export type CellRect = { top: number; left: number; bottom: number; right: number };

/** The merge a cell is part of, if any. */
export function mergeAt(table: FreeTableBlock, row: number, column: number): FreeTableMerge | undefined {
  return table.merges?.find((merge) => row >= merge.row && row < merge.row + merge.rows && column >= merge.column && column < merge.column + merge.columns);
}

/** The cells from the chosen one to the other end of the selection, grown to hold whole every merge they touch, as Word selects. */
export function selectedRect(table: FreeTableBlock, cell: TableCell): CellRect {
  const end = cell.to ?? cell;
  const rect = {
    top: Math.min(cell.row, end.row), bottom: Math.max(cell.row, end.row),
    left: Math.min(cell.column, end.column), right: Math.max(cell.column, end.column),
  };
  for (let grown = true; grown;) {
    grown = false;
    for (const merge of table.merges ?? []) {
      const bottom = merge.row + merge.rows - 1;
      const right = merge.column + merge.columns - 1;
      const touches = merge.row <= rect.bottom && bottom >= rect.top && merge.column <= rect.right && right >= rect.left;
      if (!touches) continue;
      const next = { top: Math.min(rect.top, merge.row), bottom: Math.max(rect.bottom, bottom), left: Math.min(rect.left, merge.column), right: Math.max(rect.right, right) };
      if (next.top !== rect.top || next.bottom !== rect.bottom || next.left !== rect.left || next.right !== rect.right) { Object.assign(rect, next); grown = true; }
    }
  }
  return rect;
}

const cellsIn = (rect: CellRect): CellPlace[] => Array.from({ length: cellsOf(rect) }, (_, index) => {
  const columns = rect.right - rect.left + 1;
  return { row: rect.top + Math.floor(index / columns), column: rect.left + (index % columns) };
});
const cellsOf = (rect: CellRect) => (rect.bottom - rect.top + 1) * (rect.right - rect.left + 1);
const inside = (rect: CellRect, row: number, column: number) => row >= rect.top && row <= rect.bottom && column >= rect.left && column <= rect.right;
const inOrder = (a: CellPlace, b: CellPlace) => a.row - b.row || a.column - b.column;
/** Each table field present only when it says something. */
function tidy(table: FreeTableBlock): FreeTableBlock {
  const next = { ...table };
  if (!next.merges?.length) delete next.merges;
  if (!next.shading?.length) delete next.shading;
  if (!next.cellLooks?.length) delete next.cellLooks;
  if (!next.formats?.length) delete next.formats;
  if (!next.pictures?.length) delete next.pictures;
  if (next.heights && next.heights.every((height) => height === null)) delete next.heights;
  if (next.widths && next.widths.every((width) => Math.abs(width - 100 / next.widths!.length) < 0.05)) delete next.widths;
  if (next.borders === 'all') delete next.borders;
  return next;
}

/** Widths in per cent that add up to 100, to the tenth, none under the narrowest a column may be. */
export function normalWidths(widths: readonly number[]) {
  const min = FREE_TABLE_SIZE.column;
  const narrow = new Set<number>();
  let scaled: number[] = [];
  for (let settled = false; !settled;) {
    const wide = widths.reduce((sum, width, column) => (narrow.has(column) ? sum : sum + width), 0);
    const room = 100 - narrow.size * min;
    scaled = widths.map((width, column) => (narrow.has(column) ? min : (width / wide) * room));
    settled = true;
    scaled.forEach((width, column) => { if (!narrow.has(column) && width < min - 1e-9) { narrow.add(column); settled = false; } });
  }
  scaled = scaled.map((width) => Math.round(width * 10) / 10);
  // What rounding left over goes to the last column, or the widest when the last has none to give.
  const rest = 100 - scaled.reduce((sum, width) => sum + width, 0);
  const at = scaled[scaled.length - 1] + rest >= min ? scaled.length - 1 : scaled.indexOf(Math.max(...scaled));
  scaled[at] = Math.round((scaled[at] + rest) * 10) / 10;
  return scaled;
}

/** The columns in the other direction, as a right-to-left paper lays them out: the widths, merges, shading and formatting with them. */
export function mirrorTable<T extends Omit<FreeTableBlock, 'id' | 'partId' | 'beforeQuestionId'>>(table: T): T {
  const last = table.align.length - 1;
  const rows = table.rows.map((row) => [...row].reverse());
  const merges = table.merges?.map((merge) => {
    const column = last - (merge.column + merge.columns - 1);
    // The words stand in the merge's first cell, on its new first side.
    if (merge.columns > 1) {
      rows[merge.row][column] = table.rows[merge.row][merge.column];
      rows[merge.row][last - merge.column] = '';
    }
    return { ...merge, column };
  }).sort((a, b) => a.row - b.row || a.column - b.column);
  const turned = <I extends CellPlace>(items: I[] | undefined) => items?.map((item) => {
    const merge = table.merges?.find((entry) => entry.row === item.row && entry.column === item.column);
    return { ...item, column: last - item.column - ((merge?.columns ?? 1) - 1) };
  }).sort((a, b) => a.row - b.row || a.column - b.column);
  const shading = turned(table.shading);
  const cellLooks = turned(table.cellLooks)?.map((item) => (item.lines ? { ...item, lines: turnedLines(item.lines) } : item));
  const formats = turned(table.formats);
  const pictures = turned(table.pictures);
  return {
    ...table, rows, align: [...table.align].reverse(),
    ...(table.widths ? { widths: [...table.widths].reverse() } : {}), ...(merges ? { merges } : {}), ...(shading ? { shading } : {}), ...(cellLooks ? { cellLooks } : {}), ...(formats ? { formats } : {}),
    ...(pictures ? { pictures } : {}),
  };
}
const widthsOf = (table: Pick<FreeTableBlock, 'widths' | 'align'>) => table.widths ?? table.align.map(() => 100 / table.align.length);

/**
 * The selected cells as one, as Word merges them: their words in reading
 * order, a line each, in the first cell, formatted as they were. Null when they are one cell, cross
 * the header row, or their words together are more than a cell holds.
 */
export function mergeCells(table: FreeTableBlock, rect: CellRect): FreeTableBlock | null {
  if (cellsOf(rect) < 2 || (table.header && rect.top === 0 && rect.bottom > 0)) return null;
  const written = cellsIn(rect).filter(({ row, column }) => table.rows[row][column].trim()).map((at) => cellWriting(table, at));
  const words = written.length ? written.reduce(joinWriting) : null;
  const joined = words ? freeValue(words) : '';
  if (joined.length > freeCellLength(table.align.length) || joined.split('\n').length > FREE_CELL_LINES) return null;
  const rows = table.rows.map((cells, row) => cells.map((value, column) => (!inside(rect, row, column) ? value : row === rect.top && column === rect.left ? joined : '')));
  const merges = [...(table.merges ?? []).filter((merge) => !inside(rect, merge.row, merge.column)),
    { row: rect.top, column: rect.left, rows: rect.bottom - rect.top + 1, columns: rect.right - rect.left + 1 }]
    .sort((a, b) => a.row - b.row || a.column - b.column);
  // The merge takes its first cell's shading.
  const first = table.shading?.find((item) => item.row === rect.top && item.column === rect.left);
  const shading = [...(table.shading ?? []).filter((item) => !inside(rect, item.row, item.column)), ...(first ? [first] : [])];
  // Its lines are those around the cells it takes; where its words stand, its first cell's.
  const look = (row: number, column: number) => table.cellLooks?.find((item) => item.row === row && item.column === column);
  const side = (row: number, column: number, name: 'top' | 'end' | 'bottom' | 'start') => { const line = look(row, column)?.lines?.[name]; return line === undefined ? {} : { [name]: line }; };
  const lines = { ...side(rect.top, rect.left, 'top'), ...side(rect.top, rect.right, 'end'), ...side(rect.bottom, rect.left, 'bottom'), ...side(rect.top, rect.left, 'start') };
  const vertical = look(rect.top, rect.left)?.vertical;
  const cellLooks = [...(table.cellLooks ?? []).filter((item) => !inside(rect, item.row, item.column)),
    ...(vertical || Object.keys(lines).length ? [{ row: rect.top, column: rect.left, ...(Object.keys(lines).length ? { lines } : {}), ...(vertical ? { vertical } : {}) }] : [])].sort(inOrder);
  const formats = (table.formats ?? []).filter((item) => !inside(rect, item.row, item.column));
  // Its pictures too, in reading order.
  const pictures = table.pictures?.map((item) => (inside(rect, item.row, item.column) ? { ...item, row: rect.top, column: rect.left } : item)).sort(inOrder);
  const merged = { ...table, rows, merges, shading, cellLooks, formats, pictures };
  return tidy(words ? withCellWriting(merged, { row: rect.top, column: rect.left }, words) : merged);
}

/** The merged cell back into its cells, its words staying in the first, as Word splits them. */
export function splitCell(table: FreeTableBlock, row: number, column: number): FreeTableBlock | null {
  const merge = mergeAt(table, row, column);
  if (!merge) return null;
  return tidy({ ...table, merges: table.merges!.filter((item) => item !== merge) });
}

/** A column wider by `delta` per cent, the one after it (the one before, for the last) narrower by as much. */
export function resizeColumn(table: FreeTableBlock, column: number, delta: number): FreeTableBlock | null {
  const widths = [...widthsOf(table)];
  if (widths.length < 2) return null;
  const other = column < widths.length - 1 ? column + 1 : column - 1;
  const change = Math.max(FREE_TABLE_SIZE.column - widths[column], Math.min(widths[other] - FREE_TABLE_SIZE.column, delta));
  if (Math.abs(change) < 0.05) return null;
  widths[column] += change;
  widths[other] -= change;
  return tidy({ ...table, widths: normalWidths(widths) });
}

/** A row's least height, in millimetres, kept within the paper's bounds and to the half millimetre; null: as its words need. */
export function resizeRow(table: FreeTableBlock, row: number, height: number | null): FreeTableBlock {
  const heights = table.heights ? [...table.heights] : table.rows.map(() => null as number | null);
  heights[row] = height === null ? null : Math.round(Math.min(FREE_TABLE_SIZE.rowMax, Math.max(FREE_TABLE_SIZE.rowMin, height)) * 2) / 2;
  return tidy({ ...table, heights });
}

/** The cells' colour, or none. */
export function shadeCells(table: FreeTableBlock, rect: CellRect, color: string | null): FreeTableBlock {
  const kept = (table.shading ?? []).filter((item) => !inside(rect, item.row, item.column));
  const added: NonNullable<FreeTableBlock['shading']> = [];
  if (color) {
    for (let row = rect.top; row <= rect.bottom; row++) {
      for (let column = rect.left; column <= rect.right; column++) {
        const merge = mergeAt(table, row, column);
        // A merged cell's colour is held by its first cell.
        if (!merge || (merge.row === row && merge.column === column)) added.push({ row, column, color });
      }
    }
  }
  return tidy({ ...table, shading: [...kept, ...added].sort((a, b) => a.row - b.row || a.column - b.column) });
}

export const setBorders = (table: FreeTableBlock, borders: FreeTableBorders): FreeTableBlock =>
  tidy({ ...table, borders, cellLooks: table.cellLooks?.flatMap(({ lines: _lines, ...item }) => (item.vertical ? [item] : [])) });

/** Whether the header row can be turned on: no merge joins the first row to the rows under it. */
export const headerAllowed = (table: FreeTableBlock) => table.header || !table.merges?.some((merge) => merge.row === 0 && merge.rows > 1);

/**
 * The body's rows as the pages may cut them: rows a merge joins go
 * together, when a page holds them. Each group is the rows' indexes in the table.
 */
export function tableUnits(table: FreeTableBlock): number[][] {
  const units: number[][] = [];
  let end = -1;
  for (let row = Number(table.header); row < table.rows.length; row++) {
    if (row > end) units.push([]);
    units[units.length - 1].push(row);
    for (const merge of table.merges ?? []) if (merge.row === row) end = Math.max(end, merge.row + merge.rows - 1);
    end = Math.max(end, row);
  }
  return units;
}

/** What cells hold (their colour, their formatting, their pictures) with each merge's where `to` sends its first cell: the cell that becomes its first. */
function withMerges<I extends CellPlace>(table: FreeTableBlock, items: readonly I[], to: (merge: FreeTableMerge) => CellPlace | null): I[] {
  let moved = [...items];
  for (const merge of table.merges ?? []) {
    const place = to(merge);
    if (!place) continue;
    const held = moved.filter((item) => item.row === merge.row && item.column === merge.column);
    moved = moved.filter((item) => (item.row !== merge.row || item.column !== merge.column) && (item.row !== place.row || item.column !== place.column));
    moved.push(...held.map((item) => ({ ...item, ...place })));
  }
  return moved.sort((a, b) => a.row - b.row || a.column - b.column);
}

/** A row or column added or taken away, the merges, widths, heights, shading, formatting and pictures following. */
export function editTable(table: FreeTableBlock, cell: TableCell, action: TableAction): FreeTableBlock {
  const { row, column } = cell;
  const rows = table.rows;
  const align = table.align;
  const merges = table.merges ?? [];
  const shading = table.shading ?? [];
  const cellLooks = table.cellLooks ?? [];
  const formats = table.formats ?? [];
  const pictures = table.pictures ?? [];
  /** What cells hold once a line is added at `at`, or line `at` taken away. */
  const opened = <I extends CellPlace>(items: readonly I[], axis: 'row' | 'column', at: number) => items.map((item) => (item[axis] >= at ? { ...item, [axis]: item[axis] + 1 } : item));
  const closed = <I extends CellPlace>(items: readonly I[], axis: 'row' | 'column', at: number) => items.filter((item) => item[axis] !== at).map((item) => (item[axis] > at ? { ...item, [axis]: item[axis] - 1 } : item));
  switch (action) {
    case 'row': {
      // Under the cell, or under the merged cell it is part of.
      const own = mergeAt(table, row, column);
      const at = (own ? own.row + own.rows - 1 : row) + 1;
      return tidy({
        ...table, rows: rows.toSpliced(at, 0, align.map(() => '')),
        heights: table.heights?.toSpliced(at, 0, null),
        merges: merges.map((merge) => merge.row >= at ? { ...merge, row: merge.row + 1 } : merge.row + merge.rows > at ? { ...merge, rows: merge.rows + 1 } : merge),
        shading: opened(shading, 'row', at), cellLooks: opened(cellLooks, 'row', at), formats: opened(formats, 'row', at), pictures: opened(pictures, 'row', at),
      });
    }
    case 'column': {
      const own = mergeAt(table, row, column);
      const at = (own ? own.column + own.columns - 1 : column) + 1;
      const widths = widthsOf(table);
      // The new column takes half the width of the one it follows.
      const half = widths[at - 1] / 2;
      return tidy({
        ...table, align: align.toSpliced(at, 0, align[at - 1]), rows: rows.map((r) => r.toSpliced(at, 0, '')),
        widths: table.widths ? normalWidths(widths.toSpliced(at - 1, 1, half, half)) : undefined,
        merges: merges.map((merge) => merge.column >= at ? { ...merge, column: merge.column + 1 } : merge.column + merge.columns > at ? { ...merge, columns: merge.columns + 1 } : merge),
        shading: opened(shading, 'column', at), cellLooks: opened(cellLooks, 'column', at), formats: opened(formats, 'column', at), pictures: opened(pictures, 'column', at),
      });
    }
    case 'deleteRow': {
      // A merge's words, their formatting and its colour, its first row going, move to the row under it.
      const moved = rows.map((cells) => [...cells]);
      const down = (merge: FreeTableMerge) => (merge.row === row && merge.rows > 1 ? { row: row + 1, column: merge.column } : null);
      const kept: FreeTableMerge[] = [];
      for (const merge of merges) {
        if (merge.row + merge.rows <= row) kept.push(merge);
        else if (merge.row > row) kept.push({ ...merge, row: merge.row - 1 });
        else {
          if (merge.row === row && merge.rows > 1) moved[row + 1][merge.column] = moved[row][merge.column];
          // A merge only of this row goes with it.
          if (merge.rows > 1) kept.push({ ...merge, rows: merge.rows - 1 });
        }
      }
      // The header deleted, the row under it takes its place, unless a merge joins that row to the next: a header stands alone.
      const header = table.header && !kept.some((merge) => merge.row === 0 && merge.rows > 1);
      return tidy({
        ...table, header, rows: moved.toSpliced(row, 1), heights: table.heights?.toSpliced(row, 1),
        merges: kept.filter((merge) => merge.rows * merge.columns > 1),
        shading: closed(withMerges(table, shading, down), 'row', row), cellLooks: closed(withMerges(table, cellLooks, down), 'row', row), formats: closed(withMerges(table, formats, down), 'row', row),
        pictures: closed(withMerges(table, pictures, down), 'row', row),
      });
    }
    case 'deleteColumn': {
      const moved = rows.map((cells) => [...cells]);
      const across = (merge: FreeTableMerge) => (merge.column === column && merge.columns > 1 ? { row: merge.row, column: column + 1 } : null);
      const kept: FreeTableMerge[] = [];
      for (const merge of merges) {
        if (merge.column + merge.columns <= column) kept.push(merge);
        else if (merge.column > column) kept.push({ ...merge, column: merge.column - 1 });
        else {
          if (merge.column === column && merge.columns > 1) moved[merge.row][column + 1] = moved[merge.row][column];
          if (merge.columns > 1) kept.push({ ...merge, columns: merge.columns - 1 });
        }
      }
      const widths = widthsOf(table);
      return tidy({
        ...table, align: align.toSpliced(column, 1), rows: moved.map((r) => r.toSpliced(column, 1)),
        widths: table.widths && widths.length > 1 ? normalWidths(widths.toSpliced(column, 1)) : undefined,
        merges: kept.filter((merge) => merge.rows * merge.columns > 1),
        shading: closed(withMerges(table, shading, across), 'column', column), cellLooks: closed(withMerges(table, cellLooks, across), 'column', column), formats: closed(withMerges(table, formats, across), 'column', column),
        pictures: closed(withMerges(table, pictures, across), 'column', column),
      });
    }
    case 'header':
      return headerAllowed(table) ? { ...table, header: !table.header } : table;
    default:
      // The column's alignment, over what its paragraphs had of their own.
      return tidy({ ...table, align: align.toSpliced(column, 1, action), pictures: pictures.map((item) => {
        if (item.column !== column) return item;
        const { align: _align, ...rest } = item;
        return rest;
      }), formats: formats.flatMap((item) => {
        if (item.column !== column || !item.layout) return [item];
        const layout = item.layout.map(({ align: _align, ...rest }) => rest).filter((rest) => Object.keys(rest).length > 1);
        const { layout: _layout, ...words } = item;
        return layout.length ? [{ ...words, layout }] : words.runs ? [words] : [];
      }) });
  }
}

/** The cell words are typed in where (row, column) stands: the merged cell that covers it, else itself; within the table. */
export function ownerCell(table: FreeTableBlock, row: number, column: number) {
  const at = { row: Math.max(0, Math.min(row, table.rows.length - 1)), column: Math.max(0, Math.min(column, table.align.length - 1)) };
  const merge = mergeAt(table, at.row, at.column);
  return merge ? { row: merge.row, column: merge.column } : at;
}

/**
 * The cell chosen after `editTable`: in a new row or column, its first cell
 * that is its own (one a merge grew over holds the merge's words), never the
 * cell the row or column was added from.
 */
export function cellAfter(before: FreeTableBlock, after: FreeTableBlock, { row, column }: TableCell, action: TableAction) {
  const own = mergeAt(before, row, column);
  if (action === 'row') {
    const at = (own ? own.row + own.rows - 1 : row) + 1;
    const free = after.align.findIndex((_, index) => !mergeAt(after, at, index));
    return ownerCell(after, at, Math.max(0, free));
  }
  if (action === 'column') {
    const at = (own ? own.column + own.columns - 1 : column) + 1;
    const free = mergeAt(after, row, at) ? after.rows.findIndex((_, index) => !mergeAt(after, index, at)) : row;
    return ownerCell(after, Math.max(0, free), at);
  }
  return ownerCell(after, row, column);
}

/** The chosen cells that hold words of their own: a merged one once, by its first. */
const ownersIn = (table: FreeTableBlock, rect: CellRect) => cellsIn(rect).filter(({ row, column }) => {
  const merge = mergeAt(table, row, column);
  return !merge || (merge.row === row && merge.column === column);
});
const whole = (block: FreeTextBlock) => ({ start: 0, end: freeValue(block).length });

/** The formatting every word of the chosen cells has, as the bar shows a selection's. */
export function cellsState(table: FreeTableBlock, rect: CellRect): WritingState {
  const blocks = ownersIn(table, rect).map((at) => cellWriting(table, at));
  const states = blocks.map((block) => writingState(block, whole(block)));
  const worded = states.filter((_, index) => freeValue(blocks[index]).trim());
  const [first, ...rest] = worded.length ? worded : states;
  const style = { ...first.style };
  for (const state of rest) for (const key of WRITING_STYLE_KEYS) if (state.style[key] !== style[key]) delete style[key];
  const mixedSize = worded.some((state) => state.mixedSize || state.style.size !== first.style.size || state.style.pt !== first.style.pt);
  return { style, paragraph: first.paragraph, ...(mixedSize ? { mixedSize } : {}) };
}

/** A command on all the words of the chosen cells, as Word gives a selection of cells one formatting. */
export function formatCells(table: FreeTableBlock, rect: CellRect, command: WritingCommand): FreeTableBlock {
  const on = 'toggle' in command && Boolean(cellsState(table, rect).style[command.toggle]);
  return ownersIn(table, rect).reduce((next, at) => {
    const block = cellWriting(next, at);
    const range = whole(block);
    if (isCharacterCommand(command) && !('clear' in command) && range.start === range.end) return next;
    // Bold on some of the words only: on for all, as for a selection of words.
    if ('toggle' in command && Boolean(writingState(block, range).style[command.toggle]) !== on) return next;
    return withCellWriting(next, at, formatWriting(block, range, command));
  }, table);
}

/** The chosen cells emptied, their pictures too; their colour and their place kept. */
export function clearCells(table: FreeTableBlock, rect: CellRect): FreeTableBlock {
  const emptied = table.pictures ? tidy({ ...table, pictures: table.pictures.filter((item) => !inside(rect, item.row, item.column)) }) : table;
  return ownersIn(table, rect).reduce((next, at) => (next.rows[at.row][at.column] || cellFormat(next, at) ? withCellWriting(next, at, { paragraphs: [''] }) : next), emptied);
}

/** A cell's pictures, in order; a merged cell's are its first cell's. */
export const cellPictures = (table: Pick<FreeTableBlock, 'pictures'>, at: CellPlace) => table.pictures?.filter((item) => item.row === at.row && item.column === at.column) ?? [];

/** A cell with these pictures in place of its own. */
export function withCellPictures(table: FreeTableBlock, at: CellPlace, pictures: readonly Omit<FreeCellPicture, 'row' | 'column'>[]): FreeTableBlock {
  const others = (table.pictures ?? []).filter((item) => item.row !== at.row || item.column !== at.column);
  return tidy({ ...table, pictures: [...others, ...pictures.map((item) => ({ ...item, row: at.row, column: at.column }))].sort(inOrder) });
}

/** The room a cell gives its picture on a paper `textWidth` millimetres wide, its sides left out. */
export function cellRoom(table: Pick<FreeTableBlock, 'widths' | 'align' | 'merges' | 'placement'>, at: CellPlace, textWidth: number) {
  const columns = table.merges?.find((merge) => merge.row === at.row && merge.column === at.column)?.columns ?? 1;
  return (widthsOf(table).slice(at.column, at.column + columns).reduce((sum, width) => sum + width, 0) * textWidth * ((table.placement?.width ?? 100) / 100)) / 100 - 4;
}

/** A width a cell's picture may have: to the half millimetre, no taller than one prints. `room`: its cell's. */
export function cellPictureWidth(width: number, ratio: number, room: number = FREE_CELL_PICTURE.max) {
  const most = Math.min(FREE_CELL_PICTURE.max, room, FREE_CELL_PICTURE.height * ratio);
  return Math.max(FREE_CELL_PICTURE.min, Math.floor(Math.min(most, width) * 2) / 2);
}
