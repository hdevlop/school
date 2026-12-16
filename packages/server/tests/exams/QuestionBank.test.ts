import { describe, expect, it } from 'bun:test';
import { EXAM_BANK_LIMITS, examBankTitle } from '@sms/contracts';
import { SCHOOL_WIDE_ROLES } from '../../src/auth';
import { bankFiltersDto, changeBankQuestionDto, saveBankQuestionDto } from '../../src/modules/questionBank/QuestionBankDto';
import { canChangeBankQuestion } from '../../src/modules/questionBank/QuestionBankValidator';

const question = {
  id: 'q1', type: 'short_answer', prompt: 'Le chat dort.', points: 1.5, choices: [], correctChoiceId: null, answer: null,
  expected: '', lines: 2, sentences: [],
};
const save = (change: Record<string, unknown> = {}) => ({
  question, title: 'Le chat', subjectId: 'SB01', level: 'CE1', language: 'fr', shared: true, ...change,
});

describe('the question bank', () => {
  it('saves a question as a paper keeps it, its styled words tidied the same way', () => {
    const parsed = saveBankQuestionDto.parse(save({ question: { ...question, bold: [{ start: 3, end: 7 }], italic: [] } }));
    expect(parsed.question.bold).toEqual([{ start: 3, end: 7 }]);
    // An empty run list is not kept, as on a paper.
    expect(parsed.question).not.toHaveProperty('italic');
    expect(parsed.subjectId).toBe('SB01');
  });

  it('refuses what a paper would refuse, and fields the bank does not keep', () => {
    expect(saveBankQuestionDto.safeParse(save({ question: { ...question, image: { src: 'http://x/y.png', width: 50 } } })).success).toBe(false);
    expect(saveBankQuestionDto.safeParse(save({ title: '   ' })).success).toBe(false);
    expect(saveBankQuestionDto.safeParse(save({ title: 'x'.repeat(EXAM_BANK_LIMITS.title + 1) })).success).toBe(false);
    expect(saveBankQuestionDto.safeParse(save({ language: 'en' })).success).toBe(false);
    expect(saveBankQuestionDto.safeParse(save({ authorId: 'someone' })).success).toBe(false);
    expect(saveBankQuestionDto.safeParse(save({ subjectId: null, level: '' })).success).toBe(true);
  });

  it('saves an exercise whole, its reading text with it, and one of a question or an exercise only', () => {
    const exercise = {
      part: { id: 'p1', title: 'Compréhension', planned: 4, questions: [question, { ...question, id: 'q2' }] },
      text: { none: false, title: '', body: 'Le chat dort.', bold: [{ start: 3, end: 7 }], italic: [] },
    };
    const parsed = saveBankQuestionDto.parse(save({ question: undefined, exercise }));
    expect(parsed.exercise?.part.questions).toHaveLength(2);
    expect(parsed.exercise?.text?.bold).toEqual([{ start: 3, end: 7 }]);
    expect(parsed.exercise?.text).not.toHaveProperty('italic');
    expect(saveBankQuestionDto.safeParse(save({ question: undefined, exercise: { ...exercise, text: null } })).success).toBe(true);
    // Both, or neither.
    expect(saveBankQuestionDto.safeParse(save({ exercise })).success).toBe(false);
    expect(saveBankQuestionDto.safeParse(save({ question: undefined })).success).toBe(false);
    // An empty part, or one whose questions share an id.
    expect(saveBankQuestionDto.safeParse(save({ question: undefined, exercise: { ...exercise, part: { ...exercise.part, questions: [] } } })).success).toBe(false);
    expect(saveBankQuestionDto.safeParse(save({ question: undefined, exercise: { ...exercise, part: { ...exercise.part, questions: [question, question] } } })).success).toBe(false);
  });

  it('changes a title or sharing, never nothing', () => {
    expect(changeBankQuestionDto.safeParse({}).success).toBe(false);
    expect(changeBankQuestionDto.safeParse({ shared: false }).success).toBe(true);
    expect(changeBankQuestionDto.safeParse({ title: 'Autre', question }).success).toBe(false);
  });

  it('lists by the filters the builder sends, and no others', () => {
    expect(bankFiltersDto.parse({ level: ' CE1 ', mine: 'true', type: 'mcq' })).toEqual({ level: 'CE1', mine: 'true', type: 'mcq' });
    expect(bankFiltersDto.parse({ kind: 'exercise', sort: 'used' })).toEqual({ kind: 'exercise', sort: 'used' });
    expect(bankFiltersDto.safeParse({ sort: 'oldest' }).success).toBe(false);
    expect(bankFiltersDto.safeParse({ authorId: 'x' }).success).toBe(false);
    expect(bankFiltersDto.safeParse({ q: 'x'.repeat(EXAM_BANK_LIMITS.search + 1) }).success).toBe(false);
  });

  it('lets the author change a question, and management only a shared one', () => {
    const author = { id: 'u1', role: 'teacher' };
    const colleague = { id: 'u2', role: 'teacher' };
    const management = { id: 'u3', role: SCHOOL_WIDE_ROLES[0] };
    expect(canChangeBankQuestion({ authorId: 'u1', shared: false }, author)).toBe(true);
    expect(canChangeBankQuestion({ authorId: 'u1', shared: true }, colleague)).toBe(false);
    expect(canChangeBankQuestion({ authorId: 'u1', shared: true }, management)).toBe(true);
    expect(canChangeBankQuestion({ authorId: 'u1', shared: false }, management)).toBe(false);
    // A shared question whose author's account is gone stays management's to remove.
    expect(canChangeBankQuestion({ authorId: null, shared: true }, management)).toBe(true);
  });

  it('titles a question by its first line, without braces, cut at a word', () => {
    expect(examBankTitle('\n  Complète : le {chat} dort.\nSuite')).toBe('Complète : le chat dort.');
    const long = examBankTitle(`${'mot '.repeat(60)}fin`);
    expect(long.length).toBeLessThanOrEqual(EXAM_BANK_LIMITS.title);
    expect(long.endsWith('…')).toBe(true);
  });
});
