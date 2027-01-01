import { describe, expect, it } from 'bun:test';
import { strFromU8, unzipSync } from 'fflate';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { examPaperPieces, type ExamPaper, type ExamPaperQuestion, type FreeTextBlock } from '@sms/contracts';
import { nativeCss } from '@/features/Exams/paper/adapter/nativePrompts';
import { schoolPageStyle } from '@/features/Exams/paper/adapter/schoolExtensions';
import { PaperPreview } from '@/features/Exams/paper/components/PaperPreview';
import { readDocxWriting } from '@/features/Exams/paper/config/docxWriting';
import { createPart, createQuestion, emptyPaper, nextStep, questionNumbers } from '@/features/Exams/paper/config/examPaperModel';
import { writtenFont } from '@/features/Exams/paper/config/writtenFont';
import { linesUnder, printsBeside, withoutWrittenLook } from '@/features/Exams/paper/config/linesBeside';
import { paperDocx } from '@/features/Exams/paper/config/paperDocx';
import { initialChoices, readWrittenExercises, withWrittenExercises, type WrittenResult } from '@/features/Exams/paper/config/writtenExercises';

/** A Word paper keeps its own look once its exercises are recognised: its numbers, its light instructions, its dots on the question's line. */

const dots = (index: number) => ({ index, tabs: [{ at: 180, kind: 'end' as const, leader: 'dot' as const }] });
const written = (paragraphs: string[], header: Partial<ExamPaper['header']> = {}, block: Partial<FreeTextBlock> = {}): ExamPaper => {
  const paper = emptyPaper({ language: 'fr', header: { kind: 'local', totalPoints: 10, showPoints: true, ...header } });
  return { ...paper, parts: [], freeBlocks: [{ id: 'w', kind: 'text', partId: null, beforeQuestionId: null, paragraphs, layout: paragraphs.flatMap((words, index) => (words.includes('\t') ? [dots(index)] : [])), ...block }] };
};
const recognised = (paper: ExamPaper) => {
  const reading = readWrittenExercises(paper);
  const result = withWrittenExercises(reading, initialChoices(reading));
  if (typeof result === 'string') throw new Error(result);
  return (result as WrittenResult).paper;
};
const WORDS = ['Exercice 1 (3 pts)', '1) Pourquoi ? (1 pt) \t', '2) Donne deux conseils : (1 pt) \t', '\t', '3) Cite un gaz. (1 pt)', '\t'];
const room = (paper: ExamPaper) => paper.parts.flatMap(({ questions }) => questions.map(({ prompt, lines, linesBeside }) => [prompt, lines, linesBeside ?? false]));
const ROOM = [['Pourquoi ?', 1, true], ['Donne deux conseils :', 2, true], ['Cite un gaz.', 1, false]];

const html = (paper: ExamPaper, showKey = false) => renderToStaticMarkup(createElement(PaperPreview, { paper, numbers: questionNumbers(paper), activeQuestionId: null, showKey, emptyText: '' }));
/** On one of the two times the preview draws the paper. */
const drawn = (page: string, piece: string) => (page.split(piece).length - 1) / (page.split('class="q-head').length - 1);
const documentXml = (paper: ExamPaper, key = false) => strFromU8(unzipSync(paperDocx(paper, { key, pictures: new Map(), title: 'T' }).bytes)['word/document.xml']);
const paragraphOf = (xml: string, words: string) => [...xml.matchAll(/<w:p[ >][^]*?<\/w:p>/gu)].map(([each]) => each).find((each) => each.includes(words))!;

describe('a recognised Word paper', () => {
  it('leaves no more room between its blocks than a tight paper has, in the editor as on the printed page', () => {
    const gap = (spacing?: 'compact' | 'normal' | 'airy') => (schoolPageStyle(written(WORDS, { spacing })) as Record<string, string>)['--ne-gap'];
    expect([gap('compact'), gap('normal'), gap()]).toEqual(['0.5mm', undefined, undefined]);
  });
  it('is numbered as it was typed, unless a look was chosen or it has questions already', () => {
    expect(recognised(written(WORDS)).header.numberStyle).toBe('plain');
    expect(recognised(written(WORDS, { numberStyle: 'exercise' })).header.numberStyle).toBe('exercise');
    const begun = { ...written(WORDS), parts: [{ ...createPart(), questions: [createQuestion('short_answer', { prompt: 'Déjà là ?' })] }] };
    expect(recognised(begun).header.numberStyle).toBeUndefined();
    // Nothing recognised, nothing changed.
    expect(recognised(written(['Bonjour à tous'])).header.numberStyle).toBeUndefined();
  });

  it('keeps on the question’s line the room the teacher began there, and only that', () => {
    expect(room(recognised(written(WORDS)))).toEqual(ROOM);
  });
});

