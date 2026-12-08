import { describe, expect, it } from 'bun:test';
import { examCopyInput } from '@/features/Exams/config/examCopy';

const exam = {
  id: 'e1', title: 'الإملاء', date: '2026-11-02', duration: 45, totalMarks: '20.00', passingMarks: '10.00', roomNumber: null,
  type: 'test', class: { id: 'c1' }, section: { id: 's1' }, subject: { id: 'sub' }, teacher: { id: 't1' }, parts: [],
};

describe('Dupliquer', () => {
  it('copies the exam under its new name, outside Planning, its status left to its day', () => {
    const copy = examCopyInput({ ...exam, planningEntryId: 'p1' } as typeof exam, 'الإملاء (نسخة)');
    expect(copy).toMatchObject({ title: 'الإملاء (نسخة)', date: '2026-11-02', duration: 45, totalMarks: 20, passingMarks: 10, classId: 'c1', sectionIds: ['s1'], subjectId: 'sub', teacherId: 't1' });
    expect(copy).not.toHaveProperty('planningEntryId');
    expect(copy).not.toHaveProperty('status');
    expect(copy.roomNumber).toBeUndefined();
  });

  it('keeps every section of a Planning row one teacher has, else the first', () => {
    const second = { ...exam, id: 'e2', section: { id: 's2' } };
    expect(examCopyInput({ ...exam, members: [exam, second] }, 'x').sectionIds).toEqual(['s1', 's2']);
    const otherTeacher = { ...second, teacher: { id: 't2' } };
    expect(examCopyInput({ ...exam, members: [exam, otherTeacher] }, 'x').sectionIds).toEqual(['s1']);
  });
});
