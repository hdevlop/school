import { describe, expect, it } from 'bun:test';
import { questionRuns, type ExamPaper, type ExamPaperQuestion, type FreeBlock } from '@sms/contracts';
import { createPart, createQuestion, emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { includeWriting, withBoxes } from '@/features/Exams/paper/config/includeWriting';

const text = (id: string, beforeQuestionId: string | null, paragraphs: string[], more = {}): FreeBlock => ({ id, kind: 'text', partId: 'p', beforeQuestionId, paragraphs, ...more });
const q = (id: string, prompt: string, more: Partial<ExamPaperQuestion> = {}) => createQuestion('short_answer', { id, prompt, points: 2, ...more });
const paperOf = (questions: ExamPaperQuestion[], freeBlocks: FreeBlock[]): ExamPaper => ({ ...emptyPaper(), parts: [{ ...createPart('Partie', 10, questions), id: 'p' }], freeBlocks });
const at = (id: string, beforeQuestionId: string | null, start: number, end = start) => ({ partId: 'p', beforeQuestionId, id, start, end });
const image = { src: 'data:image/png;base64,AAAA', width: 40 };
/** The words of each question, and the writing left. */
const left = (result: ReturnType<typeof includeWriting>) => ('refused' in result ? result.refused
  : [result.paper.parts[0].questions.map(({ prompt }) => prompt), result.paper.freeBlocks!.map((block) => (block.kind === 'text' ? [block.beforeQuestionId, ...block.paragraphs] : block.kind))]);

describe('writing beside a question, made part of it', () => {
  it('goes under the question it stands after, over the one it stands before, and nowhere else', () => {
    const paper = paperOf([q('a', 'Un'), q('b', 'Deux')], [text('t', 'b', ['Après un', 'Entre', 'Avant deux'])]);
    expect(left(includeWriting(paper, at('t', 'b', 2)))).toEqual([['Un\nAprès un', 'Deux'], [['b', 'Entre', 'Avant deux']]]);
    expect(left(includeWriting(paper, at('t', 'b', 18)))).toEqual([['Un', 'Avant deux\nDeux'], [['b', 'Après un', 'Entre']]]);
    expect(left(includeWriting(paper, at('t', 'b', 11)))).toBe('beside');
    // All of it: the question over it.
    expect(left(includeWriting(paper, at('t', 'b', 0, 25)))).toEqual([['Un\nAprès un\nEntre\nAvant deux', 'Deux'], []]);
    // Lines or a picture between them: it is not beside it.
    const apart = paperOf([q('a', 'Un')], [{ id: 'l', kind: 'lines', partId: 'p', beforeQuestionId: null, count: 2, ruling: 'dotted' }, text('t', null, ['Loin'])]);
    expect(left(includeWriting(apart, at('t', null, 1)))).toBe('beside');
  });

  it('keeps the looks of both, and the picture between the same words', () => {
    const paper = paperOf([q('a', 'Un gras', { bold: [{ start: 3, end: 7 }], image })], [text('t', null, ['Mot rouge'], { runs: [{ start: 4, end: 9, color: 'dc2626' }] })]);
    const after = includeWriting(paper, at('t', null, 0));
    const [question] = 'paper' in after ? after.paper.parts[0].questions : [];
    expect([question.prompt, question.pictureLine]).toEqual(['Un gras\nMot rouge', 0]);
    expect(questionRuns(question, 'prompt')).toMatchObject([{ start: 3, end: 7, bold: true }, { start: 12, end: 17, color: 'dc2626' }]);
    // Before it: the picture under all the words stays under them, one between two paragraphs between them.
    const over = (more: Partial<ExamPaperQuestion>) => {
      const result = includeWriting(paperOf([q('a', 'Un\nDeux', { image, ...more })], [text('t', 'a', ['Avant'])]), at('t', 'a', 0));
      return 'paper' in result && result.paper.parts[0].questions[0].pictureLine;
    };
    expect([over({}), over({ pictureLine: 0 })]).toEqual([undefined, 1]);
  });

  it('refuses what a question’s words cannot hold, the paper as it was', () => {
    const marked = paperOf([q('a', 'Un')], [text('t', null, ['Vaut 2'], { layout: [{ index: 0, points: 2 }] })]);
    expect(left(includeWriting(marked, at('t', null, 0)))).toBe('points');
    const blanks = paperOf([createQuestion('fill_blank', { id: 'a', prompt: 'Le ____' })], [text('t', null, ['chat'])]);
    expect(left(includeWriting(blanks, at('t', null, 0)))).toBe('type');
    const long = paperOf([q('a', 'x'.repeat(1990))], [text('t', null, ['y'.repeat(3000)])]);
    expect(left(includeWriting(long, at('t', null, 0)))).toBe('room');
  });
});

describe('boxes to tick', () => {
  const boxes = (paragraphs: string[], start: number, end = start) => {
    const result = withBoxes(paperOf([], [text('t', null, paragraphs)]), at('t', null, start, end));
    const [block] = result?.paper.freeBlocks ?? [];
    return result && [(block as { paragraphs: string[] }).paragraphs, result.at.start, result.at.end];
  };
  it('goes before each paragraph selected, and away when they all have one', () => {
    expect(boxes(['Fès', 'Rabat', 'Lire'], 1, 7)).toEqual([['☐ Fès', '☐ Rabat', 'Lire'], 3, 11]);
    expect(boxes(['☐ Fès', 'Rabat'], 0, 11)).toEqual([['☐ Fès', '☐ Rabat'], 0, 13]);
    expect(boxes(['☐ Fès', '☐ Rabat'], 0, 13)).toEqual([['Fès', 'Rabat'], 0, 9]);
    // The caret alone: its paragraph, an empty one too.
    expect(boxes(['Fès', 'Rabat'], 6)).toEqual([['Fès', '☐ Rabat'], 8, 8]);
    expect(boxes([''], 0)).toEqual([['☐ '], 2, 2]);
    // Ending where the next paragraph begins: nothing of that one.
    expect(boxes(['Fès', 'Rabat'], 0, 4)).toEqual([['☐ Fès', 'Rabat'], 2, 6]);
  });
});
