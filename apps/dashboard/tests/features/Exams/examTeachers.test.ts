import { describe, expect, it } from 'bun:test';
import { examTeachers } from '@/features/Exams/planning/examTeachers';

const entry = (id: string, subject: string, startTime?: string) => ({ id, subject, date: '2027-01-18', lessons: [], startTime });
const exam = (planningEntryId: string, id: string | null, extra = {}) =>
  ({ planningEntryId, status: 'scheduled', class: { id: 'ce6' }, teacher: { id, name: id && `Name ${id}` }, ...extra });

describe('a list for each teacher', () => {
  it('is one per teacher, across sections and subjects, in the exams’ order', () => {
    const entries = [entry('fr', 'Français', '10:45'), entry('ar', 'العربية', '08:30'), entry('is', 'Éducation islamique', '14:00')];
    const exams = [exam('ar', 't1'), exam('ar', 't1'), exam('fr', 't2'), exam('is', 't1')];
    expect(examTeachers(entries, exams, 'ce6')).toEqual([
      { name: 'Name t1', subjects: ['اللغة العربية', 'التربية الإسلامية'] }, { name: 'Name t2', subjects: ['اللغة الفرنسية'] },
    ]);
  });
  it('gives two teachers of one subject a list each', () => {
    expect(examTeachers([entry('fr', 'Français')], [exam('fr', 't1'), exam('fr', 't2')], 'ce6').map(copy => copy.name)).toEqual(['Name t1', 'Name t2']);
  });
  it('leaves the name to write in for a subject with no teacher, and ignores other exams', () => {
    const others = [exam('fr', null), exam('fr', 't9', { class: { id: '3ac' } }), exam('fr', 't8', { status: 'cancelled' }), exam('old', 't7')];
    expect(examTeachers([entry('fr', 'Français')], others, 'ce6')).toEqual([{ name: '', subjects: ['اللغة الفرنسية'] }]);
  });
});
