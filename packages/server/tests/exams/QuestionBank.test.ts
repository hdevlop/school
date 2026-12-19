import { describe, expect, it } from 'bun:test';
import { EXAM_BANK_LIMITS, EXAM_PAPER_LIMITS, examBankTitle } from '@sms/contracts';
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

  it('saves an exercise with its free writing, each block at a place of its part', () => {
    const block = { id: 'b1', kind: 'text', partId: 'p1', beforeQuestionId: 'q1', paragraphs: ['Observe le tableau.'], layout: [{ index: 0, points: 2 }] };
    const area = { id: 'b2', kind: 'lines', partId: 'p1', beforeQuestionId: null, count: 4, ruling: 'dotted' };
    const part = { id: 'p1', title: 'Exercice 1', planned: 0, questions: [question] };
    const exercise = (change: Record<string, unknown> = {}) => save({ question: undefined, exercise: { part, text: null, blocks: [block, area], ...change } });
    expect(saveBankQuestionDto.parse(exercise()).exercise?.blocks).toHaveLength(2);
    // Writing alone is an exercise too; nothing at all is not.
    expect(saveBankQuestionDto.safeParse(exercise({ part: { ...part, questions: [] }, blocks: [area] })).success).toBe(true);
    expect(saveBankQuestionDto.safeParse(exercise({ part: { ...part, questions: [] }, blocks: [] })).success).toBe(false);
    // Of another part, before the paper's parts, or before a question it does not have.
    for (const partId of ['p2', null]) expect(saveBankQuestionDto.safeParse(exercise({ blocks: [{ ...area, partId }] })).success).toBe(false);
    expect(saveBankQuestionDto.safeParse(exercise({ blocks: [{ ...block, beforeQuestionId: 'q9' }] })).success).toBe(false);
  });

  it('saves a selection of writing of no part, as a paper keeps its own', () => {
    const block = { id: 'b1', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: ['Écris la date.'], runs: [{ start: 0, end: 5, bold: true }] };
    const selection = (blocks: unknown[]) => saveBankQuestionDto.safeParse(save({ question: undefined, selection: { blocks } }));
    expect(selection([block]).success).toBe(true);
    expect(selection([]).success).toBe(false);
    expect(selection([block, block]).success).toBe(false);
    expect(selection([{ ...block, partId: 'p1' }]).success).toBe(false);
    expect(selection([{ ...block, runs: [{ start: 0, end: 500, bold: true }] }]).success).toBe(false);
    // More pictures than a paper takes: refused, never cut.
    const picture = { kind: 'image', partId: null, beforeQuestionId: null, src: 'data:image/png;base64,AAAA', width: 50, ratio: 1, align: 'center' };
    const pictures = (count: number) => Array.from({ length: count }, (_, index) => ({ ...picture, id: `i${index}` }));
    expect(selection(pictures(EXAM_PAPER_LIMITS.images)).success).toBe(true);
    expect(selection(pictures(EXAM_PAPER_LIMITS.images + 1)).success).toBe(false);
  });

  it('saves a paper as a template, checked as a paper is, and one content at a time', () => {
    const template = {
      version: 1, title: '', language: 'fr',
      header: { kind: 'local', subject: '', level: '', session: '', duration: '', direction: '', school: '', totalPoints: 20, finalScale: 20, page: { orientation: 'landscape' } },
      text: { none: true, title: '', body: '' }, parts: [],
    };
    const parsed = saveBankQuestionDto.parse(save({ question: undefined, template }));
    expect(parsed.template?.header.page).toEqual({ orientation: 'landscape' });
    expect(saveBankQuestionDto.safeParse(save({ question: undefined, template: { ...template, version: 2 } })).success).toBe(false);
    expect(saveBankQuestionDto.safeParse(save({ template })).success).toBe(false);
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
