import { describe, expect, it } from 'bun:test';
import { importChoices, importSections, isWritten, titleFromFile } from '@/features/Exams/import/importTarget';
import { readHeading } from '@/features/Exams/import/paperHeading';
import { clearPaperFiles, filesForPaper, sendToPaper } from '@/features/Exams/import/pendingImport';

const TODAY = '2026-12-23';
const exam = (id: string, className: string, subject: string, date: string, extra = {}) => ({
  id, title: subject, date, status: 'scheduled', class: { id: className, name: className }, subject: { id: subject, name: subject },
  teacher: { id: 'sara', name: 'Sara' }, ...extra,
}) as never;
const rows = [
  exam('past', '3AC', 'Maths', '2026-11-24'),
  exam('nextA', '3AC', 'Maths', '2027-01-08', { planningEntryId: 'plan', section: { name: 'A' } }),
  exam('nextB', '3AC', 'Maths', '2027-01-08', { planningEntryId: 'plan', section: { name: 'B' } }),
  exam('later', '3AC', 'Maths', '2027-02-01'),
  exam('soon', '1AC', 'Maths', '2026-12-28'),
  exam('physics', '1AC', 'Physique', '2027-01-05'),
  exam('off', '1AC', 'Maths', '2026-12-24', { status: 'cancelled' }),
  exam('other', '6e', 'Arabe', '2026-12-23', { teacher: { id: 'omar', name: 'Omar' } }),
];
const choose = (asked: Partial<Parameters<typeof importChoices>[1]> = {}) => importChoices(rows, { teacherId: 'sara', today: TODAY, ...asked });

describe('the exam an imported paper is for', () => {
  it('is the teacher\'s next one, its class and subject with it', () => {
    const { classId, subjectId, suggested, classes, subjects } = choose();
    expect({ classId, subjectId, exam: suggested?.id }).toEqual({ classId: '1AC', subjectId: 'Maths', exam: 'soon' });
    expect(classes.map(({ id }) => id).sort()).toEqual(['1AC', '3AC']);
    expect(subjects.map(({ id }) => id)).toEqual(['Maths', 'Physique']);
  });

  it('is the next one of the folder\'s class, once for all its sections', () => {
    const { suggested, ahead, past } = choose({ classId: '3AC' });
    expect(suggested?.id).toBe('nextA');
    expect(importSections(suggested!)).toBe('A, B');
    expect(ahead.map(({ id }) => id)).toEqual(['nextA', 'later']);
    expect(past.map(({ id }) => id)).toEqual(['past']);
  });

  it('passes over one already written, whichever section it was written from', () => {
    const written = rows.map((row: any) => (row.id === 'nextB' ? { ...row, hasPaper: true } : row));
    const { suggested, ahead } = importChoices(written as never, { teacherId: 'sara', classId: '3AC', today: TODAY });
    expect(suggested?.id).toBe('later');
    expect(isWritten(ahead[0])).toBe(true);
  });

  it('is never a past one unless the teacher takes it, nor another teacher\'s', () => {
    const { suggested, past } = importChoices([rows[0]], { today: TODAY });
    expect(suggested).toBeNull();
    expect(past).toHaveLength(1);
    expect(choose({ teacherId: 'omar' }).suggested?.id).toBe('other');
    expect(importChoices([], { today: TODAY })).toMatchObject({ classes: [], suggested: null });
  });

  it('forgets a subject the class chosen next does not have', () => {
    expect(choose({ classId: '3AC', subjectId: 'Physique' }).subjectId).toBe('Maths');
  });
});

describe('the exam a paper names itself', () => {
  const arabic = [
    exam('reading', 'CE2', 'العربية', '2026-12-28', { title: 'القراءة' }),
    exam('dictation', 'CE2', 'العربية', '2027-01-05', { title: 'الإملاء' }),
    exam('college', '3AC', 'العربية', '2026-12-24'),
  ];
  const subjects = ['العربية', 'Maths', 'Physique'].map((name) => ({ id: name, name }));
  const paper = (text: string) => ({ text, heading: readHeading(text, { classes: [], subjects }) });
  const all = [...rows, ...arabic];

  it('is chosen before the next one of another class or subject', () => {
    expect(importChoices(all, { teacherId: 'sara', today: TODAY, paper: paper('Physique - Niveau : 1AC') })).toMatchObject({ classId: '1AC', subjectId: 'Physique', suggested: { id: 'physics' }, unplanned: false });
    expect(importChoices(all, { teacherId: 'sara', today: TODAY, paper: paper('CE2 اللغة العربية الإملاء') }).suggested?.id).toBe('dictation');
    expect(importChoices(all, { teacherId: 'sara', today: TODAY, paper: paper('CE2 اللغة العربية') }).suggested?.id).toBe('reading');
  });

  it('is left to the teacher when Planning has none, or only a past one', () => {
    expect(importChoices(all, { teacherId: 'sara', today: TODAY, paper: paper('Physique CM1') })).toMatchObject({ suggested: null, unplanned: true });
    expect(importChoices(all, { teacherId: 'sara', classId: 'CE2', today: TODAY, paper: paper('Maths 3AC') })).toMatchObject({ classId: 'CE2', suggested: null, unplanned: true });
    expect(importChoices([rows[0]], { today: TODAY, paper: paper('Maths 3AC') })).toMatchObject({ classId: '3AC', suggested: null, unplanned: false });
  });

  it('is the next one, as before, when the paper says nothing', () => {
    expect(importChoices(rows, { teacherId: 'sara', today: TODAY, paper: paper('Nom et prénom : ……') }).suggested?.id).toBe('soon');
  });
});

it('a file\'s name makes a title', () => {
  expect(titleFromFile('controle_maths-3AC.docx')).toBe('controle maths 3AC');
  expect(titleFromFile('Fiche 1.2.pdf')).toBe('Fiche 1.2');
});

it('files reach the paper they were sent to, and only it', () => {
  const file = new File(['x'], 'a.pdf');
  sendToPaper('exams', 'e1', [file]);
  expect(filesForPaper('assessments', 'e1')).toBeNull();
  expect(filesForPaper('exams', 'e1')).toEqual([file]);
  clearPaperFiles();
  expect(filesForPaper('exams', 'e1')).toBeNull();
});
