import { describe, expect, it } from 'bun:test';
import type { ExamPaper, FreeBlock, FreeTextBlock } from '@sms/contracts';
import { createPart, createQuestion, emptyPaper, paperPoints } from '@/features/Exams/paper/config/examPaperModel';
import { writingAt } from '@/features/Exams/paper/config/paperFreeText';
import { freeValue } from '@/features/Exams/paper/config/writingFormat';
import { convertSource, convertWriting, guessConvertType, proposeQuestion } from '@/features/Exams/paper/config/writingQuestion';

const text = (id: string, paragraphs: string[], extra: Partial<FreeTextBlock> = {}): FreeTextBlock =>
  ({ kind: 'text', id, partId: null, beforeQuestionId: null, paragraphs, ...extra });

function paperWith(blocks: FreeBlock[], parts: ExamPaper['parts'] = []): ExamPaper {
  return { ...emptyPaper({ header: { kind: 'continuous' } }), parts, freeBlocks: blocks };
}

/** The caret somewhere in the words `inside` of block `id`. */
function caretIn(paper: ExamPaper, id: string, inside: string) {
  const block = paper.freeBlocks!.find((item) => item.id === id)!;
  const at = freeValue(block).indexOf(inside);
  return { partId: block.partId, beforeQuestionId: block.beforeQuestionId, id, start: at, end: at };
}
function selected(paper: ExamPaper, id: string, words: string) {
  const block = paper.freeBlocks!.find((item) => item.id === id)!;
  const at = freeValue(block).indexOf(words);
  return { partId: block.partId, beforeQuestionId: block.beforeQuestionId, id, start: at, end: at + words.length };
}

describe('a calculation between two paragraphs', () => {
  const paper = paperWith([text('w', ['Exercice 1', 'Calcule : 245 + 378 = ……', 'Bon courage !'], { layout: [{ index: 1, points: 2 }] })]);
  const source = convertSource(paper, caretIn(paper, 'w', '245'))!;

  it('takes its whole paragraph and its points', () => {
    expect(source.text).toBe('Calcule : 245 + 378 = ……');
    expect(source.points).toBe(2);
  });

  it('becomes operations: the instruction kept, the operation taken out', () => {
    expect(guessConvertType(source)).toBe('operations');
    const { question, notes } = proposeQuestion(source, 'operations', { recognise: true });
    expect(question.type).toBe('operations');
    expect(question.prompt).toBe('Calcule :');
    expect(question.pairs.map((pair) => pair.left)).toEqual(['245 + 378']);
    expect(question.points).toBe(2);
    expect(notes).toContainEqual({ kind: 'pointsMoved', points: 2 });
  });

  it('stands between the paragraphs, the score unchanged', () => {
    const proposal = proposeQuestion(source, 'operations', { recognise: true });
    const next = convertWriting(paper, source, proposal)!;
    expect(paperPoints(next)).toBe(paperPoints(paper));
    expect(next.parts).toHaveLength(1);
    expect(next.parts[0].questions.map((q) => q.id)).toEqual([proposal.question.id]);
    const opening = writingAt(next, null) as FreeTextBlock[];
    expect(opening.map((block) => block.paragraphs)).toEqual([['Exercice 1']]);
    const after = writingAt(next, next.parts[0].id) as FreeTextBlock[];
    expect(after.map((block) => block.paragraphs)).toEqual([['Bon courage !']]);
    expect(after[0].layout ?? []).toEqual([]);
  });

  it('is refused once the writing changed', () => {
    const proposal = proposeQuestion(source, 'operations', { recognise: true });
    const edited = paperWith([text('w', ['Exercice 1', 'Calcule : 245 + 379 = ……', 'Bon courage !'])]);
    expect(convertWriting(edited, source, proposal)).toBeNull();
  });
});

