import { describe, expect, it } from 'bun:test';
import { EXAM_PAPER_LIMITS, type ExamPaper, type ExamPaperQuestion, type FreeBlock } from '@sms/contracts';
import { createPart, createQuestion, duplicateQuestion, emptyPaper, insertPaperQuestion, moveQuestion, moveQuestionBy } from '@/features/Exams/paper/config/examPaperModel';
import { withExercisesNumbered } from '@/features/Exams/paper/config/exerciseNumbering';
import { placeAfterQuestion, placeSelection } from '@/features/Exams/paper/config/paperReuse';
import { paperUnits } from '@/features/Exams/paper/config/paperSpan';

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
/** Answered on what is under it: no lines of its own. */
const q = (id: string, change: Partial<ExamPaperQuestion> = {}) => ({ ...createQuestion('short_answer', { prompt: `Question ${id}`, points: 1 }), id, lines: 0, ...change });
const at = (beforeQuestionId: string | null, partId = 'p') => ({ partId, beforeQuestionId });
const text = (id: string, place: ReturnType<typeof at>, line = id): FreeBlock => ({ id, kind: 'text', ...place, paragraphs: [line] });
const drawing = (id: string, place: ReturnType<typeof at>, title = ''): FreeBlock => ({
  id, kind: 'table', ...place, rows: [[title, ''], ['', '1 : ………\n2 : ………']], align: ['left', 'left'], header: false,
  pictures: [{ row: 1, column: 0, src: PIXEL, width: 60, ratio: 1.6 }],
});
const picture = (id: string, place: ReturnType<typeof at>): FreeBlock => ({ id, kind: 'image', ...place, src: PIXEL, width: 40, ratio: 1, align: 'center' });
const lines = (id: string, place: ReturnType<typeof at>): FreeBlock => ({ id, kind: 'lines', ...place, count: 3, ruling: 'dotted' });

const paperOf = (parts: Record<string, ExamPaperQuestion[]>, freeBlocks: FreeBlock[]): ExamPaper => ({
  ...emptyPaper({ header: { kind: 'continuous' } }), freeBlocks,
  parts: Object.entries(parts).map(([id, questions]) => ({ ...createPart('', 0, questions), id })),
});
/** Everything in the order it is read, a copy by what it copies. */
const read = (paper: ExamPaper) => paperUnits(paper).map((unit) => (unit.kind === 'title' ? `[${unit.part.id}]` : unit.kind === 'question' ? unit.question.id : unit.block.id)).join(' ');

/** Three questions, a drawing under the first and under the second. */
const three = () => paperOf({ p: [q('one'), q('two'), q('three')] }, [drawing('d1', at('two')), picture('d2', at('three'))]);