describe('the look as written', () => {
  const paper = recognised(written(WORDS));

  it('prints « 1) », and the first line to answer on beside its words', () => {
    const page = html(paper);
    expect(page).toContain('data-numbers="plain"');
    expect([...page.matchAll(/class="num">([^<]*)</gu)].map(([, number]) => number).slice(0, 3)).toEqual(['1)', '2)', '3)']);
    expect(drawn(page, 'class="beside-dots"')).toBeCloseTo(2 / 3);
    // One line under the second question, one under the third.
    expect(drawn(page, 'class="line"')).toBeCloseTo(2 / 3);
  });

  it('gives the answer key its answers on lines of their own', () => {
    const page = html(paper, true);
    expect(page).not.toContain('beside-dots');
    expect(drawn(page, 'class="line"')).toBeCloseTo(4 / 3);
    expect(nativeCss(paper)).toContain('.....');
    expect(nativeCss(paper, '', true)).not.toContain('.....');
  });

  it('goes to Word as it is, and comes back the same', () => {
    const xml = documentXml(paper);
    const first = paragraphOf(xml, 'Pourquoi ?');
    expect(first).toContain('w:leader="dot"');
    expect(first).toMatch(/>1\) </u);
    // The number and the points alone are bold.
    expect(first.split('<w:r>').slice(1).filter((run) => run.includes('<w:b/>')).map((run) => /<w:t[^>]*>([^<]*)/u.exec(run)?.[1]?.trim())).toEqual(['1)', '(1p)']);
    expect(paragraphOf(xml, 'Exercice 1')).not.toContain('w:shd');
    expect(documentXml(paper, true)).not.toContain('w:leader="dot"');

    const { items } = readDocxWriting(paperDocx(paper, { key: false, pictures: new Map(), title: 'T' }).bytes);
    const blocks = items.flatMap((item, at): ExamPaper['freeBlocks'] & object => {
      const place = { id: `b${at}`, partId: null, beforeQuestionId: null };
      return item.kind === 'text' ? [{ ...place, kind: 'text', ...item.fragment }] : item.kind === 'lines' ? [{ ...place, kind: 'lines', count: item.count, ruling: item.ruling }] : [];
    });
    expect(room(recognised({ ...written([]), freeBlocks: blocks }))).toEqual(ROOM);
  });
});

it('runs a row to answer in from right to left in Word when it is set so, though it has no letters', () => {
  const row = '① ………… ② …………';
  const rows = (direction?: 'rtl' | 'ltr', words = row) => paragraphOf(documentXml(written([words], {}, { layout: [{ index: 0, ...(direction ? { direction } : {}) }] })), words.slice(0, 3)).includes('<w:rtl/>');
  expect([rows('rtl'), rows('ltr'), rows(), rows('rtl', '12 + 5 = ……')]).toEqual([true, false, false, false]);
});

