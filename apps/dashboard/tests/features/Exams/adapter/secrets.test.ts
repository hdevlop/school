import { describe, expect, it } from 'bun:test';
import type { ExamPaper } from '@sms/contracts';
import { applyCommand, copySelection, selectAll, type EditorDocument } from 'najm-editor';
import { applyDocumentChange } from '@/features/Exams/paper/adapter/applyDocumentChange';
import { schoolHost } from '@/features/Exams/paper/adapter/schoolHost';
import { toDocument } from '@/features/Exams/paper/adapter/toDocument';
import { toOutput } from '@/features/Exams/paper/adapter/toOutput';
import { BASELINE } from '../baseline/papers';

/** Every answer a paper holds that its pupil copy never draws, as words to look for. */
function answers(paper: ExamPaper): string[] {
  return paper.parts.flatMap((part) => part.questions.flatMap((question) => [
    question.expected.trim(),
    question.figure.keyShapes?.trim() ?? '',
    ...question.choices.map((choice) => choice.id),
  ])).filter((answer) => answer.length > 1);
}
const papers = Object.entries(BASELINE).map(([name, { paper }]) => [name, paper] as const);

describe('what leaves School holds no answer', () => {
  it('the fixtures have answers to look for', () => {
    expect(papers.flatMap(([, paper]) => answers(paper)).length).toBeGreaterThan(3);
  });

  for (const [name, paper] of papers) {
    it(`not the editor's document, nor what is copied from all of it: ${name}`, () => {
      const document = toDocument(paper);
      const copied = copySelection(document, selectAll(document, schoolHost), schoolHost);
      const held = JSON.stringify(document) + JSON.stringify(copied);
      for (const answer of answers(paper)) expect(held).not.toContain(answer);
    });

    it(`not the pupils' paper, while the key keeps every answer: ${name}`, () => {
      const pupil = toOutput(paper, 'pupil', { canSeeKey: false });
      if (pupil.status !== 'done') throw new Error('refused');
      expect(pupil.showKey).toBe(false);
      for (const question of pupil.paper.parts.flatMap((part) => part.questions)) {
        expect([question.correctChoiceId, question.answer, question.expected, question.figure.keyShapes]).toEqual([null, null, '', undefined]);
      }
      const key = toOutput(paper, 'key', { canSeeKey: true });
      expect(key.status === 'done' && key.paper).toBe(paper);
    });
  }

  it('the key goes to no one not allowed it', () => {
    expect(toOutput(BASELINE.letters.paper, 'key', { canSeeKey: false })).toEqual({ status: 'refused', reason: 'not-allowed' });
  });
});

describe('a change the paper does not take is refused, and nothing is changed', () => {
  const { paper } = BASELINE.mixed;
  const base = toDocument(paper);
  const reason = (next: EditorDocument, from = base) => {
    const result = applyDocumentChange(paper, next, from);
    return result.status === 'refused' ? result.reason : result.status;
  };
  const withBlocks = (blocks: EditorDocument['blocks']): EditorDocument => ({ ...base, blocks });
  const question = (questionId: string) => ({ id: `q:${questionId}`, kind: 'extension' as const, type: 'school.question', version: 1, data: { questionId } });

  it('made from another state of the paper', () => {
    const older = toDocument({ ...paper, parts: paper.parts.slice(1) });
    expect(reason(base, older)).toBe('stale');
  });
  it('not a document School’s blocks allow', () => {
    expect(reason(withBlocks([...base.blocks, { id: 'q:x', kind: 'extension', type: 'school.question', version: 1, data: { questionId: 'x', answer: 'leak' } }]))).toBe('invalid');
  });
  it('a question before every part, or one the paper does not know, or one twice', () => {
    expect(reason(withBlocks([question('m-q1'), ...base.blocks.filter((block) => block.id !== 'q:m-q1')]))).toBe('structure');
    expect(reason(withBlocks([...base.blocks, question('unknown')]))).toBe('structure');
    const twice = base.blocks.findIndex((block) => block.id === 'q:m-q3');
    expect(reason(withBlocks(base.blocks.toSpliced(twice, 0, { ...question('m-q1'), id: 'q:again' })))).toBe('structure');
  });
  it('formatting beyond what a paper keeps, named, never dropped: a size, a font or room the paper does not take', () => {
    const text = base.blocks.find((block) => block.id === 'free:m-top')!;
    if (text.kind !== 'text') throw new Error('not a text');
    const formatted = { ...text, layout: [{ index: 0, before: 100 }], runs: [{ start: 0, end: 3, pt: 100 }, { start: 3, end: 5, font: 'Papyrus' }] };
    const result = applyDocumentChange(paper, withBlocks(base.blocks.map((block) => (block === text ? formatted : block))), base);
    expect(result.status === 'refused' && [result.reason, result.detail]).toEqual(['paper', 'the paper keeps no before 100, font Papyrus, pt 100']);
  });
  it('a page a paper may not have', () => {
    const page = applyCommand(base, null, { type: 'page', page: { margins: { top: 50, right: 9, bottom: 11, left: 9 } } }, schoolHost);
    if (page.status !== 'done') throw new Error(page.status);
    expect(reason(page.document)).toBe('paper');
  });
});

