import { describe, expect, it } from 'bun:test';
import type { ExamPaper, ExamPaperQuestion } from '@sms/contracts';
import { placeOf, selectionOf, spanOf, splitsQuestion, wholeBlock, wordsAt, writingPlaceOf } from '@/features/Exams/paper/adapter/places';
import { toNativeDocument } from '@/features/Exams/paper/adapter/nativePrompts';
import { toDocument } from '@/features/Exams/paper/adapter/toDocument';
import type { FreeSelection } from '@/features/Exams/paper/config/paperFreeText';
import { spanKept, spanRange } from '@/features/Exams/paper/config/paperSpan';
import { BASELINE } from '../baseline/papers';

const base = BASELINE.mixed.paper;
const model = base.parts[0].questions[0];
const question = (id: string): ExamPaperQuestion => ({ ...structuredClone(model), id, sub: undefined });
const text = (id: string, partId: string | null, beforeQuestionId: string | null, ...paragraphs: string[]) => ({ id, kind: 'text' as const, partId, beforeQuestionId, paragraphs });
const paper: ExamPaper = {
  ...base,
  text: { ...base.text, none: true, body: '' },
  parts: [
    { ...base.parts[0], id: 'p1', questions: [question('one'), question('two')] },
    { ...base.parts[0], id: 'p2', questions: [question('three')] },
    { ...base.parts[0], id: 'p3', questions: [] },
  ],
  freeBlocks: [
    text('intro', null, null, 'Bonjour'),
    text('mid', 'p1', 'two', 'Un mot', 'entre deux'),
    { id: 'area', kind: 'lines', partId: 'p1', beforeQuestionId: 'two', count: 3, ruling: 'dotted' },
    text('end', 'p2', null, 'Bon courage'),
  ],
};
const document = toDocument(paper);
const place = (at: Parameters<typeof placeOf>[2]) => placeOf(document, paper, at);

describe('where the editor’s selection is in the paper', () => {
  it('is the words it is in', () => {
    expect(place({ blockId: 'free:mid', start: 3, end: 6 })).toEqual({ partId: 'p1', beforeQuestionId: 'two', id: 'mid', start: 3, end: 6 });
    expect(place({ blockId: 'free:intro', start: 0, end: 0 })).toEqual({ partId: null, beforeQuestionId: null, id: 'intro', start: 0, end: 0 });
  });
  it('is right after the question, the area or the part taken whole', () => {
    expect(place(wholeBlock('q:one'))).toEqual({ partId: 'p1', beforeQuestionId: 'two', beforeBlockId: 'mid', start: 0, end: 0 });
    expect(place(wholeBlock('free:area'))).toEqual({ partId: 'p1', beforeQuestionId: 'two', start: 0, end: 0 });
    expect(place(wholeBlock('part:p1'))).toEqual({ partId: 'p1', beforeQuestionId: 'one', start: 0, end: 0 });
    expect(place(wholeBlock('q:two'))).toEqual({ partId: 'p1', beforeQuestionId: null, start: 0, end: 0 });
    expect(place(wholeBlock('part:p3'))).toEqual({ partId: 'p3', beforeQuestionId: null, start: 0, end: 0 });
  });
  it('is before the thing a gap stands before, and at the end of the paper after them all', () => {
    expect(place({ before: 'q:two' })).toEqual({ partId: 'p1', beforeQuestionId: 'two', start: 0, end: 0 });
    expect(place({ before: 'part:p2' })).toEqual({ partId: 'p1', beforeQuestionId: null, start: 0, end: 0 });
    expect(place({ before: null })).toEqual({ partId: 'p3', beforeQuestionId: null, start: 0, end: 0 });
  });
  it('is after the last thing of a range, whichever way it was made', () => {
    const [one, two] = [wholeBlock('q:one'), wholeBlock('q:two')] as { anchor: { blockId: string; whole: true } }[];
    const after = { partId: 'p1', beforeQuestionId: null, start: 0, end: 0 };
    expect(place({ anchor: one.anchor, focus: two.anchor })).toEqual(after);
    expect(place({ anchor: two.anchor, focus: one.anchor })).toEqual(after);
  });
  it('is where a paragraph just begun stands, which the paper does not have yet', () => {
    const at = document.blocks.findIndex((block) => block.id === 'q:three');
    const begun = { ...document, blocks: [...document.blocks.slice(0, at), { id: 'free:begun', kind: 'text' as const, paragraphs: [''] }, ...document.blocks.slice(at)] };
    expect(placeOf(begun, paper, { blockId: 'free:begun', start: 0, end: 0 })).toEqual({ partId: 'p2', beforeQuestionId: 'three', start: 0, end: 0 });
  });
  it('is nowhere for no selection, or one of something gone', () => {
    expect(place(null)).toBeNull();
    expect(place({ blockId: 'free:gone', start: 0, end: 0 })).toBeNull();
    expect(place(wholeBlock('q:gone'))).toBeNull();
  });
});

