import { describe, expect, it } from 'bun:test';
import type { ExamPaper, ExamPaperQuestion } from '@sms/contracts';
import { applyCommand, checkDocument, copySelection, type DocumentSelection, type EditorCommand, type EditorDocument } from 'najm-editor';
import { applyNativeChange, askId, nativeHost, nativeQuestions, toNativeDocument } from '@/features/Exams/paper/adapter/nativePrompts';
import { createPart, createQuestion, emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { BASELINE } from '../baseline/papers';

/** F4a, a trial: the words of short answers as the editor's own text, each change taken back into the paper as it is stored. */
const question = (id: string, prompt: string, more: Partial<ExamPaperQuestion> = {}) => createQuestion('short_answer', { id, prompt, points: 2, lines: 2, expected: `clé ${id}`, ...more });
const A = question('a', 'Calcule 3/4 + 1/2.\nExplique ta réponse.', {
  bold: [{ start: 0, end: 7 }], looks: [{ at: 'prompt', runs: [{ start: 8, end: 11, color: 'ff0000' }] }, { at: 'expected', runs: [{ start: 0, end: 3, color: '00ff00' }] }],
});
const B = question('b', 'Écris une phrase.', { points: 3 });
const paperOf = (freeBlocks: ExamPaper['freeBlocks'] = []): ExamPaper => ({ ...emptyPaper({ language: 'fr' }), parts: [{ ...createPart('Partie', 10, [A, B]), id: 'p' }], freeBlocks });
const free = (id: string, words: string, beforeQuestionId: string) => ({ id, kind: 'text' as const, partId: 'p', beforeQuestionId, paragraphs: [words] });

const [a, b] = [askId('a'), askId('b')];
const at = (blockId: string, start: number, end = start): DocumentSelection => ({ blockId, start, end });
const across = (from: number, to: number): DocumentSelection => ({ anchor: { blockId: a, offset: from }, focus: { blockId: b, offset: to } });
const whole = (blockId: string): DocumentSelection => ({ anchor: { blockId, whole: true }, focus: { blockId, whole: true } });
const rest = 'q:a';

function written(paper: ExamPaper, ...steps: [DocumentSelection | null, EditorCommand][]) {
  const ids = nativeQuestions(paper);
  let document = toNativeDocument(paper, ids);
  for (const [place, command] of steps) {
    const result = applyCommand(document, place, command, nativeHost);
    if (result.status !== 'done') throw new Error(`${command.type}: ${JSON.stringify(result)}`);
    document = result.document;
  }
  return applyNativeChange({ owner: 'x', paper }, { document, from: { owner: 'x', paper } }, ids);
}
function paperAfter(paper: ExamPaper, ...steps: Parameters<typeof written>[1][]) {
  const result = written(paper, ...steps);
  if (result.status !== 'done') throw new Error(`${result.reason}: ${result.detail}`);
  return result.paper;
}
const questionsOf = (paper: ExamPaper) => paper.parts.flatMap((part) => part.questions);
const freeWords = (paper: ExamPaper) => (paper.freeBlocks ?? []).map((block) => [block.beforeQuestionId, block.kind === 'text' ? block.paragraphs.join('|') : block.kind]);

describe('a question’s words as ordinary text', () => {
  it('opens and saves unchanged as the very same paper, whatever its words', () => {
    for (const { paper } of Object.values(BASELINE)) {
      const all = { ...paper, parts: paper.parts.map((part) => ({ ...part, questions: part.questions.map((item) => ({ ...item, type: 'short_answer' as const })) })) };
      for (const each of [paper, all]) {
        const ids = nativeQuestions(each, 99);
        const document = JSON.parse(JSON.stringify(toNativeDocument(each, ids))) as EditorDocument;
        expect(checkDocument(document, nativeHost)).toEqual([]);
        const result = applyNativeChange({ owner: 'x', paper: each }, { document, from: { owner: 'x', paper: each } }, ids);
        expect(result.status === 'done' && !result.changed && result.paper).toBe(each);
      }
    }
  });

  it('holds the words alone: no answer enters the document', () => {
    expect(JSON.stringify(toNativeDocument(paperOf(), new Set(['a', 'b'])))).not.toContain('clé');
  });

  it('typing keeps the looks of the words, of the key, and the other question untouched', () => {
    const paper = paperOf();
    const [one, two] = questionsOf(paperAfter(paper, [at(a, 7), { type: 'insertText', text: 'z' }]));
    expect(one).toEqual({ ...A, prompt: 'Calculez 3/4 + 1/2.\nExplique ta réponse.', bold: [{ start: 0, end: 8 }], looks: [{ at: 'expected', runs: [{ start: 0, end: 3, color: '00ff00' }] }, { at: 'prompt', runs: [{ start: 9, end: 12, color: 'ff0000' }] }] });
    expect(two).toBe(questionsOf(paper)[1]);
  });

  it('a new line in a prompt is a line of the prompt', () => {
    expect(questionsOf(paperAfter(paperOf(), [at(b, 17), { type: 'breakParagraph' }], [at(b, 18), { type: 'insertText', text: 'Encore.' }]))[1].prompt).toBe('Écris une phrase.\nEncore.');
  });

  it('formatting goes from one prompt to the next', () => {
    const [one, two] = questionsOf(paperAfter(paperOf(), [across(19, 5), { type: 'format', format: { toggle: 'italic' } }]));
    expect([one.italic, two.italic]).toEqual([[{ start: 19, end: 39 }], [{ start: 0, end: 5 }]]);
  });

  it('two questions copied keep their words, their marks and their answers', () => {
    const paper = paperOf();
    const document = toNativeDocument(paper, new Set(['a', 'b']));
    const copied = copySelection(document, { anchor: { blockId: a, offset: 0 }, focus: { blockId: 'q:b', whole: true } }, nativeHost)!;
    const all = questionsOf(paperAfter(paper, [{ before: null }, { type: 'insertContent', content: copied.content }]));
    expect(all.map(({ prompt, points, expected }) => [prompt, points, expected])).toEqual([A, B, A, B].map(({ prompt, points, expected }) => [prompt, points, expected]));
    expect(new Set(all.map(({ id }) => id)).size).toBe(4);
  });
});

/** What F3 has to decide, or to bridge: what happens today, so that a change of it is seen. */
describe('what the paper’s format cannot say of a question’s words', () => {
  it('no alignment, list or indent of a prompt: refused, nothing is lost', () => {
    for (const paragraph of [{ align: 'center' }, { list: 'bullet' }, { indent: 1 }] as const) {
      expect(written(paperOf(), [at(b, 5), { type: 'format', format: { paragraph } }])).toMatchObject({ status: 'refused', reason: 'format' });
    }
  });

  it('a table put inside a prompt takes its words out of the question', () => {
    const after = paperAfter(paperOf(), [at(b, 5), { type: 'insertTable', rows: 2, columns: 2 }]);
    expect(questionsOf(after)[1].prompt).toBe('');
    expect(freeWords(after)).toEqual([['b', 'Écris'], ['b', 'table'], ['b', ' une phrase.']]);
  });

  it('two prompts joined leave the second question alone, with its own marks and answer', () => {
    const left = questionsOf(paperAfter(paperOf(), [across(8, 6), { type: 'delete' }]));
    expect(left.map(({ id, prompt, points, expected }) => [id, prompt, points, expected])).toEqual([['b', 'Calcule une phrase.', 3, 'clé b']]);
  });

  it('Backspace at the start of a prompt joins its words to the text before, and empties the question', () => {
    const after = paperAfter(paperOf([free('g', 'Entre les deux.', 'b')]), [at(b, 0), { type: 'delete', direction: -1 }]);
    expect([questionsOf(after)[1].prompt, freeWords(after)]).toEqual(['', [['b', 'Entre les deux.Écris une phrase.']]]);
  });

  it('the rest of a question deleted leaves its words as ordinary text', () => {
    const after = paperAfter(paperOf(), [whole(rest), { type: 'delete' }]);
    expect([questionsOf(after).map(({ id }) => id), freeWords(after)]).toEqual([['b'], [['b', 'Calcule 3/4 + 1/2.|Explique ta réponse.']]]);
  });

  it('a line with its own picture stays a field of School’s', () => {
    const paper = paperOf();
    paper.parts[0] = { ...paper.parts[0], questions: [{ ...A, linePictures: ['data:image/png;base64,AAAA', ''] }, B] };
    expect([...nativeQuestions(paper)]).toEqual(['b']);
  });
});
