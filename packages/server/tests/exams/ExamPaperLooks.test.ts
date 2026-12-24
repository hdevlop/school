import { describe, expect, it } from 'bun:test';
import { EXAM_PAPER_LOOK_LIMITS } from '@sms/contracts';
import { saveExamPaperDto } from '../../src/modules/exams/ExamPaperDto';

const question = (more: Record<string, unknown>) => ({
  id: 'q1', type: 'mcq', prompt: 'Quelle ville ?', points: 1, choices: [{ id: 'a', text: 'Fès' }, { id: 'b', text: 'Rabat' }], correctChoiceId: 'b',
  answer: null, expected: '', lines: 0, sentences: [], pairs: [], table: { columns: [], rows: [] }, example: false,
  figure: { grid: true, columns: 32, rows: 10, axis: null, shapes: '' }, ...more,
});
const parse = (more: Record<string, unknown>) => saveExamPaperDto.parse({
  paper: {
    version: 1, title: '', language: 'fr',
    header: { kind: 'local', subject: '', level: '', session: '', duration: '', direction: '', school: '', totalPoints: 20, finalScale: 20 },
    text: { none: true, title: '', body: '', source: '' }, parts: [{ id: 'p1', title: '', planned: 0, questions: [question(more)] }],
  },
}).paper.parts[0].questions[0];

describe('the looks of a question on save', () => {
  it('keeps every format of a text, by its name', () => {
    const looks = [
      { at: 'prompt', runs: [{ start: 0, end: 6, color: 'c00000', highlight: 'yellow', font: 'times', pt: 14 }] },
      { at: 'choice:b', runs: [{ start: 0, end: 5, bold: true, strike: true, script: 'super' }] },
    ];
    expect(parse({ looks }).looks as unknown).toEqual(looks);
  });

  it('leaves a question saved before as it was', () => {
    expect('looks' in parse({})).toBe(false);
    expect('looks' in parse({ looks: [] })).toBe(false);
  });

  it('puts away what belongs to no text, and what is past its end', () => {
    const saved = parse({ looks: [
      { at: 'choice:gone', runs: [{ start: 0, end: 2, bold: true }] },
      { at: 'choice:a', runs: [{ start: 1, end: 90, color: '00b050' }, { start: 40, end: 50, bold: true }] },
    ] });
    expect(saved.looks as unknown).toEqual([{ at: 'choice:a', runs: [{ start: 1, end: 3, color: '00b050' }] }]);
  });

  it('refuses a format the paper does not have, and too many', () => {
    const runs = (run: Record<string, unknown>) => ({ looks: [{ at: 'prompt', runs: [{ start: 0, end: 2, ...run }] }] });
    expect(() => parse(runs({ color: 'red;}body{display:none' }))).toThrow();
    expect(() => parse(runs({ font: 'wingdings' }))).toThrow();
    expect(() => parse(runs({ onclick: 'x' }))).toThrow();
    const many = Array.from({ length: EXAM_PAPER_LOOK_LIMITS.runs + 1 }, () => ({ start: 0, end: 1, bold: true }));
    expect(() => parse({ looks: [{ at: 'prompt', runs: many }] })).toThrow();
  });
});
