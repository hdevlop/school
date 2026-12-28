import { describe, expect, it } from 'bun:test';
import type { ExamPaper, ExamPaperQuestion, FreeBlock } from '@sms/contracts';
import { applyCommand, type EditorCommand } from 'najm-editor';
import { applyDocumentChange } from '@/features/Exams/paper/adapter/applyDocumentChange';
import { schoolHost } from '@/features/Exams/paper/adapter/schoolHost';
import { toDocument } from '@/features/Exams/paper/adapter/toDocument';
import { questionMoved } from '@/features/Exams/paper/adapter/usePaperDocument';
import { createPart, createQuestion, emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { paperUnits } from '@/features/Exams/paper/config/paperSpan';

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const q = (id: string, change: Partial<ExamPaperQuestion> = {}) => ({ ...createQuestion('short_answer', { prompt: `Question ${id}`, points: 1 }), id, lines: 0, ...change });
const at = (beforeQuestionId: string | null, partId = 'p') => ({ partId, beforeQuestionId });
const picture = (id: string, place: ReturnType<typeof at>): FreeBlock => ({ id, kind: 'image', ...place, src: PIXEL, width: 40, ratio: 1, align: 'center' });
const text = (id: string, place: ReturnType<typeof at>, ...paragraphs: string[]): FreeBlock => ({ id, kind: 'text', ...place, paragraphs });
const paperOf = (parts: Record<string, ExamPaperQuestion[]>, freeBlocks: FreeBlock[]): ExamPaper => ({
  ...emptyPaper({ header: { kind: 'continuous' } }), freeBlocks,
  parts: Object.entries(parts).map(([id, questions]) => ({ ...createPart('', 0, questions), id })),
});
const read = (paper: ExamPaper) => paperUnits(paper).map((unit) => (unit.kind === 'title' ? `[${unit.part.id}]` : unit.kind === 'question' ? unit.question.id
  : unit.block.kind === 'text' ? `“${unit.block.paragraphs.join('/')}”` : unit.block.id)).join(' ');

/** A block dragged by its grip and dropped before another, as the editor runs it and School takes it back. */
function dragged(paper: ExamPaper, blockId: string, before: string | null, offset?: number) {
  const document = toDocument(paper);
  const selection = { anchor: { blockId, whole: true }, focus: { blockId, whole: true } } as const;
  const command: EditorCommand = { type: 'move', blockId, to: offset === undefined ? { before } : { before: before!, offset } };
  const result = applyCommand(document, selection, command, schoolHost);
  if (result.status !== 'done') throw new Error(result.status);
  const applied = applyDocumentChange({ owner: 'exams:one', paper }, { document: result.document, from: { owner: 'exams:one', paper }, moved: questionMoved(result.document, result) });
  if (applied.status !== 'done') throw new Error(applied.detail);
  return applied;
}
const drop = (...args: Parameters<typeof dragged>) => read(dragged(...args).paper);

const three = () => paperOf({ p: [q('one'), q('two'), q('three')] }, [picture('d1', at('two')), picture('d2', at('three'))]);

describe('a question dragged on the sheet', () => {
  it('takes the drawing under it along, wherever it is dropped', () => {
    expect(drop(three(), 'q:one', null)).toBe('[p] two d2 three one d1');
    expect(drop(three(), 'q:one', 'q:three')).toBe('[p] two d2 one d1 three');
    expect(drop(three(), 'q:two', 'q:one')).toBe('[p] two d2 one d1 three');
    const parts = paperOf({ p: [q('one'), q('two')], r: [q('far')] }, [picture('d1', at('two'))]);
    expect(drop(parts, 'q:one', 'q:far')).toBe('[p] two [r] one d1 far');
  });

  it('lands after the drawing of the question it is dropped under, never between them', () => {
    expect(drop(three(), 'q:three', 'free:d1')).toBe('[p] one d1 three two d2');
    expect(drop(three(), 'q:one', 'free:d2')).toBe('[p] two d2 one d1 three');
  });

  it('stays where it was, dropped on its own drawing’s other side', () => {
    const paper = three();
    expect(dragged(paper, 'q:one', 'q:two')).toEqual({ status: 'done', paper, changed: false });
  });

  it('leaves the drawing where the teacher drags the drawing itself', () => {
    expect(drop(three(), 'free:d1', 'q:one')).toBe('[p] d1 one two d2 three');
    expect(drop(three(), 'free:d1', 'q:three')).toBe('[p] one two d2 d1 three');
    expect(drop(three(), 'free:d2', 'q:two')).toBe('[p] one d1 d2 two three');
  });

  it('is found by the question it is, whatever its block is called', () => {
    const arabic = paperOf({ p: [q('سؤال'), q('two')] }, [picture('d1', at('two'))]);
    const block = toDocument(arabic).blocks.find((item) => item.kind === 'extension' && JSON.stringify(item.data).includes('سؤال'))!;
    expect(block.id).toStartWith('encoded:');
    expect(drop(arabic, block.id, null)).toBe('[p] two سؤال d1');
  });
});

describe('a head dragged on the sheet', () => {
  const group = () => paperOf({ p: [q('first'), q('head'), q('a', { sub: true }), q('b', { sub: true }), q('last')] }, [
    text('w', at('head'), 'Avant'), picture('dhead', at('a')), text('say', at('b'), 'Observe'), picture('db', at('last')), text('next', at('last'), 'Ensuite'),
  ]);

  it('takes its sub-questions and all that stands among them', () => {
    expect(read(group())).toBe('[p] first “Avant” head dhead a “Observe” b db “Ensuite” last');
    expect(drop(group(), 'q:head', 'q:first')).toBe('[p] head dhead a “Observe” b db first “Avant” “Ensuite” last');
    expect(drop(group(), 'q:head', null)).toBe('[p] first “Avant” “Ensuite” last head dhead a “Observe” b db');
  });

  it('takes the words under it the editor joined to those before it', () => {
    const paper = paperOf({ p: [q('head'), q('a', { sub: true }), q('last')] }, [text('w', at('head'), 'Avant'), text('say', at('a'), 'Observe')]);
    expect(drop(paper, 'q:head', null)).toBe('[p] “Avant” last head “Observe” a');
    expect(drop(paper, 'q:head', 'free:w')).toBe('[p] head “Observe” a “Avant” last');
  });

  it('takes no question in among its own, even dropped in the middle of its words', () => {
    expect(drop(group(), 'q:first', 'q:b')).toBe('[p] “Avant” head dhead a “Observe” b db first “Ensuite” last');
    expect(drop(group(), 'q:last', 'free:dhead')).toBe('[p] first “Avant” head dhead a “Observe” b db last “Ensuite”');
    const long = { ...group(), freeBlocks: group().freeBlocks!.map((block) => (block.id === 'say' ? text('say', at('b'), 'Un', 'Deux') : block)) };
    expect(drop(long, 'q:last', 'free:say', 3)).toBe('[p] first “Avant” head dhead a “Un” “Deux” b db last “Ensuite”');
    expect(dragged(long, 'q:head', 'free:say', 3).changed).toBe(false);
  });

  it('keeps a sub-question among its own head’s, its drawing with it', () => {
    expect(drop(group(), 'q:b', 'q:a')).toBe('[p] first “Avant” head dhead b db a “Observe” “Ensuite” last');
    expect(dragged(group(), 'q:b', 'q:first').changed).toBe(false);
    expect(dragged(group(), 'q:b', null).changed).toBe(false);
  });
});