describe('without recognition', () => {
  const paper = paperWith([text('w', ['Quelle est la capitale ? (1 pt)', 'a) Paris'], { runs: [{ start: 12, end: 20, bold: true }] })]);
  const source = convertSource(paper, selected(paper, 'w', 'Quelle est la capitale ? (1 pt)\na) Paris'))!;

  it('keeps every word as written, and its bold', () => {
    const { question } = proposeQuestion(source, 'short_answer', { recognise: false });
    expect(question.prompt).toBe('Quelle est la capitale ? (1 pt)\na) Paris');
    expect(question.bold).toEqual([{ start: 12, end: 20 }]);
    expect(question.points).toBe(1);
  });
});

describe('multiple choice', () => {
  const paper = paperWith([text('w', ['2) Quelle est la capitale ?', 'a) Paris *', 'b) Rome', 'c) Madrid (1,5 pt)'])]);
  const source = convertSource(paper, selected(paper, 'w', freeValue(paper.freeBlocks![0] as FreeTextBlock)))!;

  it('reads the answers, the correct one, the typed points and the number', () => {
    expect(guessConvertType(source)).toBe('mcq');
    const { question, notes } = proposeQuestion(source, 'mcq', { recognise: true });
    expect(question.prompt).toBe('Quelle est la capitale ?');
    expect(question.choices.map((choice) => choice.text)).toEqual(['Paris', 'Rome', 'Madrid']);
    expect(question.correctChoiceId).toBe(question.choices[0].id);
    expect(question.points).toBe(1.5);
    expect(notes).toContainEqual({ kind: 'number', text: '2)' });
  });

  it('keeps every word in the instruction when no answer is found', () => {
    const plain = paperWith([text('w', ['Explique pourquoi le ciel est bleu.'])]);
    const { question, notes } = proposeQuestion(convertSource(plain, caretIn(plain, 'w', 'ciel'))!, 'mcq', { recognise: true });
    expect(question.prompt).toBe('Explique pourquoi le ciel est bleu.');
    expect(notes).toContainEqual({ kind: 'noChoices' });
  });
});

describe('a short answer with its answer area', () => {
  const paper = paperWith([
    text('w', ['Explique pourquoi.'], { layout: [{ index: 0, points: 3 }] }),
    { kind: 'lines', id: 'l', partId: null, beforeQuestionId: null, count: 4, ruling: 'seyes' },
    text('z', ['Suite']),
  ]);
  const source = convertSource(paper, caretIn(paper, 'w', 'pourquoi'))!;

  it('takes the area once: its lines become the question’s', () => {
    const proposal = proposeQuestion(source, 'short_answer', { recognise: false });
    expect(proposal.takesArea).toBe(true);
    expect(proposal.question.lines).toBe(4);
    expect(proposal.question.ruling).toBe('seyes');
    const next = convertWriting(paper, source, proposal)!;
    expect(next.freeBlocks!.some((block) => block.id === 'l')).toBe(false);
    expect(paperPoints(next)).toBe(3);
    expect((writingAt(next, next.parts[0].id) as FreeTextBlock[]).map((block) => block.paragraphs)).toEqual([['Suite']]);
  });

  it('leaves the area for another type', () => {
    const proposal = proposeQuestion(source, 'mcq', { recognise: false });
    expect(proposal.takesArea).toBe(false);
    expect(convertWriting(paper, source, proposal)!.freeBlocks!.some((block) => block.id === 'l')).toBe(true);
  });
});

describe('words selected inside a paragraph', () => {
  const paper = paperWith([text('w', ['Lis. Calcule 3 + 4. Puis écris.'], { layout: [{ index: 0, points: 3, pageBreak: true }] })]);
  const source = convertSource(paper, selected(paper, 'w', 'Calcule 3 + 4.'))!;

  it('leaves the paragraph’s points and page break before the question, never twice', () => {
    expect(source.points).toBeUndefined();
    const next = convertWriting(paper, source, proposeQuestion(source, 'short_answer', { recognise: false }))!;
    const [head] = writingAt(next, null) as FreeTextBlock[];
    const [tail] = writingAt(next, next.parts[0].id) as FreeTextBlock[];
    expect(head.paragraphs).toEqual(['Lis. ']);
    expect(head.layout).toEqual([{ index: 0, points: 3, pageBreak: true }]);
    expect(tail.paragraphs).toEqual([' Puis écris.']);
    expect(tail.layout ?? []).toEqual([]);
  });
});

