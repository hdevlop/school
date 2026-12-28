import { describe, expect, it } from 'bun:test';
import { strFromU8, unzipSync } from 'fflate';
import type { ExamPaper, ExamPaperQuestion } from '@sms/contracts';
import {
  createPart, createQuestion, duplicateQuestion, emptyPaper, groupEnd, groupPoints, insertPaperQuestion, moveQuestion, moveQuestionBy, paperIssues,
  labelDirection, questionLetters, questionNames, questionNumbers, removeQuestion,
} from '@/features/Exams/paper/config/examPaperModel';
import { convertSource, convertWriting, proposeQuestion } from '@/features/Exams/paper/config/writingQuestion';
import { freeValue } from '@/features/Exams/paper/config/writingFormat';
import { PAPER_CSS } from '@/features/Exams/paper/config/paperDocument';
import { paperDocx } from '@/features/Exams/paper/config/paperDocx';
import { withImportedPaper } from '@/features/Exams/paper/config/paperImport';

const q = (id: string, change: Partial<ExamPaperQuestion> = {}) => ({ ...createQuestion('short_answer', { prompt: `Question ${id}`, points: 1 }), id, ...change });

/** « 1) … 2) Observe. a) … b) … 3) … » in one part. */
function paper(language: ExamPaper['language'] = 'fr'): ExamPaper {
  const part = { ...createPart('', 0, [
    q('one'),
    q('head', { prompt: 'Observe l’image.', points: 0, lines: 0 }),
    q('a', { points: 1, sub: true }),
    q('b', { points: 2, sub: true }),
    q('three'),
  ]), id: 'p' };
  return { ...emptyPaper({ header: { kind: 'continuous' } }), language, parts: [part] };
}

describe('numbers and letters', () => {
  it('gives sub-questions their head’s number and the letters a, b', () => {
    const numbers = questionNumbers(paper());
    expect(['one', 'head', 'a', 'b', 'three'].map((id) => numbers.get(id))).toEqual([1, 2, 2, 2, 3]);
    const letters = questionLetters(paper());
    expect([letters.get('a'), letters.get('b'), letters.get('head')]).toEqual(['a', 'b', undefined]);
  });

  it('letters an Arabic part أ, ب', () => {
    const arabic = paper('ar');
    const part = { ...arabic.parts[0], questions: arabic.parts[0].questions.map((item) => ({ ...item, prompt: 'أجب عن السؤال التالي' })) };
    const letters = questionLetters({ ...arabic, parts: [part] });
    expect([letters.get('a'), letters.get('b')]).toEqual(['أ', 'ب']);
  });

  it('never makes a part’s first question a sub-question', () => {
    const first = { ...paper(), parts: [{ ...paper().parts[0], questions: [q('x', { sub: true }), q('y')] }] };
    expect([...questionNumbers(first).values()]).toEqual([1, 2]);
    expect(questionLetters(first).size).toBe(0);
  });

  it('adds a head’s points and its sub-questions’ for the head', () => {
    expect(groupPoints(paper().parts[0], 1)).toBe(3);
    expect(groupPoints(paper().parts[0], 0)).toBe(1);
  });

  it('asks no points of a head over sub-questions', () => {
    const issues = paperIssues(paper()).filter((issue) => issue.kind === 'question');
    expect(issues.some((issue) => issue.kind === 'question' && issue.questionId === 'head' && issue.issues.includes('points'))).toBe(false);
  });
});

