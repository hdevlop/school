import { describe, expect, it } from 'bun:test';
import { unzipSync } from 'fflate';
import { EXAM_PAPER_LIMITS, freeTextFits, paperItemPictureCount, type ExamPaper, type FreeTableBlock } from '@sms/contracts';
import { cutLines, joinTables, visualRows, type InnerTable } from '@/features/Exams/paper/config/docxLayout';
import { docxWritingFrom, groupDocxNotes, readDocxWriting, type DocxItem, type PictureLookup } from '@/features/Exams/paper/config/docxWriting';
import { clearedPaper, emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { cellPictures, editTable, mergeCells, mirrorTable, splitCell, withCellPictures } from '@/features/Exams/paper/config/freeTable';
import { paperDocx } from '@/features/Exams/paper/config/paperDocx';
import { hasWordContent, placeWordItems, resolveDocxPictures, withoutWordPictures, type WordItem } from '@/features/Exams/paper/config/paperWordImport';
import { openingHeader } from '@/features/Exams/paper/config/wordHeader';
import { PICTURE, pictures as exported } from './word/papers';

/**
 * Word's layouts (Step 17), each as the school's own files have them, their
 * words replaced: exercises in boxes holding tables of pictures, text boxes
 * side by side, pictures floating by a list of words, a framed reading text,
 * columns and turned pages.
 */

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const doc = (body: string, last = '<w:sectPr/>') => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${body}${last}</w:body></w:document>`;
const r = (text: string, rPr = '') => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t xml:space="preserve">${text}</w:t></w:r>`;
const p = (runs: string, pPr = '') => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${runs}</w:p>`;
const tc = (body: string, tcPr = '') => `<w:tc>${tcPr ? `<w:tcPr>${tcPr}</w:tcPr>` : ''}${body}</w:tc>`;
const tr = (cells: string, trPr = '') => `<w:tr>${trPr ? `<w:trPr>${trPr}</w:trPr>` : ''}${cells}</w:tr>`;
const sides = (value: string) => ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((side) => `<w:${side} w:val="${value}"/>`).join('');
const tbl = (rows: string, { borders = '', grid = [] as number[], bidi = false } = {}) =>
  `<w:tbl><w:tblPr>${bidi ? '<w:bidiVisual/>' : ''}${borders ? `<w:tblBorders>${sides(borders)}</w:tblBorders>` : ''}</w:tblPr>${grid.length ? `<w:tblGrid>${grid.map((width) => `<w:gridCol w:w="${width}"/>`).join('')}</w:tblGrid>` : ''}${rows}</w:tbl>`;
const MM = 36000;
const picture = (width: number, height = width, id = 'rIdPng') =>
  `<w:r><w:drawing><wp:inline><wp:extent cx="${width * MM}" cy="${height * MM}"/><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="${id}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
const floating = (x: number, y: number, width: number, height = width, id = 'rIdPng') =>
  `<w:r><w:drawing><wp:anchor><wp:positionH relativeFrom="column"><wp:posOffset>${x * MM}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>${y * MM}</wp:posOffset></wp:positionV><wp:extent cx="${width * MM}" cy="${height * MM}"/><wp:wrapNone/><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="${id}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`;
/** A text box as Word writes one today; `line`: whether its edge is drawn. */
const box = (x: number, y: number, width: number, height: number, words: string, line = true) =>
  `<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:anchor><wp:positionH relativeFrom="column"><wp:posOffset>${x * MM}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>${y * MM}</wp:posOffset></wp:positionV><wp:extent cx="${width * MM}" cy="${height * MM}"/><a:graphic><a:graphicData><wps:wsp><wps:spPr><a:ln>${line ? '<a:solidFill/>' : '<a:noFill/>'}</a:ln></wps:spPr><wps:txbx><w:txbxContent>${words ? p(r(words)) : p('')}</w:txbxContent></wps:txbx></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice><mc:Fallback><w:pict/></mc:Fallback></mc:AlternateContent></w:r>`;
/** One as Word 2007 wrote it. */
const oldBox = (left: number, top: number, width: number, height: number, words: string) =>
  `<w:r><w:pict><v:shape style="position:absolute;left:0;text-align:left;margin-left:${left}pt;margin-top:${top}pt;width:${width}pt;height:${height}pt;z-index:1"><v:textbox><w:txbxContent>${words ? p(r(words)) : p('')}</w:txbxContent></v:textbox></v:shape></w:pict></w:r>`;

const lookup: PictureLookup = (id) => (id === 'rIdPng' ? 0 : 'picture');
const read = (body: string, last?: string) => docxWritingFrom(doc(body, last), undefined, undefined, lookup);
const kinds = (notes: { kind: string }[]) => [...new Set(notes.map((note) => note.kind))];
const tables = (items: DocxItem[]) => items.filter((item) => item.kind === 'table');
const words = (items: DocxItem[]) => items.flatMap((item) => (item.kind === 'text' ? item.fragment.paragraphs : []));

describe('a table inside a table', () => {
  const TITLE = '<w:shd w:val="clear" w:color="auto" w:fill="DCE6F2"/>';
  const exercise = (title: string, inside: string) => tbl(tr(tc(p(r(title, '<w:b/>')), TITLE)) + tr(tc(inside)), { borders: 'single', grid: [9600] });

  it('becomes one table, the exercise’s box kept around its pictures and their squares', () => {
    const { items, notes } = read(exercise('Exercice 1 — Je coche :', tbl(
      tr([20, 25, 20].map((width) => tc(p(picture(width), '<w:jc w:val="center"/>'))).join('')) + tr(tc(p(r('☐'))) + tc(p(r('☐'))) + tc(p(r('☐')))),
      { borders: 'none', grid: [3200, 3200, 3200] },
    ) + p('')));
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: 'table', rows: [['Exercice 1 — Je coche :', '', ''], ['', '', ''], ['☐', '☐', '☐']], borders: 'outside', header: true, layout: true,
      merges: [{ row: 0, column: 0, rows: 1, columns: 3 }], shading: [{ row: 0, column: 0, color: 'dce6f2' }],
      pictures: [{ row: 1, column: 0, picture: 0, width: 20, ratio: 1 }, { row: 1, column: 1, width: 25 }, { row: 1, column: 2, width: 20 }],
    });
    expect(kinds(notes)).toEqual(['nestedTable']);
  });

  it('keeps the words over and under it, and the lines of one that draws them', () => {
    const { items } = read(exercise('Exercice 2', p(r('Complète :')) + tbl(tr(tc(p(r('a'))) + tc(p(r('b')))), { borders: 'single' }) + p(r('Fin'))));
    expect(items[0]).toMatchObject({ rows: [['Exercice 2', ''], ['Complète :', ''], ['a', 'b'], ['Fin', '']] });
    expect(items[0]).not.toHaveProperty('borders');
    expect(items[0]).not.toHaveProperty('layout');
  });

  it('goes beside a cell merged down to its end', () => {
    const { items } = read(tbl(tr(tc(p(r('Mots'))) + tc(tbl(tr(tc(p(r('1')))) + tr(tc(p(r('2')))) + tr(tc(p(r('3')))), { borders: 'none' }))), { borders: 'single', grid: [4800, 4800] }));
    expect(items[0]).toMatchObject({ rows: [['Mots', '1'], ['', '2'], ['', '3']], merges: [{ row: 0, column: 0, rows: 3, columns: 1 }] });
  });

  it('follows in reading order, told, when one table cannot hold them all', () => {
    const inner = (from: number) => tbl(tr(Array.from({ length: 7 }, (_, index) => tc(p(r(`m${from + index}`)))).join('')), { borders: 'single', grid: [5, 9, 13, 8, 12, 7, 11].map((width, index) => width + from * (index % 3)) });
    const { items, notes } = read(tbl(tr(tc(p(r('Gauche')) + inner(1)) + tc(inner(20))), { borders: 'single', grid: [4800, 4800] }));
    expect(items.map((item) => item.kind)).toEqual(['text', 'table', 'table']);
    expect(words(items)).toEqual(['Gauche']);
    expect(kinds(notes)).toEqual(['nestedApart']);
  });

  it('turns its columns when it does not run the way of the one around it', () => {
    const inner: InnerTable<string> = { cells: [{ row: 0, column: 0, rows: 1, columns: 1, content: 'a' }, { row: 0, column: 1, rows: 1, columns: 1, content: 'b' }], rows: 1, widths: [30, 70], heights: [null], turned: true };
    const joined = joinTables({ cells: [{ row: 0, column: 0, rows: 1, columns: 1, segments: [{ table: inner }] }], rows: 1, widths: [100], heights: [null] }, '');
    expect(joined).toMatchObject({ widths: [70, 30], cells: [{ column: 0, content: 'b' }, { column: 1, content: 'a' }] });
  });
});