describe('moving a question answered on what is under it', () => {
  it('takes its drawing along, down, up, and to the ends of its part', () => {
    expect(read(three())).toBe('[p] one d1 two d2 three');
    expect(read(moveQuestionBy(three(), 'one', 1))).toBe('[p] two d2 one d1 three');
    expect(read(moveQuestionBy(three(), 'two', -1))).toBe('[p] two d2 one d1 three');
    expect(read(moveQuestionBy(three(), 'two', 1))).toBe('[p] one d1 three two d2');
    expect(read(moveQuestion(three(), 'one', 'p', 2))).toBe('[p] two d2 three one d1');
  });

  it('comes back to the same paper, moved there and back', () => {
    expect(read(moveQuestionBy(moveQuestionBy(three(), 'one', 1), 'one', -1))).toBe(read(three()));
    expect(read(moveQuestionBy(moveQuestionBy(three(), 'two', 1), 'two', -1))).toBe(read(three()));
    expect(read(moveQuestion(three(), 'two', 'p', 1))).toBe(read(three()));
  });

  it('never lands between another question and its drawing', () => {
    expect(read(moveQuestionBy(three(), 'three', -1))).toBe('[p] one d1 three two d2');
    expect(read(moveQuestion(three(), 'three', 'p', 1))).toBe('[p] one d1 three two d2');
  });

  it('takes it to another part, its first place or its last', () => {
    const paper = paperOf({ p: [q('one'), q('two')], r: [q('far')] }, [drawing('d1', at('two')), picture('d2', at(null)), picture('dfar', at(null, 'r'))]);
    expect(read(moveQuestionBy(paper, 'two', 1))).toBe('[p] one d1 [r] two d2 far dfar');
    expect(read(moveQuestionBy(paper, 'far', -1))).toBe('[p] one d1 two d2 far dfar [r]');
    expect(read(moveQuestion(paper, 'one', 'r', 1))).toBe('[p] two d2 [r] far dfar one d1');
  });

  it('takes the answer lines under it too, alone or under its drawing', () => {
    const paper = paperOf({ p: [q('one'), q('two'), q('three')] }, [drawing('d1', at('two')), lines('l1', at('two')), lines('l2', at('three'))]);
    expect(read(moveQuestionBy(paper, 'one', 1))).toBe('[p] two l2 one d1 l1 three');
    expect(read(moveQuestionBy(paper, 'two', 1))).toBe('[p] one d1 l1 three two l2');
  });

  it('keeps the drawing as it is: only its place changes', () => {
    const before = three().freeBlocks!.find((block) => block.id === 'd1')!;
    expect(moveQuestionBy(three(), 'one', 1).freeBlocks!.find((block) => block.id === 'd1')).toEqual({ ...before, beforeQuestionId: 'three' });
  });

  it('leaves what is not its own: words, another exercise’s frame, a picture under a question with its own lines', () => {
    const words = paperOf({ p: [q('one'), q('two'), q('three')] }, [text('w', at('two')), picture('i', at('two'))]);
    expect(read(moveQuestionBy(words, 'one', 1))).toBe('[p] w i two one three');
    const frame = paperOf({ p: [q('one'), q('two'), q('three')] }, [drawing('f', at('two'), 'Exercice 4 : Je complète')]);
    expect(read(moveQuestionBy(frame, 'one', 1))).toBe('[p] f two one three');
    const own = paperOf({ p: [q('one', { lines: 2 }), q('two'), q('three')] }, [picture('i', at('two'))]);
    expect(read(moveQuestionBy(own, 'one', 1))).toBe('[p] i two one three');
    // What stands before it stays, as ever; its drawing goes.
    const both = paperOf({ p: [q('one'), q('two')] }, [text('intro', at('one')), drawing('d1', at('two')), text('next', at('two'))]);
    expect(read(moveQuestionBy(both, 'one', 1))).toBe('[p] intro next two one d1');
  });

  it('is numbered with its exercise: « Exercice 1 » moved after « Exercice 2 » is 2, its drawing under it', () => {
    const paper = paperOf({ p: [q('one', { prompt: 'Exercice 1 : Le schéma' }), q('two', { prompt: 'Exercice 2 : Un organe' })] }, [drawing('d1', at('two'))]);
    const moved = withExercisesNumbered(paper, moveQuestionBy(paper, 'one', 1));
    expect(read(moved)).toBe('[p] two one d1');
    expect(moved.parts[0].questions.map((item) => item.prompt)).toEqual(['Exercice 1 : Un organe', 'Exercice 2 : Le schéma']);
  });
});

describe('moving a head and its sub-questions', () => {
  const group = () => paperOf({ p: [q('head'), q('a', { sub: true }), q('b', { sub: true }), q('last')] }, [
    drawing('dhead', at('a')), text('say', at('b')), picture('db', at('last')), text('next', at('last')),
  ]);

  it('takes everything that stands inside the group, and the last one’s drawing', () => {
    expect(read(group())).toBe('[p] head dhead a say b db next last');
    expect(read(moveQuestionBy(group(), 'head', 1))).toBe('[p] next last head dhead a say b db');
    expect(read(moveQuestionBy(group(), 'last', -1))).toBe('[p] last head dhead a say b db next');
  });

  it('moves a sub-question among the others with its own drawing, under the head’s', () => {
    expect(read(moveQuestionBy(group(), 'b', -1))).toBe('[p] head dhead b db a say next last');
  });
});