describe('what the editor’s selection takes, as School’s own over the paper', () => {
  const kept = (at: Parameters<typeof spanOf>[2], from = document) => { const span = spanOf(from, paper, at); return span && spanKept(paper, spanRange(paper, span)!); };
  it('is nothing for words of one text, a gap, or no selection', () => {
    for (const at of [{ blockId: 'free:mid', start: 0, end: 4 }, { before: 'q:two' }, null, wholeBlock('q:gone')]) expect(spanOf(document, paper, at)).toBeNull();
  });
  it('is the question or the area alone, in its part', () => {
    expect(kept(wholeBlock('q:one'))).toMatchObject({ at: { partId: 'p1' }, keys: ['one'] });
    expect(kept(wholeBlock('free:area'))).toMatchObject({ at: { partId: 'p1' }, keys: ['area'] });
  });
  it('is the table, from any of its cells', () => {
    const grid = { ...paper, freeBlocks: [...paper.freeBlocks!, { id: 'grid', kind: 'table' as const, partId: 'p3', beforeQuestionId: null, rows: [['a', 'b']], align: ['left', 'left'] as ('left')[], header: false }] };
    const blockId = 'free:grid';
    for (const at of [{ blockId, cell: { row: 0, column: 1 }, start: 0, end: 1 }, wholeBlock(blockId)]) {
      expect(spanKept(grid, spanRange(grid, spanOf(toDocument(grid), grid, at)!)!)).toMatchObject({ at: { partId: 'p3' }, keys: ['grid'] });
    }
  });
  it('goes from the middle of words to a question, whichever way it was made', () => {
    const [from, to] = [{ blockId: 'free:mid', offset: 8 }, { blockId: 'q:two', whole: true as const }];
    const taken = { at: { partId: 'p1' }, keys: ['mid:1', 'area', 'two'] };
    expect(kept({ anchor: from, focus: to })).toMatchObject(taken);
    expect(kept({ anchor: to, focus: from })).toMatchObject(taken);
  });
  it('begins after the header, and beside a paragraph just begun', () => {
    expect(kept({ anchor: { blockId: 'header', whole: true }, focus: { blockId: 'free:intro', offset: 7 } })).toMatchObject({ at: { partId: null }, keys: ['intro:0'] });
    expect(spanOf(document, paper, wholeBlock('header'))).toBeNull();
    const at = document.blocks.findIndex((block) => block.id === 'q:two');
    const begun = { ...document, blocks: [...document.blocks.slice(0, at), { id: 'free:begun', kind: 'text' as const, paragraphs: [''] }, ...document.blocks.slice(at)] };
    expect(kept({ anchor: { blockId: 'free:area', whole: true }, focus: { blockId: 'free:begun', offset: 0 } }, begun)).toMatchObject({ keys: ['area'] });
  });
});

describe('a place of the paper as the editor’s selection', () => {
  const selection = (at: Partial<FreeSelection> & Pick<FreeSelection, 'partId' | 'beforeQuestionId'>) => selectionOf(document, paper, { start: 0, end: 0, ...at });
  it('is the words, the area whole, or the gap before what follows', () => {
    expect(selection({ partId: 'p1', beforeQuestionId: 'two', id: 'mid', start: 2, end: 4 })).toEqual({ blockId: 'free:mid', start: 2, end: 4 });
    expect(selection({ partId: 'p1', beforeQuestionId: 'two', id: 'area' })).toEqual(wholeBlock('free:area'));
    expect(selection({ partId: 'p1', beforeQuestionId: 'two', beforeBlockId: 'area' })).toEqual({ before: 'free:area' });
    expect(selection({ partId: 'p1', beforeQuestionId: 'two' })).toEqual({ before: 'q:two' });
  });
  it('at a part’s end goes on with its last words, else stands before the next part, or ends the paper', () => {
    expect(selection({ partId: 'p2', beforeQuestionId: null })).toEqual({ blockId: 'free:end', start: 11, end: 11 });
    expect(selection({ partId: 'p1', beforeQuestionId: null })).toEqual({ before: 'part:p2' });
    expect(selection({ partId: 'p3', beforeQuestionId: null })).toEqual({ before: null });
  });
  it('is none for a question or a part the paper no longer has', () => {
    expect(selection({ partId: 'p1', beforeQuestionId: 'gone' })).toBeNull();
    expect(selection({ partId: 'gone', beforeQuestionId: null })).toBeNull();
  });
  it('comes back to the same place', () => {
    for (const at of [wholeBlock('q:one'), wholeBlock('q:two'), wholeBlock('part:p1'), { blockId: 'free:mid', start: 3, end: 6 }]) {
      const there = place(at)!;
      expect(place(selectionOf(document, paper, there))).toEqual(there);
    }
  });
});

