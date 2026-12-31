import { describe, expect, it } from 'bun:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { ExamPaper, FreeTextBlock, WritingLayout } from '@sms/contracts';
import { readDocxWriting } from '@/features/Exams/paper/config/docxWriting';
import { createQuestion, emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { paperDocx } from '@/features/Exams/paper/config/paperDocx';
import { formatWriting, replaceWriting } from '@/features/Exams/paper/config/writingFormat';
import { writingBody } from '@/features/Exams/paper/config/writingCopy';

/** The colour behind a paragraph, the lines over and under it, and the dots a tab fills in a box: read from Word, kept, written back. */
const GREY = { width: 0.5, color: 'a6a6a6', space: 4 };
const p = (words: string, props = '') => `<w:p><w:pPr>${props}</w:pPr><w:r><w:t xml:space="preserve">${words}</w:t></w:r></w:p>`;
const edge = (side: string, sz = 4, space = 4) => `<w:${side} w:val="single" w:sz="${sz}" w:space="${space}" w:color="A6A6A6"/>`;
const over = `<w:pBdr>${edge('top')}</w:pBdr>`;
const shade = (fill: string) => `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>`;
const read = (body: string) => readDocxWriting(zipSync({
  'word/document.xml': strToU8(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`),
})).items;
const boxes = (body: string) => read(body).flatMap((item): unknown[] => (item.kind === 'text' ? item.fragment.paragraphs.map((_, index) => {
  const { shading, lines } = item.fragment.layout?.find((entry) => entry.index === index) ?? {} as WritingLayout;
  return { ...(shading ? { shading } : {}), ...(lines ? { lines } : {}) };
}) : [item.kind]));
const textBlock = (paragraphs: string[], layout: FreeTextBlock['layout']): FreeTextBlock => ({ id: 'w', kind: 'text', partId: null, beforeQuestionId: null, paragraphs, layout });
const paperOf = (block: FreeTextBlock): ExamPaper => ({ ...emptyPaper({ header: { kind: 'continuous' } }), parts: [], freeBlocks: [block] });

describe('a paragraph’s colour and lines', () => {
  it('are read from a Word file, white and too dark a colour left out', () => {
    expect(boxes(p('Domaine', shade('DDE7F3')) + p('Exercice 2', over) + p('Blanc', shade('FFFFFF')) + p('Noir', shade('000000')) + p('Fin', `<w:pBdr>${edge('bottom', 12, 0)}</w:pBdr>`)))
      .toEqual([{ shading: 'dde7f3' }, { lines: { top: GREY } }, {}, {}, { lines: { bottom: { width: 1.5, color: 'a6a6a6' } } }]);
  });

  it('are drawn once over paragraphs alike that follow one another, again after another', () => {
    expect(boxes(p('Un', over) + p('Deux', over) + p('Autre') + p('Trois', over))).toEqual([{ lines: { top: GREY } }, {}, {}, { lines: { top: GREY } }]);
    const under = `<w:pBdr>${edge('bottom')}</w:pBdr>`;
    expect(boxes(p('Un', under) + p('Deux', under))).toEqual([{}, { lines: { bottom: GREY } }]);
  });

  it('keep an empty paragraph that is only a line, the last of the file too', () => {
    expect(boxes(p('Un') + p('', `<w:pBdr>${edge('bottom')}</w:pBdr>`))).toEqual([{}, { lines: { bottom: GREY } }]);
  });

  it('leave a frame and a band of two lines the tables they are', () => {
    expect(boxes(p('Un cadre', `<w:pBdr>${['top', 'left', 'bottom', 'right'].map((side) => edge(side)).join('')}</w:pBdr>`))).toEqual(['table']);
    expect(boxes(p('Nom et prénom', `<w:pBdr>${edge('top')}${edge('bottom')}</w:pBdr>`))).toEqual(['table']);
  });

  it('go to Word in the order it asks for, and come back', () => {
    const layout = [{ index: 0, align: 'center' as const, shading: 'dde7f3' }, { index: 1, before: 9, lines: { top: GREY } }, { index: 2, lines: { bottom: GREY } }];
    const { bytes } = paperDocx(paperOf(textBlock(['Domaine', 'Exercice 2', 'Fin'], layout)), { key: false, pictures: new Map(), title: 'Contrôle' });
    const xml = strFromU8(unzipSync(bytes)['word/document.xml']);
    expect(xml).toMatch(/<w:shd [^>]*w:fill="DDE7F3"\/>.*?<w:jc /u);
    expect(xml).toContain('<w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="A6A6A6"/></w:pBdr>');
    const text = readDocxWriting(bytes).items.filter((item) => item.kind === 'text').at(-1)!;
    const back = text.fragment.paragraphs.map((words, index) => { const { shading, lines } = text.fragment.layout?.find((item) => item.index === index) ?? {} as WritingLayout; return [words, shading, lines]; });
    expect(back.slice(-3)).toEqual([['Domaine', 'dde7f3', undefined], ['Exercice 2', undefined, { top: GREY }], ['Fin', undefined, { bottom: GREY }]]);
  });

  it('and the grey the copy puts behind a part’s heading is no colour of the writing', () => {
    const paper: ExamPaper = { ...emptyPaper({ header: { kind: 'local' } }), freeBlocks: [textBlock(['Lis bien.'], undefined)] };
    paper.parts = [{ ...paper.parts[0], title: 'Lecture', questions: [createQuestion('short_answer')] }];
    const { bytes } = paperDocx(paper, { key: false, pictures: new Map(), title: 'Contrôle' });
    expect(strFromU8(unzipSync(bytes)['word/document.xml'])).toMatch(/<w:shd [^>]*w:fill="F3F4F6"\/>/u);
    expect(readDocxWriting(bytes).items.flatMap((item) => (item.kind === 'text' ? item.fragment.layout ?? [] : [])).filter((item) => item.shading)).toEqual([]);
  });

  it('and compact lines are as high in Word as on the sheet, and compact again; a copy from before too', () => {
    const { bytes } = paperDocx(paperOf(textBlock(['Domaine'], [{ index: 0, spacing: 'compact' }])), { key: false, pictures: new Map(), title: 'Contrôle' });
    const files = unzipSync(bytes);
    const xml = strFromU8(files['word/document.xml']);
    const spacingOf = (body: string) => readDocxWriting(zipSync({ ...files, 'word/document.xml': strToU8(body) })).items.filter((item) => item.kind === 'text').at(-1)!.fragment.layout?.at(-1)?.spacing;
    expect(xml).toContain('w:line="250"');
    expect(spacingOf(xml)).toBe('compact');
    expect(spacingOf(xml.replaceAll('w:line="250"', 'w:line="288"'))).toBe('compact');
  });

  it('stay with their paragraph at Enter, go with its formatting, and are copied', () => {
    const block = textBlock(['Domaine'], [{ index: 0, align: 'center', shading: 'dde7f3', lines: { top: GREY } }]);
    expect(replaceWriting(block, { start: 7, end: 7 }, '\n').layout).toEqual([{ index: 0, align: 'center', shading: 'dde7f3', lines: { top: GREY } }, { index: 1, align: 'center' }]);
    expect(formatWriting(block, { start: 0, end: 7 }, { clear: true }).layout ?? []).toEqual([]);
    const html = writingBody(block);
    expect(html).toContain('background:#dde7f3');
    expect(html).toContain('border-top:0.5pt solid #a6a6a6');
  });
});

describe('the dots a tab fills in a box', () => {
  const cell = (...paragraphs: string[]) => `<w:tc><w:tcPr><w:tcW w:w="4500" w:type="dxa"/></w:tcPr>${paragraphs.join('')}</w:tc>`;
  const table = (...cells: string[]) => `<w:tbl><w:tblPr/><w:tblGrid>${cells.map(() => '<w:gridCol w:w="4500"/>').join('')}</w:tblGrid><w:tr>${cells.join('')}</w:tr></w:tbl>`;
  const tabbed = (stops: string, ...words: string[]) => `<w:p><w:pPr><w:tabs>${stops}</w:tabs></w:pPr>${words.map((word) => (word === '\t' ? '<w:r><w:tab/></w:r>' : `<w:r><w:t xml:space="preserve">${word}</w:t></w:r>`)).join('')}</w:p>`;
  const dotted = (at: number) => `<w:tab w:val="left" w:leader="dot" w:pos="${at}"/>`;
  const only = (body: string) => { const [item] = read(body); if (item?.kind !== 'table') throw new Error('no table'); return item; };

  it('stay as they are, one at the end of its line too', () => {
    const { rows, formats } = only(table(cell(tabbed(dotted(3000) + dotted(4200), 'Nom ', '\t', ' Classe ', '\t')), cell(p('NOTE'))));
    expect(rows).toEqual([['Nom \t Classe \t', 'NOTE']]);
    expect(formats?.[0].layout?.[0].tabs).toEqual([{ at: 150, kind: 'start', leader: 'dot' }, { at: 210, kind: 'start', leader: 'dot' }]);
  });

  it('and a tab nothing fills is a space, as before', () => {
    expect(only(table(cell(tabbed('<w:tab w:val="left" w:pos="3000"/>', 'Nom', '\t', 'Classe')), cell(p('NOTE')))).rows).toEqual([['Nom Classe', 'NOTE']]);
  });
});
