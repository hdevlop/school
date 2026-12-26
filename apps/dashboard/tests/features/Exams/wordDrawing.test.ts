import { describe, expect, it } from 'bun:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { DOCX_GAPS, readExamDocx } from '@/features/Exams/paper/config/docxWriting';
import { clearedPaper, emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { paperDocx } from '@/features/Exams/paper/config/paperDocx';
import { placeWordItems } from '@/features/Exams/paper/config/paperWordImport';
import { pictures } from './word/papers';

const xml = (body: string, parts = {}) => zipSync({
  'word/document.xml': strToU8(`<w:document><w:body>${body}</w:body></w:document>`), ...parts,
});
const start = '<w:lastRenderedPageBreak/>';
const paragraph = (words: string, mark = '') => `<w:p><w:r>${mark}<w:t>${words}</w:t></w:r></w:p>`;
const line = (style = '') => `<w:p><w:r><w:drawing><wp:anchor><wp:extent cx="3240000" cy="1440000"/>
  <wps:wsp><wps:spPr><a:prstGeom prst="line"/><a:ln>${style}</a:ln></wps:spPr></wps:wsp>
  </wp:anchor></w:drawing></w:r></w:p>`;

describe('Word drawings and page starts in a school exam', () => {
  it('gives only the solid line to Najm, keeping a separate warning in the right place for an arrow', async () => {
    const { body } = await readExamDocx(xml(paragraph('Avant') + line('<a:tailEnd type="triangle"/>') + paragraph('Milieu') + line() + paragraph('Après')));
    expect(body.notes.map((note) => note.kind)).toEqual(['shapes']);
    expect(body.items.map((item) => item.kind === 'text' ? item.fragment.paragraphs.join('') : item.kind))
      .toEqual(['Avant', DOCX_GAPS.shapes, 'Milieu', 'picture', 'Après']);
    expect(body.pictures).toHaveLength(1);
    expect(strFromU8(body.pictures[0].bytes.slice(37, 41))).toBe('njSD');
  });

  it('keeps page starts for an exercise and a second name row, ignoring soft breaks in prose and on the first line', async () => {
    const { body } = await readExamDocx(xml(paragraph('1) Écris', start) + paragraph('Encore', start)
      + paragraph('2) Trace', start) + '<w:tbl><w:tr><w:tc>' + paragraph('الاسم و النسب:', start)
      + '</w:tc><w:tc>' + paragraph('النقطة') + '</w:tc></w:tr></w:tbl>'));
    const first = body.items[0];
    expect(first.kind === 'text' && first.fragment.layout?.filter((row) => row.pageBreak).map((row) => row.index)).toEqual([2, 3]);
  });

  it('reads only the referenced header with its own picture relationships', async () => {
    const file = xml(paragraph('Exercice') + '<w:sectPr><w:titlePg/><w:headerReference w:type="first" r:id="h"/></w:sectPr>', {
      'word/_rels/document.xml.rels': strToU8('<Relationships><Relationship Id="h" Target="header2.xml"/></Relationships>'),
      'word/header1.xml': strToU8('<w:hdr>' + paragraph('Nom : ancien') + '</w:hdr>'),
      'word/header2.xml': strToU8('<w:hdr>' + paragraph('Nom : …') + '<w:p><w:r><w:drawing><a:blip r:embed="logo"/></w:drawing></w:r></w:p></w:hdr>'),
      'word/_rels/header2.xml.rels': strToU8('<Relationships><Relationship Id="logo" Type="r/image" Target="media/logo.png"/></Relationships>'),
      'word/media/logo.png': new Uint8Array([1, 2, 3]),
    });
    const { body, letterhead } = await readExamDocx(file);
    expect(body.pictures).toHaveLength(0);
    expect(letterhead?.pictures).toHaveLength(1);
    expect(letterhead?.items[0]).toMatchObject({ kind: 'text', fragment: { paragraphs: ['Nom : …'] } });
  });

  it('keeps school facts and exports only the chosen header', () => {
    const blank = clearedPaper(emptyPaper({ header: { subject: 'Original subject', school: 'My school' } }));
    const placed = placeWordItems(blank, [{ kind: 'text', fragment: { paragraphs: ['Nom : …', 'Do this'] } }],
      'replace', null, () => 'imported', null, false);
    if (placed.outcome !== 'placed') throw new Error(placed.outcome);
    expect(placed.paper.header).toMatchObject({ school: 'My school', subject: 'Original subject', showLetterhead: false });
    const file = paperDocx(placed.paper, { title: 'My exam', key: false, pictures });
    const document = strFromU8(unzipSync(file.bytes)['word/document.xml']);
    expect(document).toContain('Nom : …');
    expect(document).not.toContain('Original subject');
    expect(blank.header.showLetterhead).toBeUndefined();
  });
});