describe('a framed text', () => {
  const borders = `<w:pBdr>${['top', 'left', 'bottom', 'right'].map((side) => `<w:${side} w:val="single" w:sz="12" w:color="auto"/>`).join('')}</w:pBdr>`;
  const story = ['Le jardin change à chaque saison.', 'En hiver, la pluie le lave.', 'Au printemps, il reprend ses couleurs.'];

  it('keeps its frame, drawn around paragraphs or as a table of one cell', () => {
    for (const body of [story.map((line) => p(r(line), borders)).join(''), tbl(tr(tc(story.map((line) => p(r(line))).join(''))), { borders: 'single' })]) {
      const { items, notes } = read(p(r('Lis le texte :')) + body + p(r('Réponds :')));
      expect(items.map((item) => item.kind)).toEqual(['text', 'table', 'text']);
      expect(items[1]).toMatchObject({ rows: [[story.join('\n')]], align: ['left'], header: false, layout: true });
      expect(notes).toEqual([]);
    }
  });

  it('goes on in a row for each piece when it is longer than a cell, no word lost', () => {
    const long = Array.from({ length: 4 }, (_, index) => `${index} ${'mot '.repeat(90).trim()}`);
    const { items } = read(tbl(tr(tc(long.map((line) => p(r(line))).join(''))), { borders: 'single' }));
    const [table] = tables(items);
    expect(table).toMatchObject({ borders: 'outside' });
    expect(table.rows.length).toBeGreaterThan(1);
    expect(table.rows.flat().join('\n')).toBe(long.join('\n'));
  });

  it('goes on in rows under each long cell of the same table', () => {
    const long = (name: string) => Array.from({ length: 10 }, (_, index) => `${name}${index}`);
    const { items, notes } = read(tbl(['a', 'b'].map((name) => tr(tc(long(name).map((line) => p(r(line))).join('')))).join(''), { borders: 'single' }));
    expect(tables(items)[0].rows).toEqual([[long('a').slice(0, 8).join('\n')], [long('a').slice(8).join('\n')], [long('b').slice(0, 8).join('\n')], [long('b').slice(8).join('\n')]]);
    expect(notes).toEqual([]);
  });

  it('keeps the direction of a table inside it', () => {
    const { items } = read(tbl(tr(tc(p(r('أتمم')) + tbl(tr(tc(p(r('الأول'))) + tc(p(r('الثاني')))), { borders: 'single', bidi: true }))), { borders: 'single' }));
    // From left to right, as the page shows it.
    expect(items[0]).toMatchObject({ rows: [['أتمم', ''], ['الثاني', 'الأول']], rightToLeft: false });
  });

  it('is told, its words kept, when it goes over a page', () => {
    const { items, notes } = read(tbl(tr(tc(Array.from({ length: 40 }, (_, index) => p(r(`Ligne ${index}`))).join(''))), { borders: 'single' }));
    expect(words(items)).toHaveLength(40);
    expect(kinds(notes)).toEqual(['tableFrame']);
  });

  it('is cut only between paragraphs', () => {
    expect(cutLines(['a'.repeat(400), 'b'.repeat(400)], (line) => line.length, 1)).toEqual([['a'.repeat(400)], ['b'.repeat(400)]]);
    expect(cutLines(['a'.repeat(721)], (line) => line.length, 1)).toBeNull();
  });
});

