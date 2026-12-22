import { describe, expect, it } from 'bun:test';
import type { ExamPaper, ExamPaperQuestion, FreeBlock, FreeTextBlock } from '@sms/contracts';
import { createPart, emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { gaps, writingAt } from '@/features/Exams/paper/config/paperFreeText';
import { moveFreeBlock, placeFreeBlock, placeOfBlock, staysAt } from '@/features/Exams/paper/config/paperMove';
import { paperUnits } from '@/features/Exams/paper/config/paperSpan';

const top = { partId: null, beforeQuestionId: null };
const text = (id: string, paragraphs: string[], more: Partial<FreeTextBlock> = {}): FreeTextBlock => ({ id, kind: 'text', ...top, paragraphs, ...more });
const table = (id: string, gap = top): FreeBlock => ({ id, kind: 'table', ...gap, rows: [['Mot', 'Sens'], ['', '']], align: ['left', 'left'], header: true });
const picture = (id: string, more = {}): FreeBlock => ({ id, kind: 'image', ...top, src: 'data:image/png;base64,AAAA', width: 40, ratio: 1, align: 'center', ...more });
const lines = (id: string): FreeBlock => ({ id, kind: 'lines', ...top, count: 3, ruling: 'dotted' });
const question = (id: string) => ({ id, type: 'short_answer', prompt: id, points: 1, lines: 2 }) as unknown as ExamPaperQuestion;
const paperWith = (freeBlocks: FreeBlock[], questions: ExamPaperQuestion[] = []): ExamPaper => ({
  ...emptyPaper({ language: 'fr' }), freeBlocks, parts: questions.length ? [{ ...createPart('P'), id: 'part', questions }] : [],
});
/** What the paper shows in order: a text's paragraphs, the other things by their id. */
const flow = (paper: ExamPaper) => paperUnits(paper).flatMap((unit) => ('block' in unit
  ? unit.block.kind === 'text' ? unit.block.paragraphs : [`[${unit.block.id}]`]
  : unit.kind === 'question' ? [`(${unit.question.id})`] : []));

describe('a block taken to another place', () => {
  const paper = paperWith([text('a', ['Un', 'Deux', 'Trois']), table('grid'), text('b', ['Quatre'])]);

  it('lands between two paragraphs, the texts it left one again', () => {
    const moved = placeFreeBlock(paper, 'grid', { ...top, index: 1 })!;
    expect(flow(moved)).toEqual(['Un', '[grid]', 'Deux', 'Trois', 'Quatre']);
    expect(moved.freeBlocks).toHaveLength(3);
    expect(moved.freeBlocks!.find((block) => block.id === 'grid')).toEqual(table('grid'));
    expect(new Set(moved.freeBlocks!.map((block) => block.id)).size).toBe(3);
  });

  it('goes to the very start and the very end', () => {
    expect(flow(placeFreeBlock(paper, 'grid', { ...top, index: 0 })!)).toEqual(['[grid]', 'Un', 'Deux', 'Trois', 'Quatre']);
    expect(flow(placeFreeBlock(paper, 'grid', { ...top, index: 5 })!)).toEqual(['Un', 'Deux', 'Trois', 'Quatre', '[grid]']);
  });

  it('changes nothing just before or just after itself, a text or a place the paper does not have', () => {
    expect(placeOfBlock(paper, 'grid')).toEqual({ ...top, index: 3 });
    expect(staysAt({ ...top, index: 3 }, { ...top, index: 4 })).toBe(true);
    for (const index of [3, 4]) expect(placeFreeBlock(paper, 'grid', { ...top, index })).toBeNull();
    expect(placeFreeBlock(paper, 'a', { ...top, index: 4 })).toBeNull();
    expect(placeFreeBlock(paper, 'gone', { ...top, index: 0 })).toBeNull();
    expect(placeFreeBlock(paper, 'grid', { partId: 'gone', beforeQuestionId: null, index: 0 })).toBeNull();
  });

  it('goes over questions, into a place with writing or without', () => {
    const asked = paperWith([text('a', ['Avant']), lines('area'), text('c', ['Entre', 'deux'], { partId: 'part', beforeQuestionId: 'q2' })], [question('q1'), question('q2')]);
    expect(flow(placeFreeBlock(asked, 'area', { partId: 'part', beforeQuestionId: 'q2', index: 1 })!)).toEqual(['Avant', '(q1)', 'Entre', '[area]', 'deux', '(q2)']);
    expect(flow(placeFreeBlock(asked, 'area', { partId: 'part', beforeQuestionId: null, index: 0 })!)).toEqual(['Avant', '(q1)', 'Entre', 'deux', '(q2)', '[area]']);
    expect(flow(placeFreeBlock(asked, 'area', { partId: 'part', beforeQuestionId: 'q1', index: 0 })!)).toEqual(['Avant', '[area]', '(q1)', 'Entre', 'deux', '(q2)']);
  });

  it('keeps every formatting of the paragraphs it passes', () => {
    const styled = paperWith([
      text('a', ['Un', 'Deux', 'Trois'], { runs: [{ start: 3, end: 7, bold: true }], layout: [{ index: 1, points: 2 }, { index: 2, pageBreak: true }] }), table('grid'),
    ]);
    const moved = placeFreeBlock(placeFreeBlock(styled, 'grid', { ...top, index: 1 })!, 'grid', { ...top, index: 4 })!;
    expect(moved.freeBlocks).toEqual(styled.freeBlocks!);
  });

  it('never loses or doubles anything, wherever it goes', () => {
    const full = paperWith([
      text('a', ['Un', '', 'Deux']), picture('pic'), table('grid'), text('b', ['Trois', 'Quatre']), lines('area'), lines('more'),
      text('c', ['Cinq'], { partId: 'part', beforeQuestionId: 'q1' }), table('last', { partId: 'part', beforeQuestionId: null } as never),
    ], [question('q1'), question('q2')]);
    const all = flow(full).sort();
    for (const id of ['pic', 'grid', 'area', 'more', 'last']) for (const gap of gaps(full)) {
      const room = writingAt(full, gap.partId, gap.beforeQuestionId).reduce((sum, block) => sum + (block.kind === 'text' ? block.paragraphs.length : 1), 0);
      for (let index = 0; index <= room; index++) {
        const moved = placeFreeBlock(full, id, { ...gap, index });
        if (!moved) { expect(staysAt(placeOfBlock(full, id)!, { ...gap, index })).toBe(true); continue; }
        expect(flow(moved).sort()).toEqual(all);
        const ids = moved.freeBlocks!.map((block) => block.id);
        expect(new Set(ids).size).toBe(ids.length);
      }
    }
  });
});

describe('a picture brought to a side', () => {
  it('changes side where it stands, or with its place', () => {
    const paper = paperWith([picture('pic'), text('a', ['Un', 'Deux'])]);
    expect(placeFreeBlock(paper, 'pic', { ...top, index: 0 }, 'right')!.freeBlocks![0]).toMatchObject({ align: 'right', width: 40 });
    expect(placeFreeBlock(paper, 'pic', { ...top, index: 0 }, 'center')).toBeNull();
    const moved = placeFreeBlock(paper, 'pic', { ...top, index: 2 }, 'left')!;
    expect(flow(moved)).toEqual(['Un', '[pic]', 'Deux']);
    expect(moved.freeBlocks!.find((block) => block.id === 'pic')).toMatchObject({ align: 'left' });
  });

  it('keeps the text beside it on the other side', () => {
    const paper = paperWith([picture('pic', { align: 'left', wrap: true }), text('a', ['Un'])]);
    expect(placeFreeBlock(paper, 'pic', { ...top, index: 0 }, 'right')!.freeBlocks![0]).toMatchObject({ align: 'right', wrap: true });
  });
});

it('a table goes up and down a paragraph at a time, over questions too, and back', () => {
  const paper = paperWith([text('a', ['Un', 'Deux']), table('grid')], [question('q1')]);
  const up = moveFreeBlock(paper, 'grid', 'up')!;
  expect(flow(up)).toEqual(['Un', '[grid]', 'Deux', '(q1)']);
  expect(flow(moveFreeBlock(up, 'grid', 'down')!)).toEqual(flow(paper));
  let down = paper;
  for (let step = 0; step < 2; step++) down = moveFreeBlock(down, 'grid', 'down')!;
  expect(flow(down)).toEqual(['Un', 'Deux', '(q1)', '[grid]']);
  expect(moveFreeBlock(down, 'grid', 'down')).toBeNull();
  expect(moveFreeBlock(paper, 'a', 'up')).toBeNull();
});
