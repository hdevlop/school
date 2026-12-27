import { describe, expect, it } from 'bun:test';
import { EXAM_PAPER_TEXT_SIZE_VALUES, FREE_CELL_LINES, freeTextFits, type ExamPaper, type ExamPaperTextSize, type FreeCellFormat, type FreeTableBlock } from '@sms/contracts';
import { DOCX_GAPS, docxWritingFrom, readDocxWriting } from '@/features/Exams/paper/config/docxWriting';
import { emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { cellsState, clearCells, editTable, formatCells, mergeCells, mirrorTable, splitCell } from '@/features/Exams/paper/config/freeTable';
import { paperDocx } from '@/features/Exams/paper/config/paperDocx';
import { findInPaper, replaceInPaper } from '@/features/Exams/paper/config/paperFind';
import { withWritingBlock } from '@/features/Exams/paper/config/paperFreeText';
import { cellFormat, cellId, cellOfId, cellWriting, ownCellLayout, withCellWriting, writingOf } from '@/features/Exams/paper/config/tableWriting';
import { fillDocxGaps } from '@/features/Exams/paper/config/paperWordImport';
import { formatWriting, freeValue, replaceWriting } from '@/features/Exams/paper/config/writingFormat';
import { pictures as exported } from './word/papers';

const gap = { partId: null, beforeQuestionId: null };
const table = (rows: string[][], formats?: FreeCellFormat[], rest: Partial<FreeTableBlock> = {}): FreeTableBlock =>
  ({ ...gap, id: 'g', kind: 'table', rows, align: rows[0].map(() => 'center'), header: false, ...(formats ? { formats } : {}), ...rest });
const paperOf = (block: FreeTableBlock, language: 'fr' | 'ar' = 'fr'): ExamPaper => ({ ...emptyPaper({}), language, freeBlocks: [block] });
const at = (row: number, column: number) => ({ row, column });
const rect = (top: number, left: number, bottom: number, right: number) => ({ top, left, bottom, right });
const red = { start: 0, end: 2, color: 'c00000' };
const three = table([['ab', 'cd', 'ef'], ['gh', 'ij', 'kl'], ['mn', 'op', 'qr']], [
  { ...at(0, 0), runs: [red] }, { ...at(1, 1), runs: [{ start: 0, end: 2, bold: true }], layout: [{ index: 0, align: 'left' }] }, { ...at(2, 2), runs: [{ start: 0, end: 1, italic: true }] },
]);
const held = (block: FreeTableBlock) => block.formats?.map(({ row, column }) => `${row}:${column}`);

describe('a cell is a piece of writing', () => {
  it('reads and writes back its words and formatting, the other cells untouched', () => {
    const cell = cellWriting(three, at(1, 1));
    expect(cell).toEqual({ ...gap, id: 'g:1:1', kind: 'text', paragraphs: ['ij'], runs: [{ start: 0, end: 2, bold: true }], layout: [{ index: 0, align: 'left' }] });
    expect(cellOfId(cellId('g', at(1, 1)))).toEqual({ tableId: 'g', row: 1, column: 1 });
    expect(cellOfId('g')).toBeNull();
    const typed = withCellWriting(three, at(1, 1), replaceWriting(cell, { start: 2, end: 2 }, '!'));
    expect(typed.rows[1]).toEqual(['gh', 'ij!', 'kl']);
    expect(cellFormat(typed, at(1, 1))!.runs).toEqual([{ start: 0, end: 3, bold: true }]);
    expect(typed.formats![0]).toBe(three.formats![0]);
    expect(freeTextFits([typed])).toBe(true);
    // A table never formatted says nothing of it.
    const plain = table([['a', 'b']]);
    expect(withCellWriting(plain, at(0, 0), { paragraphs: ['z'] })).toEqual(table([['z', 'b']]));
  });

  it('a soft break ends a paragraph, whose list stays on its first line; points and page breaks stay out', () => {
    const next = withCellWriting(table([['']]), at(0, 0), { paragraphs: ['un\ndeux', 'trois'], layout: [{ index: 0, list: 'bullet', align: 'left', points: 2, pageBreak: true }, { index: 1, points: 1 }] });
    expect(next.rows).toEqual([['un\ndeux\ntrois']]);
    expect(next.formats).toEqual([{ row: 0, column: 0, layout: [{ index: 0, list: 'bullet', align: 'left' }, { index: 1, align: 'left' }] }]);
  });

  it('is found and changed by its name on the paper, and stays when emptied', () => {
    const paper = paperOf(three);
    const cell = writingOf(paper, 'g:0:0')!;
    const emptied = withWritingBlock(paper, replaceWriting(cell, { start: 0, end: 2 }, ''))!;
    expect((emptied.freeBlocks![0] as FreeTableBlock).rows[0]).toEqual(['', 'cd', 'ef']);
    expect(held(emptied.freeBlocks![0] as FreeTableBlock)).toEqual(['1:1', '2:2']);
    expect(withWritingBlock(paper, { ...cell, paragraphs: ['x'.repeat(241)], runs: undefined })).toBeNull();
    expect(writingOf(paper, 'g:9:9')).toBeUndefined();
  });

  it('refuses formatting that does not fit its words', () => {
    const bad = (format: FreeCellFormat) => freeTextFits([table([['ab', 'c']], [format])]);
    expect(bad({ ...at(0, 0), runs: [{ start: 0, end: 2, bold: true }] })).toBe(true);
    expect(bad({ ...at(0, 0), runs: [{ start: 0, end: 3, bold: true }] })).toBe(false);
    expect(bad({ ...at(0, 0), layout: [{ index: 1, align: 'left' }] })).toBe(false);
    expect(bad({ ...at(4, 0), runs: [red] })).toBe(false);
    expect(freeTextFits([table([['ab']], [{ ...at(0, 0), runs: [red] }, { ...at(0, 0), runs: [red] }])])).toBe(false);
    expect(freeTextFits([table([[Array(FREE_CELL_LINES).fill('a').join('\n')]])])).toBe(true);
    expect(freeTextFits([table([[Array(FREE_CELL_LINES + 1).fill('a').join('\n')]])])).toBe(false);
  });
});

describe('the table’s own changes carry the formatting', () => {
  const cell = { id: 'g', ...at(1, 1) };
  it('rows and columns added and taken away', () => {
    expect(held(editTable(three, cell, 'row'))).toEqual(['0:0', '1:1', '3:2']);
    expect(held(editTable(three, cell, 'column'))).toEqual(['0:0', '1:1', '2:3']);
    expect(held(editTable(three, cell, 'deleteRow'))).toEqual(['0:0', '1:2']);
    expect(held(editTable(three, cell, 'deleteColumn'))).toEqual(['0:0', '2:1']);
    const turned = mirrorTable(three);
    expect(held(turned)).toEqual(['0:2', '1:1', '2:0']);
    expect(mirrorTable(turned)).toEqual(three);
  });

  it('a column’s alignment is over its paragraphs’ own', () => {
    expect(editTable(three, cell, 'right').formats![1]).toEqual({ ...at(1, 1), runs: [{ start: 0, end: 2, bold: true }] });
  });

  it('cells merged keep each word’s look, and the merge’s words move with it', () => {
    const merged = mergeCells(three, rect(0, 0, 1, 1))!;
    expect(merged.rows[0][0]).toBe('ab\ncd\ngh\nij');
    expect(cellFormat(merged, at(0, 0))).toEqual({ ...at(0, 0), runs: [red, { start: 9, end: 11, bold: true }], layout: [{ index: 3, align: 'left' }] });
    expect(freeTextFits([merged])).toBe(true);
    expect(cellFormat(splitCell(merged, 1, 1)!, at(0, 0))!.runs).toHaveLength(2);
    const up = editTable(merged, { id: 'g', ...at(0, 0) }, 'deleteRow');
    expect(up.rows[0][0]).toBe('ab\ncd\ngh\nij');
    expect(held(up)).toEqual(['0:0', '1:2']);
    expect(freeTextFits([up])).toBe(true);
  });
});

describe('several cells formatted together', () => {
  it('a style is on for all, then off for all; empty cells take the paragraph’s', () => {
    const grid = table([['ab', ''], ['cd', 'ef']], [{ ...at(0, 0), runs: [{ start: 0, end: 2, bold: true }] }]);
    const all = rect(0, 0, 1, 1);
    expect(cellsState(grid, all).style.bold).toBeUndefined();
    const on = formatCells(grid, all, { toggle: 'bold' });
    expect(on.formats!.map((item) => item.runs)).toEqual([[{ start: 0, end: 2, bold: true }], [{ start: 0, end: 2, bold: true }], [{ start: 0, end: 2, bold: true }]]);
    expect(cellsState(on, all).style.bold).toBe(true);
    expect(formatCells(on, all, { toggle: 'bold' })).toEqual(table([['ab', ''], ['cd', 'ef']]));
    const set = formatCells(grid, all, { paragraph: { align: 'right' } });
    expect(set.formats).toHaveLength(4);
    expect(cellsState(formatCells(grid, rect(0, 0, 0, 0), { pt: 20 }), all).mixedSize).toBe(true);
    expect(clearCells(on, rect(0, 0, 0, 1)).rows).toEqual([['', ''], ['cd', 'ef']]);
    expect(held(clearCells(on, rect(0, 0, 0, 1)))).toEqual(['1:0', '1:1']);
  });

  it('a merged cell once, by its first', () => {
    const merged = mergeCells(table([['ab', 'cd'], ['ef', 'gh']]), rect(0, 0, 0, 1))!;
    expect(held(formatCells(merged, rect(0, 0, 1, 1), { color: 'c00000' }))).toEqual(['0:0', '1:0', '1:1']);
  });
});

describe('replacing words in a cell', () => {
  it('keeps its formatting, and leaves the ones it has no room for', () => {
    const paper = paperOf(table([['un chat, un chien', 'x']], [{ ...at(0, 0), runs: [{ start: 3, end: 7, bold: true }] }]));
    const find = (query: string, from = paper) => findInPaper(from, query, 'copy').matches;
    const { paper: next, replaced } = replaceInPaper(paper, find('un'), 'deux', 'copy');
    expect(replaced).toBe(2);
    const cell = writingOf(next, 'g:0:0')!;
    expect(cell.paragraphs).toEqual(['deux chat, deux chien']);
    expect(freeValue(cell).slice(cell.runs![0].start, cell.runs![0].end)).toBe('chat');
    const full = paperOf(table([['a'.repeat(236) + ' b b', '']]));
    expect(replaceInPaper(full, find('b', full), 'bb', 'copy')).toMatchObject({ replaced: 0, skipped: 2 });
  });
});

describe('cells through Word', () => {
  it('a word put for what the paper cannot draw leaves the formatting on its own words', () => {
    const { id: _id, partId: _part, beforeQuestionId: _before, ...content } = table([[`soit ${DOCX_GAPS.equation} rouge`]], [{ ...at(0, 0), runs: [{ start: 7, end: 12, color: 'c00000' }] }]);
    const labels = Object.fromEntries(Object.keys(DOCX_GAPS).map((kind) => [kind, '[équation]'])) as Parameters<typeof fillDocxGaps>[1];
    const [filled] = fillDocxGaps([{ ...content, rightToLeft: false }], labels);
    expect(filled).toMatchObject({ rows: [['soit [équation] rouge']], formats: [{ ...at(0, 0), runs: [{ start: 16, end: 21, color: 'c00000' }] }] });
  });

  for (const language of ['fr', 'ar'] as const) {
    it(`come back as they were (${language})`, () => {
      const words = language === 'fr' ? ['Titre', 'Sens', 'Calcule 3/4 + x^2 bien', 'un\ndeux\nfin'] : ['العنوان', 'المعنى', 'احسب 3/4 + x^2 جيدا', 'واحد\nاثنان\nنهاية'];
      const start = words[2].lastIndexOf(' ') + 1;
      const block = table([[words[0], words[1]], [words[2], words[3]], ['1', '2'], ['3', '4']], [
        { ...at(0, 0), runs: [{ start: 0, end: words[0].length, color: 'c00000' }] },
        { ...at(1, 0), runs: [{ start: 0, end: 4, bold: true, underline: true }, { start, end: words[2].length, font: 'arial', pt: 16, highlight: 'yellow', italic: true }], layout: [{ index: 0, align: 'justify', spacing: 'airy' }] },
        { ...at(1, 1), layout: [{ index: 0, list: 'number' }, { index: 1, list: 'number' }, { index: 2, align: 'left', indent: 1, before: 6, after: 3 }] },
      ], { header: true });
      expect(freeTextFits([block])).toBe(true);
      const { items, notes } = readDocxWriting(paperDocx(paperOf(block, language), { key: false, pictures: new Map(), title: 'T' }).bytes);
      const read = items.filter((item) => item.kind === 'table').at(-1)!;
      expect(read).toMatchObject({ rows: block.rows, align: block.align, header: true });
      expect(read.formats).toEqual(block.formats!);
      expect(notes.some((note) => note.kind === 'cellLines')).toBe(false);
    });
  }

  const trip = (block: FreeTableBlock, language: 'fr' | 'ar' = 'fr', textSize?: ExamPaperTextSize) => {
    const paper = paperOf(block, language);
    const { bytes } = paperDocx({ ...paper, header: { ...paper.header, ...(textSize ? { textSize } : {}) } }, { key: false, pictures: exported, title: 'T' });
    return readDocxWriting(bytes).items.filter((item) => item.kind === 'table').at(-1)!;
  };

  it('keep their sizes whatever the paper’s own is: only the writing follows it', () => {
    for (const language of ['fr', 'ar'] as const) for (const textSize of EXAM_PAPER_TEXT_SIZE_VALUES) {
      const rows = language === 'fr' ? [['mot', 'grand mot'], ['petit', 'exact']] : [['كلمة', 'كلمة كبيرة'], ['صغيرة', 'مضبوطة']];
      const whole = (row: number, column: number, style: object) => ({ ...at(row, column), runs: [{ start: 0, end: rows[row][column].length, ...style }] });
      expect(trip(table(rows), language, textSize)).not.toHaveProperty('formats');
      const formats = [whole(0, 1, { size: 'large' }), whole(1, 0, { size: 'small' }), whole(1, 1, { pt: 16 })];
      expect(trip(table(rows, formats), language, textSize).formats).toEqual(formats);
    }
  });

  it('keep the formatting of those left blank for what will be written in them', () => {
    const french = [{ ...at(0, 1), layout: [{ index: 0, direction: 'rtl' as const, align: 'right' as const, list: 'bullet' as const }] }, { ...at(1, 1), layout: [{ index: 0, list: 'number' as const }, { index: 1, list: 'number' as const }] }];
    const back = trip(table([['Mot', ''], ['chat', '\n'], ['chien', '']], french));
    expect(back).toMatchObject({ rows: [['Mot', ''], ['chat', '\n'], ['chien', '']], align: ['center', 'center'], header: false });
    expect(back.formats).toEqual(french);
    const arabic = [{ ...at(0, 1), layout: [{ index: 0, direction: 'ltr' as const, align: 'left' as const, list: 'bullet' as const }] }];
    expect(trip(table([['كلمة', ''], ['قط', '']], arabic), 'ar').formats).toEqual(arabic);
    // Nothing chosen for them: nothing said of them, and a column left blank keeps its alignment.
    const plain = trip(table([['', 'a'], ['', 'b']], undefined, { align: ['right', 'left'] }));
    expect(plain).toMatchObject({ rows: [['', 'a'], ['', 'b']], align: ['right', 'left'], header: false });
    expect(plain).not.toHaveProperty('formats');
    expect(trip(table([['', ''], ['', '']]), 'ar')).not.toHaveProperty('formats');
  });

  it('a file’s own formatting, each size as in Word, the labels Word shows kept', () => {
    const w = (text: string, props = '') => `<w:r><w:rPr>${props}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;
    const p = (runs: string, props = '') => `<w:p><w:pPr>${props}</w:pPr>${runs}</w:p>`;
    const tc = (content: string) => `<w:tc>${content}</w:tc>`;
    const small = '<w:sz w:val="18"/>';
    const document = `<w:document xmlns:w="w"><w:body>${p(w('Le texte de la copie est en douze.', '<w:sz w:val="24"/>'))}<w:tbl>`
      + `<w:tr>${tc(p(w('Mot', `<w:b/>${small}`)))}${tc(p(w('Sens', `<w:b/>${small}`)))}</w:tr>`
      + `<w:tr>${tc(p(w('rouge', `<w:color w:val="FF0000"/>${small}`) + w(' puis grand', '<w:sz w:val="32"/>')) + p(w('à droite', small), '<w:jc w:val="right"/>'))}${tc(p(w('deux  mots usuels', small)))}</w:tr></w:tbl></w:body></w:document>`;
    const { items } = docxWritingFrom(document);
    const read = items.find((item) => item.kind === 'table')!;
    expect(read.header).toBe(true);
    expect(read.rows).toEqual([['Mot', 'Sens'], ['rouge puis grand\nà droite', 'deux  mots usuels']]);
    expect(read.formats).toEqual([
      { row: 0, column: 0, runs: [{ start: 0, end: 3, pt: 9 }] }, { row: 0, column: 1, runs: [{ start: 0, end: 4, pt: 9 }] },
      { row: 1, column: 0, runs: [{ start: 0, end: 5, color: 'ff0000', pt: 9 }, { start: 5, end: 16, pt: 16 }, { start: 17, end: 25, pt: 9 }], layout: [{ index: 1, align: 'right' }] },
      { row: 1, column: 1, runs: [{ start: 0, end: 17, pt: 9 }] },
    ]);
  });
});

it('a direction is a cell’s own only where its words would not take it', () => {
  expect(ownCellLayout({ direction: 'rtl', align: 'center' }, 'جملة', 'center')).toEqual({});
  expect(ownCellLayout({ direction: 'rtl', align: 'left' }, 'Word', 'center')).toEqual({ direction: 'rtl', align: 'left' });
  expect(ownCellLayout({ direction: 'rtl', points: 2 }, '12 + 5', 'center')).toEqual({});
});

it('one command changes a cell as it does a paragraph', () => {
  expect(withCellWriting(three, at(0, 1), formatWriting(cellWriting(three, at(0, 1)), { start: 0, end: 1 }, { highlight: 'green' })).formats![1]).toEqual({ ...at(0, 1), runs: [{ start: 0, end: 1, highlight: 'green' }] });
});