describe('empty shapes drawn over the words', () => {
  const A4 = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:left="1417" w:right="849"/></w:sectPr>';
  const oval = (left: number, top: number, side = 30, name = 'oval') =>
    `<w:r><w:pict><v:${name} style="position:absolute;margin-left:${left}pt;margin-top:${top}pt;width:${side}pt;height:${side * 0.85}pt"/></w:pict></w:r>`;
  const ellipse = (x: number, y: number, prst = 'ellipse') =>
    `<w:r><w:drawing><wp:anchor><wp:positionH relativeFrom="column"><wp:posOffset>${x * MM}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>${y * MM}</wp:posOffset></wp:positionV><wp:extent cx="${10 * MM}" cy="${9 * MM}"/><a:graphic><a:graphicData><wps:wsp><wps:spPr><a:prstGeom prst="${prst}"/><a:ln><a:solidFill/></a:ln></wps:spPr></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`;
  const big = '<w:sz w:val="32"/><w:szCs w:val="32"/><w:rtl/>';

  it('are written in the space of the line they stand over, their blank line gone', () => {
    const line = `${r('نار              نام            ', big)}<w:r><w:rPr>${big}</w:rPr><w:tab/></w:r>${r('مريض', big)}<w:r><w:rPr>${big}</w:rPr><w:tab/></w:r>${r('ممرض', big)}`;
    const tabs = '<w:tabs><w:tab w:val="left" w:pos="4120"/><w:tab w:val="left" w:pos="5815"/></w:tabs><w:bidi/>';
    const { items, notes } = read(p(r('أقرأ وأكتب المقطع المشترك', big), '<w:bidi/>') + p(oval(202.95, 11.15) + oval(382.9, 11.15), '<w:bidi/>') + p(line, tabs), A4);
    expect(words(items).map((value) => value.replace(/\s+/gu, ' '))).toEqual(['أقرأ وأكتب المقطع المشترك', 'نار ◯ نام مريض ◯ ممرض']);
    expect(notes).toEqual([]);
    const [{ fragment }] = items as Extract<DocxItem, { kind: 'text' }>[];
    expect(fragment.layout?.at(-1)?.tabs).toEqual([{ at: 206, kind: 'start' }, { at: 290.75, kind: 'start' }]);
    const value = fragment.paragraphs.join('\n');
    expect(fragment.runs?.filter((run) => value.slice(run.start, run.end) === '◯').map((run) => run.pt)).toEqual([24, 24]);
  });

  it('are read from today’s Word too, boxes as boxes, left to right', () => {
    const { items, notes } = read(p(ellipse(22, 5)) + p(r('chat                         chien', '<w:sz w:val="28"/>')) + p(ellipse(50, 5, 'rect')) + p(r('Vrai', '<w:sz w:val="28"/>')), A4);
    expect(words(items).map((value) => value.replace(/\s+/gu, ' '))).toEqual(['chat ◯ chien', 'Vrai □']);
    expect(notes).toEqual([]);
  });

  it('stay told when no line has room for them, when they are large, or many in one drawing', () => {
    for (const shape of [oval(400, 100), oval(100, 5, 120), oval(10, 5) + oval(10, 5, 30, 'line')]) {
      const { notes } = read(p(shape) + p(r('un mot')), A4);
      expect(kinds(notes)).toEqual(['shapes']);
    }
  });

  it('holding a number are circled numbers beside the blanks they stand by', () => {
    const star = (left: number, words: string) => oldBox(left, 22.4, 18, 26, words).replace('<v:shape ', '<v:shape strokecolor="red" ');
    const text = '<w:sz w:val="28"/><w:szCs w:val="28"/><w:rtl/>';
    const { items, notes } = read(p(star(90, '3...........3') + star(222, '2') + star(368, '1') + r('أتمم الآيات بما يناسب', text), '<w:bidi/><w:spacing w:after="200"/>')
      + p(r('لإيلاف ............. إيلافهم ...... الشتاء و........... فليعبدوا رب هذا..............', text), '<w:bidi/>'), '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:left="1417" w:right="1417"/></w:sectPr>');
    expect(words(items)).toEqual(['أتمم الآيات بما يناسب', 'لإيلاف ............. ① إيلافهم ...... الشتاء و........... ② فليعبدوا رب هذا.............. ③']);
    expect(notes).toEqual([]);
    const [{ fragment }] = items as Extract<DocxItem, { kind: 'text' }>[];
    expect(fragment.runs?.filter((run) => run.color === 'ff0000')).toHaveLength(3);
  });
});

