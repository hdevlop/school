import { describe, expect, it } from 'bun:test';
import type { ExamPaper, FreeTextBlock } from '@sms/contracts';
import { clearedPaper, emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { editLines } from '@/features/Exams/paper/config/freeLines';
import { paperOutline } from '@/features/Exams/paper/config/paperOutline';
import { BLOCK, paginate, type MeasuredBlock } from '@/features/Exams/paper/config/paperPages';
import { breakPage, freeValue, replaceWriting } from '@/features/Exams/paper/config/writingFormat';

/** Free writing of `lines` lines 20 px high, from `top`, each line a row; `breaks`: the lines that begin a page. */
const writing = (id: string, top: number, lines: number, breaks: number[] = []): MeasuredBlock => ({
  key: BLOCK.free(id), top, bottom: top + lines * 20,
  rows: Array.from({ length: lines }, (_, index) => ({ top: top + index * 20, bottom: top + (index + 1) * 20, breakBefore: breaks.includes(index) || undefined })),
  breakBefore: breaks.includes(0) || undefined,
});

describe('page breaks inside free writing', () => {
  it('ends the page before the paragraph that begins one, the rest of the text on the next', () => {
    const pages = paginate([{ key: BLOCK.header, top: 0, bottom: 100 }, writing('w', 100, 10, [4])], 1000);
    expect(pages).toEqual([[BLOCK.header, 'free:w@0-4'], ['free:w@4-']]);
  });

  it('cuts at each break, and at the page’s end between them', () => {
    const pages = paginate([writing('w', 0, 60, [10, 20])], 500);
    expect(pages).toEqual([['free:w@0-10'], ['free:w@10-20'], ['free:w@20-44'], ['free:w@44-']]);
  });

  it('begins a page at a text whose first paragraph has a break, never leaving one empty', () => {
    const pages = paginate([{ key: BLOCK.header, top: 0, bottom: 100 }, writing('w', 100, 3, [0])], 1000);
    expect(pages).toEqual([[BLOCK.header], [BLOCK.free('w')]]);
    // Already at the top of a page: nothing changes.
    expect(paginate([writing('w', 0, 3, [0])], 1000)).toEqual([[BLOCK.free('w')]]);
  });
});

describe('an answer area kept with its instruction', () => {
  // An instruction's last line at 880-900, then six answer lines of 30 px: 900 to 1080.
  const instruction = (keep: number): MeasuredBlock => ({ ...writing('i', 0, 45), keep });
  const area = (whole: boolean): MeasuredBlock => ({
    key: BLOCK.lines('a'), top: 900, bottom: 1080, whole,
    rows: Array.from({ length: 6 }, (_, index) => ({ top: 900 + index * 30, bottom: 930 + index * 30 })),
  });

  it('lets the area continue on the next page after its first line, as before', () => {
    expect(paginate([instruction(930), area(false)], 1000)).toEqual([[BLOCK.free('i'), 'ans:a@0-3'], ['ans:a@3-']]);
  });

  it('moves the instruction’s last line and the whole area to the next page together', () => {
    expect(paginate([instruction(1080), area(true)], 1000)).toEqual([['free:i@0-44'], ['free:i@44-', BLOCK.lines('a')]]);
  });
});

describe('Ctrl+Enter in free writing', () => {
  const text = (paragraphs: string[], layout?: FreeTextBlock['layout']): FreeTextBlock => ({
    id: 't', kind: 'text', partId: null, beforeQuestionId: null, paragraphs, ...(layout ? { layout } : {}),
  });

  it('cuts the paragraph at the caret, the words after beginning a page', () => {
    const { block, caret } = breakPage(text(['Exercice 1 Exercice 2']), { start: 11, end: 11 });
    expect(block.paragraphs).toEqual(['Exercice 1 ', 'Exercice 2']);
    expect(block.layout).toEqual([{ index: 1, pageBreak: true }]);
    expect(caret).toBe(12);
  });

  it('at a paragraph’s start marks it, and takes the break away the second time', () => {
    const once = breakPage(text(['Un', 'Deux']), { start: 3, end: 3 });
    expect(once.block.paragraphs).toEqual(['Un', 'Deux']);
    expect(once.block.layout).toEqual([{ index: 1, pageBreak: true }]);
    expect(breakPage(once.block, { start: 3, end: 3 }).block.layout).toBeUndefined();
  });

  it('is never copied to the paragraph Enter makes, nor to the end of a paste', () => {
    const marked = text(['Un', 'Deux mots'], [{ index: 1, pageBreak: true }]);
    expect(replaceWriting(marked, { start: 7, end: 7 }, '\n').layout).toEqual([{ index: 1, pageBreak: true }]);
    const pasted = replaceWriting(marked, { start: 7, end: 7 }, { paragraphs: ['A', 'B'] });
    expect(pasted.layout).toEqual([{ index: 1, pageBreak: true }]);
    expect(freeValue(pasted)).toBe('Un\nDeuxA\nB mots');
    // Pasted at the start of the marked paragraph: the break stays before the first pasted line.
    const first = replaceWriting(marked, { start: 3, end: 3 }, { paragraphs: ['A', 'B'] });
    expect(freeValue(first)).toBe('Un\nA\nBDeux mots');
    expect(first.layout).toEqual([{ index: 1, pageBreak: true }]);
  });

  it('goes with the paragraph after it when the line between is deleted', () => {
    const marked = text(['Un', 'Deux'], [{ index: 1, pageBreak: true }]);
    expect(replaceWriting(marked, { start: 2, end: 3 }, '').layout).toBeUndefined();
  });
});

describe('the answer area’s « keep together »', () => {
  it('turns on and off', () => {
    const area: { count: number; ruling: 'dotted'; keep?: true } = { count: 3, ruling: 'dotted' };
    expect(editLines(area, 'keep')).toEqual({ ...area, keep: true });
    expect(editLines<typeof area>({ ...area, keep: true }, 'keep')).toEqual(area);
  });
});

describe('the Plan’s outline', () => {
  const paper = (): ExamPaper => {
    const base = clearedPaper(emptyPaper({ language: 'fr' }));
    return {
      ...base,
      parts: [{ id: 'p1', title: 'Partie I', planned: 0, questions: [] }],
      freeBlocks: [
        {
          id: 'w', kind: 'text', partId: null, beforeQuestionId: null,
          paragraphs: ['Lis bien.', 'Exercice 1 :', 'Calcule.', 'Conjugaison', 'التمرين الثاني', 'Exercice 3 est une phrase bien trop longue pour être le titre d’un exercice, elle continue encore et encore.'],
          layout: [{ index: 3, title: true }],
        },
      ],
    };
  };

  it('lists headings and exercise lines with the page each begins on', () => {
    // Page 1 holds the text up to « Conjugaison »'s offset, page 2 the rest, then the part.
    const offset = 'Lis bien.\nExercice 1 :\nCalcule.\n'.length;
    const pages = [[BLOCK.header, `free:w@0-${offset}`], [`free:w@${offset}-`, BLOCK.part('p1')]];
    expect(paperOutline(paper(), pages).map((entry) => [entry.kind, entry.title, entry.page])).toEqual([
      ['heading', 'Exercice 1 :', 1],
      ['heading', 'Conjugaison', 2],
      ['heading', 'التمرين الثاني', 2],
      ['part', 'Partie I', 2],
    ]);
  });

  it('puts everything on page 1 until the paper is measured', () => {
    expect(paperOutline(paper(), null).every((entry) => entry.page === 1)).toBe(true);
  });
});