describe('a selection between questions', () => {
  const q1 = createQuestion('short_answer', { prompt: 'Un' });
  const q2 = createQuestion('short_answer', { prompt: 'Deux' });
  const part = { ...createPart('Exercice', 0, [q1, q2]), id: 'p' };
  const paper = paperWith([{ ...text('w', ['Avant', 'Calcule 12 × 4', 'Après']), partId: 'p', beforeQuestionId: q2.id }], [part]);
  const source = convertSource(paper, caretIn(paper, 'w', '12'))!;

  it('puts the question there, the words before and after around it', () => {
    const proposal = proposeQuestion(source, 'operations', { recognise: true });
    const next = convertWriting(paper, source, proposal)!;
    expect(next.parts[0].questions.map((q) => q.id)).toEqual([q1.id, proposal.question.id, q2.id]);
    expect((writingAt(next, 'p', proposal.question.id) as FreeTextBlock[]).map((b) => b.paragraphs)).toEqual([['Avant']]);
    expect((writingAt(next, 'p', q2.id) as FreeTextBlock[]).map((b) => b.paragraphs)).toEqual([['Après']]);
  });
});

describe('a selection between a question and its sub-question', () => {
  it('becomes one of them: the sub-question keeps its question', () => {
    const head = createQuestion('short_answer', { prompt: 'Observe' });
    const sub = { ...createQuestion('short_answer', { prompt: 'Cite' }), sub: true };
    const paper = paperWith([{ ...text('w', ['Calcule 3 + 4.']), partId: 'p', beforeQuestionId: sub.id }], [{ ...createPart('', 0, [head, sub]), id: 'p' }]);
    const source = convertSource(paper, caretIn(paper, 'w', 'Calcule'))!;
    const next = convertWriting(paper, source, proposeQuestion(source, 'short_answer', { recognise: false }))!;
    expect(next.parts[0].questions.map((question) => [question.prompt, Boolean(question.sub)])).toEqual([['Observe', false], ['Calcule 3 + 4.', true], ['Cite', true]]);
  });
});

describe('mathematics as a question prints it', () => {
  const paper = paperWith([text('w', ['Calcule x^2 + (3)/(4) et (x+1)/3'])]);
  const source = convertSource(paper, caretIn(paper, 'w', 'Calcule'))!;

  it('raises a power, keeps 3/4 stacked and says which stay in line', () => {
    const { question, notes } = proposeQuestion(source, 'short_answer', { recognise: false });
    expect(question.prompt).toBe('Calcule x² + 3/4 et (x+1)/3');
    expect(notes).toContainEqual({ kind: 'linearMath', text: '(x+1)/3' });
  });
});