describe('a table narrower than the page', () => {
  const page = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:left="1417" w:right="1417"/></w:sectPr>';
  const narrow = tbl(tr(tc(p(r('خطأ'))) + tc(p(r('صحيح')))), { borders: 'single', grid: [851, 850] });

  it('keeps its width and its place, a full one the paper’s own', () => {
    const at = (inner: string) => tables(read(narrow.replace('<w:tblPr>', `<w:tblPr>${inner}`), page).items)[0].placement;
    expect(at('<w:tblInd w:w="3085"/>')).toEqual({ left: 34, width: 18.8, padding: 0 });
    expect(at('<w:tblpPr w:horzAnchor="page" w:tblpX="4513"/>')).toEqual({ left: 34.1, width: 18.8, padding: 0 });
    expect(at('<w:jc w:val="center"/>')).toEqual({ left: 40.6, width: 18.8, padding: 0 });
    expect(at('<w:bidiVisual/><w:tblInd w:w="907"/>')).toMatchObject({ left: 71.3 });
    expect(tables(read(tbl(tr(tc(p(r('a'))) + tc(p(r('b')))), { grid: [4536, 4536] }), page).items)[0].placement).toBeUndefined();
  });

  it('is not given a heading when every row is bold', () => {
    const bold = (text: string) => tr(tc(p(r(text, '<w:b/><w:bCs/>'))) + tc(p('')));
    expect(tables(read(tbl(bold('un') + bold('deux') + bold('trois'))).items)[0].header).toBe(false);
    expect(tables(read(tbl(bold('un') + tr(tc(p(r('deux'))) + tc(p(''))))).items)[0].header).toBe(true);
  });

  it('comes back from the paper’s own Word copy where it stood, its boxes apart', () => {
    const paper: ExamPaper = { ...emptyPaper(), parts: [], freeBlocks: [
      { id: 'a', kind: 'table', partId: null, beforeQuestionId: null, rows: [['Vrai', 'Faux']], align: ['center', 'center'], header: false, placement: { left: 30, width: 40, padding: 1 } },
      { id: 'b', kind: 'table', partId: null, beforeQuestionId: null, rows: [['un', 'deux', 'trois']], align: ['center', 'center', 'center'], header: false, heights: [9], placement: { left: 0, width: 100, padding: 0, boxes: 'round' } },
    ] };
    const found = tables(readDocxWriting(paperDocx(paper, { key: false, pictures: exported, title: 'Copie' }).bytes).items).filter((table) => /Vrai|deux/u.test(table.rows.join()));
    expect(found.map((table) => table.placement)).toEqual([{ left: 30, width: 40, padding: 1 }, expect.objectContaining({ width: 100, boxes: 'round' })]);
  });
});

describe('text boxes', () => {
  it('are drawn apart, each over its place; empty speech bubbles stay bubbles', () => {
    const bubble = (left: number) => oldBox(left, 60, 26, 18, '').replace('<v:shape ', '<v:shape type="#_x0000_t63" ');
    const { items } = read(p(oldBox(24.5, 24, 100, 26, 'استنجي') + oldBox(172.7, 24, 100, 26, 'أغسل يدي') + oldBox(335.5, 24, 100, 22, 'اخذ ماء')) + p(bubble(60) + bubble(210) + bubble(368)), '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:left="1417" w:right="1417"/></w:sectPr>');
    expect(items).toMatchObject([{ kind: 'table', heights: [9], placement: { boxes: 'round' }, align: ['center', 'center', 'center'] }, { kind: 'table', placement: { boxes: 'bubble' } }]);
  });

  it('stand side by side in the order the page shows, whatever the order in the file', () => {
    for (const boxes of [
      box(60, 5, 40, 10, 'laver les mains') + box(5, 5, 40, 10, 'prendre l’eau') + box(120, 6, 40, 9, 'rincer'),
      oldBox(172, 23, 100, 26, 'laver les mains') + oldBox(24, 23, 100, 26, 'prendre l’eau') + oldBox(335, 23, 100, 22, 'rincer'),
    ]) {
      const { items, notes } = read(p(r('Range dans l’ordre :') + boxes));
      expect(items).toMatchObject([{ kind: 'text' }, { kind: 'table', rows: [['prendre l’eau', 'laver les mains', 'rincer']], rightToLeft: false, header: false, layout: true }]);
      expect(kinds(notes)).toEqual(['boxTable']);
    }
  });

  it('empty ones beside one another are cells to write in, a large one is a box to answer in, a small one is told', () => {
    const { items, notes } = read(p(box(5, 5, 12, 8, '') + box(60, 5, 12, 8, '')) + p(r('Dessine :') + box(5, 5, 150, 45, '')) + p(r('Coche') + box(60, 2, 5, 5, '')));
    expect(items).toMatchObject([
      { kind: 'table', rows: [['', '']], heights: [8] }, { kind: 'text' }, { kind: 'lines', ruling: 'box', count: 6 }, { kind: 'text' },
    ]);
    expect(kinds(notes)).toEqual(['boxTable', 'shapes']);
  });

  it('of a few letters are marks on one line; one as wide as the page frames its text; another is a paragraph', () => {
    const marks = read(p(r('Complète') + oldBox(90, 22, 18, 26, '3') + oldBox(222, 22, 18, 26, '2') + oldBox(368, 22, 18, 26, '1'), '<w:bidi/>'));
    expect(words(marks.items)).toEqual(['Complète', '1    2    3']);
    const wide = read(p(box(0, 0, 170, 20, 'Attention : calculatrice interdite')));
    expect(wide.items).toMatchObject([{ kind: 'table', rows: [['Attention : calculatrice interdite']] }]);
    const small = read(p(r('Avant') + box(0, 0, 60, 20, 'Note', false)) + p(r('Après')));
    expect(words(small.items)).toEqual(['Avant', 'Note', 'Après']);
    expect(kinds(small.notes)).toEqual(['textBox']);
  });

  it('are in rows when each is half as high as the other, alone else', () => {
    const at = (y: number, x = 0) => ({ x, y, width: 10, height: 10 });
    expect(visualRows([at(0), at(4, 20), at(30), null], (item) => item)).toEqual([[at(0), at(4, 20)], [at(30)], [null]]);
    // One over the other is no row.
    expect(visualRows([at(0), at(2, 3)], (item) => item)).toHaveLength(2);
  });
});

