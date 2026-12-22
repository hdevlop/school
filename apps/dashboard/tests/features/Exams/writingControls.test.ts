import { describe, expect, it } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { strFromU8, unzipSync } from 'fflate';
import type { ExamPaper, FreeTextBlock } from '@sms/contracts';
import { WritingText } from '@/features/Exams/paper/components/WritingText';
import { readDocxWriting } from '@/features/Exams/paper/config/docxWriting';
import { emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { freeValue } from '@/features/Exams/paper/config/paperFreeText';
import { paperDocx } from '@/features/Exams/paper/config/paperDocx';
import { changeStyle, formatWriting, replaceWriting, WRITING_PRESETS, writingPreset, writingState } from '@/features/Exams/paper/config/writingFormat';
import { WRITING_FONTS, writingFontOf } from '@/features/Exams/paper/config/writingFonts';
import { writingColorOf } from '@/features/Exams/paper/config/writingColors';

/**
 * Step 7, familiar writing controls: an exact size in points, a font, a
 * colour and a highlight on words; indent and room before and after on
 * paragraphs; the format painter and Clear formatting. Each is drawn the same
 * on screen and in print, and reaches Word and comes back from it.
 */

const block = (paragraphs: string[], extra: Partial<FreeTextBlock> = {}): FreeTextBlock => ({
  id: 'w', kind: 'text', partId: null, beforeQuestionId: null, paragraphs, ...extra,
});
// « Contrôle de français » then an Arabic instruction.
const text = block(['Contrôle de français', 'أكمل الجمل التالية']);
const words = { start: 0, end: 8 }; // « Contrôle »
const paper = (writing: FreeTextBlock): ExamPaper => ({ ...emptyPaper({ header: { kind: 'continuous' } }), parts: [], freeBlocks: [writing] });
const documentXml = (bytes: Uint8Array) => strFromU8(unzipSync(bytes)['word/document.xml']);

describe('formatting words', () => {
  it('sets an exact size in points over the paper\'s sizes, and steps it through Word\'s', () => {
    const sized = formatWriting(formatWriting(text, words, { size: 1 }), words, { pt: 14 });
    expect(sized.runs).toEqual([{ start: 0, end: 8, pt: 14 }]);
    expect(writingState(sized, words).style).toEqual({ pt: 14 });
    expect(formatWriting(sized, words, { size: 1 }).runs).toEqual([{ start: 0, end: 8, pt: 16 }]);
    expect(changeStyle({ pt: 10.5 }, { size: -1 })).toEqual({ pt: 10 });
    expect(changeStyle({ pt: 8 }, { size: -1 })).toEqual({ pt: 8 });
    expect(changeStyle({}, { pt: 200 })).toEqual({ pt: 72 });
    expect(changeStyle({}, { pt: 11.3 })).toEqual({ pt: 11.5 });
  });

  it('steps each exact size of a mixed selection one of Word\'s steps', () => {
    const mixed = block(['ab'], { runs: [{ start: 0, end: 1, pt: 12 }, { start: 1, end: 2, pt: 20 }] });
    expect(formatWriting(mixed, { start: 0, end: 2 }, { size: 1 }).runs).toEqual([{ start: 0, end: 1, pt: 14 }, { start: 1, end: 2, pt: 22 }]);
  });

  it('gives a font, a colour and a highlight, keeping the words\' other formatting, and takes each away', () => {
    let next = formatWriting(text, words, { toggle: 'bold' });
    next = formatWriting(next, words, { font: 'comic' });
    next = formatWriting(next, words, { color: 'c00000' });
    next = formatWriting(next, words, { highlight: 'yellow' });
    expect(next.runs).toEqual([{ start: 0, end: 8, bold: true, font: 'comic', color: 'c00000', highlight: 'yellow' }]);
    next = formatWriting(next, words, { color: null });
    next = formatWriting(next, words, { font: null });
    expect(next.runs).toEqual([{ start: 0, end: 8, bold: true, highlight: 'yellow' }]);
  });

  it('copies formatting with the painter: the words take exactly it, their own going', () => {
    const source = formatWriting(formatWriting(text, words, { toggle: 'italic' }), words, { color: '0070c0' });
    const copied = writingState(source, words).style;
    const other = { start: 21, end: 25 }; // « أكمل »
    const painted = formatWriting(formatWriting(source, other, { toggle: 'bold' }), other, { apply: copied });
    expect(painted.runs).toEqual([{ start: 0, end: 8, italic: true, color: '0070c0' }, { start: 21, end: 25, italic: true, color: '0070c0' }]);
  });

  it('clears formatting: the words\' and their paragraphs\' look, never a list, points, a direction or a page break', () => {
    const styled = block(['Exercice 1', 'Suite'], {
      runs: [{ start: 0, end: 10, bold: true, pt: 16, color: 'ff0000' }],
      layout: [{ index: 0, title: true, align: 'center', indent: 2, before: 12, after: 6, list: 'number', points: 2, direction: 'ltr', pageBreak: true }],
    });
    const cleared = formatWriting(styled, { start: 0, end: 10 }, { clear: true });
    expect(cleared.runs).toBeUndefined();
    expect(cleared.layout).toEqual([{ index: 0, list: 'number', points: 2, direction: 'ltr', pageBreak: true }]);
    // At the caret, the paragraph's look goes and the next words typed are plain.
    const atCaret = formatWriting(styled, { start: 3, end: 3 }, { clear: true });
    expect(atCaret.runs).toEqual(styled.runs);
    expect(changeStyle({ bold: true, pt: 16 }, { clear: true })).toEqual({});
  });
});

describe('formatting paragraphs', () => {
  it('indents step by step, up to six, and back to none', () => {
    const all = { start: 0, end: freeValue(text).length };
    let next = formatWriting(text, all, { indent: 1 });
    next = formatWriting(next, all, { indent: 1 });
    expect(next.layout).toEqual([{ index: 0, indent: 2 }, { index: 1, indent: 2 }]);
    next = formatWriting(next, { start: 0, end: 0 }, { indent: -1 });
    next = formatWriting(next, { start: 0, end: 0 }, { indent: -1 });
    expect(next.layout).toEqual([{ index: 1, indent: 2 }]);
    let deep = text;
    for (let step = 0; step < 9; step++) deep = formatWriting(deep, { start: 0, end: 0 }, { indent: 1 });
    expect(deep.layout).toEqual([{ index: 0, indent: 6 }]);
  });

  it('keeps a paragraph\'s room before and after for the one Enter makes', () => {
    const roomy = formatWriting(text, { start: 0, end: 0 }, { paragraph: { before: 12, after: 6 } });
    const split = replaceWriting(roomy, { start: 8, end: 8 }, '\n');
    expect(split.layout).toEqual([{ index: 0, before: 12, after: 6 }, { index: 1, before: 12, after: 6 }]);
  });
});

describe('on the paper', () => {
  it('draws sizes, fonts, colours, highlights, indents and room as styles, the same for the screen and the print', () => {
    const styled = block(['Contrôle', 'Suite'], {
      runs: [{ start: 0, end: 8, pt: 14, font: 'arial', color: 'c00000', highlight: 'yellow' }],
      layout: [{ index: 1, indent: 2, before: 12, after: 6 }],
    });
    const html = renderToStaticMarkup(createElement(WritingText, { block: styled }));
    expect(html).toContain('font-size:14pt');
    expect(html).toContain(`font-family:${WRITING_FONTS.arial.stack.replaceAll('"', '&quot;')}`);
    expect(html).toContain('color:#c00000');
    expect(html).toContain('background-color:#ffff00');
    // Two steps: 72 points, 25.4 mm, as Word's 1.27 cm steps.
    expect(html).toContain('margin-inline-start:72pt');
    expect(html).toContain('margin-block-start:12pt');
    expect(html).toContain('margin-block-end:6pt');
  });

  it('keeps a paragraph\'s room before on its first page and after on its last', () => {
    const roomy = block(['Une longue consigne'], { layout: [{ index: 0, before: 12, after: 6 }] });
    const first = renderToStaticMarkup(createElement(WritingText, { block: roomy, range: { from: 0, to: 5 } }));
    const last = renderToStaticMarkup(createElement(WritingText, { block: roomy, range: { from: 5, to: null } }));
    expect(first).toContain('margin-block-start:12pt');
    expect(first).not.toContain('margin-block-end');
    expect(last).not.toContain('margin-block-start');
    expect(last).toContain('margin-block-end:6pt');
  });
});

describe('in Word', () => {
  const styled = block(['Contrôle de français', 'Suite'], {
    runs: [{ start: 0, end: 8, pt: 14, font: 'comic', color: 'c00000', highlight: 'yellow', bold: true }],
    layout: [{ index: 1, indent: 1, before: 12, after: 6 }],
  });

  it('writes each formatting as Word\'s own', () => {
    const xml = documentXml(paperDocx(paper(styled), { key: false, pictures: new Map(), title: 'Contrôle' }).bytes);
    expect(xml).toContain('<w:rFonts w:ascii="Comic Sans MS" w:hAnsi="Comic Sans MS" w:eastAsia="Comic Sans MS" w:cs="Comic Sans MS"/>');
    expect(xml).toContain('<w:color w:val="C00000"/>');
    expect(xml).toContain('<w:sz w:val="28"/>');
    expect(xml).toContain('<w:highlight w:val="yellow"/>');
    expect(xml).toContain('w:before="240" w:after="120"');
    expect(xml).toContain('<w:ind w:left="720"/>');
  });

  it('comes back from Word with its font, colour and highlight, its font not said to be replaced', () => {
    const read = readDocxWriting(paperDocx(paper(styled), { key: false, pictures: new Map(), title: 'Contrôle' }).bytes);
    const fragment = read.items.flatMap((item) => (item.kind === 'text' ? [item.fragment] : [])).find((item) => item.paragraphs.includes('Contrôle de français'))!;
    expect(fragment.runs?.[0]).toMatchObject({ start: 0, end: 8, bold: true, font: 'comic', color: 'c00000', highlight: 'yellow' });
    expect(read.notes.filter((note) => note.kind === 'fonts' && note.near === 'Comic Sans MS')).toEqual([]);
  });

  const there = (written: FreeTextBlock, language: 'fr' | 'ar' = 'fr', textSize?: 'large') => {
    const source = paper(written);
    const { bytes } = paperDocx({ ...source, language, header: { ...source.header, ...(textSize ? { textSize } : {}) } }, { key: false, pictures: new Map(), title: 'x' });
    const item = readDocxWriting(bytes).items.find((entry) => entry.kind === 'text' && entry.fragment.paragraphs.includes(written.paragraphs[0]));
    return { xml: documentXml(bytes), fragment: item?.kind === 'text' ? item.fragment : undefined };
  };

  it('comes back from Word as it was: every formatting, on words and on a heading, in French and Arabic', () => {
    for (const [language, words] of [['fr', ['Consigne à suivre', 'Titre important', 'Texte ordinaire de la copie']], ['ar', ['التعليمات المطلوبة', 'عنوان مهم جدا', 'نص عادي من الورقة']]] as const) {
      const [first, second] = words;
      const heading = first.length + 1;
      const look = { pt: 16, font: 'comic', color: 'c00000', highlight: 'yellow' } as const;
      const written = block([...words], {
        runs: [{ start: 0, end: first.length, ...look }, { start: heading, end: heading + second.length, italic: true, ...look }],
        layout: [{ index: 0, indent: 2, before: 12, after: 6 }, { index: 1, title: true, indent: 1, before: 18 }],
      });
      for (const size of [undefined, 'large'] as const) {
        const { xml, fragment } = there(written, language, size);
        // 16 pt is 16 pt for Arabic words too.
        expect(xml).toContain('<w:sz w:val="32"/><w:szCs w:val="32"/>');
        expect(xml).not.toContain('<w:szCs w:val="35"/>');
        expect(fragment?.runs).toEqual(written.runs);
        expect(fragment?.layout?.map(({ direction: _direction, ...item }) => item).filter((item) => Object.keys(item).length > 1)).toEqual(written.layout);
      }
    }
  });

  it('keeps an exact size that is the usual one in Word, and sizes that follow the paper\'s', () => {
    const words = 'كلمات أخرى هنا';
    const written = block([words], { runs: [{ start: 0, end: 5, pt: 13 }, { start: 5, end: 10, size: 'large' }, { start: 10, end: 14, size: 'small' }] });
    expect(there(written, 'ar').fragment?.runs).toEqual(written.runs);
    const french = block(['Trois mots ici'], { runs: [{ start: 0, end: 5, pt: 11.5 }, { start: 5, end: 10, size: 'xlarge' }, { start: 10, end: 14, size: 'xxlarge' }] });
    expect(there(french).fragment?.runs).toEqual(french.runs);
  });

  it('keeps a list\'s indent, its number standing with it', () => {
    const written = block(['Premier', 'Second', 'Point'], { layout: [{ index: 0, list: 'number' }, { index: 1, list: 'number', indent: 2 }, { index: 2, list: 'bullet', indent: 1 }] });
    const { xml, fragment } = there(written);
    expect(xml).toContain('w:hanging=');
    expect(fragment?.layout).toEqual(written.layout);
  });

  it('takes Word\'s names to the paper\'s fonts, the paper\'s own two to none', () => {
    expect(writingFontOf('Calibri')).toBe('calibri');
    expect(writingFontOf(' traditional arabic ')).toBe('traditionalArabic');
    expect(writingFontOf('Times New Roman')).toBeUndefined();
    expect(writingFontOf('Simplified Arabic')).toBeUndefined();
    expect(writingColorOf('auto')).toBeUndefined();
    expect(writingColorOf('000000')).toBeUndefined();
    expect(writingColorOf('FF0000')).toBe('ff0000');
  });
});

/** Step 0: the ribbon's paragraph styles are room and the title's own drawing, nothing a file would have to name. */
describe('paragraph styles', () => {
  it('reads the style a paragraph has, only when it is exactly one', () => {
    expect(writingPreset({})).toBe('normal');
    expect(writingPreset({ title: true, align: 'center' })).toBe('title');
    expect(writingPreset({ before: 12, after: 6, indent: 1 })).toBe('subtitle');
    expect(writingPreset({ after: 6 })).toBe('instruction');
    expect(writingPreset({ before: 3 })).toBeNull();
    expect(writingPreset({ title: true, after: 6 })).toBeNull();
  });

  it('gives each style to its paragraph alone, over the one before', () => {
    let current = block(['Titre', 'أكمل'], { layout: [{ index: 0, align: 'center' }, { index: 1, after: 3 }] });
    for (const name of ['title', 'subtitle', 'instruction', 'normal'] as const) {
      current = formatWriting(current, { start: 0, end: 2 }, { paragraph: WRITING_PRESETS[name] });
      expect(writingPreset(writingState(current, { start: 0, end: 2 }).paragraph)).toBe(name);
      expect(current.layout?.find((item) => item.index === 0)?.align).toBe('center');
      expect(current.layout?.find((item) => item.index === 1)).toEqual({ index: 1, after: 3 });
    }
    expect(current.layout?.[0]).toEqual({ index: 0, align: 'center' });
  });
});
