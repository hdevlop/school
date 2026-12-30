import { describe, expect, it } from 'bun:test';
import { strFromU8, unzipSync } from 'fflate';
import { freeTextFits, type ExamPaper, type FreeTableBlock } from '@sms/contracts';
import { nativeCss } from '@/features/Exams/paper/adapter/nativePrompts';
import { askId } from '@/features/Exams/paper/adapter/nativeWords';
import { schoolParagraphMark } from '@/features/Exams/paper/adapter/schoolExtensions';
import { SCHOOL_TYPES } from '@/features/Exams/paper/adapter/schoolHost';
import { readExamDocx } from '@/features/Exams/paper/config/docxWriting';
import {
  clearedPaper, createPart, createQuestion, emptyPaper, scoredPoints, scoreSections, scoresOf, separateScores,
} from '@/features/Exams/paper/config/examPaperModel';
import { headThemselves, partNumeral } from '@/features/Exams/paper/config/exerciseNames';
import { paperDocx } from '@/features/Exams/paper/config/paperDocx';
import { placeWordItems, resolveDocxPictures } from '@/features/Exams/paper/config/paperWordImport';
import { framedExercises, initialChoices, readWrittenExercises, withWrittenExercises, writtenScores, type WrittenExercise, type WrittenQuestion } from '@/features/Exams/paper/config/writtenExercises';
import { FRAMED, framedPaper } from './word/framedPaper';
import { PICTURE, pictures } from './word/papers';

/** A Word paper of exercises in frames, opened as writing, then its exercises recognised (step F9). */

const bare = (value: string) => value.replace(/[\s…]+/gu, '');
const wordsOf = (paper: ExamPaper) => bare(JSON.stringify([
  paper.freeBlocks?.map((block) => (block.kind === 'text' ? block.paragraphs.join(' ') : block.kind === 'table' ? block.rows.flat().join(' ') : '')),
  paper.parts.map((part) => [part.title, part.questions.map((question) => [question.prompt, question.choices.map((choice) => choice.text)])]),
]).replaceAll('\\n', ''));
const picturesOf = (paper: ExamPaper) => (paper.freeBlocks ?? []).reduce((sum, block) => sum + (block.kind === 'image' ? 1 : block.kind === 'table' ? block.pictures?.length ?? 0 : 0), 0);
const tablesOf = (paper: ExamPaper) => (paper.freeBlocks ?? []).filter((block): block is FreeTableBlock => block.kind === 'table');
const SAID = [...FRAMED.titles, ...FRAMED.sentences, ...FRAMED.choices, ...FRAMED.statements, ...FRAMED.ticks, FRAMED.after, FRAMED.drawing, FRAMED.observe, ...FRAMED.passage, ...FRAMED.asked, ...FRAMED.columns];

async function imported(file = framedPaper(), kind: 'continuous' | 'local' = 'continuous') {
  const { body } = await readExamDocx(file);
  const { items, notes } = await resolveDocxPictures(body, async () => ({ src: PICTURE, ratio: 2 }));
  let id = 0;
  const base = clearedPaper(emptyPaper({ header: { kind, totalPoints: 20, showPoints: true } }));
  const placed = placeWordItems(base, items, 'end', null, () => `w${++id}`, null, true, body.frame);
  if (placed.outcome !== 'placed') throw new Error(placed.outcome);
  expect(freeTextFits(placed.paper.freeBlocks ?? [])).toBe(true);
  return { paper: placed.paper, notes };
}
function recognised(paper: ExamPaper, off: (words: string) => boolean = () => false) {
  const reading = readWrittenExercises(paper, { framed: true });
  const choices = Object.fromEntries(Object.entries(initialChoices(reading)).map(([key, choice]) => {
    const item = reading.items.find((each) => each.key === key);
    return [key, item?.kind === 'question' && off(item.words) ? { ...choice, on: false } : choice];
  }));
  const result = withWrittenExercises(reading, choices, { restart: reading.restarts });
  if (typeof result === 'string') throw new Error(result);
  expect(freeTextFits(result.paper.freeBlocks ?? [])).toBe(true);
  return { reading, choices, paper: result.paper };
}
const printed = (paper: ExamPaper) => strFromU8(unzipSync(paperDocx(paper, { key: false, pictures, title: 'T' }).bytes)['word/document.xml']);