describe('pictures beside one another, and beside words', () => {
  it('keeps a paragraph’s pictures in one row, from the right in an Arabic one', () => {
    for (const bidi of [false, true]) {
      const { items, notes } = read(p(picture(30) + r('   ') + picture(40, 20) + picture(35), bidi ? '<w:bidi/>' : ''));
      expect(items).toMatchObject([{ kind: 'table', rows: [['', '', '']], borders: 'none', rightToLeft: bidi, pictures: [{ column: 0, width: 30 }, { column: 1, width: 40, ratio: 2 }, { column: 2, width: 35 }] }]);
      expect(notes).toEqual([]);
    }
  });

  it('leaves those too wide for one line one under the other', () => {
    const { items } = read(p(picture(120) + picture(120)));
    expect(items.map((item) => item.kind)).toEqual(['picture', 'picture']);
  });

  it('pairs floating pictures with the words they stand by', () => {
    const names = ['chat', 'chien', 'lapin', 'souris'];
    const { items, notes } = read(p(r('Relie chaque image à son nom, avec soin et à la règle.')) + names.map((name) => p(floating(120, 2, 25)) + p(r(name))).join('') + p(r('Fin de l’exercice : relis tes réponses avant de rendre.')));
    expect(items.map((item) => item.kind)).toEqual(['text', 'table', 'text']);
    expect(items[1]).toMatchObject({ rows: names.map((name) => [name, '']), borders: 'none', pictures: names.map((_, row) => ({ row, column: 1 })) });
    expect(kinds(notes)).toEqual(['floatingBeside']);
    // Arabic words keep the right, wherever the pictures float.
    const arabic = read(['قط', 'كلب'].map((name) => p(floating(100, 2, 25)) + p(r(name), '<w:bidi/>')).join(''));
    expect(arabic.items[0]).toMatchObject({ rows: [['', 'قط'], ['', 'كلب']], rightToLeft: false });
  });

  it('leaves a floating picture alone after its paragraph, at its side, told', () => {
    const { items, notes } = read(p(r('Observe la carte.') + floating(130, 2, 40)) + p(r('Écris une phrase.')));
    expect(items).toMatchObject([{ kind: 'text' }, { kind: 'picture', align: 'right' }, { kind: 'text' }]);
    expect(notes).toEqual([{ kind: 'floatingPicture', near: 'Observe la carte.' }]);
  });
});

describe('sections and columns', () => {
  const section = (inside: string) => `<w:sectPr>${inside}</w:sectPr>`;
  const TWO = '<w:cols w:num="2"/>';
  const COLUMN = '<w:r><w:br w:type="column"/></w:r>';

  it('puts columns the teacher broke side by side', () => {
    const { items, notes } = read(
      p(r('Relie :'), section('')) + p(r('chaud')) + p(r('grand')) + p(COLUMN + r('froid')) + p(r('petit'), section(`<w:type w:val="continuous"/>${TWO}`)) + p(r('Suite')),
      section('<w:type w:val="continuous"/>'),
    );
    expect(items).toMatchObject([{ kind: 'text' }, { kind: 'table', rows: [['chaud', 'froid'], ['grand', 'petit']], borders: 'none' }, { kind: 'text', fragment: { paragraphs: ['Suite'] } }]);
    expect(groupDocxNotes(notes)).toEqual([{ kind: 'columnsTable', count: 1, near: ['chaud'] }]);
  });

  it('tells where the columns Word fills by itself stand, their words in order', () => {
    const { items, notes } = read(p(r('Intro'), section('')) + p(r('un')) + p(r('deux')), section(`<w:type w:val="continuous"/>${TWO}`));
    expect(words(items)).toEqual(['Intro', 'un', 'deux']);
    expect(notes).toEqual([{ kind: 'pageColumns', near: 'un' }]);
  });

  it('begins a page with a section that begins one', () => {
    const layout = (last: string) => { const { items } = read(p(r('Un'), section('')) + p(r('Deux')), last); return items[0].kind === 'text' ? items[0].fragment.layout : null; };
    expect(layout(section(''))).toEqual([{ index: 0, spacing: 'compact' }, { index: 1, spacing: 'compact', pageBreak: true }]);
    expect(layout(section('<w:type w:val="continuous"/>'))).toEqual([{ index: 0, spacing: 'compact' }, { index: 1, spacing: 'compact' }]);
  });
});

