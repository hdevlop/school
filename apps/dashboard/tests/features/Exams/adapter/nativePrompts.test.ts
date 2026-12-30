import { describe, expect, it } from 'bun:test';
import type { ExamPaper, ExamPaperQuestion } from '@sms/contracts';
import { applyCommand, checkDocument, copySelection, type DocumentContent, type DocumentSelection, type EditorCommand, type EditorDocument } from 'najm-editor';
import type { NativeEdit } from '@/features/Exams/paper/adapter/nativeEdits';
import { applyNativeChange, nativeHost, nativeQuestions, toNativeDocument } from '@/features/Exams/paper/adapter/nativePrompts';
import { askId } from '@/features/Exams/paper/adapter/nativeWords';
import { createPart, createQuestion, emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { BASELINE } from '../baseline/papers';

/** F4a and F3: the words of short answers as the editor's own text, each change taken back into the paper as it is stored. */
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

/** What a teacher does, one thing after the other, each settled before the next as the editor's are. */
function written(paper: ExamPaper, ...steps: [DocumentSelection | null, EditorCommand][]) {
  let document = toNativeDocument(paper);
  let now = paper;
  let result: ReturnType<typeof applyNativeChange> = { status: 'done', paper, changed: false };
  for (const [before, command] of steps) {
    const made = applyCommand(document, before, command, nativeHost);
    if (made.status !== 'done') throw new Error(`${command.type}: ${JSON.stringify(made)}`);
    const edit: NativeEdit = { base: document, before, after: made.selection, operation: command.type === 'insertContent' ? 'paste' : made.operation };
    result = applyNativeChange({ owner: 'x', paper: now }, { document: made.document, from: { owner: 'x', paper: now } }, edit);
    if (result.status !== 'done') return result;
    now = result.paper;
    document = toNativeDocument(now);
  }
  return result;
}
function paperAfter(paper: ExamPaper, ...steps: Parameters<typeof written>[1][]) {
  const result = written(paper, ...steps);
  if (result.status !== 'done') throw new Error(JSON.stringify(result));
  return result.paper;
}
const questionsOf = (paper: ExamPaper) => paper.parts.flatMap((part) => part.questions);
const freeWords = (paper: ExamPaper) => (paper.freeBlocks ?? []).map((block) => [block.beforeQuestionId, block.kind === 'text' ? block.paragraphs.join('|') : block.kind]);

describe('a question’s words as ordinary text', () => {
  it('opens and saves unchanged as the very same paper, whatever its words', () => {
    for (const { paper } of Object.values(BASELINE)) {
      const all = { ...paper, parts: paper.parts.map((part) => ({ ...part, questions: part.questions.map((item) => ({ ...item, type: 'short_answer' as const })) })) };
      for (const each of [paper, all]) {
        const document = JSON.parse(JSON.stringify(toNativeDocument(each))) as EditorDocument;
        expect(checkDocument(document, nativeHost)).toEqual([]);
        const result = applyNativeChange({ owner: 'x', paper: each }, { document, from: { owner: 'x', paper: each } }, { base: document, before: null, after: null, operation: 'write' });
        expect(result.status === 'done' && !result.changed && result.paper).toBe(each);
      }
    }
  });

  it('holds the words alone: no answer enters the document', () => {
    expect(JSON.stringify(toNativeDocument(paperOf()))).not.toContain('clé');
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
    const document = toNativeDocument(paper);
    const copied = copySelection(document, { anchor: { blockId: a, offset: 0 }, focus: { blockId: 'q:b', whole: true } }, nativeHost)!;
    const all = questionsOf(paperAfter(paper, [{ before: null }, { type: 'insertContent', content: copied.content }]));
    expect(all.map(({ prompt, points, expected }) => [prompt, points, expected])).toEqual([A, B, A, B].map(({ prompt, points, expected }) => [prompt, points, expected]));
    expect(new Set(all.map(({ id }) => id)).size).toBe(4);
  });
});

const PICTURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const C = question('c', 'Au milieu.');
const three = (freeBlocks: ExamPaper['freeBlocks'] = []): ExamPaper => { const paper = paperOf(freeBlocks); return { ...paper, parts: [{ ...paper.parts[0], questions: [A, C, B] }] }; };
const range = (from: [string, number?], to: [string, number?]): DocumentSelection => {
  const point = ([blockId, offset]: [string, number?]) => (offset === undefined ? { blockId, whole: true as const } : { blockId, offset });
  return { anchor: point(from), focus: point(to) };
};
/** The questions left, each with its words, its marks and its answer. */
const left = (paper: ExamPaper) => questionsOf(paper).map(({ id, prompt, points, expected }) => [id, prompt, points, expected]);
const graded = ({ id, points, expected }: ExamPaperQuestion, prompt: string) => [id, prompt, points, expected];
const write = (text: string): EditorCommand => ({ type: 'insertText', text, typed: true });
const remove: EditorCommand = { type: 'delete' };
/** Both ways: from its first end to its last, and back. */
const bothWays = (at: DocumentSelection) => ('anchor' in at ? [at, { anchor: at.focus, focus: at.anchor }] : [at]);

describe('a selection over the words of several questions', () => {
  it('from the middle of one to the middle of the next: each keeps the words not chosen, its marks and its answer', () => {
    for (const at of bothWays(across(8, 6))) {
      expect(left(paperAfter(paperOf(), [at, remove]))).toEqual([graded(A, 'Calcule '), graded(B, 'une phrase.')]);
      expect(left(paperAfter(paperOf(), [at, write('X')]))).toEqual([graded(A, 'Calcule X'), graded(B, 'une phrase.')]);
      expect(left(paperAfter(paperOf(), [at, { type: 'insertText', text: 'un\ndeux', pasted: true }]))).toEqual([graded(A, 'Calcule un\ndeux'), graded(B, 'une phrase.')]);
      expect(left(paperAfter(paperOf(), [at, { type: 'breakParagraph' }]))).toEqual([graded(A, 'Calcule '), graded(B, 'une phrase.')]);
    }
    // The looks of the words left are theirs still.
    expect(questionsOf(paperAfter(paperOf(), [across(8, 6), remove]))[0].bold).toEqual([{ start: 0, end: 7 }]);
  });

  it('takes away the questions it holds whole, and only them', () => {
    const at = range([a, 8], [b, 6]);
    expect(left(paperAfter(three(), [at, remove]))).toEqual([graded(A, 'Calcule '), graded(B, 'une phrase.')]);
    // From the very beginning of the first one, it is chosen whole too: what is written goes on with the words left.
    expect(left(paperAfter(paperOf(), [range([a, 0], [b, 6]), write('X')]))).toEqual([graded(B, 'Xune phrase.')]);
    expect(left(paperAfter(paperOf(), [range([a, 0], ['q:b']), remove]))).toEqual([]);
  });

  it('from free writing into a question, and out of one', () => {
    const paper = paperOf([free('f', 'Avant tout.', 'a'), free('g', 'Entre les deux.', 'b')]);
    const words = (from: ExamPaper) => [left(from).map(([, prompt]) => prompt), freeWords(from)];
    const [full, kept] = [[A.prompt, B.prompt], freeWords(paper)];
    expect(words(paperAfter(paper, [range(['free:f', 5], [a, 8]), write('X')]))).toEqual([[A.prompt.slice(8), full[1]], [['a', 'AvantX'], kept[1]]]);
    expect(words(paperAfter(paper, [range([a, 8], ['free:g', 6]), remove]))).toEqual([['Calcule ', full[1]], [kept[0], ['b', 'les deux.']]]);
    expect(words(paperAfter(paper, [range(['free:f', 5], [b, 6]), remove]))).toEqual([['une phrase.'], [['b', 'Avant']]]);
    expect(words(paperAfter(paper, [range([a, 8], ['free:g', 15]), remove]))).toEqual([['Calcule ', full[1]], [kept[0]]]);
    // The words after what is taken whole stay ordinary ones.
    const picture = { id: 'pic', kind: 'image' as const, partId: 'p', beforeQuestionId: 'b', src: PICTURE, width: 20, ratio: 1, align: 'center' as const };
    const pictured = paperOf([picture, free('g', 'Entre les deux.', 'b')]);
    expect(words(paperAfter(pictured, [range([a, 8], ['free:pic']), remove]))).toEqual([['Calcule ', full[1]], [['b', 'Entre les deux.']]]);
    expect(words(paperAfter(pictured, [range([a, 8], [b, 6]), remove]))).toEqual([['Calcule ', 'une phrase.'], []]);
    // A picture between two texts taken away joins neither to the other.
    expect(words(paperAfter(paperOf([free('g', 'Entre les deux.', 'b'), picture]), [whole('free:pic'), remove]))).toEqual([full, [['b', 'Entre les deux.']]]);
  });

  it('the words of one question alone, and those with its lines, leave the question', () => {
    expect(left(paperAfter(paperOf(), [at(b, 0, 17), remove]))).toEqual([graded(A, A.prompt), graded(B, '')]);
    expect(left(paperAfter(paperOf(), [range([b, 5], ['q:b']), remove]))).toEqual([graded(A, A.prompt), graded(B, 'Écris')]);
  });

  it('only a part of a question’s words copied is words: no second question', () => {
    const paper = paperOf([free('f', 'Avant tout.', 'a')]);
    const copied = copySelection(toNativeDocument(paper), across(20, 5), nativeHost)!;
    const after = paperAfter(paper, [at('free:f', 11), { type: 'insertContent', content: copied.content }]);
    expect([left(after), freeWords(after)]).toEqual([left(paper), [['a', 'Avant tout.xplique ta réponse.|Écris']]]);
    // Into another question's words, they are its own.
    expect(left(paperAfter(paper, [at(b, 17), { type: 'insertContent', content: copied.content }]))[1]).toEqual(graded(B, 'Écris une phrase.xplique ta réponse.\nÉcris'));
  });
});

describe('at the edge of a question’s words', () => {
  it('a key joins them to nothing: the question is chosen first', () => {
    const paper = paperOf([free('g', 'Entre les deux.', 'b')]);
    expect(written(paper, [at(b, 0), { type: 'delete', direction: -1 }])).toEqual({ status: 'boundary', questionId: 'b' });
    expect(written(paper, [at('free:g', 15), { type: 'delete', direction: 1 }])).toEqual({ status: 'boundary', questionId: 'b' });
  });

  it('a blank line before them goes', () => {
    const paper = paperOf([{ ...free('g', '', 'b'), paragraphs: ['Entre les deux.', ''] }]);
    const result = written(paper, [at(b, 0), { type: 'delete', direction: -1 }]);
    expect(result.status === 'done' && [left(result.paper), freeWords(result.paper), result.selection]).toEqual([left(paper), [['b', 'Entre les deux.']], at(b, 0)]);
  });

  it('Enter at their start or their end is a line of the question', () => {
    expect(left(paperAfter(paperOf(), [at(b, 0), { type: 'breakParagraph' }]))[1]).toEqual(graded(B, '\nÉcris une phrase.'));
    expect(left(paperAfter(paperOf(), [at(b, 17), { type: 'breakParagraph' }]))[1]).toEqual(graded(B, 'Écris une phrase.\n'));
    expect(left(paperAfter(paperOf(), [at(b, 5), write('\u2028')]))[1]).toEqual(graded(B, 'Écris\n une phrase.'));
  });
});

describe('a question taken as one thing', () => {
  it('chosen by its lines and deleted, or written over, its words go with it', () => {
    const paper = paperOf([free('g', 'Entre les deux.', 'b')]);
    expect([left(paperAfter(paper, [whole('q:a'), remove])), freeWords(paperAfter(paper, [whole('q:a'), remove]))]).toEqual([[graded(B, B.prompt)], freeWords(paper)]);
    const over = paperAfter(paperOf(), [whole('q:a'), write('X')]);
    expect([left(over), freeWords(over)]).toEqual([[graded(B, B.prompt)], [['b', 'X']]]);
  });

  it('moved by its lines or by its words, it goes whole', () => {
    const swapped = [graded(B, B.prompt), graded(A, A.prompt)];
    const move = (blockId: string, before: string | null): [DocumentSelection, EditorCommand] => [whole(blockId), { type: 'move', blockId, to: { before } }];
    expect(left(paperAfter(paperOf(), move('q:a', null)))).toEqual(swapped);
    expect(left(paperAfter(paperOf(), move('q:b', a)))).toEqual(swapped);
    // Dropped between the words of another one and its lines, it stands after them.
    expect(left(paperAfter(three(), move('q:b', 'q:a')))).toEqual([graded(A, A.prompt), graded(B, B.prompt), graded(C, C.prompt)]);
    // The editor's own step of a paragraph takes no words from their question.
    for (const to of [-1, 1] as const) {
      const result = written(three(), [at('ask:c', 0, 4), { type: 'move', to }]);
      if (result.status !== 'refused') expect(result.status === 'done' && left(result.paper)).toEqual(left(three()));
    }
  });

  it('a table put among its words stands after it; a picture is its own, where it has none', () => {
    for (const offset of [0, 5, 17]) {
      const after = paperAfter(paperOf(), [at(b, offset), { type: 'insertTable', rows: 2, columns: 2 }]);
      expect([left(after)[1], freeWords(after)]).toEqual([graded(B, B.prompt), [[offset ? null : 'b', 'table']]]);
    }
    const after = paperAfter(paperOf(), [at(a, 10), { type: 'insertImage', src: PICTURE, ratio: 1 }]);
    expect([left(after)[0], freeWords(after)]).toEqual([graded(A, A.prompt), []]);
    expect(questionsOf(after)[0].image?.src).toBe(PICTURE);
    const second = paperAfter(after, [at(a, 10), { type: 'insertImage', src: PICTURE, ratio: 1 }]);
    expect([questionsOf(second)[0].image, freeWords(second)]).toEqual([questionsOf(after)[0].image, [['b', 'image']]]);
  });

  it('a picture put between two paragraphs of its words stays there', () => {
    const words = 'Observe.\nDécris.\nConclus.';
    const paper: ExamPaper = { ...paperOf(), parts: [{ ...createPart('Partie', 10, [{ ...A, prompt: words }, B]), id: 'p' }] };
    // At the end of the first, in the middle of the second, at the end of the last: under all of them, nothing is said.
    for (const [offset, line] of [[8, 0], [12, 1], [words.length, undefined]] as const) {
      const [question] = questionsOf(paperAfter(paper, [at(a, offset), { type: 'insertImage', src: PICTURE, ratio: 1 }]));
      expect([question.image?.src, question.pictureLine]).toEqual([PICTURE, line]);
    }
  });

  it('a multiple choice keeps its answers, their IDs and its correction, whatever is done to its words', () => {
    const M = createQuestion('mcq', { id: 'm', prompt: 'Choisis la bonne réponse.', points: 1, choices: [{ id: 'x', text: 'Un' }, { id: 'y', text: 'Deux' }], correctChoiceId: 'y' });
    const paper: ExamPaper = { ...paperOf(), parts: [{ ...createPart('Partie', 10, [A, M, B]), id: 'p' }] };
    const m = askId('m');
    const over = paperAfter(paper, [{ anchor: { blockId: a, offset: 8 }, focus: { blockId: m, offset: 8 } }, { type: 'delete' }]);
    expect(questionsOf(over).map(({ prompt }) => prompt)).toEqual(['Calcule ', 'la bonne réponse.', B.prompt]);
    expect(questionsOf(over)[1]).toEqual({ ...M, prompt: 'la bonne réponse.' });
    expect(questionsOf(paperAfter(paper, [at(m, 7), { type: 'insertText', text: ' vite' }]))[1]).toEqual({ ...M, prompt: 'Choisis vite la bonne réponse.' });
  });
});

describe('what the paper’s format cannot say of a question’s words', () => {
  it('no alignment, list or indent of a prompt: refused, nothing is lost', () => {
    for (const paragraph of [{ align: 'center' }, { list: 'bullet' }, { indent: 1 }] as const) {
      expect(written(paperOf(), [at(b, 5), { type: 'format', format: { paragraph } }])).toMatchObject({ status: 'refused', reason: 'format' });
    }
  });

  it('words pasted there with one of them are kept without it', () => {
    const content: DocumentContent = { blocks: [{ id: 'x', kind: 'text', paragraphs: ['Un', 'Deux'], runs: [{ start: 0, end: 2, bold: true }], layout: [{ index: 0, align: 'center' }, { index: 1, list: 'bullet' }] }] };
    const after = questionsOf(paperAfter(paperOf(), [at(b, 17), { type: 'insertContent', content }]))[1];
    expect([after.prompt, after.bold]).toEqual(['Écris une phrase.\nUn\nDeux', [{ start: 18, end: 20 }]]);
  });

  it('more words than a question takes are refused, whole', () => {
    expect(written(paperOf(), [across(8, 6), { type: 'insertText', text: 'x'.repeat(2001), pasted: true }])).toMatchObject({ status: 'refused', reason: 'paper' });
  });

  it('a line with its own picture stays a field of School’s', () => {
    const paper = paperOf();
    paper.parts[0] = { ...paper.parts[0], questions: [{ ...A, linePictures: ['data:image/png;base64,AAAA', ''] }, B] };
    expect([...nativeQuestions(paper)]).toEqual(['b']);
  });
});
