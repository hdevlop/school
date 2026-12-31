import { describe, expect, it } from 'bun:test';
import { examPaperFreeBlocksDto, examPaperQuestionDto } from '../../src/modules/exams/ExamPaperDto';

const question = (more: Record<string, unknown> = {}) => ({
  id: 'q', type: 'mcq', prompt: 'Je coche les bonnes réponses', points: 1, choices: ['a', 'b', 'c'].map((id) => ({ id, text: id })), correctChoiceId: null, answer: null, expected: '', lines: 0,
  sentences: [], pairs: [], ...more,
});
const keeps = (more: Record<string, unknown>) => examPaperQuestionDto.safeParse(question(more));

describe('several right answers', () => {
  it('are answers of the question, each once, in place of the single one', () => {
    expect(keeps({ correctChoiceIds: ['a', 'c'] }).data?.correctChoiceIds).toEqual(['a', 'c']);
    expect(keeps({ correctChoiceIds: [] }).success).toBe(true);
    for (const more of [{ correctChoiceIds: ['a', 'x'] }, { correctChoiceIds: ['a', 'a'] }, { correctChoiceIds: ['a'], correctChoiceId: 'b' }]) expect(keeps(more).success).toBe(false);
  });
  it('are not asked of a paper saved before', () => {
    const saved = keeps({ correctChoiceId: 'b' });
    expect(saved.data).toMatchObject({ correctChoiceId: 'b' });
    expect(saved.data).not.toHaveProperty('correctChoiceIds');
  });
});

describe('marks', () => {
  it('keep an exercise’s target and a zero meant, in quarter points', () => {
    expect(keeps({ planned: 4.5 }).data?.planned).toBe(4.5);
    expect(keeps({ points: 0, ungraded: true }).data).toMatchObject({ points: 0, ungraded: true });
    expect(keeps({ points: 0.25, planned: 0.75 }).data).toMatchObject({ points: 0.25, planned: 0.75 });
    for (const planned of [0.3, -1, 101]) expect(keeps({ planned }).success).toBe(false);
  });
  it('keep those an instruction’s own words give, or no longer do', () => {
    const block = (layout: Record<string, unknown>) => examPaperFreeBlocksDto.safeParse([{ id: 'w', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: ['Calcule (2 pts)'], layout: [{ index: 0, ...layout }] }]);
    expect(block({ points: 2, pointsWritten: true }).success).toBe(true);
    expect(block({ pointsWritten: true }).success).toBe(true);
    expect(block({ points: 2, pointsWritten: false }).success).toBe(false);
  });
});
