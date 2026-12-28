import { describe, expect, it } from 'bun:test';
import { FREE_IMAGE_MM, freeTextFits, type ExamPaper } from '@sms/contracts';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { checkDocument } from 'najm-editor';
import { schoolHost } from '@/features/Exams/paper/adapter/schoolHost';
import { toDocument } from '@/features/Exams/paper/adapter/toDocument';
import { DOCX_GAPS, readExamDocx } from '@/features/Exams/paper/config/docxWriting';
import { clearedPaper, emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { paperDocx } from '@/features/Exams/paper/config/paperDocx';
import { placeWordItems, resolveDocxPictures } from '@/features/Exams/paper/config/paperWordImport';
import { pictures } from './word/papers';

const xml = (body: string, parts = {}) => zipSync({
  'word/document.xml': strToU8(`<w:document><w:body>${body}</w:body></w:document>`), ...parts,
});
const start = '<w:lastRenderedPageBreak/>';
const paragraph = (words: string, mark = '') => `<w:p><w:r>${mark}<w:t>${words}</w:t></w:r></w:p>`;
const line = (style = '') => `<w:p><w:r><w:drawing><wp:anchor><wp:extent cx="3240000" cy="1440000"/>
  <wps:wsp><wps:spPr><a:prstGeom prst="line"/><a:ln><a:solidFill><a:srgbClr val="000000"/></a:solidFill>${style}</a:ln></wps:spPr></wps:wsp>
  </wp:anchor></w:drawing></w:r></w:p>`;

describe('Word drawings and page starts in a school exam', () => {
  it('gives each line and arrow to Najm, keeping a separate warning in the right place for a shape it does not know', async () => {
    const unknown = line().replace('prst="line"', 'prst="gear9"');
    const { body } = await readExamDocx(xml(paragraph('Avant') + line('<a:tailEnd type="triangle"/>') + paragraph('Milieu') + unknown + paragraph('Puis') + line() + paragraph('Après')));
    expect(body.notes.map((note) => note.kind)).toEqual(['shapes']);
    expect(body.items.map((item) => item.kind === 'text' ? item.fragment.paragraphs.join('') : item.kind))
      .toEqual(['Avant', 'picture', `Milieu${DOCX_GAPS.shapes}Puis`, 'picture', 'Après']);
    expect(body.pictures).toHaveLength(2);
    for (const { bytes } of body.pictures) expect(strFromU8(bytes.slice(37, 41))).toBe('njSD');
  });

  describe('over the words', () => {
    /** A line `down` mm under the top of its paragraph, 30 mm from the writing's side. */
    const over = (down: number, words = '', behind = 0) => `<w:p><w:r><w:drawing><wp:anchor behindDoc="${behind}"><wp:positionH relativeFrom="column"><wp:posOffset>1080000</wp:posOffset></wp:positionH>
      <wp:positionV relativeFrom="paragraph"><wp:posOffset>${down * 36000}</wp:posOffset></wp:positionV><wp:extent cx="1800000" cy="720000"/><wp:wrapNone/>
      <a:graphic><a:graphicData><wps:wsp><wps:spPr><a:prstGeom prst="line"/><a:ln w="19050"><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:ln></wps:spPr></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>${words ? `<w:r><w:t>${words}</w:t></w:r>` : ''}</w:p>`;
    const importing = async (bytes: Uint8Array) => {
      const { body } = await readExamDocx(bytes);
      const { items } = await resolveDocxPictures(body, async ({ bytes: content, mediaType }) => ({ src: `data:${mediaType};base64,${Buffer.from(content).toString('base64')}`, ratio: 1 }));
      let ids = 0;
      const placed = placeWordItems(clearedPaper(emptyPaper({})), items, 'replace', null, () => `i${++ids}`, null, false);
      if (placed.outcome !== 'placed') throw new Error(placed.outcome);
      return { paper: placed.paper, notes: body.notes };
    };
    const images = (paper: ExamPaper) => paper.freeBlocks!.flatMap((block) => (block.kind === 'image' ? [block] : []));
    const words = (paper: ExamPaper) => paper.freeBlocks!.flatMap((block) => (block.kind === 'text' ? block.paragraphs : []));

    it('comes where Word drew it, with the blank lines it stands over, and goes back there', async () => {
      const { paper, notes } = await importing(xml(paragraph('1) Trace.') + over(5) + '<w:p/><w:p/>' + paragraph('(d)') + over(-4, 'Observe.', 1)));
      expect(notes).toEqual([]);
      expect(words(paper)).toEqual(['1) Trace.', '', '', '', '(d)', 'Observe.']);
      const [front, behind] = images(paper);
      expect(front).toMatchObject({ over: 'front', beforeQuestionId: null });
      expect(behind).toMatchObject({ over: 'behind' });
      expect(front.inset!.top).toBeCloseTo(4.7, 0);
      expect(behind.inset!.top).toBeCloseTo(-4.3, 0);
      expect((front.width / 100) * FREE_IMAGE_MM.width).toBeCloseTo(50.5, 0);
      // The paper may hold it, and najm-editor opens it.
      expect(freeTextFits(paper.freeBlocks!)).toBe(true);
      expect(checkDocument(toDocument(paper), schoolHost)).toEqual([]);
      const bytes = new Map(images(paper).map(({ src }) => [src, { bytes: new Uint8Array(Buffer.from(src.split(',')[1], 'base64')), type: 'png' as const, width: 40, height: 20 }]));
      const again = await importing(paperDocx(paper, { title: 'T', key: false, pictures: bytes }).bytes);
      expect(images(again.paper).map(({ over: layer, inset }) => [layer, Math.round(inset!.left), Math.round(inset!.top)])).toEqual(images(paper).map(({ over: layer, inset }) => [layer, Math.round(inset!.left), Math.round(inset!.top)]));
      expect(words(again.paper).slice(-6)).toEqual(words(paper));
    });

    it('is refused with no place, beside words, at the foot of the page, or above what is before it when it has its own room', () => {
      const block = { kind: 'image' as const, width: 30.25, ratio: 2, align: 'left' as const };
      const at = { left: 10, top: -5 };
      expect(freeTextFits([{ ...block, over: 'front', inset: at }])).toBe(true);
      expect(freeTextFits([{ ...block, over: 'front' }])).toBe(false);
      expect(freeTextFits([{ ...block, over: 'front', inset: at, wrap: true }])).toBe(false);
      expect(freeTextFits([{ ...block, over: 'front', inset: at, foot: true }])).toBe(false);
      expect(freeTextFits([{ ...block, width: 30, inset: at }])).toBe(false);
    });
  });

  it('begins a page at a second name row alone, where Word’s soft breaks fall elsewhere the words flow', async () => {
    const { body } = await readExamDocx(xml(paragraph('1) Écris', start) + paragraph('Encore', start)
      + paragraph('2) Trace', start) + '<w:tbl><w:tr><w:tc>' + paragraph('الاسم و النسب:', start)
      + '</w:tc><w:tc>' + paragraph('النقطة') + '</w:tc></w:tr></w:tbl>'));
    const first = body.items[0];
    expect(first.kind === 'text' && first.fragment.layout?.filter((row) => row.pageBreak).map((row) => row.index)).toEqual([3]);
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