describe('adding a question by one answered on what is under it', () => {
  const fresh = (change: Partial<ExamPaperQuestion> = {}) => q('new', { lines: 2, ...change });

  it('goes after its drawing, with the open question or at its part’s end', () => {
    expect(read(insertPaperQuestion(three(), 'p', fresh(), 'one'))).toBe('[p] one d1 new two d2 three');
    expect(read(insertPaperQuestion(three(), 'p', fresh(), 'two'))).toBe('[p] one d1 two d2 new three');
    const last = paperOf({ p: [q('one')] }, [drawing('d1', at(null)), lines('l1', at(null)), text('end', at(null))]);
    expect(read(insertPaperQuestion(last, 'p', fresh(), 'one'))).toBe('[p] one d1 l1 new end');
    expect(read(insertPaperQuestion(last, 'p', fresh()))).toBe('[p] one d1 l1 new end');
  });

  it('goes after a head’s drawing as its sub-question, and after the last one’s own', () => {
    const group = paperOf({ p: [q('head'), q('a', { sub: true }), q('last')] }, [drawing('dhead', at('a')), picture('da', at('last'))]);
    const inside = insertPaperQuestion(group, 'p', fresh(), 'head');
    expect(read(inside)).toBe('[p] head dhead new a da last');
    expect(inside.parts[0].questions[1].sub).toBe(true);
    expect(read(insertPaperQuestion(group, 'p', fresh({ sub: true }), 'a'))).toBe('[p] head dhead a da new last');
  });

  it('goes after it from a caret before it or on it too', () => {
    const paper = paperOf({ p: [q('one'), q('two')] }, [drawing('d1', at('two')), lines('l1', at('two')), text('w', at('two'))]);
    const from = (caret: { id?: string; beforeBlockId?: string }) => read(insertPaperQuestion(paper, 'p', fresh(), undefined, { ...at('two'), start: 0, end: 0, ...caret }));
    for (const caret of [{ beforeBlockId: 'd1' }, { id: 'd1' }, { beforeBlockId: 'l1' }, { id: 'l1' }, { beforeBlockId: 'w' }]) expect(from(caret)).toBe('[p] one d1 l1 new w two');
    expect(read(insertPaperQuestion(three(), 'p', fresh(), undefined, { ...at('two'), beforeBlockId: 'd1', start: 0, end: 0 }))).toBe('[p] one d1 new two d2 three');
  });

  it('stays right under a question whose writing is not its own, as before', () => {
    const own = paperOf({ p: [q('one', { lines: 2 }), q('two')] }, [picture('i', at('two'))]);
    expect(read(insertPaperQuestion(own, 'p', fresh(), 'one'))).toBe('[p] one new i two');
  });

  it('leaves the drawing under its question when saved writing is put after it', () => {
    const placed = placeSelection(three(), { blocks: [text('saved', { partId: 'x', beforeQuestionId: null }, 'Lis bien.')] }, placeAfterQuestion(three(), 'p', 'one'));
    if (placed.outcome !== 'placed') throw new Error(placed.outcome);
    expect(read(placed.paper)).toMatch(/^\[p\] one d1 \w+ two d2 three$/u);
  });

  it('is numbered in its place, the exercises after it going on from it', () => {
    const paper = paperOf({ p: [q('one', { prompt: 'Exercice 1 : Le schéma' }), q('two', { prompt: 'Exercice 2 : Un organe' })] }, [drawing('d1', at('two'))]);
    const next = withExercisesNumbered(paper, insertPaperQuestion(paper, 'p', fresh(), 'one'));
    expect(read(next)).toBe('[p] one d1 new two');
    expect(next.parts[0].questions.map((item) => item.prompt)).toEqual(['Exercice 1 : Le schéma', 'Question new', 'Exercice 3 : Un organe']);
  });
});

describe('duplicating a question answered on what is under it', () => {
  it('copies its drawing under the copy, after the drawing it copies', () => {
    const { paper, id } = duplicateQuestion(three(), 'one');
    const copied = paper.freeBlocks!.find((block) => block.beforeQuestionId === 'two')!;
    expect(copied.id).not.toBe('d1');
    expect(copied).toEqual({ ...three().freeBlocks![0], id: copied.id });
    expect(read(paper)).toBe(`[p] one d1 ${id} ${copied.id} two d2 three`);
  });

  it('copies a last question’s, and a head’s own after its sub-questions', () => {
    const last = paperOf({ p: [q('one')] }, [drawing('d1', at(null))]);
    const once = duplicateQuestion(last, 'one');
    expect(read(once.paper)).toMatch(new RegExp(`^\\[p\\] one d1 ${once.id} \\w+$`, 'u'));
    const group = paperOf({ p: [q('head'), q('a', { sub: true }), q('last')] }, [drawing('dhead', at('a')), picture('da', at('last'))]);
    const twice = duplicateQuestion(group, 'head');
    expect(read(twice.paper)).toMatch(new RegExp(`^\\[p\\] head dhead a da ${twice.id} \\w+ last$`, 'u'));
  });

  it('copies the question without its drawing when the paper holds no more pictures', () => {
    const full = paperOf({ p: [q('one'), q('two')] }, [
      picture('d1', at('two')), ...Array.from({ length: EXAM_PAPER_LIMITS.images - 1 }, (_, index) => picture(`x${index}`, { partId: 'p', beforeQuestionId: null })),
    ]);
    const { paper, id } = duplicateQuestion(full, 'one');
    expect(paper.freeBlocks).toHaveLength(full.freeBlocks!.length);
    expect(read(paper)).toStartWith(`[p] one d1 ${id} two`);
  });
});