describe('a layout on the paper', () => {
  const blank = () => clearedPaper(emptyPaper());
  let made = 0;
  const id = () => `n${made++}`;
  const prepared = (...asked: unknown[][]) => async (_picture: unknown, cell?: { width: number; crop?: unknown }) => { asked[0]?.push(cell); return { src: PICTURE, ratio: 2 }; };
  const layout = (body: string) => { const result = read(body); return { ...result, pictures: [0, 1].map(() => ({ mediaType: 'image/png' as const, bytes: new Uint8Array([1]) })) }; };

  it('makes a cell’s picture as small as its cell, and drops what held only pictures no one can draw', async () => {
    const asked: unknown[] = [];
    const file = layout(p(picture(60) + picture(60) + picture(60)) + p(r('Fin')));
    const { items } = await resolveDocxPictures(file, prepared(asked));
    const [table] = items;
    if (table.kind !== 'table') throw new Error(table.kind);
    // A third of the page's writing, less the cell's sides.
    expect(table.pictures!.every((item) => item.width < 64 && item.src === PICTURE && !('picture' in item))).toBe(true);
    expect(asked).toHaveLength(1);
    const none = await resolveDocxPictures(file, async () => { throw new Error('emf'); });
    expect(none.items.map((item) => item.kind)).toEqual(['text']);
    expect(none.notes.filter((note) => note.kind === 'picture')).toHaveLength(3);
  });

  it('is placed as a table the server takes, counted with the paper’s small pictures', async () => {
    const { items } = await resolveDocxPictures(layout(p(picture(30) + picture(30))), prepared());
    const placed = placeWordItems(blank(), items, 'end', null, id);
    if (placed.outcome !== 'placed') throw new Error(placed.outcome);
    const [table] = placed.paper.freeBlocks as FreeTableBlock[];
    expect(table).not.toHaveProperty('layout');
    expect(table).not.toHaveProperty('rightToLeft');
    expect(freeTextFits(placed.paper.freeBlocks!)).toBe(true);
    expect(paperItemPictureCount(placed.paper)).toBe(2);
    const many = Array.from({ length: EXAM_PAPER_LIMITS.itemPictures / 2 + 1 }, () => items[0]);
    expect(placeWordItems(blank(), many, 'end', null, id)).toEqual({ outcome: 'pictures', count: EXAM_PAPER_LIMITS.itemPictures + 2, room: EXAM_PAPER_LIMITS.itemPictures });
    expect(withoutWordPictures(many)).toEqual([]);
    expect(hasWordContent(withoutWordPictures([...items, { kind: 'text', fragment: { paragraphs: ['x'] } }]))).toBe(true);
  });

  it('a logo in the school’s header goes with it, and the exam’s name in a frame; one under the fields stays', () => {
    const header = (words: string): WordItem => ({ kind: 'table', rows: [['', words]], align: ['left', 'left'], header: false, rightToLeft: false, pictures: [{ row: 0, column: 0, src: PICTURE, width: 30, ratio: 1 }] });
    const frame = (text: string): WordItem => ({ kind: 'table', rows: [[text]], align: ['center'], header: false, rightToLeft: false, layout: true });
    const rest: WordItem = { kind: 'text', fragment: { paragraphs: ['Exercice 1'] } };
    expect(openingHeader([header('École Al Amal\nNom :'), frame('Contrôle de mathématiques'), rest], 20)?.items).toEqual([rest]);
    expect(openingHeader([header('Nom :'), rest], 20)?.items).toEqual([rest]);
    expect(openingHeader([{ kind: 'text', fragment: { paragraphs: ['Classe : CE2'] } }, header('Nom :'), rest], 20)?.items).toEqual([header('Nom :'), rest]);
    expect(openingHeader([frame('Lis le texte avec attention.'), header('École Al Amal\nNom :'), rest], 20)).toBeNull();
  });
});