describe('a change keeps what it does not touch', () => {
  it('the paper’s own parts, questions and unknown fields', () => {
    const paper = { ...BASELINE.mixed.paper, extra: { kept: true } } as ExamPaper;
    const base = toDocument(paper);
    const next = applyCommand(base, { anchor: { blockId: 'free:m-before', whole: true }, focus: { blockId: 'free:m-before', whole: true } }, { type: 'delete' }, schoolHost);
    if (next.status !== 'done') throw new Error(next.status);
    const result = applyDocumentChange(paper, next.document, base);
    if (result.status !== 'done') throw new Error(result.reason);
    expect(result.paper.parts.every((part, index) => part === paper.parts[index])).toBe(true);
    expect((result.paper as ExamPaper & { extra?: unknown }).extra).toEqual({ kept: true });
    expect(result.paper.freeBlocks!.filter((block) => block.id !== 'm-before').every((block) => paper.freeBlocks!.includes(block))).toBe(true);
  });
  it('what the editor writes that a paper keeps: exact spacing and indents, tab stops, words struck or raised, in a text and in a cell, and back the same', () => {
    const paper = BASELINE.mixed.paper;
    const base = toDocument(paper);
    const layout = [{ index: 0, lineSpacing: { pt: 20 }, indentStart: 35.45, indentEnd: 14.2, firstLine: -17.7, tabs: [{ at: 72, kind: 'start' as const, leader: 'dot' as const }, { at: 300, kind: 'decimal' as const }] }];
    const runs = [{ start: 0, end: 3, strike: true as const }, { start: 3, end: 5, script: 'super' as const }];
    const blocks = base.blocks.map((block) => {
      if (block.id === 'free:m-top' && block.kind === 'text') return { ...block, layout, runs };
      if (block.id === 'free:m-grid' && block.kind === 'table') return { ...block, formats: [{ row: 0, column: 0, layout: [{ index: 0, lineSpacing: { lines: 1.15 }, tabs: [{ at: 36, kind: 'center' as const }] }], runs: [{ start: 0, end: 1, script: 'sub' as const }] }] };
      return block;
    });
    const next = { ...base, blocks };
    const result = applyDocumentChange(paper, next, base);
    if (result.status !== 'done') throw new Error(`${result.reason}: ${result.detail}`);
    const top = result.paper.freeBlocks!.find((block) => block.id === 'm-top');
    expect(top).toMatchObject({ layout, runs });
    expect(toDocument(result.paper).blocks).toEqual(next.blocks);
  });
  it('a page within a paper’s limits', () => {
    const paper = BASELINE.mixed.paper;
    const base = toDocument(paper);
    const next = applyCommand(base, null, { type: 'page', page: { margins: { top: 15, right: 12, bottom: 15, left: 12 }, footer: 'Bonne chance' } }, schoolHost);
    if (next.status !== 'done') throw new Error(next.status);
    const result = applyDocumentChange(paper, next.document, base);
    if (result.status !== 'done') throw new Error(result.reason);
    expect(result.paper.header.page).toMatchObject({ margins: { top: 15, right: 12, bottom: 15, left: 12 }, footer: 'Bonne chance' });
    expect(toDocument(result.paper).page).toEqual(next.document.page);
  });
});
