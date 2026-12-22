import { describe, expect, it } from 'bun:test';
import type { ExamPaper, ExamPaperQuestion } from '@sms/contracts';
import { placeOf, selectionOf, wholeBlock } from '@/features/Exams/paper/adapter/places';
import { toDocument } from '@/features/Exams/paper/adapter/toDocument';
import type { FreeSelection } from '@/features/Exams/paper/config/paperFreeText';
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