describe('the labels a teacher chooses', () => {
  const choose = (from: ExamPaper, subLabels: ExamPaperQuestion['subLabels']) => ({ ...from, parts: [{ ...from.parts[0], questions: from.parts[0].questions.map((item) => (item.id === 'head' ? { ...item, subLabels } : item)) }] });
  const labels = (from: ExamPaper) => [...questionLetters(from).values()];

  it('take the place of the letters of its language, whatever that is', () => {
    expect(labels(choose(paper(), 'arabic'))).toEqual(['أ', 'ب']);
    expect(labels(choose(paper(), 'digits'))).toEqual(['1', '2']);
    expect(labels(choose(paper('ar'), 'latin'))).toEqual(['a', 'b']);
    expect(labels(choose(paper(), undefined))).toEqual(['a', 'b']);
  });

  it('name a numbered one « 2.1 », never « 21 »', () => {
    const names = questionNames(choose(paper(), 'digits'));
    expect([names.get('head'), names.get('a'), names.get('b')]).toEqual(['2', '2.1', '2.2']);
    expect(questionNames(paper()).get('a')).toBe('2a');
  });

  it('are kept when their head goes, and counted again', () => {
    const next = removeQuestion(choose(paper(), 'arabic'), 'head');
    expect(next.parts[0].questions.map((item) => [item.id, item.sub ?? false, item.subLabels])).toEqual([['one', false, undefined], ['a', false, 'arabic'], ['b', true, undefined], ['three', false, undefined]]);
    expect(labels(next)).toEqual(['أ']);
  });

  it('never run out', () => {
    const many = Array.from({ length: 15 }, (_, index) => q(`s${index}`, { sub: true }));
    for (const style of [undefined, 'latin', 'arabic', 'digits'] as const) {
      const all = labels({ ...paper(), parts: [{ ...paper().parts[0], questions: [q('head', { subLabels: style }), ...many] }] });
      expect(all).toHaveLength(15);
      expect(all.every(Boolean)).toBe(true);
      expect(new Set(all).size).toBe(15);
    }
  });

  it('read from their own side: « a) » stays whole in an Arabic exercise', () => {
    expect(['a', 'أ', 'هـ', '3'].map(labelDirection)).toEqual(['ltr', 'rtl', 'rtl', undefined]);
  });

  it('print in the Word copy', () => {
    const xml = strFromU8(unzipSync(paperDocx(choose(paper(), 'arabic'), { key: true, pictures: new Map(), title: 'T' }).bytes)['word/document.xml']);
    expect(xml).toMatch(/أ\)/u);
    expect(xml).not.toMatch(/>a\)/u);
  });
});

describe('editing a group', () => {
  it('makes a question put between a head and its sub-questions one of them, not one put after the last', () => {
    const inside = insertPaperQuestion(paper(), 'p', q('new'), 'a');
    expect(inside.parts[0].questions.find((item) => item.id === 'new')?.sub).toBe(true);
    const after = insertPaperQuestion(paper(), 'p', q('new'), 'b');
    expect(after.parts[0].questions.find((item) => item.id === 'new')?.sub).toBeUndefined();
  });

  it('lets the first sub-question head the others when its head is taken away', () => {
    const next = removeQuestion(paper(), 'head');
    expect(next.parts[0].questions.map((item) => [item.id, item.sub ?? false])).toEqual([['one', false], ['a', false], ['b', true], ['three', false]]);
  });

  it('puts a head’s copy after its sub-questions', () => {
    const { paper: next, id } = duplicateQuestion(paper(), 'head');
    expect(next.parts[0].questions.map((item) => item.id).indexOf(id!)).toBe(4);
    expect(groupEnd(next.parts[0], 1)).toBe(3);
  });
});

describe('moving a group', () => {
  const order = (next: ExamPaper) => next.parts[0].questions.map((item) => item.id);

  it('moves a head with its sub-questions, past a whole group at a time', () => {
    expect(order(moveQuestionBy(paper(), 'head', -1))).toEqual(['head', 'a', 'b', 'one', 'three']);
    expect(order(moveQuestionBy(paper(), 'head', 1))).toEqual(['one', 'three', 'head', 'a', 'b']);
    expect(order(moveQuestionBy(paper(), 'three', -1))).toEqual(['one', 'three', 'head', 'a', 'b']);
    expect(order(moveQuestionBy(paper(), 'one', 1))).toEqual(['head', 'a', 'b', 'one', 'three']);
  });

  it('moves a sub-question among its group only', () => {
    expect(order(moveQuestionBy(paper(), 'b', -1))).toEqual(['one', 'head', 'b', 'a', 'three']);
    const first = paper();
    expect(moveQuestionBy(first, 'a', -1)).toBe(first);
    expect(moveQuestionBy(first, 'b', 1)).toBe(first);
  });

  it('never drops a question between a head and its sub-questions', () => {
    expect(order(moveQuestion(paper(), 'one', 'p', 1))).toEqual(['head', 'a', 'b', 'one', 'three']);
  });

  it('names a sub-question with its head’s number', () => {
    expect(questionNames(paper()).get('b')).toBe('2b');
  });
});