describe('a Word paper of framed exercises, opened as a document', () => {
  it('comes as writing: every word, every picture, no question made of it', async () => {
    const { paper, notes } = await imported();
    expect(paper.parts.flatMap((part) => part.questions)).toEqual([]);
    for (const words of SAID) expect(wordsOf(paper)).toContain(bare(words));
    expect(picturesOf(paper)).toBe(2);
    expect(framedExercises(paper)).toBe(7);
    expect(notes.map((note) => note.kind)).not.toContain('tableAsText');
  });

  it('keeps a passage longer than a cell holds beside its picture, whole paragraphs one under the other', async () => {
    const table = tablesOf((await imported()).paper).find((block) => block.rows.flat().join().includes(FRAMED.observe))!;
    expect(table.align).toHaveLength(2);
    const [picture] = table.pictures!;
    const beside = table.merges!.find((merge) => merge.row === picture.row && merge.column === picture.column)!;
    // The picture stands beside every row the passage takes, and the rows under them are the questions.
    expect(beside.rows).toBeGreaterThan(1);
    const words = table.rows.slice(beside.row, beside.row + beside.rows).map((row) => row[1 - picture.column]);
    expect(words.join('\n').split('\n')).toEqual([FRAMED.observe, ...FRAMED.passage]);
    expect(table.rows[beside.row + beside.rows][0]).toContain(FRAMED.asked[0]);
    // The two pieces meet: no room between them beside a taller picture.
    const upright = (row: number) => table.cellLooks?.find((look) => look.row === row && look.column === 1 - picture.column)?.vertical ?? 'top';
    expect([upright(beside.row), upright(beside.row + beside.rows - 1)]).toEqual(['bottom', 'top']);
  });

  it('tells it when one paragraph alone is too long to stay there, and loses nothing of it', async () => {
    const { paper, notes } = await imported(framedPaper({ passage: [FRAMED.passage.join(' ')] }));
    expect(notes.map((note) => note.kind)).toContain('tableAsText');
    expect(wordsOf(paper)).toContain(bare(FRAMED.passage.join('')));
    expect(picturesOf(paper)).toBe(2);
  });
});

describe('its exercises recognised', () => {
  it('are the seven of the paper, under their own names, each with its marks', async () => {
    const { reading, choices, paper } = recognised((await imported()).paper);
    expect(reading.items.filter((item): item is WrittenExercise => item.kind === 'exercise')).toEqual([]);
    const scores = writtenScores(reading, choices);
    expect(reading.items.map((item) => scores.get(item.key)?.points)).toEqual([3, 3, 3, 3, 8, 0, 1, 1, 2, 6]);
    expect(paper.parts.map((part) => [part.title, part.questions.map((question) => [question.type, question.points, Boolean(question.sub)])])).toEqual([
      ['', [['fill_blank', 3, false], ['mcq', 3, false], ['fill_blank', 3, false], ['mcq', 3, false], ['short_answer', 8, false]]],
      ['', [['short_answer', 0, false], ['short_answer', 1, true], ['short_answer', 1, true], ['short_answer', 2, true], ['short_answer', 6, false]]],
    ]);
    const [french, arabic] = paper.parts.map((part) => part.questions);
    expect([...french, ...arabic.filter((question) => !question.sub)].map((question) => question.prompt.split('\n')[0])).toEqual([...FRAMED.titles]);
    expect([french[1], french[3]].map((question) => question.choices.map((choice) => choice.text))).toEqual([[...FRAMED.choices], [...FRAMED.ticks]]);
    // Numbered from 1 again: the Arabic exercises are a part of their own, with a score of its own.
    expect(paper.header.numbering).toBe('part');
    expect(separateScores(paper)).toEqual([20, 10]);
    expect(scoredPoints({ ...paper, header: { ...paper.header, scoring: 'part' } })).toBe(20);
  });

  it('lose no word and no picture, and keep the drawing and both tables', async () => {
    const { paper } = recognised((await imported()).paper);
    for (const words of SAID) expect(wordsOf(paper)).toContain(bare(words));
    expect(picturesOf(paper)).toBe(2);
    const tables = tablesOf(paper);
    expect(tables.find((block) => block.rows.flat().some((cell) => cell.startsWith('1 :')))?.pictures).toHaveLength(1);
    expect(tables.find((block) => block.rows[0].includes(FRAMED.columns[0]))?.rows).toHaveLength(4);
    expect(tables.find((block) => block.rows.flat().join().includes('الاسم'))).toBeDefined();
  });

  it('leave as written what is not taken, and the paper given untouched', async () => {
    const { paper: before } = await imported();
    const kept = structuredClone(before);
    const { paper } = recognised(before, (words) => words.startsWith('Exercice 2'));
    expect(before).toEqual(kept);
    for (const words of SAID) expect(wordsOf(paper)).toContain(bare(words));
    expect(paper.parts.flatMap((part) => part.questions).some((question) => question.prompt.includes(FRAMED.titles[1]))).toBe(false);
  });

  it('print in Word the way the sheet does: an Arabic part’s table runs as the paper’s own', async () => {
    const { paper } = recognised((await imported(framedPaper(), 'local')).paper);
    const xml = printed(paper);
    const table = xml.slice(xml.lastIndexOf('<w:tbl>', xml.indexOf(FRAMED.columns[0])));
    expect(table.slice(0, table.indexOf('</w:tblPr>'))).not.toContain('bidiVisual');
    // As on the sheet: the paper's order, « in water » at the right.
    expect(table.indexOf(FRAMED.columns[1])).toBeLessThan(table.indexOf(FRAMED.columns[0]));
    // Each exercise says its name itself: no « I. ……… » over them.
    expect(xml.replace(/<[^>]+>/gu, '')).not.toMatch(/I\. …/u);
  });
});

