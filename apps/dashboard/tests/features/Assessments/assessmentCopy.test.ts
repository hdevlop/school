import { describe, expect, it } from 'bun:test';
import { assessmentCopyInput } from '@/features/Assessments/config/assessmentCopy';

const assessment = {
  id: 'a1', title: 'Dictée', type: 'quiz', date: '2026-11-02', duration: 30, totalMarks: '10.00', passingMarks: '5.00', status: 'completed',
  class: { id: 'c1' }, section: { id: 's1' }, sectionIds: ['s1', 's2'], subject: { id: 'sub' }, teacher: { id: 't1' }, planningEntryId: 'p1',
};

describe('Enregistrer sous, for an assessment', () => {
  it('makes the same assessment under its new name, its status and planning left out', () => {
    const copy = assessmentCopyInput(assessment, 'Dictée (copie)');
    expect(copy).toMatchObject({ title: 'Dictée (copie)', type: 'quiz', date: '2026-11-02', duration: 30, totalMarks: 10, passingMarks: 5, classId: 'c1', sectionIds: ['s1', 's2'], subjectId: 'sub', teacherId: 't1' });
    for (const key of ['status', 'planningEntryId', 'id']) expect(copy).not.toHaveProperty(key);
  });

  it('takes its one section when it names no others, and a title the API takes', () => {
    const copy = assessmentCopyInput({ ...assessment, sectionIds: null }, 'x'.repeat(300));
    expect(copy.sectionIds).toEqual(['s1']);
    expect(copy.title).toHaveLength(200);
  });
});