describe('turning « b) … » into a question', () => {
  it('makes a sub-question of the question before, its letter taken out', () => {
    const base = paper();
    const writing = { kind: 'text' as const, id: 'w', partId: 'p', beforeQuestionId: 'three', paragraphs: ['c) Dessine la pomme.'] };
    const withWriting = { ...base, freeBlocks: [writing] };
    const value = freeValue(writing);
    const source = convertSource(withWriting, { partId: 'p', beforeQuestionId: 'three', id: 'w', start: 0, end: value.length })!;
    const proposal = proposeQuestion(source, 'short_answer', { recognise: true });
    expect(proposal.question).toMatchObject({ prompt: 'Dessine la pomme.', sub: true });
    expect(proposal.notes).toContainEqual({ kind: 'subLetter', text: 'c)' });
    const next = convertWriting(withWriting, source, proposal)!;
    expect(questionLetters(next).get(proposal.question.id)).toBe('c');
  });

  it('leaves answers a), b) to choose as answers', () => {
    const writing = { kind: 'text' as const, id: 'w', partId: null, beforeQuestionId: null, paragraphs: ['a) Paris', 'b) Rome'] };
    const withWriting = { ...emptyPaper({ header: { kind: 'continuous' } }), freeBlocks: [writing] };
    const source = convertSource(withWriting, { partId: null, beforeQuestionId: null, id: 'w', start: 0, end: freeValue(writing).length })!;
    expect(proposeQuestion(source, 'mcq', { recognise: true }).question.sub).toBeUndefined();
  });
});

describe('the Word copy', () => {
  it('prints the letters, the head’s total and no number of their own', () => {
    const document = strFromU8(unzipSync(paperDocx(paper(), { key: false, pictures: new Map(), title: 'Contrôle' }).bytes)['word/document.xml']);
    const text = [...document.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/gu)].map((match) => match[1]).join('');
    expect(text).toContain('2. Observe l’image. (3p)');
    expect(text).toContain('a) Question a (1p)');
    expect(text).toContain('b) Question b (2p)');
    expect(text).toContain('3. Question three');
    expect(text).not.toContain('4. ');
  });
});

describe('the underline of a class test', () => {
  const made = () => {
    const value = paper();
    value.parts[0].questions[3] = { ...value.parts[0].questions[3], underline: [{ start: 0, end: 8 }] };
    return value;
  };

  it('is the instruction’s, never a sub-question’s: only the words the teacher chose', () => {
    expect(PAPER_CSS).toContain('.exam-paper.class-test .q:not(.sub) .q-head:not(.named) .prompt::first-line{text-decoration:underline}');
    const document = strFromU8(unzipSync(paperDocx(made(), { key: false, pictures: new Map(), title: 'Contrôle' }).bytes)['word/document.xml']);
    const underlined = document.split('<w:r>').slice(1).filter((run) => run.includes('<w:u w:val="single"/>')).map((run) => /<w:t[^>]*>([^<]*)<\/w:t>/u.exec(run)?.[1]);
    expect(underlined).toEqual(['Question one', 'Observe l’image.', 'Question', 'Question three']);
  });
});

describe('the AI import', () => {
  it('spreads no points to a head over sub-questions', () => {
    const blank = { ...emptyPaper({ header: { kind: 'continuous', totalPoints: 10 } }) };
    const empty = { type: 'short_answer' as const, points: 0, choices: [], expected: '', lines: 0, sentences: [], pairs: [], table: { columns: [], rows: [] }, example: false,
      mark: 'underline' as const, match: 'line' as const, underline: [], order: [], chart: 'read' as const, figure: null, picture: null, shape: null, review: null };
    const outcome = withImportedPaper(blank, { text: null, parts: [{ title: '', questions: [
      { ...empty, prompt: 'Observe.' },
      { ...empty, prompt: 'Combien ?', sub: true },
      { ...empty, prompt: 'Pourquoi ?', sub: true },
    ] }] });
    const questions = outcome.paper.parts.at(-1)!.questions;
    expect(questions.map((item) => [item.points, item.sub ?? false])).toEqual([[0, false], [5, true], [5, true]]);
  });
});