describe('a cell’s pictures on the paper', () => {
  const shown = (row: number, column: number, rest = {}) => ({ row, column, src: PICTURE, width: 30, ratio: 2, ...rest });
  const table = (): FreeTableBlock => ({
    id: 't', kind: 'table', partId: null, beforeQuestionId: null, rows: [['a', 'b', ''], ['', 'c', '']], align: ['left', 'center', 'left'], header: false,
    pictures: [shown(0, 1), shown(1, 0, { below: true }), shown(1, 2)],
  });
  const places = (block: FreeTableBlock) => block.pictures?.map(({ row, column }) => [row, column]);

  it('follow their cells when rows and columns come and go, merge, part and turn', () => {
    expect(places(editTable(table(), { id: 't', row: 0, column: 0 }, 'row'))).toEqual([[0, 1], [2, 0], [2, 2]]);
    expect(places(editTable(table(), { id: 't', row: 0, column: 0 }, 'deleteRow'))).toEqual([[0, 0], [0, 2]]);
    expect(places(editTable(table(), { id: 't', row: 0, column: 0 }, 'deleteColumn'))).toEqual([[0, 0], [1, 1]]);
    expect(places({ ...mirrorTable(table()), id: 't', partId: null, beforeQuestionId: null })).toEqual([[0, 1], [1, 0], [1, 2]]);
    const merged = mergeCells(table(), { top: 1, bottom: 1, left: 0, right: 2 })!;
    expect(places(merged)).toEqual([[0, 1], [1, 0], [1, 0]]);
    expect(places(splitCell(merged, 1, 0)!)).toEqual([[0, 1], [1, 0], [1, 0]]);
    expect(freeTextFits([merged])).toBe(true);
    // One a merge covers is no place for a picture.
    expect(freeTextFits([{ ...merged, pictures: [shown(1, 1)] }])).toBe(false);
    expect(places(withCellPictures(merged, { row: 1, column: 0 }, []))).toEqual([[0, 1]]);
  });

  it('go to Word in their cells and come back', async () => {
    const paper: ExamPaper = { ...clearedPaper(emptyPaper()), freeBlocks: [table()] };
    const { bytes } = paperDocx(paper, { key: false, pictures: exported, title: 'Images' });
    const back = readDocxWriting(bytes);
    const { items } = await resolveDocxPictures(back, async () => ({ src: PICTURE, ratio: 2 }));
    const found = openingHeader(items, 20)!.items.find((item) => item.kind === 'table')!;
    expect(found).toMatchObject({ rows: table().rows });
    expect(found.pictures?.map(({ row, column, below }) => [row, column, Boolean(below)])).toEqual([[0, 1, false], [1, 0, false], [1, 2, false]]);
    expect(cellPictures(found, { row: 0, column: 1 })[0].width).toBeCloseTo(30, 0);
  });

  it('stay over and under the words of one cell, in a heading that repeats', () => {
    const rows = [['Titre', 'Sens'], ['chat', ''], ['chien', '']];
    const given: FreeTableBlock = {
      id: 't', kind: 'table', partId: null, beforeQuestionId: null, rows, align: ['center', 'center'], header: true,
      pictures: [shown(0, 0), shown(1, 0), shown(1, 0, { below: true }), shown(2, 1)],
    };
    const { bytes } = paperDocx({ ...clearedPaper(emptyPaper()), freeBlocks: [given] }, { key: false, pictures: exported, title: 'Images' });
    const { items, notes } = readDocxWriting(bytes);
    const found = tables(items).at(-1)!;
    expect(found).toMatchObject({ rows, header: true });
    expect(found.pictures?.map(({ row, column, below }) => [row, column, Boolean(below)])).toEqual([[0, 0, false], [1, 0, false], [1, 0, true], [2, 1, false]]);
    expect(kinds(notes)).not.toContain('nestedTable');
  });

  it('do not make a heading Word did not say, nor part from the words each stands over', () => {
    const bold = (text: string) => p(r(text, '<w:b/>'));
    const guessed = read(tbl(tr(tc(p(picture(20)) + bold('Un')) + tc(bold('Deux'))) + tr(tc(p(r('a'))) + tc(p(r('b')))), { borders: 'single' }));
    expect(tables(guessed.items)[0].header).toBe(false);
    const captions = read(tbl(tr(tc(p(picture(20)) + p(r('un')) + p(picture(20)) + p(r('deux'))) + tc(p(r('x')))), { borders: 'single' }));
    expect(tables(captions.items)[0].rows).toEqual([['un', 'x'], ['deux', '']]);
  });

  it('say nothing of the blank cells of a file from elsewhere', () => {
    const { items } = read(tbl(tr(tc(p(r('Nom'))) + tc(p('', '<w:bidi/><w:jc w:val="center"/>'))) + tr(tc(p(r('chat'))) + tc(p(r('animal')))), { borders: 'single' }));
    expect(tables(items)[0]).not.toHaveProperty('formats');
  });
});

describe('words with their picture on the same line', () => {
  const AR = '<w:rtl/>';
  const right = '<w:jc w:val="right"/><w:spacing w:after="200"/>';
  const line = '........... يعيش الذئب ؟      ';

  it('stay side by side, the picture where the line ends, as wide as they are', () => {
    const { items, notes } = read(p(r(line, AR) + picture(40, 12), right) + p(r('أكتب :', AR), '<w:bidi/>'));
    expect(items[0]).toMatchObject({
      kind: 'table', rows: [['........... يعيش الذئب ؟', '']], align: ['right', 'center'], header: false, borders: 'none', layout: true, rightToLeft: true,
      pictures: [{ row: 0, column: 1, picture: 0, width: 40 }], placement: { middle: true, padding: 1.8 },
    });
    const { placement, widths } = tables(items)[0];
    // At the right side, its picture's cell a little wider than the picture.
    expect(placement!.left + placement!.width).toBeCloseTo(100, 1);
    expect(placement!.width).toBeLessThan(65);
    const cell = (widths![1] / 100) * (placement!.width / 100) * 192;
    expect(cell).toBeGreaterThanOrEqual(44);
    expect(cell).toBeLessThan(50);
    expect(words(items)).toEqual(['أكتب :']);
    expect(notes).toEqual([]);
  });

  it('go one under the other when a line is too short for both, or a table holds them', () => {
    expect(read(p(r('Observe bien cette image puis réponds aux questions qui la suivent : ') + picture(120))).items.map((item) => item.kind)).toEqual(['text', 'picture']);
    const cell = read(tbl(tr(tc(p(r('un') + picture(20))) + tc(p(r('x')))), { borders: 'single' }));
    expect(tables(cell.items)[0].pictures).toEqual([expect.objectContaining({ row: 0, column: 0, below: true })]);
  });

  it('are kept by the paper, and go to Word and back', async () => {
    const { items } = await resolveDocxPictures({ ...read(p(r('Où vit le loup ? ') + picture(40, 20))), pictures: [{ bytes: new Uint8Array(), mediaType: 'image/png' }] }, async () => ({ src: PICTURE, ratio: 2 }));
    let id = 0;
    const placed = placeWordItems(emptyPaper(), items, 'replace', null, () => `w${++id}`);
    if (placed.outcome !== 'placed') throw new Error(placed.outcome);
    const [table] = placed.paper.freeBlocks as FreeTableBlock[];
    expect(table).toMatchObject({ rows: [['Où vit le loup ?', '']], borders: 'none', pictures: [{ row: 0, column: 1, width: 40 }] });
    expect(freeTextFits([table])).toBe(true);
    const back = readDocxWriting(paperDocx(placed.paper, { key: false, pictures: exported, title: 'Images' }).bytes);
    const found = tables(back.items).at(-1)!;
    expect(found.rows).toEqual(table.rows);
    expect(found.placement!.width).toBeCloseTo(table.placement!.width, 0);
    expect(found.pictures).toHaveLength(1);
  });
});

