import { describe, expect, it } from 'bun:test';
import { strToU8, zipSync } from 'fflate';
import { EXAM_PAPER_LIMITS, freeTextFits, type FreeTableBlock } from '@sms/contracts';
import { DOCX_GAPS, readExamDocx } from '@/features/Exams/paper/config/docxWriting';
import { clearedPaper, emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { paperDocx, type ExportPicture } from '@/features/Exams/paper/config/paperDocx';
import { placeWordItems, resolveDocxPictures } from '@/features/Exams/paper/config/paperWordImport';

/**
 * What a CP paper of the school had that its import lost: the squares under
 * its pictures, the frame drawn around its pages, its single lines, and where
 * its Arabic lines and its box of words stood.
 */

const EMU = 36_000;
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const r = (text: string) => `<w:r><w:t xml:space="preserve">${text}</w:t></w:r>`;
const p = (runs: string, pPr = '') => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${runs}</w:p>`;
const RTL = '<w:bidi/>';
/** An A4 page whose writing is 190 mm wide. */
const section = (more = '') => `<w:sectPr>${more}<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="567" w:right="567" w:bottom="567" w:left="567"/></w:sectPr>`;
const file = (body: string, parts: Record<string, string> = {}, more = '') => zipSync({
  'word/document.xml': strToU8(`<w:document ${W}><w:body>${body}${section(more)}</w:body></w:document>`),
  ...Object.fromEntries(Object.entries(parts).map(([name, content]) => [name, strToU8(content)])),
});
type Box = { words?: string; anchor?: string; prst?: string; fill?: string; line?: string; body?: string };
const box = (width: number, height: number, { words = '', prst = 'roundRect', fill = 'FFFFFF', line = '<a:ln w="12700"><a:solidFill><a:srgbClr val="1E293B"/></a:solidFill><a:prstDash val="dash"/></a:ln>', body = '' }: Box = {}) =>
  `<w:r><w:drawing><wp:inline><wp:extent cx="${width * EMU}" cy="${height * EMU}"/><a:graphic><a:graphicData><wps:wsp><wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${width * EMU}" cy="${height * EMU}"/></a:xfrm><a:prstGeom prst="${prst}"/><a:solidFill><a:srgbClr val="${fill}"/></a:solidFill>${line}</wps:spPr><wps:txbx><w:txbxContent>${words ? p(r(words), `${RTL}<w:jc w:val="center"/>`) : p('')}</w:txbxContent></wps:txbx><wps:bodyPr ${body}/></wps:wsp></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
const cell = (body: string) => `<w:tc>${body}</w:tc>`;
const table = (rows: string[][], tblPr = '', grid = rows[0].map(() => 3000)) =>
  `<w:tbl><w:tblPr>${tblPr}</w:tblPr><w:tblGrid>${grid.map((width) => `<w:gridCol w:w="${width}"/>`).join('')}</w:tblGrid>${rows.map((cells) => `<w:tr>${cells.map(cell).join('')}</w:tr>`).join('')}</w:tbl>`;
const kinds = (notes: { kind: string }[]) => notes.map((note) => note.kind);

const importing = async (bytes: Uint8Array) => {
  const { body } = await readExamDocx(bytes);
  const { items } = await resolveDocxPictures(body, async ({ bytes: content, mediaType }) => ({ src: `data:${mediaType};base64,${Buffer.from(content).toString('base64')}`, ratio: 1 }));
  let ids = 0;
  const placed = placeWordItems(clearedPaper(emptyPaper({})), items, 'replace', null, () => `i${++ids}`, null, false);
  if (placed.outcome !== 'placed') throw new Error(placed.outcome);
  return { paper: placed.paper, notes: body.notes, tables: placed.paper.freeBlocks!.filter((block): block is FreeTableBlock => block.kind === 'table') };
};

describe('the squares a pupil writes in, under the pictures of a table', () => {
  it('come as Word draws them, at their size, and go back to Word', async () => {
    const { paper, notes, tables: [grid] } = await importing(file(p(r('Écris le numéro :')) + table([[p(r('un')), p(r('deux'))], [p(box(20, 19)), p(box(20, 19))]])));
    expect(notes).toEqual([]);
    expect(grid.rows).toEqual([['un', 'deux'], ['', '']]);
    expect(grid.pictures).toHaveLength(2);
    for (const picture of grid.pictures!) {
      expect(picture.row).toBe(1);
      expect(picture.src).toStartWith('data:image/png');
      // The drawing holds the whole of its line.
      expect(picture.width).toBeGreaterThanOrEqual(20);
      expect(picture.width).toBeLessThan(23);
      expect(picture.ratio).toBeCloseTo(20 / 19, 1);
    }
    expect(freeTextFits(paper.freeBlocks!)).toBe(true);
    const pictures = new Map(grid.pictures!.map(({ src }): [string, ExportPicture] => [src, { bytes: new Uint8Array(Buffer.from(src.split(',')[1], 'base64')), type: 'png', width: 40, height: 38 }]));
    const again = await importing(paperDocx(paper, { title: 'T', key: false, pictures }).bytes);
    expect(again.tables.at(-1)!.pictures?.map(({ row, column, width }) => [row, column, Math.round(width)])).toEqual(grid.pictures!.map(({ row, column, width }) => [row, column, Math.round(width)]));
  });

  it('are one picture for those alike, another for each look', async () => {
    const { body } = await readExamDocx(file(table([[p(box(20, 19)), p(box(20, 19)), p(box(20, 19, { prst: 'ellipse' }))]])));
    expect(body.pictures).toHaveLength(2);
    expect(body.items).toMatchObject([{ kind: 'table', pictures: [{ picture: 0 }, { picture: 0 }, { picture: 1 }] }]);
  });

  it('stay told where they stood when the paper has no room for them, or they are no square', async () => {
    const many = Array.from({ length: EXAM_PAPER_LIMITS.itemPictures / 6 + 1 }, () => Array.from({ length: 6 }, () => p(box(20, 19))));
    const { body } = await readExamDocx(file(table(many)));
    expect(body.pictures).toHaveLength(0);
    expect(new Set(kinds(body.notes))).toEqual(new Set(['shapes']));
    const none = await readExamDocx(file(table([[p(r('a')), p(box(20, 19, { line: '<a:ln><a:noFill/></a:ln>' }))]])));
    expect(none.body.pictures).toHaveLength(0);
    expect(kinds(none.body.notes)).toEqual(['shapes']);
    expect(JSON.stringify(none.body.items)).toContain(DOCX_GAPS.shapes);
  });
});

describe('words set apart on the page', () => {
  const words = async (tblPr: string, grid = [5400], line = 'بالعين أ……………') => {
    const { body } = await readExamDocx(file(table([[p(r(line), RTL) + p(r(line), RTL)]], tblPr, grid)));
    const [item] = body.items;
    if (item.kind !== 'text') throw new Error(item.kind);
    return { layout: item.fragment.layout?.map(({ indentStart, indentEnd }) => [indentStart, indentEnd]), notes: kinds(body.notes) };
  };

  it('stand where the table without lines that held them did', async () => {
    // 5400 of 10772 twips, in the middle: 134.3 points on each side.
    const { layout, notes } = await words('<w:bidiVisual/><w:jc w:val="center"/>');
    expect(notes).toEqual([]);
    expect(layout).toHaveLength(2);
    for (const sides of layout!) for (const side of sides) expect(side).toBeCloseTo(134.3, 0);
    // At the right, where an Arabic line begins: room at its end alone.
    const right = (await words('<w:bidiVisual/>')).layout![0];
    expect(right[0]).toBeUndefined();
    expect(right[1]).toBeCloseTo(268.6, 0);
  });

  it('stay the paper’s as wide as the page, and as before when they would have no room', async () => {
    expect(await words('', [10700])).toEqual({ layout: [[undefined, undefined], [undefined, undefined]], notes: ['tableFrame'] });
    expect((await words('<w:jc w:val="center"/>', [1200])).notes).toEqual(['tableFrame']);
  });

  it('keep the width, the place, the line and the colour of their box, and the room over it', async () => {
    const help = box(140, 10, { words: 'الكلمات المساعدة: أبصر • أسمع', fill: 'F3F4F6', line: '<a:ln w="12700"><a:solidFill><a:srgbClr val="94A3B8"/></a:solidFill></a:ln>', body: 'tIns="0" anchor="ctr"' });
    const { body } = await readExamDocx(file(p(r('باليد'), RTL) + p(help, '<w:spacing w:before="320"/><w:jc w:val="center"/>') + p(r('Fin'))));
    const [above, frame] = body.items;
    expect(above).toMatchObject({ kind: 'text', fragment: { layout: [{ index: 0, after: 16 }] } });
    expect(frame).toMatchObject({
      kind: 'table', rows: [['الكلمات المساعدة: أبصر • أسمع']], borders: 'outside', heights: [10], shading: [{ row: 0, column: 0, color: 'f3f4f6' }],
      look: { outside: { width: 1, color: '94a3b8' }, vertical: 'middle' }, placement: { left: 13.2, width: 73.7, padding: 0 },
    });
    // One as wide as the writing is the paper's own.
    const wide = await readExamDocx(file(p(box(185, 10, { words: 'أبصر' }))));
    expect(wide.body.items[0]).not.toHaveProperty('placement');
  });
});

describe('the frame a file draws around its pages', () => {
  const header = (shape: string, width = 200, height = 287) => ({
    'word/_rels/document.xml.rels': '<Relationships><Relationship Id="h" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/></Relationships>',
    'word/header1.xml': `<w:hdr ${W}><w:p><w:r><w:drawing><wp:anchor behindDoc="1"><wp:extent cx="${width * EMU}" cy="${height * EMU}"/><a:graphic><a:graphicData><wps:wsp><wps:spPr>${shape}</wps:spPr></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r></w:p></w:hdr>`,
  });
  const line = (attributes: string, inside = '<a:solidFill><a:srgbClr val="1E293B"/></a:solidFill>') => `<a:prstGeom prst="roundRect"/><a:noFill/><a:ln ${attributes}>${inside}</a:ln>`;
  const frameOf = async (...args: Parameters<typeof header>) => (await readExamDocx(file(p(r('Lis.')), header(...args), '<w:headerReference w:type="default" r:id="h"/>'))).body.frame;

  it('is the paper’s, thick or usual', async () => {
    expect(await frameOf(line('w="38100" cmpd="dbl"'))).toBe('usual');
    expect(await frameOf(line('w="9525"'))).toBe('usual');
    expect(await frameOf(line('w="38100"'))).toBe('thick');
  });

  it('is none for a smaller shape, one without a line, or no rectangle', async () => {
    expect(await frameOf(line('w="38100"'), 200, 30)).toBe('none');
    expect(await frameOf(line('w="38100"', '<a:noFill/>'))).toBe('none');
    expect(await frameOf(line('w="38100"').replace('roundRect', 'line'))).toBe('none');
  });
});