describe('the heading over a part', () => {
  const part = (title: string, ...prompts: string[]) => createPart(title, 0, prompts.map((prompt) => createQuestion('short_answer', { prompt, points: 2 })));
  it('has a numeral unless its title gives its number', () => {
    expect([partNumeral(part('Lecture'), 1, 'fr'), partNumeral(part('Exercice 2 : Le sol'), 1, 'fr'), partNumeral(part(''), 0, 'fr')]).toEqual(['II. ', '', 'I. ']);
  });
  it('is not printed as dots where every exercise names itself, in all parts or in none', () => {
    const named = part('', 'Exercice 1 : Je lis', 'Exercice 2 : J’écris');
    expect([headThemselves([named]), headThemselves([named, part('', 'Écris.')]), headThemselves([named, part('')]), headThemselves([part('Lecture', 'Exercice 1')])]).toEqual([true, false, false, false]);
  });
});

describe('exercises that share a score', () => {
  const exercises = (names: string[], points: number) => names.map((title) => createPart(title, 0, [createQuestion('short_answer', { prompt: 'Écris.', points })]));
  const paper = (parts: ExamPaper['parts'], total = 20): ExamPaper => ({ ...emptyPaper({ header: { kind: 'continuous', totalPoints: total, showPoints: true } }), parts });
  it('are one section while their numbers go up, another where they begin again', () => {
    const both = paper([...exercises(['Exercice 1', 'Exercice 2', 'Exercice 3', 'Exercice 4'], 5), ...exercises(['التمرين 1', 'التمرين 2'], 5)]);
    expect(scoreSections(both).map((section) => section.length)).toEqual([4, 2]);
    expect(scoresOf(both)).toEqual([20, 10]);
    expect(separateScores(both)).toEqual([20, 10]);
  });
  it('are no reason to give several scores when there is one series', () => {
    expect(separateScores(paper(exercises(['Exercice 1', 'Exercice 2', 'Exercice 3', 'Exercice 4'], 5)))).toBeNull();
  });
  it('leave titled parts a score each, as before', () => {
    expect(scoresOf(paper(exercises(['Lecture', 'Écriture'], 10)))).toEqual([10, 10]);
  });
});

describe('a frame of one column with a picture between its questions', () => {
  const frame = (width: number, more: object[] = []): FreeTableBlock => ({
    id: 'f', kind: 'table', partId: null, beforeQuestionId: null, align: ['left'], header: true,
    rows: [['Exercice 1 : Le cœur (6 points)'], ['1. Trace les flèches.'], ['2. Complète : le ……… bat.']],
    pictures: [{ row: 1, column: 0, src: PICTURE, width, ratio: 1, align: 'center', below: true }, ...more] as FreeTableBlock['pictures'],
  });
  const read = (block: FreeTableBlock) => recognised({ ...emptyPaper({ header: { kind: 'continuous', totalPoints: 20, showPoints: true } }), parts: [], freeBlocks: [block] });
  it('gives both, the picture staying between them at its size', () => {
    const { reading, paper } = read(frame(96));
    expect(reading.items.filter((item): item is WrittenQuestion => item.kind === 'question').map((item) => item.label)).toEqual(['1.', '2.']);
    const [part] = paper.parts;
    expect([part.title, part.questions.map((question) => question.prompt)]).toEqual(['Exercice 1 : Le cœur', ['Trace les flèches.', 'Complète : le ……… bat.']]);
    expect(paper.freeBlocks).toMatchObject([{ kind: 'image', src: PICTURE, width: 50, ratio: 1, align: 'center', beforeQuestionId: part.questions[1].id }]);
  });
  it('stays a table with pictures side by side, or one too small to stand alone, nothing lost', () => {
    for (const block of [frame(60, [{ row: 1, column: 0, src: PICTURE, width: 60, ratio: 1, align: 'center', below: true }]), frame(10)]) {
      const { paper } = read(block);
      expect(paper.freeBlocks!.some((item) => item.kind === 'image')).toBe(false);
      expect(picturesOf(paper)).toBe(block.pictures!.length);
      expect(wordsOf(paper)).toContain(bare('Trace les flèches.'));
    }
  });
});

describe('an Arabic exercise on a French paper, on the sheet', () => {
  it('has its letters at its own side and its marks in its own words, as printed', async () => {
    const { paper } = recognised((await imported()).paper);
    const [french, arabic] = paper.parts.map((part) => part.questions);
    const css = nativeCss(paper);
    const rule = (id: string) => css.slice(css.indexOf(`[data-block="${askId(id)}"]{`)).split('}')[0];
    expect(rule(arabic[1].id)).toContain('direction:rtl');
    expect(rule(french[0].id)).not.toContain('direction:');
    const mark = schoolParagraphMark(paper)!;
    const said = (id: string) => mark({ [SCHOOL_TYPES.points]: 1 }, { blockId: askId(id) });
    expect([said(french[4].id), said(arabic[1].id)]).toEqual(['(1p)', '(1 ن)']);
  });
});
