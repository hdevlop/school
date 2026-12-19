import { describe, expect, test } from 'bun:test';
import { freeCellLength, freeTableShapeFits, freeTextFits, type FreeTableBlock } from '@sms/contracts';
import {
  blankTable, cellAfter, editTable, headerAllowed, ownerCell, mergeAt, mergeCells, resizeColumn, resizeRow, selectedRect, setBorders, shadeCells, splitCell, tableUnits,
  mirrorTable, normalWidths,
} from '@/features/Exams/paper/config/freeTable';
import { readDocxWriting } from '@/features/Exams/paper/config/docxWriting';
import { emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { paperDocx } from '@/features/Exams/paper/config/paperDocx';
import { BLOCK, paginate } from '@/features/Exams/paper/config/paperPages';

const gap = { partId: null, beforeQuestionId: null };
const table = (rows: string[][], header = true): FreeTableBlock => ({ ...gap, id: 'g', kind: 'table', rows, align: rows[0].map(() => 'center'), header });
const verbs = table([['Verbe', 'Présent', 'Passé'], ['manger', 'je mange', "j'ai mangé"], ['finir', 'je finis', "j'ai fini"]]);
const rect = (top: number, left: number, bottom: number, right: number) => ({ top, left, bottom, right });

describe('table structure', () => {
  test('a heading merged across three columns keeps every word in reading order, and splits back', () => {
    const merged = mergeCells(verbs, rect(0, 0, 0, 2))!;
    expect(merged.merges).toEqual([{ row: 0, column: 0, rows: 1, columns: 3 }]);
    expect(merged.rows[0]).toEqual(['Verbe\nPrésent\nPassé', '', '']);
    expect(freeTextFits([merged])).toBe(true);
    const split = splitCell(merged, 0, 1)!;
    expect(split.merges).toBeUndefined();
    expect(split.rows[0]).toEqual(['Verbe\nPrésent\nPassé', '', '']);
    expect(verbs.merges).toBeUndefined();
  });

  test('the header deleted over a row merged with the next: the table loses its header, not the action', () => {
    const merged = mergeCells(table([['H1', 'H2'], ['garder', 'b'], ['', 'c'], ['d', 'e']]), rect(1, 0, 2, 0))!;
    const deleted = editTable(merged, { id: 'g', row: 0, column: 0 }, 'deleteRow');
    expect(deleted).toMatchObject({ header: false, rows: [['garder', 'b'], ['', 'c'], ['d', 'e']], merges: [{ row: 0, column: 0, rows: 2, columns: 1 }] });
    expect(freeTextFits([deleted])).toBe(true);
    // A row merged across only, or not at all, becomes the header as before.
    const across = mergeCells(verbs, rect(1, 0, 1, 2))!;
    expect(editTable(across, { id: 'g', row: 0, column: 0 }, 'deleteRow')).toMatchObject({ header: true, merges: [{ row: 0, column: 0, rows: 1, columns: 3 }] });
    expect(editTable(merged, { id: 'g', row: 3, column: 0 }, 'deleteRow').header).toBe(true);
  });

  test('a merge keeps its colour with its words when its first row or column goes', () => {
    const three = table([['a', 'b', 'c'], ['d', 'e', 'f'], ['g', 'h', 'i'], ['j', 'k', 'l']], false);
    const down = shadeCells(mergeCells(three, rect(0, 0, 2, 0))!, rect(0, 0, 2, 0), 'dbeafe');
    expect(editTable(down, { id: 'g', row: 0, column: 0 }, 'deleteRow')).toMatchObject({
      rows: [['a\nd\ng', 'e', 'f'], ['', 'h', 'i'], ['j', 'k', 'l']], merges: [{ row: 0, column: 0, rows: 2, columns: 1 }], shading: [{ row: 0, column: 0, color: 'dbeafe' }],
    });
    const across = shadeCells(mergeCells(three, rect(1, 0, 1, 2))!, rect(1, 0, 1, 2), 'dbeafe');
    expect(editTable(across, { id: 'g', row: 1, column: 0 }, 'deleteColumn')).toMatchObject({
      merges: [{ row: 1, column: 0, rows: 1, columns: 2 }], shading: [{ row: 1, column: 0, color: 'dbeafe' }],
    });
    // Down to one cell, still coloured; a row in the middle takes no colour away; the whole merge gone, its colour goes.
    const one = editTable(editTable(down, { id: 'g', row: 0, column: 0 }, 'deleteRow'), { id: 'g', row: 0, column: 0 }, 'deleteRow');
    expect(one).toMatchObject({ rows: [['a\nd\ng', 'h', 'i'], ['j', 'k', 'l']], shading: [{ row: 0, column: 0, color: 'dbeafe' }] });
    expect(one.merges).toBeUndefined();
    expect(editTable(down, { id: 'g', row: 1, column: 1 }, 'deleteRow').shading).toEqual([{ row: 0, column: 0, color: 'dbeafe' }]);
    expect(editTable(across, { id: 'g', row: 1, column: 0 }, 'deleteRow').shading).toBeUndefined();
  });

  test('rows and columns added and deleted at random: the table stays valid, and every word and colour left in it stays', () => {
    let seed = 7;
    const random = (below: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * below); };
    for (let round = 0; round < 400; round += 1) {
      let now = table(Array.from({ length: 5 }, (_, r) => Array.from({ length: 4 }, (_, c) => `w${r}${c}`)), random(2) === 0);
      for (let step = 0; step < 4; step += 1) {
        const top = random(now.rows.length); const left = random(now.align.length);
        const area = selectedRect(now, { id: 'g', row: top, column: left, to: { row: Math.min(now.rows.length - 1, top + random(3)), column: Math.min(now.align.length - 1, left + random(3)) } });
        const merged = mergeCells(now, area);
        if (merged && freeTextFits([merged])) now = shadeCells(merged, area, 'dbeafe');
        const row = random(now.rows.length); const column = random(now.align.length);
        const action = (['row', 'column', 'deleteRow', 'deleteColumn'] as const)[random(4)];
        if ((action === 'deleteRow' && now.rows.length < 2) || (action === 'deleteColumn' && now.align.length < 2)) continue;
        const next = editTable(now, { id: 'g', row, column }, action);
        expect(freeTextFits([next])).toBe(true);
        // The cells that go whole with the row or column; any other keeps its words and its colour.
        const own = (r: number, c: number) => mergeAt(now, r, c) ?? { row: r, column: c, rows: 1, columns: 1 };
        for (let r = 0; r < now.rows.length; r += 1) for (let c = 0; c < now.align.length; c += 1) {
          const cell = own(r, c); const words = now.rows[r][c];
          if (cell.row !== r || cell.column !== c || !words) continue;
          if ((action === 'deleteRow' && r === row && cell.rows === 1) || (action === 'deleteColumn' && c === column && cell.columns === 1)) continue;
          const at = next.rows.flatMap((cells, nr) => cells.flatMap((value, nc) => (value === words ? [{ row: nr, column: nc }] : [])));
          expect(at).toHaveLength(1);
          const color = (of: FreeTableBlock, r: number, c: number) => of.shading?.find((item) => item.row === r && item.column === c)?.color;
          expect(color(next, at[0].row, at[0].column)).toBe(color(now, r, c));
        }
        now = next;
      }
    }
  });

  test('an Arabic table merges in its own reading order: the first cell holds the start', () => {
    const arabic = table([['الفعل', 'الماضي'], ['كتب', 'كتبَ']], false);
    const merged = mergeCells(arabic, rect(1, 0, 1, 1))!;
    expect(merged.rows[1][0]).toBe('كتب\nكتبَ');
  });

  test('refuses rather than cuts: too many words, one cell, or the header joined to the body', () => {
    const long = { ...verbs, rows: [verbs.rows[0], ['a'.repeat(freeCellLength(3) - 5), 'b'.repeat(10), ''], verbs.rows[2]] };
    expect(mergeCells(long, rect(1, 0, 1, 1))).toBeNull();
    expect(mergeCells(verbs, rect(1, 1, 1, 1))).toBeNull();
    expect(mergeCells(verbs, rect(0, 0, 1, 0))).toBeNull();
    const body = mergeCells(verbs, rect(1, 0, 2, 0))!;
    expect(body.merges).toEqual([{ row: 1, column: 0, rows: 2, columns: 1 }]);
    expect(headerAllowed({ ...body, header: false, merges: [{ row: 0, column: 0, rows: 2, columns: 1 }] })).toBe(false);
  });

  test('a selection grows to hold every merge it touches, and a cell knows its merge', () => {
    const merged = mergeCells(verbs, rect(1, 0, 2, 0))!;
    expect(selectedRect(merged, { id: 'g', row: 1, column: 1, to: { row: 2, column: 0 } })).toEqual(rect(1, 0, 2, 1));
    expect(selectedRect(merged, { id: 'g', row: 2, column: 1, to: { row: 2, column: 0 } })).toEqual(rect(1, 0, 2, 1));
    expect(mergeAt(merged, 2, 0)).toEqual({ row: 1, column: 0, rows: 2, columns: 1 });
    expect(mergeAt(merged, 2, 1)).toBeUndefined();
  });

  test('columns resize with their neighbour, stay at least 5 %, and add up to 100', () => {
    const wider = resizeColumn(verbs, 0, 10)!;
    expect(wider.widths).toEqual([43.3, 23.3, 33.4]);
    const last = resizeColumn(verbs, 2, 20)!;
    expect(last.widths![1]).toBeCloseTo(13.3, 1);
    let narrow = verbs;
    for (let i = 0; i < 10; i++) narrow = resizeColumn(narrow, 0, -10) ?? narrow;
    expect(narrow.widths![0]).toBe(5);
    expect(narrow.widths!.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 5);
    expect(resizeColumn(table([['a']]), 0, 10)).toBeNull();
    expect(freeTextFits([narrow])).toBe(true);
  });

  test('rows take a least height within bounds, and lose it again', () => {
    const tall = resizeRow(verbs, 1, 23.3);
    expect(tall.heights).toEqual([null, 23.5, null]);
    expect(resizeRow(verbs, 1, 500).heights![1]).toBe(80);
    expect(resizeRow(tall, 1, null).heights).toBeUndefined();
  });

  test('borders and shading: a merge takes its first cell colour, plain values drop out', () => {
    const shaded = shadeCells(verbs, rect(0, 0, 0, 2), 'fde68a');
    expect(shaded.shading).toHaveLength(3);
    const merged = mergeCells(shaded, rect(0, 0, 0, 2))!;
    expect(merged.shading).toEqual([{ row: 0, column: 0, color: 'fde68a' }]);
    expect(shadeCells(merged, rect(0, 0, 0, 2), null).shading).toBeUndefined();
    expect(setBorders(verbs, 'outside').borders).toBe('outside');
    expect(setBorders(setBorders(verbs, 'outside'), 'all').borders).toBeUndefined();
  });

  test('adding and deleting rows and columns keeps merges, widths, heights and shading in place', () => {
    const merged = mergeCells(resizeRow(resizeColumn(shadeCells(verbs, rect(2, 2, 2, 2), 'dbeafe'), 0, 10)!, 2, 20), rect(1, 0, 2, 0))!;
    // A row added inside the merge grows it.
    const grown = editTable(merged, { id: 'g', row: 1, column: 1 }, 'row');
    expect(grown.merges).toEqual([{ row: 1, column: 0, rows: 3, columns: 1 }]);
    expect(grown.heights).toEqual([null, null, null, 20]);
    expect(grown.shading).toEqual([{ row: 3, column: 2, color: 'dbeafe' }]);
    // From the merged cell, a row goes under the whole merge.
    const under = editTable(merged, { id: 'g', row: 1, column: 0 }, 'row');
    expect(under.rows).toHaveLength(4);
    expect(under.merges).toEqual(merged.merges);
    // The merge's first row deleted: its words move down, the merge shrinks to one cell and goes.
    const deleted = editTable(merged, { id: 'g', row: 1, column: 1 }, 'deleteRow');
    expect(deleted.merges).toBeUndefined();
    expect(deleted.rows[1][0]).toBe('manger\nfinir');
    // A column added takes half its neighbour's width; deleting it gives it back.
    const wide = editTable(merged, { id: 'g', row: 1, column: 0 }, 'column');
    expect(wide.widths).toEqual([21.7, 21.7, 23.3, 33.3]);
    expect(wide.merges).toEqual(merged.merges);
    expect(editTable(merged, { id: 'g', row: 0, column: 0 }, 'column').merges).toEqual(merged.merges);
    const back = editTable(wide, { id: 'g', row: 0, column: 1 }, 'deleteColumn');
    expect(back.merges).toEqual(merged.merges);
    for (const next of [grown, under, deleted, wide, back]) expect(freeTableShapeFits(next)).toBe(true);
  });

  test('the cell typed in after a row or column is added is in it, never the cell it was added from', () => {
    const grid = table([['h', 'i', 'j'], ['a', 'b', 'c'], ['d', 'e', 'f'], ['g', 'k', 'l'], ['m', 'n', 'o']]);
    const after = (from: FreeTableBlock, cell: { row: number; column: number }, action: 'row' | 'column' | 'deleteRow') => {
      const next = editTable(from, { id: 'g', ...cell }, action);
      const at = cellAfter(from, next, { id: 'g', ...cell }, action);
      const merge = mergeAt(next, at.row, at.column);
      expect(merge ? { row: merge.row, column: merge.column } : at).toEqual(at);
      return { at, value: next.rows[at.row][at.column] };
    };
    const down = mergeCells({ ...grid, rows: grid.rows.map((cells, row) => cells.map((value, column) => (column === 0 && row > 1 ? '' : value))) }, rect(1, 0, 3, 0))!;
    expect(after(down, { row: 1, column: 0 }, 'row')).toEqual({ at: { row: 4, column: 0 }, value: '' });
    // A row added inside the merge: its first cell of its own, beside the merged one.
    expect(after(down, { row: 2, column: 1 }, 'row')).toEqual({ at: { row: 3, column: 1 }, value: '' });
    expect(after(grid, { row: 2, column: 2 }, 'row')).toEqual({ at: { row: 3, column: 0 }, value: '' });
    const across = mergeCells({ ...grid, rows: grid.rows.map((cells, row) => (row === 1 ? ['a', '', ''] : cells)) }, rect(1, 0, 1, 1))!;
    expect(after(across, { row: 1, column: 0 }, 'column')).toEqual({ at: { row: 1, column: 2 }, value: '' });
    expect(after(across, { row: 2, column: 0 }, 'column')).toEqual({ at: { row: 2, column: 1 }, value: '' });
    // A row taken away under a merge: the merged cell, which can be typed in.
    expect(after(down, { row: 2, column: 0 }, 'deleteRow').at).toEqual({ row: 1, column: 0 });
    expect(ownerCell(down, 99, 0)).toEqual({ row: 4, column: 0 });
  });

  test('the pages cut a table only between rows no merge joins', () => {
    const merged = mergeCells(table([['h', 'i'], ['a', 'b'], ['c', 'd'], ['e', 'f'], ['g', 'k']]), rect(2, 1, 3, 1))!;
    expect(tableUnits(merged)).toEqual([[1], [2, 3], [4]]);
    expect(tableUnits({ ...blankTable(3, 2), ...gap, id: 'x', kind: 'table' })).toEqual([[1], [2]]);
  });

  test('the shared check refuses overlaps, words under a merge, bad widths and colours', () => {
    const ok = mergeCells(verbs, rect(1, 0, 2, 0))!;
    expect(freeTableShapeFits({ ...ok, merges: [...ok.merges!, { row: 2, column: 0, rows: 1, columns: 2 }] })).toBe(false);
    expect(freeTableShapeFits({ ...ok, rows: ok.rows.toSpliced(2, 1, ['x', 'y', 'z']) })).toBe(false);
    expect(freeTableShapeFits({ ...verbs, widths: [50, 30, 30] })).toBe(false);
    expect(freeTableShapeFits({ ...verbs, widths: [90, 5, 5] })).toBe(true);
    expect(freeTableShapeFits({ ...verbs, shading: [{ row: 0, column: 0, color: 'FDE68A' }] })).toBe(false);
    expect(freeTableShapeFits({ ...verbs, heights: [null, 3, null] })).toBe(false);
    expect(freeTextFits([{ ...verbs, merges: [{ row: 0, column: 0, rows: 2, columns: 1 }] }])).toBe(false);
  });

  test('narrow columns keep the least width, the rest share what is left', () => {
    for (const asked of [[1, 1, 98], [98, 1, 1], [2.5, 2.5, 95], Array.from({ length: 12 }, (_, i) => (i ? 1 : 500))]) {
      const widths = normalWidths(asked);
      expect(Math.min(...widths)).toBeGreaterThanOrEqual(5);
      expect(widths.reduce((sum, width) => sum + width, 0)).toBeCloseTo(100, 5);
    }
  });

  const rich: FreeTableBlock = {
    ...table([['Verbe', 'Temps', '', 'Note'], ['manger', 'je mange', "j'ai mangé", ''], ['', 'tu manges', 'tu as mangé', '']]),
    widths: [30, 25, 25, 20], heights: [null, 20, null], borders: 'rows',
    merges: [{ row: 0, column: 1, rows: 1, columns: 2 }, { row: 1, column: 0, rows: 2, columns: 1 }],
    shading: [{ row: 0, column: 1, color: 'fde68a' }, { row: 2, column: 3, color: 'dbeafe' }],
  };

  test('mirrored for the other direction, the words stay with their merge, and twice gives it back', () => {
    const mirrored = mirrorTable(rich);
    expect(freeTableShapeFits(mirrored)).toBe(true);
    expect(mirrored.rows[0]).toEqual(['Note', 'Temps', '', 'Verbe']);
    expect(mirrored.merges).toEqual([{ row: 0, column: 1, rows: 1, columns: 2 }, { row: 1, column: 3, rows: 2, columns: 1 }]);
    expect(mirrored.shading).toEqual([{ row: 0, column: 1, color: 'fde68a' }, { row: 2, column: 0, color: 'dbeafe' }]);
    expect(mirrorTable(mirrored)).toEqual(rich);
  });

  test('a table exported to Word comes back with its merges, sizes, lines and colours, in French and Arabic', () => {
    for (const language of ['fr', 'ar'] as const) {
      for (const borders of ['rows', 'outside', 'none'] as const) {
        const paper = { ...emptyPaper({ language }), parts: [], freeBlocks: [{ ...rich, borders }] };
        const { items, notes } = readDocxWriting(paperDocx(paper, { key: false, pictures: new Map(), title: 'x' }).bytes);
        const read = items.filter((item) => item.kind === 'table').at(-1)!;
        expect(read).toMatchObject({ rows: rich.rows, header: true, rightToLeft: language === 'ar', heights: rich.heights, merges: rich.merges, borders });
        expect(read.widths!.map(Math.round)).toEqual(rich.widths!);
        expect(read.shading).toContainEqual({ row: 0, column: 1, color: 'fde68a' });
        expect(read.shading).toContainEqual({ row: 2, column: 3, color: 'dbeafe' });
        expect(notes.some((note) => note.kind === 'mergedCells')).toBe(false);
      }
    }
  });

  test('a page begins inside merged rows only when they are taller than a page', () => {
    const key = BLOCK.table('g');
    const rows = Array.from({ length: 6 }, (_, i) => ({ top: i * 30, bottom: (i + 1) * 30, ...(i === 3 ? { join: true } : {}) }));
    expect(paginate([{ key, rows, top: 0, bottom: 180 }], 100)).toEqual([[`${key}@0-2`], [`${key}@2-5`], [`${key}@5-`]]);
    const tall = rows.map((row, i) => ({ ...row, join: i > 0 && i < 5 }));
    expect(paginate([{ key, rows: tall, top: 0, bottom: 180 }], 100)).toEqual([[`${key}@0-3`], [`${key}@3-`]]);
  });
});
