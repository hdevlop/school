import { describe, expect, it } from 'bun:test';
import { strFromU8, unzipSync } from 'fflate';
import type { ExamPaper, FreeBlock, FreeTextBlock } from '@sms/contracts';
import { readDocxWriting } from '@/features/Exams/paper/config/docxWriting';
import { emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { paperDocx } from '@/features/Exams/paper/config/paperDocx';
import { formatWriting } from '@/features/Exams/paper/config/writingFormat';
import { decorationOf, indentsOf, lineHeightOf } from '@/features/Exams/paper/config/writingLayout';

/** What najm-editor 0.3.0 writes that a paper now keeps: exact spacing and indents, tab stops, words struck or raised. */
const text = (layout: FreeTextBlock['layout'], runs: FreeTextBlock['runs'] = []): FreeTextBlock => ({
  id: 'w', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: ['Nom\tPrénom', 'H2O et 1er'], layout, runs,
});
const whole = { start: 0, end: 'Nom\tPrénom\nH2O et 1er'.length };
const documentXml = (bytes: Uint8Array) => strFromU8(unzipSync(bytes)['word/document.xml']);

describe('the paragraph buttons over an exact indent or spacing', () => {
  it('the indent button goes to the next whole step from an exact indent, as Word, and gives the exact one up', () => {
    const block = text([{ index: 0, indentStart: 50 }]);
    expect(formatWriting(block, { start: 0, end: 1 }, { indent: 1 }).layout).toEqual([{ index: 0, indent: 2 }]);
    expect(formatWriting(block, { start: 0, end: 1 }, { indent: -1 }).layout).toEqual([{ index: 0, indent: 1 }]);
    expect(formatWriting(text([{ index: 0, indentStart: 20 }]), { start: 0, end: 1 }, { indent: -1 }).layout).toBeUndefined();
  });

  it('a spacing chosen from the list gives the exact one up; Clear formatting takes every new field away', () => {
    const block = text([{ index: 0, lineSpacing: { pt: 20 }, indentEnd: 10, firstLine: -18, tabs: [{ at: 72, kind: 'start' }] }], [{ start: 0, end: 3, strike: true, script: 'super' }]);
    expect(formatWriting(block, { start: 0, end: 1 }, { paragraph: { spacing: 'airy' } }).layout).toEqual([{ index: 0, spacing: 'airy', indentEnd: 10, firstLine: -18, tabs: [{ at: 72, kind: 'start' }] }]);
    const cleared = formatWriting(block, whole, { clear: true });
    expect([cleared.layout, cleared.runs]).toEqual([undefined, undefined]);
  });

  it('draws them as the editor does: Word’s line, exact points, indents in points, struck words', () => {
    expect(lineHeightOf({ lineSpacing: { lines: 1 } })).toBe(1.15);
    expect(lineHeightOf({ lineSpacing: { pt: 20 } })).toBe('20pt');
    expect(indentsOf({ indent: 2 })).toEqual({ start: 72, end: 0, firstLine: 0 });
    expect(indentsOf({ indent: 2, indentStart: 35.5, firstLine: -18 })).toEqual({ start: 35.5, end: 0, firstLine: -18 });
    expect(decorationOf({ underline: true, strike: true })).toBe('underline line-through');
  });
});

describe('Word gets them as Word writes them', () => {
  const paper = (block: FreeTextBlock): ExamPaper => ({ ...emptyPaper({ header: { kind: 'continuous' } }), parts: [], freeBlocks: [block] });

  it('writes tab stops, exact indents, an exact line and struck, raised and lowered words', () => {
    const block = text(
      [{ index: 0, lineSpacing: { pt: 20 }, indentStart: 36, indentEnd: 18, firstLine: -18, tabs: [{ at: 72, kind: 'start', leader: 'dot' }, { at: 300, kind: 'decimal' }, { at: 400, kind: 'end' }] },
        { index: 1, lineSpacing: { lines: 2 }, firstLine: 18 }],
      [{ start: 0, end: 3, strike: true }, { start: 12, end: 13, script: 'sub' }, { start: 19, end: 21, script: 'super' }],
    );
    const { bytes, notes } = paperDocx(paper(block), { key: false, pictures: new Map(), title: 'Papier' });
    expect(notes).toEqual([]);
    const xml = documentXml(bytes);
    expect(xml).toContain('<w:tabs><w:tab w:val="left" w:leader="dot" w:pos="1440"/><w:tab w:val="decimal" w:pos="6000"/><w:tab w:val="right" w:pos="8000"/></w:tabs>');
    expect(xml).toContain('<w:ind w:left="720" w:right="360" w:hanging="360"/>');
    expect(xml).toContain('<w:ind w:firstLine="360"/>');
    expect(xml).toMatch(/<w:spacing [^>]*w:line="400" w:lineRule="exact"/u);
    expect(xml).toMatch(/<w:spacing [^>]*w:line="480" w:lineRule="auto"/u);
    expect(xml).toContain('<w:strike/>');
    expect(xml).toContain('<w:vertAlign w:val="subscript"/>');
    expect(xml).toContain('<w:vertAlign w:val="superscript"/>');
    const read = readDocxWriting(bytes).items.flatMap((item) => (item.kind === 'text' ? [item.fragment] : []));
    const said = read.find((fragment) => fragment.paragraphs.some((line) => line.startsWith('Nom')))!;
    const from = said.paragraphs.join('\n').indexOf('Nom');
    expect(said.runs?.some((run) => run.strike && run.start === from && run.end === from + 3)).toBe(true);
  });

  it('gives exact indents and a line in points back from its own copy', () => {
    const layout = [{ index: 0, lineSpacing: { pt: 18 }, indentStart: 25.1, indentEnd: 28.4, firstLine: 14.2 }, { index: 1, indent: 2, firstLine: -18 }, { index: 2, lineSpacing: { pt: 8 }, indentStart: 300, indentEnd: 150 }];
    const block: FreeTextBlock = { ...text(layout), paragraphs: ['Calcule :', 'Écris :', 'Trace :', 'Colorie.'] };
    const read = readDocxWriting(paperDocx(paper(block), { key: false, pictures: new Map(), title: 'Papier' }).bytes).items.flatMap((item) => (item.kind === 'text' ? [item.fragment] : []));
    const said = read.find((fragment) => fragment.paragraphs.includes('Calcule :'))!;
    const from = said.paragraphs.indexOf('Calcule :');
    const back = (said.layout ?? []).filter((item) => item.index >= from).map(({ index, lineSpacing, indent, indentStart, indentEnd, firstLine }) => JSON.parse(JSON.stringify({ index: index - from, lineSpacing, indent, indentStart, indentEnd, firstLine })));
    expect(back.slice(0, 3)).toEqual(layout);
  });

  it('gives a line spacing said exactly, and the paper’s steps, back from its own copy', () => {
    const layout = [{ index: 0, lineSpacing: { lines: 1.08 } }, { index: 1, spacing: 'compact' as const }, { index: 2, spacing: 'normal' as const }, { index: 3, spacing: 'airy' as const }];
    const block: FreeTextBlock = { ...text(layout), paragraphs: ['Calcule :', 'Écris :', 'Trace :', 'Colorie :', 'Entoure :'] };
    const read = readDocxWriting(paperDocx(paper(block), { key: false, pictures: new Map(), title: 'Papier' }).bytes).items.flatMap((item) => (item.kind === 'text' ? [item.fragment] : []));
    const said = read.find((fragment) => fragment.paragraphs.includes('Calcule :'))!;
    const from = said.paragraphs.indexOf('Calcule :');
    const spacings = (said.layout ?? []).filter((item) => item.index >= from).map(({ index, spacing, lineSpacing, after }) => [index - from, spacing ?? lineSpacing, after]);
    expect(spacings.filter(([, spacing]) => spacing)).toEqual([[0, { lines: 1.08 }, undefined], [1, 'compact', undefined], [2, 'normal', undefined], [3, 'airy', undefined]]);
  });

  it('leaves no room of Word’s own between paragraphs, nor a line of words under a table', () => {
    const table: FreeBlock = { id: 't', kind: 'table', partId: null, beforeQuestionId: null, rows: [['un']], align: ['left'], header: false };
    const written = documentXml(paperDocx({ ...paper(text([{ index: 0, title: true }])), freeBlocks: [table, { ...text(undefined), paragraphs: ['Titre', 'Suite'], layout: [{ index: 0, title: true }] }] }, { key: false, pictures: new Map(), title: 'Papier' }).bytes);
    const after = written.slice(written.lastIndexOf('</w:tbl>'));
    const [gap, title, words] = [...after.matchAll(/<w:p>.*?<\/w:p>/gu)].map(([found]) => found);
    expect(gap).toContain('w:after="0" w:line="85" w:lineRule="exact"');
    // A heading keeps the room of its style.
    expect(title).not.toContain('w:after=');
    expect(words).toContain('w:after="0"');
  });

  it('a list keeps its own hanging number, never the paragraph’s first line', () => {
    const block = text([{ index: 0, list: 'bullet', indent: 1, firstLine: 30 }]);
    const xml = documentXml(paperDocx(paper(block), { key: false, pictures: new Map(), title: 'Papier' }).bytes);
    expect(xml).not.toContain('w:firstLine=');
  });
});