describe('blanks typed under the words they answer', () => {
  const dots = '.'.repeat(34);
  const gap = ' '.repeat(31);
  it('begin a line where Word had no room left for them', () => {
    const { items } = read(p(r(`الصرصور – بالذبابة . – رحب${gap}بلادي. – رفرف – علم ${dots}${gap}${dots}`, '<w:rtl/><w:sz w:val="28"/><w:szCs w:val="28"/>'), '<w:jc w:val="right"/>'),
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="567" w:right="1417" w:bottom="567" w:left="1417"/></w:sectPr>');
    expect(words(items)).toEqual([`الصرصور – بالذبابة . – رحب${gap}بلادي. – رفرف – علم`, `${dots}${gap}${dots}`]);
  });
  it('stay on their line when it holds them', () => {
    const text = `*المعلمتان..............${' '.repeat(24)}*المهندسان.............`;
    expect(words(read(p(r(text, '<w:rtl/>'), '<w:jc w:val="right"/>')).items)).toEqual([text]);
  });
});

describe('small things of a school’s Word paper', () => {
  const text = (items: DocxItem[]) => (items as Extract<DocxItem, { kind: 'text' }>[]).map(({ fragment }) => fragment);

  it('keeps a word’s end raised (« 6ème »), digits as their own characters', () => {
    const [{ paragraphs, runs }] = text(read(p(r('ÉVALUATION - 6') + r('ème', '<w:vertAlign w:val="superscript"/>') + r(' en m') + r('2', '<w:vertAlign w:val="superscript"/>'))).items);
    expect(paragraphs).toEqual(['ÉVALUATION - 6ème en m²']);
    expect(runs?.filter((run) => run.script)).toEqual([{ start: 14, end: 17, script: 'super' }]);
  });

  it('writes a list’s own sign (« ❖ ») where Word has it, a dot staying a bullet', () => {
    const level = (sign: string, font: string) => `<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="${sign}"/><w:pPr><w:ind w:left="1220" w:hanging="360"/></w:pPr><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}"/></w:rPr></w:lvl>`;
    const numbering = `<w:numbering ${W}><w:abstractNum w:abstractNumId="0">${level('\uF076', 'Wingdings')}</w:abstractNum><w:abstractNum w:abstractNumId="1">${level('\uF0B7', 'Symbol')}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>`;
    const item = (id: number, said: string) => p(r(said, '<w:b/>'), `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${id}"/></w:numPr>`);
    const [{ paragraphs, runs, layout }] = text(docxWritingFrom(doc(item(1, 'Le segment') + item(2, 'Un point')), undefined, numbering, lookup).items);
    expect(paragraphs).toEqual(['❖ Le segment', 'Un point']);
    expect(layout?.[0]).toMatchObject({ index: 0, indentStart: 61, firstLine: -18 });
    expect(layout?.[0].list).toBeUndefined();
    expect(layout?.[1]).toMatchObject({ index: 1, list: 'bullet' });
    // The sign is not bold where only its words are.
    expect(runs?.find((run) => run.bold)?.start).toBe(2);
  });

  const lines = (top: string, bottom: string) => `<w:pBdr>${top}${bottom}</w:pBdr><w:tabs><w:tab w:val="right" w:pos="9638"/></w:tabs>`;
  const over = '<w:top w:val="single" w:sz="18" w:space="4" w:color="1F3864"/>';
  const under = '<w:bottom w:val="single" w:sz="6" w:space="4" w:color="1F3864"/>';
  const pupil = (borders: string, tab = '<w:r><w:tab/><w:t>…… / 20</w:t></w:r>') => p(r('Nom et prénom : ………') + tab, borders);

  it('keeps the lines over and under the pupil’s line, its mark at the right', () => {
    const [table] = tables(read(pupil(lines(over, under))).items);
    expect(table).toMatchObject({ rows: [['Nom et prénom : ………', '…… / 20']], header: false });
    expect(table.align[1]).toBe('right');
    const sidesOf = JSON.stringify([table.look, table.cellLooks]);
    expect(sidesOf).toContain('"width":2.25,"color":"1f3864"');
    expect(sidesOf).toContain('"width":0.75,"color":"1f3864"');
    // Without a tab, one cell; with one line only, or in the paper's own way, words as any others.
    expect(tables(read(pupil(lines(over, under), '')).items)[0].rows).toEqual([['Nom et prénom : ………']]);
    expect(tables(read(pupil(lines('', under))).items)).toEqual([]);
  });

  it('goes back to Word in a frame around each page', () => {
    const { bytes } = paperDocx({ ...emptyPaper(), parts: [] }, { key: false, pictures: exported, title: 'Copie' });
    const xml = new TextDecoder().decode(unzipSync(bytes)['word/document.xml']);
    expect(xml).toMatch(/<w:pgMar [^>]*\/><w:pgBorders w:offsetFrom="page">(<w:(top|left|bottom|right) w:val="double"[^>]*\/>){4}<\/w:pgBorders>/u);
  });
});