describe('where an equation is written', () => {
  const grid = { id: 'grid', kind: 'table' as const, partId: 'p1', beforeQuestionId: 'two', rows: [['a', '3/4']], align: ['left' as const, 'left' as const], header: false };
  const tabled: ExamPaper = { ...paper, freeBlocks: [...paper.freeBlocks!, grid] };
  const sheet = toDocument(tabled);
  it('is the cell, and back to the same place of the document', () => {
    const at = { blockId: 'free:grid', cell: { row: 0, column: 1 }, start: 1, end: 3 };
    const found = writingPlaceOf(sheet, tabled, at)!;
    expect(found).toEqual({ partId: 'p1', beforeQuestionId: 'two', id: 'grid:0:1', start: 1, end: 3 });
    expect(selectionOf(sheet, tabled, found)).toEqual(at);
  });
  it('is the place of anything else, a cell the table no longer has included', () => {
    for (const at of [{ blockId: 'free:mid', start: 3, end: 6 }, wholeBlock('q:one'), null, { blockId: 'free:grid', cell: { row: 4, column: 0 }, start: 0, end: 0 }]) {
      expect(writingPlaceOf(sheet, tabled, at)).toEqual(placeOf(sheet, tabled, at));
    }
  });
});

describe('where a question’s words are the document’s own text', () => {
  const short = (id: string, prompt: string): ExamPaperQuestion => ({ ...question(id), type: 'short_answer', prompt, linePictures: undefined });
  const asked: ExamPaper = { ...paper, parts: [{ ...paper.parts[0], questions: [short('one', 'La première'), short('two', 'La seconde')] }, ...paper.parts.slice(1)] };
  const own = toNativeDocument(asked);
  const range = (from: [string, number], to: [string, number]) => ({ anchor: { blockId: from[0], offset: from[1] }, focus: { blockId: to[0], offset: to[1] } });
  const span = (at: Parameters<typeof spanOf>[2]) => spanOf(own, asked, at);

  it('a caret in them is at their question: what is put in stands after it', () => {
    for (const at of [{ blockId: 'ask:one', start: 3, end: 3 }, wholeBlock('q:one')]) {
      expect(placeOf(own, asked, at)).toEqual({ partId: 'p1', beforeQuestionId: 'two', beforeBlockId: 'mid', start: 0, end: 0 });
    }
    expect(placeOf(own, asked, { before: 'ask:one' })).toEqual({ partId: 'p1', beforeQuestionId: 'one', start: 0, end: 0 });
    expect(selectionOf(own, asked, { partId: 'p1', beforeQuestionId: 'one', start: 0, end: 0 })).toEqual({ before: 'ask:one' });
  });

  it('a question some of whose words are selected is not taken with the rest', () => {
    const at = range(['ask:one', 3], ['ask:two', 4]);
    const back = { anchor: at.focus, focus: at.anchor };
    expect([splitsQuestion(own, at), splitsQuestion(own, back), span(back)]).toEqual([true, true, span(at)]);
    const taken = spanRange(asked, span(at)!)!;
    expect(taken.units.slice(taken.from.index, taken.to.index + 1).map(({ kind }) => kind)).toEqual(['text', 'lines']);
    // From its first word on, it is; to its first word, it is not.
    const whole = range(['ask:one', 0], ['ask:two', 0]);
    const units = spanRange(asked, span(whole)!)!;
    expect([splitsQuestion(own, whole), units.units.slice(units.from.index, units.to.index + 1).map(({ kind }) => kind)]).toEqual([false, ['question', 'text', 'lines']]);
  });

  it('gives the place of its words, never more than there are', () => {
    expect(wordsAt(own, 'one', 'all')).toEqual({ blockId: 'ask:one', start: 0, end: 11 });
    expect(wordsAt(own, 'one', Infinity)).toEqual({ blockId: 'ask:one', start: 11, end: 11 });
    expect(wordsAt(own, 'one', { start: 3, end: 90 })).toEqual({ blockId: 'ask:one', start: 3, end: 11 });
    expect(wordsAt(document, 'one', 'all')).toBeNull();
  });
});