describe('recognition preserves the selection', () => {
  function selection(value: string, extra: Partial<FreeTextBlock> = {}) {
    const paper = paperWith([text('w', value.split('\n'), extra)]);
    return { paper, source: convertSource(paper, selected(paper, 'w', value))! };
  }

  it.each(['12 - 5', '12 / 3', '10 - 3 + 4', '12 - (5 + 2)', '12 – 5', '√16 + 2', '2^2 + 3'])('keeps both operands of %s', (operation) => {
    for (const prefix of ['', 'Calcule : ', '1) ']) {
      const { source } = selection(prefix + operation + ' =');
      expect(guessConvertType(source)).toBe('operations');
      const { question } = proposeQuestion(source, 'operations', { recognise: true });
      expect(question.pairs.map((pair) => pair.left)).toEqual([operation.replace('^2', '²')]);
    }
  });

  it.each(['Quelle est la moitié de 12 ?', 'Écris en lettres : 123', 'Écris -4', 'Range : 34 ; 12 ; 45'])('keeps %s as words', (value) => {
    const { source } = selection(value);
    expect(guessConvertType(source)).toBe('short_answer');
    expect(proposeQuestion(source, 'operations', { recognise: true }).question.prompt).toBe(value);
  });

  it('keeps the prompt, signs and correct choice of inline boxes', () => {
    const { source } = selection('Choisis : ☐ -3 ☐ -4 *');
    const { question } = proposeQuestion(source, 'mcq', { recognise: true });
    expect(question.prompt).toBe('Choisis :');
    expect(question.choices.map((item) => item.text)).toEqual(['-3', '-4']);
    expect(question.correctChoiceId).toBe(question.choices[1].id);
  });

  it('never prints which answer is right in another type of question', () => {
    const { source } = selection('Quelle est la capitale ?\na) Rabat *\nb) Paris');
    expect(proposeQuestion(source, 'short_answer', { recognise: true }).question.prompt).toBe('Quelle est la capitale ?\na) Rabat\nb) Paris');
    // Without recognition, the words are the teacher's, exactly as written.
    expect(proposeQuestion(source, 'short_answer', { recognise: false }).question.prompt).toBe(source.text);
  });

  it('keeps the answer marker out of a choice that wraps to the next line', () => {
    const { source } = selection('Choisis\n☐ Paris\n☐ Le\nCaire *');
    const { question } = proposeQuestion(source, 'mcq', { recognise: true });
    expect(question.choices.map((item) => item.text)).toEqual(['Paris', 'Le Caire']);
    expect(question.correctChoiceId).toBe(question.choices[1].id);
  });

  it('keeps every answer marked right, never one of them', () => {
    const { paper, source } = selection('Choisis : ☐ Paris * ☐ Rabat *');
    const proposal = proposeQuestion(source, 'mcq', { recognise: true });
    expect(proposal.refused).toBeUndefined();
    expect(proposal.question).toMatchObject({ correctChoiceId: null, correctChoiceIds: proposal.question.choices.map(({ id }) => id) });
    expect(convertWriting(paper, source, proposal)).not.toBeNull();
  });

  it.each(['a) Le chat', '☐ Le chat'])('keeps a single answer and its continuation in the prompt (%s)', (choice) => {
    const value = 'Question\n' + choice + '\nqui dort.';
    const { source } = selection(value);
    expect(proposeQuestion(source, 'mcq', { recognise: true }).question.prompt).toBe(value);
  });

  it('requires a valid point total before replacing the selection', () => {
    const { paper, source } = selection('A\nB', { layout: [{ index: 0, points: 60 }, { index: 1, points: 60 }] });
    const proposal = proposeQuestion(source, 'short_answer', { recognise: false });
    expect(proposal.refused?.reason).toBe('points');
    expect(convertWriting(paper, source, proposal)).toBeNull();
    expect(convertWriting(paper, source, proposeQuestion(source, 'short_answer', { recognise: false, points: 100 }))).not.toBeNull();
  });

  it('refuses a prompt over the saved formatting range limit', () => {
    const runs = Array.from({ length: 401 }, (_, i) => ({ start: 2 * i, end: 2 * i + 1, bold: true as const }));
    const { paper, source } = selection('ab'.repeat(401), { runs });
    const proposal = proposeQuestion(source, 'short_answer', { recognise: false });
    expect(proposal.refused?.reason).toBe('formatting');
    expect(convertWriting(paper, source, proposal)).toBeNull();
  });
});

describe('limits', () => {
  const many = Array.from({ length: 21 }, (_, i) => `${i + 10} + 1`).join(' ; ');
  const paper = paperWith([text('w', [`Calcule : ${many}`])]);
  const source = convertSource(paper, caretIn(paper, 'w', 'Calcule'))!;

  it('refuses more operations than a question holds, cutting none', () => {
    const proposal = proposeQuestion(source, 'operations', { recognise: true });
    expect(proposal.refused).toEqual({ reason: 'tooMany', max: 20 });
    expect(convertWriting(paper, source, proposal)).toBeNull();
  });

  it('finds nothing in an empty paragraph', () => {
    const blank = paperWith([text('w', ['Titre', '   '])]);
    expect(convertSource(blank, { partId: null, beforeQuestionId: null, id: 'w', start: 7, end: 7 })).toBeNull();
  });
});
