import { describe, expect, test } from 'bun:test';
import { strFromU8, unzipSync } from 'fflate';
import { freeTextFits, type ExamPaper, type FreeTableBlock } from '@sms/contracts';
import { writingBlock } from '@/features/Exams/paper/adapter/toDocument';
import { docxWritingFrom, readDocxWriting } from '@/features/Exams/paper/config/docxWriting';
import { editTable, mirrorTable, setBorders } from '@/features/Exams/paper/config/freeTable';
import { emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { paperDocx } from '@/features/Exams/paper/config/paperDocx';

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const read = (body: string, styles?: string) => docxWritingFrom(`<?xml version="1.0"?><w:document ${W}><w:body>${body}<w:sectPr/></w:body></w:document>`, styles);
const p = (text: string, props = '') => `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ''}<w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
const tc = (body: string, props = '') => `<w:tc><w:tcPr>${props}</w:tcPr>${body}</w:tc>`;
const tr = (cells: string, props = '') => `<w:tr>${props ? `<w:trPr>${props}</w:trPr>` : ''}${cells}</w:tr>`;
const line = (name: string, size: number, color = '8EA9C1') => `<w:${name} w:val="single" w:sz="${size}" w:space="0" w:color="${color}"/>`;
const around = (size: number, color?: string) => ['top', 'left', 'bottom', 'right'].map((name) => line(name, size, color)).join('');
const margins = '<w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="140" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="140" w:type="dxa"/></w:tblCellMar>';
const tbl = (rows: string, props: string) => `<w:tbl><w:tblPr>${props}</w:tblPr>${rows}</w:tbl>`;
type Items = ReturnType<typeof readDocxWriting>['items'];
type Table = Extract<Items[number], { kind: 'table' }>;
const tableOf = (items: Items) => items.find((item): item is Table => item.kind === 'table')!;
/** The table the test made, past the paper's own header. */
const mine = (bytes: Uint8Array) => readDocxWriting(bytes).items.find((item): item is Table => item.kind === 'table' && item.rows.flat().includes('c'))!;
const [blue, thin, black] = [{ width: 1, color: '8ea9c1' }, { width: 0.5, color: '8ea9c1' }, { width: 1.5, color: '000000' }];

const looked: FreeTableBlock = {
  id: 't', kind: 'table', partId: null, beforeQuestionId: null, rows: [['a', 'b'], ['c', 'd']], align: ['left', 'left'], header: true,
  look: { outside: blue, inside: thin, padding: { top: 1, end: 2.5, bottom: 1, start: 2.5 }, vertical: 'middle' },
  // No line between « c » and « d »: neither of them has it, or the other's would be drawn.
  cellLooks: [{ row: 1, column: 0, lines: { end: null }, vertical: 'top' }, { row: 1, column: 1, lines: { start: null } }],
};
const paperOf = (freeBlocks: FreeTableBlock[], language: ExamPaper['language'] = 'fr'): ExamPaper => ({ ...emptyPaper({ language }), parts: [], freeBlocks });

describe('a Word table as its file draws it', () => {
  test('a framed exercise: thicker around, thin under its title, its colours, its margins, no grey of the paper’s', () => {
    const { items } = read(tbl(
      tr(tc(p('Exercice 1 : Je complète'), '<w:shd w:val="clear" w:fill="DCE6F2"/><w:vAlign w:val="center"/>'), '<w:tblHeader/>')
      + tr(tc(p('Le cerveau …') + p('Les nerfs …'), '<w:vAlign w:val="center"/>')), `<w:tblBorders>${around(8)}${line('insideH', 4)}<w:insideV w:val="nil"/></w:tblBorders>${margins}`));
    const table = tableOf(items);
    expect(table).toMatchObject({
      header: true, look: { outside: blue, inside: thin, vertical: 'middle', padding: { top: expect.closeTo(1.06, 1), end: expect.closeTo(2.47, 1), bottom: expect.closeTo(1.06, 1), start: expect.closeTo(2.47, 1) } }, shading: [{ row: 0, column: 0, color: 'dce6f2' }],
    });
    expect([table.borders, table.cellLooks]).toEqual([undefined, undefined]);
  });

  test('lines its cells say themselves, one under its first row alone, and none where the file has none', () => {
    const own = `<w:tcBorders>${around(12, 'auto')}</w:tcBorders>`;
    expect(tableOf(read(tbl(tr(tc(p('1'), own) + tc(p('2'), own)), '')).items)).toMatchObject({ look: { outside: black, inside: black } });
    const first = tableOf(read(tbl(tr(tc(p('a'), `<w:tcBorders>${line('bottom', 4)}</w:tcBorders>`) + tc(p('b'), `<w:tcBorders>${line('bottom', 4)}</w:tcBorders>`))
      + tr(tc(p('c')) + tc(p('d'))) + tr(tc(p('e')) + tc(p('f'))), `<w:tblBorders>${around(8)}</w:tblBorders>`)).items);
    expect(first.borders).toBe('outside');
    expect(first.cellLooks).toEqual([[0, 'bottom'], [1, 'top']].flatMap(([row, side]) => [0, 1].map((column) => ({ row, column, lines: { [side]: thin } }))) as never);
    expect(tableOf(read(tbl(tr(tc(p('a')) + tc(p('b'))) + tr(tc(p('c')) + tc(p('d'))), '')).items).borders).toBe('none');
  });

  test('the room after its paragraphs, the table’s own style over the file’s usual, and the spaces typed between words', () => {
    const styles = `<w:styles ${W}><w:docDefaults><w:pPrDefault><w:pPr><w:spacing w:after="60"/></w:pPr></w:pPrDefault></w:docDefaults>
      <w:style w:type="table" w:styleId="Grid"><w:name w:val="Table Grid"/><w:pPr><w:spacing w:after="0"/></w:pPr><w:tblPr><w:tblBorders>${around(4, 'auto')}</w:tblBorders></w:tblPr></w:style></w:styles>`;
    const rows = tr(tc(p('☐ Fruits     ☐ Poisson') + p('suite')) + tc(p('x')));
    const usual = tableOf(read(tbl(rows, ''), styles).items);
    expect(usual.rows[0][0]).toBe('☐ Fruits     ☐ Poisson\nsuite');
    expect(usual.formats?.[0].layout).toMatchObject([{ index: 0, after: 3 }, { index: 1, after: 3 }]);
    expect(JSON.stringify(tableOf(read(tbl(rows, '<w:tblStyle w:val="Grid"/>'), styles).items).formats ?? [])).not.toContain('after');
    // A cell too wordy for its spaces has them single, rather than lose the table.
    const wordy = `${'mot '.repeat(50)}${' '.repeat(120)}fin`;
    expect(tableOf(read(tbl(tr(tc(p(wordy)) + tc(p('x'))), '')).items).rows[0][0]).toMatch(/mot fin$/u);
  });

  test('goes back to Word and is read again as it was, from the left and from the right', () => {
    for (const language of ['fr', 'ar'] as const) {
      const { bytes } = paperDocx(paperOf([looked], language), { key: false, pictures: new Map(), title: 'x' });
      const back = mine(bytes);
      expect(back).toMatchObject({ look: { outside: blue, inside: thin, vertical: 'middle' }, cellLooks: looked.cellLooks });
      expect(Object.values(back.look!.padding!).map((side) => Math.round(side * 10) / 10)).toEqual([1, 2.5, 1, 2.5]);
      expect(strFromU8(unzipSync(bytes)['word/document.xml'])).toContain('<w:left w:val="single" w:sz="8" w:space="0" w:color="8ea9c1"/>');
    }
    // The paper's own usual table says nothing of a look, before as after.
    const { look: _look, cellLooks: _cells, ...plain } = looked;
    const back = mine(paperDocx(paperOf([plain]), { key: false, pictures: new Map(), title: 'x' }).bytes);
    expect([back.look, back.cellLooks, back.borders, back.shading]).toEqual([undefined, undefined, undefined, undefined]);
  });
});

test('a table’s look is the editor’s too, follows its rows and columns, and fits only its own cells', () => {
  expect(writingBlock(looked)).toMatchObject({ look: looked.look, cellLooks: looked.cellLooks });
  expect(freeTextFits([looked])).toBe(true);
  expect(freeTextFits([{ ...looked, cellLooks: [{ row: 2, column: 0, vertical: 'top' }] }])).toBe(false);
  expect(freeTextFits([{ ...looked, cellLooks: [looked.cellLooks![0], looked.cellLooks![0]] }])).toBe(false);
  const at = (action: 'row' | 'column' | 'deleteRow' | 'deleteColumn', row: number, column: number) => {
    const changed = editTable(looked, { id: 't', row, column }, action);
    expect(freeTextFits([changed])).toBe(true);
    return changed.cellLooks?.map((item) => [item.row, item.column]);
  };
  expect([at('row', 0, 0), at('column', 0, 0), at('deleteRow', 1, 0), at('deleteColumn', 0, 1)]).toEqual([[[2, 0], [2, 1]], [[1, 0], [1, 2]], undefined, [[1, 0]]]);
  expect(mirrorTable(looked).cellLooks).toEqual([{ row: 1, column: 1, lines: { start: null }, vertical: 'top' }, { row: 1, column: 0, lines: { end: null } }].reverse() as never);
  expect(setBorders(looked, 'outside').cellLooks).toEqual([{ row: 1, column: 0, vertical: 'top' }]);
});
