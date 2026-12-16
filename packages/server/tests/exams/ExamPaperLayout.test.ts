import { describe, expect, it } from 'bun:test';
import { EXAM_PAPER_LIMITS } from '@sms/contracts';
import { saveExamPaperDto } from '../../src/modules/exams/ExamPaperDto';

const question = (extra: Record<string, unknown> = {}) => ({
  id: 'q1',
  type: 'writing',
  prompt: 'Écris une phrase.',
  points: 2,
  choices: [],
  correctChoiceId: null,
  answer: null,
  expected: '',
  lines: 2,
  sentences: [],
  ...extra,
});

const HEADER = { kind: 'local', subject: '', level: '', session: '', duration: '', direction: '', school: '', totalPoints: 20, finalScale: 20 };

const save = (header: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => saveExamPaperDto.safeParse({
  paper: {
    version: 1,
    title: '',
    language: 'fr',
    header: { ...HEADER, ...header },
    text: { none: true, title: '', body: '' },
    parts: [{ id: 'p1', title: 'I', planned: 0, questions: [question(extra)] }],
  },
});

describe('a paper’s text size and spacing on save', () => {
  it('keeps a paper saved before them, with neither', () => {
    expect(save().success).toBe(true);
  });

  it('keeps the paper’s size and spacing, and a question’s own size and room after it', () => {
    const result = save({ textSize: 'xlarge', spacing: 'airy' }, { textSize: 'normal', spaceAfter: 3 });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.paper.header).toMatchObject({ textSize: 'xlarge', spacing: 'airy' });
    expect(result.data.paper.parts[0]!.questions[0]).toMatchObject({ textSize: 'normal', spaceAfter: 3 });
  });

  it('refuses a size or a spacing it does not know', () => {
    expect(save({ textSize: '16pt' }).success).toBe(false);
    expect(save({ spacing: 'double' }).success).toBe(false);
    expect(save({}, { textSize: 'huge' }).success).toBe(false);
  });

  it('refuses room after a question below none, past the limit, or in part lines', () => {
    expect(save({}, { spaceAfter: EXAM_PAPER_LIMITS.spaceAfter }).success).toBe(true);
    expect(save({}, { spaceAfter: EXAM_PAPER_LIMITS.spaceAfter + 1 }).success).toBe(false);
    expect(save({}, { spaceAfter: -1 }).success).toBe(false);
    expect(save({}, { spaceAfter: 1.5 }).success).toBe(false);
  });
});

describe('a question’s items per line on save', () => {
  it('keeps one to the limit, and a question saved without', () => {
    for (let perLine = 1; perLine <= EXAM_PAPER_LIMITS.perLine; perLine += 1) {
      expect(save({}, { perLine }).success).toBe(true);
    }
  });

  it('refuses none, past the limit, or a part of one', () => {
    expect(save({}, { perLine: 0 }).success).toBe(false);
    expect(save({}, { perLine: EXAM_PAPER_LIMITS.perLine + 1 }).success).toBe(false);
    expect(save({}, { perLine: 1.5 }).success).toBe(false);
    expect(save({}, { perLine: '2' }).success).toBe(false);
  });
});

describe('a problem’s questions and answer boxes, on save', () => {
  const rows = (box: unknown) => ({ type: 'problem', pairs: [
    { id: 'q1', left: 'Le prix ?', right: '' },
    { id: 'b1', left: '', right: '', box },
    { id: 'b2', left: '', right: '', box },
  ] });

  it('keeps its boxes among its questions, in their order, and rows saved before without', () => {
    const saved = save({}, rows(true));
    expect(saved.success).toBe(true);
    if (saved.success) expect(saved.data.paper.parts[0].questions[0].pairs.map((pair) => pair.box ?? false)).toEqual([false, true, true]);
    expect(save({}, { type: 'problem', pairs: [{ id: 'q1', left: 'Le prix ?', right: '12' }] }).success).toBe(true);
  });

  it('refuses a box marked anything but yes', () => {
    for (const box of [false, 'yes', 1]) expect(save({}, rows(box)).success).toBe(false);
  });
});

describe('where a question’s picture and shape print, on save', () => {
  it('keeps before or after the answer, and a question saved without', () => {
    for (const mediaPlace of ['before', 'after']) expect(save({}, { mediaPlace }).success).toBe(true);
    expect(save({}, {}).success).toBe(true);
  });

  it('refuses a place it does not know', () => {
    expect(save({}, { mediaPlace: 'beside' }).success).toBe(false);
  });
});

describe('a question’s answer lines on save', () => {
  it('keeps dotted or Seyès lines, and a question saved without', () => {
    for (const ruling of ['dotted', 'seyes', 'seyes_large']) expect(save({}, { ruling }).success).toBe(true);
  });

  it('refuses a ruling it does not know', () => {
    expect(save({}, { ruling: 'squared' }).success).toBe(false);
  });
});
