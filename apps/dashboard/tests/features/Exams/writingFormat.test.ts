import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type { FreeTextBlock } from '@sms/contracts';
import { WritingText } from '@/features/Exams/paper/components/WritingText';
import { clearedPaper, createQuestion, emptyPaper, insertPaperQuestion } from '@/features/Exams/paper/config/examPaperModel';
import { freeValue, withWritingBlock, writeFreeText } from '@/features/Exams/paper/config/paperFreeText';
import { changeStyle, fitWritingFragment, formatWriting, replaceWriting, writingState } from '@/features/Exams/paper/config/writingFormat';

const plain: FreeTextBlock = {
  id: 'intro', kind: 'text', partId: null, beforeQuestionId: null,
  paragraphs: ['Titre', 'Je pose et je calcule', 'أرتّب الأعداد'],
};
const title = { start: 0, end: 5 };
const bold = formatWriting(plain, title, { toggle: 'bold' });
const all = { start: 0, end: freeValue(plain).length };

describe('formatting a free text block', () => {
  test('replaces styled text with a fragment, keeping both edges and shifting later paragraphs', () => {
    const before: FreeTextBlock = {
      ...plain, paragraphs: ['ABC', 'DEF', 'Fin'],
      runs: [{ start: 0, end: 7, bold: true }, { start: 8, end: 11, italic: true }],
      layout: [{ index: 0, align: 'center' }, { index: 1, direction: 'rtl' }, { index: 2, title: true }],
    };
    const after = replaceWriting(before, { start: 1, end: 6 }, {
      paragraphs: ['X', 'A\nB', 'Y'],
      runs: [{ start: 2, end: 5, underline: true }],
      layout: [{ index: 0, title: true }, { index: 1, list: 'bullet' }, { index: 2, title: true }],
    });
    expect(after.paragraphs).toEqual(['AX', 'A\nB', 'YF', 'Fin']);
    expect(after.layout).toEqual([
      { index: 0, align: 'center' }, { index: 1, list: 'bullet' }, { index: 2, direction: 'rtl' }, { index: 3, title: true },
    ]);
    expect(after.runs).toEqual([
      { start: 0, end: 1, bold: true }, { start: 3, end: 6, underline: true },
      { start: 8, end: 9, bold: true }, { start: 10, end: 13, italic: true },
    ]);
    expect(before.paragraphs).toEqual(['ABC', 'DEF', 'Fin']);
  });

  test('keeps the first and last automatic markers when pasting into the middle of a sentence', () => {
    const at = { start: 2, end: 3 };
    const fragment = fitWritingFragment(freeValue(plain), at, {
      paragraphs: ['A', 'B'], layout: [{ index: 0, list: 'number' }, { index: 1, list: 'number' }],
      runs: [{ start: 0, end: 1, italic: true }],
    });
    const after = replaceWriting(plain, at, fragment);
    expect(after.paragraphs.slice(0, 4)).toEqual(['Ti', 'A', 'B', 're']);
    expect(after.layout).toEqual([{ index: 1, list: 'number' }, { index: 2, list: 'number' }]);
    expect(after.runs).toEqual([{ start: 3, end: 4, italic: true }]);
  });

  test('uses source styles for whole paragraphs and destination styles for plain paste', () => {
    const heading = formatWriting(bold, title, { paragraph: { title: true } });
    const pasted = replaceWriting(heading, title, { paragraphs: ['Bonjour'] });
    expect(pasted.layout).toBeUndefined();
    expect(pasted.runs).toBeUndefined();
    expect(replaceWriting(heading, title, 'Bonjour').runs).toEqual([{ start: 0, end: 7, bold: true }]);
  });

  test('toggles ranges across paragraphs and preserves overlapping sizes and emphasis', () => {
    const italic = formatWriting(bold, { start: 3, end: 13 }, { toggle: 'italic' });
    const sized = formatWriting(italic, { start: 2, end: 7 }, { size: 1 });
    expect(writingState(sized, { start: 3, end: 5 }).style).toEqual({ bold: true, italic: true, size: 'large' });
    expect(writingState(sized, title).style).toEqual({ bold: true });
    expect(writingState(sized, { start: 7, end: 13 }).style).toEqual({ italic: true });
    expect(formatWriting(bold, title, { toggle: 'bold' })).toEqual(plain);
    expect(freeValue(sized)).toBe(freeValue(plain));
    expect(plain.runs).toBeUndefined();
  });

  test('keeps Arabic combining marks together and leaves adjacent words untouched', () => {
    const index = freeValue(plain).indexOf('ّ');
    const marked = formatWriting(plain, { start: index, end: index + 1 }, { toggle: 'underline' });
    expect(marked.runs).toEqual([{ start: index - 1, end: index + 1, underline: true }]);
  });

  test('changes only the paragraphs touched, including a selection ending at the next start', () => {
    const first = formatWriting(bold, { start: 0, end: 6 }, { paragraph: { title: true, align: 'center' } });
    const last = formatWriting(first, { start: all.end, end: all.end }, { paragraph: { direction: 'rtl', align: 'right', spacing: 'airy' } });
    expect(last.layout).toEqual([
      { index: 0, title: true, align: 'center' },
      { index: 2, direction: 'rtl', align: 'right', spacing: 'airy' },
    ]);
    const reset = formatWriting(last, all, { paragraph: { align: undefined, direction: undefined } });
    expect(reset.layout).toEqual([{ index: 0, title: true }, { index: 2, spacing: 'airy' }]);
    expect(last.runs).toEqual(bold.runs);
  });

  test('moves marks with text, continues a list on Enter, and respects soft breaks', () => {
    const list = formatWriting(bold, all, { paragraph: { list: 'number' } });
    const typed = replaceWriting(list, { start: 3, end: 3 }, 'x');
    expect(typed.runs).toEqual([{ start: 0, end: 6, bold: true }]);
    const next = replaceWriting(typed, { start: 6, end: 6 }, '\n');
    expect(next.layout?.map((p) => p.index)).toEqual([0, 1, 2, 3]);
    const soft = replaceWriting(next, { start: 7, end: 7 }, '\u2028');
    expect(soft.layout).toEqual(next.layout);
    expect(soft.paragraphs[1]).toBe('\n');
    expect(replaceWriting(next, { start: 6, end: 7 }, '')).toEqual(typed);
    expect(changeStyle({ size: 'xxlarge' }, { size: 1 })).toEqual({ size: 'xxlarge' });
  });

  test('a question at the caret splits and remaps formatting, keeping the original reversible', () => {
    const full = formatWriting(formatWriting(bold, all, { toggle: 'underline' }), all, { paragraph: { direction: 'ltr' } });
    const paper = withWritingBlock(clearedPaper(emptyPaper()), full)!;
    const split = insertPaperQuestion(paper, null, createQuestion('writing'), undefined, { ...full, start: 3, end: 3 });
    const [before, after] = split.freeBlocks!.filter((block) => block.kind === 'text');
    expect(before.runs).toEqual([{ start: 0, end: 3, bold: true, underline: true }]);
    expect(after.runs?.[0]).toEqual({ start: 0, end: 2, bold: true, underline: true });
    expect(after.layout?.[0]).toEqual({ index: 0, direction: 'ltr' });
    expect(freeValue(before) + freeValue(after)).toBe(freeValue(full));
    const updated = writeFreeText(paper, full, full.id, '00' + freeValue(full));
    // Typing before the first letter inherits that letter's emphasis.
    expect(updated?.freeBlocks?.find((block) => block.kind === 'text')?.runs?.[0]).toEqual({ start: 0, end: 7, bold: true, underline: true });
    expect(replaceWriting(full, { start: 0, end: 0 }, '00', {}).runs?.[0].start).toBe(2);
    expect(paper.freeBlocks?.[0]).toEqual(full);
  });

  test('renders typed styles and continuing list numbers without importing markup', () => {
    const doc = formatWriting({ ...bold, paragraphs: ['Titre', '<em>Deux</em>', 'Trois'] }, { start: 0, end: 24 }, { paragraph: { list: 'number' } });
    const html = renderToStaticMarkup(createElement(WritingText, { block: doc }));
    expect(html).toContain('font-weight:700');
    expect(html).toContain('&lt;em&gt;Deux&lt;/em&gt;');
    expect(html).toContain('data-marker="3."');
    const rest = renderToStaticMarkup(createElement(WritingText, { block: doc, range: { from: 8, to: null } }));
    expect(rest).not.toContain('data-marker="2."');
    expect(rest).toContain('data-marker="3."');
    expect(rest).not.toContain('Titre');
  });
});
