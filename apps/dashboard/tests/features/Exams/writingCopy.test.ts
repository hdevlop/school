import { describe, expect, it } from 'bun:test';
import type { FreeTableBlock, FreeTextBlock } from '@sms/contracts';
import { copiedWriting, readCopiedWriting, tableCopy, writingHtml } from '@/features/Exams/paper/config/writingCopy';
import { pastedColor, pastedHighlight } from '@/features/Exams/paper/config/writingColors';
import { displayWriting } from '@/features/Exams/paper/config/paperFreeText';
import { freeValue, type WritingFragment } from '@/features/Exams/paper/config/writingFormat';

const block: FreeTextBlock = {
  id: 'w', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: ['Lis « a & b »', 'ligne\nsuite', 'fin'],
  runs: [{ start: 0, end: 3, bold: true, color: 'c00000', pt: 18 }, { start: 4, end: 11, font: 'arial', highlight: 'yellow', size: 'large', italic: true, underline: true }],
  layout: [{ index: 0, points: 2, align: 'center', title: true }, { index: 1, list: 'number', indent: 1, pageBreak: true }, { index: 2, direction: 'rtl', spacing: 'airy', before: 6, after: 3.5 }],
};
/** The little of a document the reader asks for. */
const page = (html: string) => {
  const source = /data-exam-writing="([^"]*)"/u.exec(html)?.[1].replace(/&quot;/gu, '"').replace(/&lt;/gu, '<').replace(/&gt;/gu, '>').replace(/&amp;/gu, '&');
  return { querySelector: () => (source === undefined ? null : { getAttribute: () => source }) } as unknown as ParentNode;
};
const whole = { start: 0, end: freeValue(block).length };

describe('words copied from a paper', () => {
  it('come back with every formatting, but not their points or page break', () => {
    const copied = copiedWriting(block, whole);
    expect(copied.runs).toEqual(block.runs!);
    expect(copied.layout).toEqual([{ index: 0, align: 'center', title: true }, { index: 1, list: 'number', indent: 1 }, { index: 2, direction: 'rtl', spacing: 'airy', before: 6, after: 3.5 }]);
    expect(readCopiedWriting(page(writingHtml(copied)), displayWriting(freeValue(block)))).toEqual(copied);
    // Windows ends its lines its own way.
    expect(readCopiedWriting(page(writingHtml(copied)), freeValue(block).replace(/[\n\u2028]/gu, '\r\n'))).toEqual(copied);
    expect(copiedWriting(block, { start: 2, end: 6 })).toEqual({ paragraphs: ['s «'.padEnd(4)], runs: [{ start: 0, end: 1, bold: true, color: 'c00000', pt: 18 }, { start: 2, end: 4, font: 'arial', highlight: 'yellow', size: 'large', italic: true, underline: true }], layout: [{ index: 0, align: 'center', title: true }] });
  });

  it('say their look to any other editor', () => {
    const html = writingHtml(copiedWriting(block, whole));
    expect(html).toContain('font-weight:bold;font-size:18pt;color:#c00000');
    expect(html).toContain('background:#ffff00');
    expect(html).toContain('a &amp; b');
    expect(html).toContain('<ol><li dir="auto"');
    expect(html).toContain('ligne<br>suite');
  });

  it('are taken from no page that says other words than it shows, or formatting a paper has not', () => {
    const read = (fragment: unknown, plain: string) => readCopiedWriting(page(writingHtml(fragment as WritingFragment)), plain);
    expect(read({ paragraphs: ['autre chose'] }, 'bonjour')).toBeNull();
    const said = (runs: unknown[], layout: unknown[] = []) => readCopiedWriting({ querySelector: () => ({ getAttribute: () => JSON.stringify({ paragraphs: ['bonjour'], runs, layout }) }) } as unknown as ParentNode, 'bonjour');
    expect(said([{ start: 0, end: 3, color: 'url(x)', pt: 900, font: 'evil', bold: 'yes', italic: true }])).toEqual({ paragraphs: ['bonjour'], runs: [{ start: 0, end: 3, italic: true }] });
    expect(said([], [{ index: 0, points: 20, pageBreak: true, align: 'center' }])).toEqual({ paragraphs: ['bonjour'], layout: [{ index: 0, align: 'center' }] });
    expect(said([{ start: 0, end: 99, bold: true }])).toBeNull();
    expect(said([{ start: 'a', end: 2, bold: true }])).toBeNull();
    expect(said([], [{ index: 4, align: 'center' }])).toBeNull();
  });
});

describe('a table copied for another program', () => {
  const table: FreeTableBlock = {
    id: 't', kind: 'table', partId: null, beforeQuestionId: null, rows: [['Mot', 'Sens', ''], ['chat', '', 'x']], align: ['left', 'center', 'center'], header: true,
    merges: [{ row: 0, column: 1, rows: 1, columns: 2 }],
    pictures: [{ row: 0, column: 1, src: 'data:image/png;base64,UNDER', width: 25.4, ratio: 2, below: true, align: 'right' }, { row: 1, column: 0, src: 'data:image/png;base64,OVER', width: 10, ratio: 1 }, { row: 1, column: 1, src: 'data:image/png;base64,ALONE', width: 10, ratio: 1 }],
  };

  it('has its cells’ pictures, over or under their words and as large as they print', () => {
    const { plain, html } = tableCopy(table);
    expect(plain).toBe('Mot\tSens\t\nchat\t\tx');
    const cells = [...html.matchAll(/<t[hd][ >].*?<\/t[hd]>/gu)].map(([cell]) => cell);
    expect(cells).toHaveLength(5);
    expect(cells[1]).toMatch(/^<th rowspan="1" colspan="2".*Sens.*text-align:right.*UNDER" alt="" width="96" height="48" style="width:25\.4mm;height:12\.7mm">/u);
    expect(cells[2]).toMatch(/text-align:left.*OVER".*chat/u);
    // No empty line beside a picture alone.
    expect(cells[3]).toMatch(/ALONE"[^>]*><\/p><\/td>$/u);
  });
});

describe('the colours of words pasted from elsewhere', () => {
  it('keeps those that can be read on the paper’s white', () => {
    expect(['rgb(192, 0, 0)', 'red', 'windowtext', 'rgb(13, 13, 13)', 'white', 'rgb(250, 250, 250)', 'color-mix(x)'].map(pastedColor)).toEqual(['c00000', 'ff0000', null, null, undefined, undefined, undefined]);
    expect(['yellow', 'rgb(255, 255, 0)', 'lime', 'transparent', 'white', 'rgb(217, 234, 247)'].map(pastedHighlight)).toEqual(['yellow', 'yellow', 'green', null, null, undefined]);
  });
});

describe('copied to another program, the formatting najm-editor writes goes too', () => {
  it('struck and raised words, exact indents and an exact line', () => {
    const exact: WritingFragment = {
      paragraphs: ['Nom H2O', 'suite'],
      runs: [{ start: 0, end: 3, strike: true, underline: true }, { start: 5, end: 6, script: 'sub' }],
      layout: [{ index: 0, indentStart: 36, indentEnd: 18, firstLine: -18, lineSpacing: { pt: 20 } }, { index: 1, indent: 1, lineSpacing: { lines: 2 } }],
    };
    const html = writingHtml(exact);
    expect(html).toContain('text-decoration:underline line-through');
    expect(html).toContain('vertical-align:sub');
    expect(html).toContain('margin-inline-start:36pt;margin-inline-end:18pt;text-indent:-18pt');
    expect(html).toContain('line-height:20pt');
    expect(html).toContain('margin-inline-start:36pt');
    expect(html).toContain('line-height:2.3');
  });
});