describe('the font of a recognised paper’s words', () => {
  const arial = (header: Partial<ExamPaper['header']> = {}) => {
    const words = WORDS.slice(0, 3);
    return recognised(written(words, header, { runs: [{ start: 0, end: words.join('\n').length, font: 'arial' }], layout: [dots(1), dots(2)] }));
  };

  it('is its numbers’, its titles’ and its marks’ too, on the sheet and in Word', () => {
    expect(writtenFont(arial())).toBe('arial');
    expect(html(arial())).toMatch(/<section class="part" style="font-family:Arial/u);
    expect((schoolPageStyle(arial()) as Record<string, string>)['--ne-font']).toStartWith('Arial');
    for (const words of ['Exercice 1', 'Pourquoi']) {
      const paragraph = paragraphOf(documentXml(arial()), words);
      expect(paragraph.split('<w:r>').slice(1).filter((run) => !run.includes('w:cs="Arial"'))).toEqual([]);
    }
  });

  it('is the paper’s own for one in School’s look, and where few words have another', () => {
    expect(writtenFont(arial({ numberStyle: 'circle' }))).toBeUndefined();
    expect(writtenFont(recognised(written(WORDS, {}, { runs: [{ start: 20, end: 26, font: 'arial' }] })))).toBeUndefined();
  });
});

it('keeps a question’s marks before its dots when its Word copy is imported: written there, and counted', () => {
  const read = readDocxWriting(paperDocx(recognised(written(WORDS)), { key: false, pictures: new Map(), title: 'T' }).bytes);
  const lines = read.items.flatMap((item) => (item.kind === 'text' ? item.fragment.paragraphs.map((words, index) => ({ words, ...item.fragment.layout?.find((each) => each.index === index) })) : []));
  const beside = lines.find(({ words }) => words.includes('Pourquoi'))!;
  expect(beside.words).toMatch(/Pourquoi \? \(1p\)\s*\t$/u);
  expect([beside.points, beside.pointsWritten]).toEqual([1, true]);
  // With no dots after them, they are the paragraph's own, printed at its end.
  const without = lines.find(({ words }) => words.includes('Cite un gaz'))!;
  expect([without.words.includes('(1p)'), without.points, without.pointsWritten]).toEqual([false, 1, undefined]);
});

describe('the line and the colour round an exercise’s heading', () => {
  const top = { width: 1, color: 'bfbfbf', space: 6 };
  const paper = recognised(written(['Exercice 1 (1 pt)', '1) Pourquoi ? (1 pt)', 'Exercice 2 (1 pt)', '1) Comment ? (1 pt)'], {}, { layout: [{ index: 0, shading: 'dde7f3' }, { index: 2, lines: { top } }] }));

  it('stay with its title, on the sheet', () => {
    expect(paper.parts.map(({ titleBox }) => titleBox)).toEqual([{ shading: 'dde7f3' }, { lines: { top } }]);
    const [first, second] = [...html(paper).matchAll(/<h4[^>]*>/gu)].map(([tag]) => tag);
    expect(first).toContain('background-color:#dde7f3');
    expect(second).toContain('border-top:1pt solid #bfbfbf');
  });

  it('are in its Word copy, and read back from it', () => {
    const xml = documentXml(paper);
    expect(paragraphOf(xml, 'Exercice 1')).toContain('w:fill="DDE7F3"');
    expect(paragraphOf(xml, 'Exercice 2')).toContain('<w:top w:val="single" w:sz="8" w:space="6" w:color="BFBFBF"/>');
    expect(paragraphOf(xml, 'Pourquoi')).not.toContain('<w:pBdr>');
  });
});

it('leaves nothing newer in a paper made while newer pieces are paused', () => {
  const paper = recognised(written(WORDS, {}, { layout: [{ index: 0, shading: 'dde7f3' }, dots(1), dots(2), dots(3), dots(5)] }));
  expect([...examPaperPieces(paper)].sort()).toEqual(['linesBeside', 'plainLook', 'titleBox']);
  const old = withoutWrittenLook(paper);
  expect([...examPaperPieces(old)]).toEqual([]);
  expect(room(old)).toEqual(ROOM.map(([prompt, lines]) => [prompt, lines, false]));
});

describe('a line begun beside the words', () => {
  const question = (over: Partial<ExamPaperQuestion> = {}) => ({ ...createQuestion('short_answer', { prompt: 'Pourquoi ?' }), lines: 2, linesBeside: true, ...over });
  const picture = { src: 'data:image/png;base64,AAAA', width: 30 };

  it('is one of the question’s lines', () => {
    expect([linesUnder(question(), false), linesUnder(question(), true), linesUnder(question({ linesBeside: undefined }), false)]).toEqual([1, 2, 2]);
  });

  it('is under them where it cannot be beside: no words, another ruling, a picture or an expression between', () => {
    for (const over of [{ lines: 0 }, { prompt: '' }, { ruling: 'seyes' }, { type: 'mcq' }, { image: picture }, { prompt: 'Calcule :\n12 + 5 =' }] as Partial<ExamPaperQuestion>[]) expect(printsBeside(question(over), false)).toBe(false);
    for (const over of [{ image: picture, mediaPlace: 'after' }, { image: picture, prompt: 'Observe.\nPourquoi ?', pictureLine: 0 }] as Partial<ExamPaperQuestion>[]) expect(printsBeside(question(over), false)).toBe(true);
  });
});

it('steps marks to the next half point, up and down, whatever quarter they are at', () => {
  const from = (value: number) => [nextStep(value, 0.5, true), nextStep(value, 0.5, false)];
  expect([0.25, 0.5, 0.75, 1].map(from)).toEqual([[0.5, 0], [1, 0], [1, 0.5], [1.5, 0.5]]);
  expect([nextStep(3, 1, true), nextStep(1.3, 0.1, true), nextStep(1.3, 0.1, false), nextStep(42, 5, false)]).toEqual([4, 1.4, 1.2, 40]);
});
