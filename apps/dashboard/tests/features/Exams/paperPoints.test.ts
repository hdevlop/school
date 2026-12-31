import { describe, expect, it } from 'bun:test';
import type { ExamPaper, FreeBlock } from '@sms/contracts';
import {
  clearedPaper, createPart, createQuestion, emptyPaper, isMathSubject, nextQuestionPoints, paperIssues, partPoints, partScore, pointsLeft, scalePaperPoints, scoredPoints, separateScores,
  spreadPartPoints, spreadPoints,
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

  it('goes by quarters where they are what gives each its share: all alike, or no half point for each', () => {
    expect(spreadPoints(1, 4)).toEqual([0.25, 0.25, 0.25, 0.25]);
    expect(spreadPoints(3, 4)).toEqual([0.75, 0.75, 0.75, 0.75]);
    expect(spreadPoints(1, 3)).toEqual([0.25, 0.25, 0.5]);
    expect(spreadPoints(2.25, 2)).toEqual([1, 1.25]);
  });

  it('refuses rather than giving a question nothing, and a part without questions', () => {
    expect(spreadPoints(0.5, 3)).toBeNull();
    expect(spreadPoints(10, 0)).toBeNull();
    // Nor more than a question may carry: the paper could not be saved.
    expect(spreadPoints(200, 2)).toEqual([100, 100]);
    expect(spreadPoints(200, 1)).toBeNull();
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
    expect(spreadPartPoints(paper(0.5, 3), 'p')).toBeNull();
    expect(spreadPartPoints(paper(10, 3), 'other')).toBeNull();
  });
});

describe('a paper whose parts have scores of their own', () => {
  const part = (id: string, points: number[], planned = 0) => ({ ...createPart(id, planned, points.map((value) => createQuestion('short_answer', { prompt: 'Cite.', points: value }))), id });
  const paper = (over: Partial<ExamPaper['header']> = {}, parts = [part('fr', [8, 12]), part('ar', [4, 6])], freeBlocks: FreeBlock[] = []): ExamPaper => {
    const base = emptyPaper({ header: { kind: 'continuous', totalPoints: 20, showPoints: true } });
    return { ...base, header: { ...base.header, numbering: 'part', ...over }, text: { ...base.text, none: true }, parts, freeBlocks };
  };
  const points = (of: ExamPaper) => of.parts.map((item) => item.questions.map((question) => question.points));
  const scoreIssues = (of: ExamPaper) => paperIssues(of).filter((issue) => issue.kind === 'total' || issue.kind === 'part');
  const framed = (...lines: string[]): FreeBlock => ({ kind: 'table', id: 't', partId: 'fr', beforeQuestionId: null, rows: lines.map((line) => [line]), align: ['left'], header: false });

  it('asks only where groups numbered on their own miss the exam’s total', () => {
    expect(separateScores(paper())).toEqual([20, 10]);
    expect(separateScores(paper({ totalPoints: 30 }))).toBeNull();
    expect(separateScores(paper({ numbering: 'paper' }))).toBeNull();
    expect(separateScores(paper({}, [part('fr', [8, 12])]))).toBeNull();
    expect(separateScores(paper({}, [part('fr', [8, 12]), part('ar', [0])]))).toBeNull();
  });

  it('compares the exam’s total with the first part, the others keeping their own', () => {
    expect(scoreIssues(paper())).toHaveLength(1);
    const own = paper({ scoring: 'part' });
    expect(scoredPoints(own)).toBe(20);
    expect(scoreIssues(own)).toEqual([]);
    expect(pointsLeft(own, 'fr')).toBe(0);
    expect(pointsLeft(own, 'ar')).toBeUndefined();
    // Still checked where it says something.
    expect(scoreIssues(paper({ scoring: 'part' }, [part('fr', [8, 10]), part('ar', [4, 6])]))).toHaveLength(1);
    expect(scoreIssues(paper({ scoring: 'part' }, [part('fr', [8, 12]), part('ar', [4, 6], 12)]))).toHaveLength(1);
    // One part has nothing to be apart from.
    expect(scoredPoints(paper({ scoring: 'part' }, [part('fr', [8, 10])]))).toBe(18);
  });

  it('brings the whole paper, or the first part alone, to the total', () => {
    const together = scalePaperPoints(paper(), 20);
    expect(scoredPoints(together)).toBe(20);
    expect(together.parts.map((item) => partScore(together, item))).toEqual([13.5, 6.5]);
    expect(points(scalePaperPoints(paper({ scoring: 'part' }), 10))).toEqual([[4, 6], [4, 6]]);
  });

  it('counts the marks printed on an exercise left as written', () => {
    const left = paper({ scoring: 'part' }, [part('fr', [8, 9], 20), part('ar', [4, 6])], [framed('Exercice 2 : Je réponds (3 points)', '……………………')]);
    expect(partScore(left, left.parts[0])).toBe(20);
    expect(scoreIssues(left)).toEqual([]);
    // They stay as printed when the rest is brought to one score.
    const { scoring: _scoring, ...header } = left.header;
    const together = scalePaperPoints({ ...left, header }, 20);
    expect(scoredPoints(together)).toBe(20);
    expect(scoreIssues(together)).toEqual([]);
    // A table to read, and marks that no exercise heading gives, count nothing.
    expect(partScore({ ...left, freeBlocks: [framed('Exercice 2 (3 points)', 'Le cœur bat.')] }, left.parts[0])).toBe(17);
    expect(partScore({ ...left, freeBlocks: [framed('Nom (3 points)', '……………………')] }, left.parts[0])).toBe(17);
  });

  it('goes with the parts it is said of', () => {
    expect(clearedPaper(paper({ scoring: 'part' })).header.scoring).toBeUndefined();
  });
});

describe('nextQuestionPoints', () => {
  it('starts at 1, whatever the questions before it carry', () => {
    expect(nextQuestionPoints()).toBe(1);
    expect(nextQuestionPoints(14)).toBe(1);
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
