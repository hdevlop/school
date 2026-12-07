import { describe, expect, it } from 'bun:test';
import type { ExamPaper } from '@sms/contracts';
import {
  createPart, createQuestion, emptyPaper, isMathSubject, nextQuestionPoints, partPoints, spreadPartPoints, spreadPoints,
} from '@/features/Exams/paper/config/examPaperModel';

const total = (points: number[] | null) => (points ?? []).reduce((sum, value) => sum + value, 0);
const halves = (points: number[] | null) => (points ?? []).every((value) => Number.isInteger(value * 2) && value > 0);

describe('spreadPoints', () => {
  it('shares 10 among 4 questions as 2.5 each', () => {
    expect(spreadPoints(10, 4)).toEqual([2.5, 2.5, 2.5, 2.5]);
  });

  it('lands exactly on the total in half points, the extra on the last questions', () => {
    expect(spreadPoints(10, 3)).toEqual([3, 3.5, 3.5]);
    const twenty = spreadPoints(20, 7);
    expect(twenty).toEqual([2.5, 2.5, 3, 3, 3, 3, 3]);
    for (const [target, count] of [[10, 3], [20, 7], [7.5, 4], [1, 2], [100, 9]] as const) {
      const points = spreadPoints(target, count);
      expect(total(points)).toBe(target);
      expect(halves(points)).toBe(true);
    }
  });

  it('refuses rather than giving a question nothing, and a part without questions', () => {
    expect(spreadPoints(1, 3)).toBeNull();
    expect(spreadPoints(10, 0)).toBeNull();
  });
});

describe('spreadPartPoints', () => {
  const paper = (planned: number, count: number): ExamPaper => ({
    ...emptyPaper(),
    parts: [{ ...createPart('Lecture', planned, Array.from({ length: count }, () => createQuestion('short_answer', { points: 1 }))), id: 'p' }],
  });

  it('sets the part\'s questions to its planned points', () => {
    const next = spreadPartPoints(paper(10, 3), 'p')!;
    expect(next.parts[0].questions.map((question) => question.points)).toEqual([3, 3.5, 3.5]);
    expect(partPoints(next.parts[0])).toBe(10);
  });

  it('leaves the paper alone when it cannot: no target, no question, too few points', () => {
    expect(spreadPartPoints(paper(0, 3), 'p')).toBeNull();
    expect(spreadPartPoints(paper(10, 0), 'p')).toBeNull();
    expect(spreadPartPoints(paper(1, 3), 'p')).toBeNull();
    expect(spreadPartPoints(paper(10, 3), 'other')).toBeNull();
  });
});

describe('nextQuestionPoints', () => {
  const part = createPart('', 0, [createQuestion('mcq', { points: 1 }), createQuestion('mcq', { points: 1.5 })]);

  it('takes the points last typed in the part, then its last question\'s, then 1', () => {
    expect(nextQuestionPoints(part, 2)).toBe(2);
    expect(nextQuestionPoints(part)).toBe(1.5);
    expect(nextQuestionPoints(createPart())).toBe(1);
    expect(nextQuestionPoints(undefined)).toBe(1);
  });
});

describe('isMathSubject', () => {
  it('reads mathematics in French and Arabic', () => {
    expect(isMathSubject('Mathématiques')).toBe(true);
    expect(isMathSubject('الرياضيات')).toBe(true);
    expect(isMathSubject('اللغة العربية')).toBe(false);
    expect(isMathSubject('Langue française')).toBe(false);
  });
});
