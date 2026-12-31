import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { massarControlsOfYear } from '@sms/contracts';
import { MassarGradeLink, linkCells, partTests } from '../../src/modules/massar/MassarGradeLink';
import { MassarValidator } from '../../src/modules/massar/MassarValidator';
import { massarTestI18n } from './fixtures';

let i18n: Awaited<ReturnType<typeof massarTestI18n>>;
beforeAll(async () => { i18n = await massarTestI18n(); });
afterAll(async () => { await i18n?.stop(); });

// Planning puts 1AC's exams in November: Contrôle 1 of semester 1.
const planning = [{ classId: 'class-1ac', months: { '2026-11': [{ date: '2026-11-04' }] } }];
const controls = massarControlsOfYear([], planning);
const roster = [{ id: 'student-1', studentCode: 'S1', name: 'One', dateOfBirth: '', massarStudentId: null, position: 0 }, { id: 'student-2', studentCode: 'S2', name: 'Two', dateOfBirth: '', massarStudentId: null, position: 1 }];
const place = { classId: 'class-1ac', sectionId: 'section-a', subjectId: 'subject-ar' };
const sheet = (over: Record<string, unknown> = {}) => ({ id: 'sheet', status: 'not_started', exportedAt: null as string | null, roster, components: [{ code: '1', name: 'الفرض الأول' }],
  ...place, kind: 'exam', maxMark: 20, term: 1, exam: 1, roundStatus: 'open', ...over });
const exam = (over: Record<string, unknown> = {}) => ({ id: 'exam-ar', title: 'العربية', date: '2026-11-06', totalMarks: '20', ...place, ...over });

describe('Which Planning exam a Massar grid column is', () => {
  it('links a collège test to its subject\'s only exam in the Contrôle\'s month, and nothing uncertain', () => {
    expect(linkCells([sheet()] as never, [exam()] as never, controls).map(cell => [cell.componentCode, cell.exam.id])).toEqual([['1', 'exam-ar']]);
    // Two exams of the subject that month, another month, another section: not linked.
    expect(linkCells([sheet()] as never, [exam(), exam({ id: 'exam-ar-2' })] as never, controls)).toEqual([]);
    expect(linkCells([sheet()] as never, [exam({ date: '2026-12-02' })] as never, controls)).toEqual([]);
    expect(linkCells([sheet()] as never, [exam({ sectionId: 'section-b' })] as never, controls)).toEqual([]);
  });
  it('links a primary part to the exam of the same name, however its letters are written', () => {
    const parts = sheet({ kind: 'components', maxMark: 10, components: [{ code: '1001', name: 'الإملاء' }, { code: '1002', name: 'القراءة' }] });
    const cells = linkCells([parts] as never, [exam({ id: 'exam-dictation', title: 'الاملاء', totalMarks: '10' }), exam({ id: 'exam-arabic', title: 'اللغة العربية', totalMarks: '10' })] as never, controls);
    expect(cells.map(cell => [cell.componentCode, cell.exam.id])).toEqual([['1001', 'exam-dictation']]);
  });
  it('links a saved Contrôle by its own days and classes, whatever its month', () => {
    const saved = massarControlsOfYear([{ id: 'c1', term: 1, dateFrom: '2026-11-30', dateTo: '2026-12-04', classIds: ['class-1ac'], subjectIds: [] }], []);
    expect(linkCells([sheet()] as never, [exam({ date: '2026-12-02' })] as never, saved).map(cell => cell.exam.id)).toEqual(['exam-ar']);
    // Outside its days, or a class that does not sit it: not linked.
    expect(linkCells([sheet()] as never, [exam({ date: '2026-11-06' })] as never, saved)).toEqual([]);
    const otherClass = massarControlsOfYear([{ id: 'c1', term: 1, dateFrom: '2026-11-30', dateTo: '2026-12-04', classIds: ['class-2ac'], subjectIds: [] }], []);
    expect(linkCells([sheet()] as never, [exam({ date: '2026-12-02' })] as never, otherClass)).toEqual([]);
    // A class's fourth Contrôle of a semester feeds no Massar grid: Massar holds three.
    const four = ['10-05', '11-02', '11-30', '12-14'].map((day, index) => ({ id: `c${index}`, term: 1 as const, dateFrom: `2026-${day}`, dateTo: `2026-${day}`, classIds: ['class-1ac'], subjectIds: [] as string[] }));
    expect(massarControlsOfYear(four, []).map(control => control.exam)).toEqual([1, 2, 3]);
  });
});

function link(over: { sheet?: Record<string, unknown>; exam?: Record<string, unknown>; marks?: any[]; grades?: any[] } = {}) {
  const state = { marks: [...(over.marks ?? [])], grades: [...(over.grades ?? [])], sheet: sheet(over.sheet), touched: [] as string[] };
  const theExam = exam(over.exam);
  const repository = {
    genders: async () => ({}) as Record<string, 'M' | 'F'>,
    storedControls: async () => [],
    planningMonths: async () => planning,
    sheets: async () => [state.sheet],
    plannedExams: async () => [theExam],
    marks: async () => state.marks,
    grades: async () => state.grades,
    insertGrade: async (data: any) => { state.grades.push({ id: `grade-${state.grades.length + 1}`, ...data }); },
    updateGrade: async (id: string, data: any) => { Object.assign(state.grades.find(grade => grade.id === id), data); },
    deleteGrade: async (id: string) => { state.grades = state.grades.filter(grade => grade.id !== id); },
    saveMarks: async (_id: string, marks: any[]) => {
      for (const mark of marks) { state.marks = state.marks.filter(item => !(item.studentId === mark.studentId && item.componentCode === mark.componentCode)); state.marks.push({ sheetId: 'sheet', ...mark, mark: mark.mark === null ? null : String(mark.mark) }); }
    },
    touchSheet: async (_id: string, status: string) => { state.touched.push(status); },
  };
  return { service: new MassarGradeLink(repository as never, new MassarValidator()), state };
}

describe('One mark in Massar and in Grades', () => {
  it('gives a Massar mark to the exam, converted to its scale; an absence is missed, an empty cell removes the grade', async () => {
    const { service, state } = link({ sheet: { kind: 'components', maxMark: 10, components: [{ code: '1001', name: 'الإملاء' }] }, exam: { title: 'الإملاء', totalMarks: '20' },
      grades: [{ id: 'old', examId: 'exam-ar', studentId: 'student-2', marksObtained: '12', status: 'graded' }] });
    await service.fromMassar('sheet', [{ studentId: 'student-1', componentCode: '1001', mark: 7.5, absence: 'none' }], 'user');
    expect(state.grades.find(grade => grade.studentId === 'student-1')).toMatchObject({ examId: 'exam-ar', marksObtained: '15', status: 'graded' });
    await service.fromMassar('sheet', [{ studentId: 'student-1', componentCode: '1001', mark: null, absence: 'justified' }], 'user');
    expect(state.grades.find(grade => grade.studentId === 'student-1')).toMatchObject({ marksObtained: '0', status: 'missed' });
    await service.fromMassar('sheet', [{ studentId: 'student-2', componentCode: '1001', mark: null, absence: 'none' }], 'user');
    expect(state.grades.some(grade => grade.studentId === 'student-2')).toBe(false);
  });
  it('gives a grade to its grid cell, marks a sent grid as changed, and leaves a student off the grid alone', async () => {
    const { service, state } = link({ sheet: { status: 'exported', exportedAt: '2026-11-10 10:00:00' } });
    await service.fromGrade('exam-ar', 'student-1', { marksObtained: '16', status: 'graded' }, 'user');
    expect(state.marks).toEqual([{ sheetId: 'sheet', studentId: 'student-1', componentCode: '1', mark: '16', absence: 'none' }]);
    expect(state.touched).toEqual(['changed_after_export']);
    await service.fromGrade('exam-ar', 'student-1', null, null);
    expect(state.marks[0]).toMatchObject({ mark: null, absence: 'none' });
    await service.fromGrade('exam-ar', 'not-on-grid', { marksObtained: '10', status: 'graded' }, 'user');
    expect(state.marks.map(mark => mark.studentId)).toEqual(['student-1']);
  });
  it('keeps quarter marks both ways, on the same scale or on one twice as large', async () => {
    const same = link();
    await same.service.fromMassar('sheet', [{ studentId: 'student-1', componentCode: '1', mark: 7.25, absence: 'none' }], 'user');
    expect(same.state.grades[0]).toMatchObject({ marksObtained: '7.25', status: 'graded' });
    await same.service.fromGrade('exam-ar', 'student-2', { marksObtained: '9.75', status: 'graded' }, 'user');
    expect(same.state.marks.find(mark => mark.studentId === 'student-2')).toMatchObject({ mark: '9.75', absence: 'none' });
    const twice = link({ sheet: { kind: 'components', maxMark: 10, components: [{ code: '1001', name: 'الإملاء' }] }, exam: { title: 'الإملاء', totalMarks: '20' } });
    await twice.service.fromMassar('sheet', [{ studentId: 'student-1', componentCode: '1001', mark: 7.25, absence: 'none' }], 'user');
    expect(twice.state.grades[0]).toMatchObject({ marksObtained: '14.5' });
  });
  it('refuses a grade once the Contrôle is closed, and a mark Massar would not take', async () => {
    await expect(link({ sheet: { roundStatus: 'closed' } }).service.fromGrade('exam-ar', 'student-1', { marksObtained: '12', status: 'graded' }, 'user')).rejects.toMatchObject({ status: 409 });
    await expect(link({ exam: { totalMarks: '10' } }).service.fromGrade('exam-ar', 'student-1', { marksObtained: '12', status: 'graded' }, 'user')).rejects.toMatchObject({ status: 422 });
  });
  it('brings existing marks together: Massar wins, an empty cell of an unsent grid takes the grade', async () => {
    const { service, state } = link({
      marks: [{ sheetId: 'sheet', studentId: 'student-1', componentCode: '1', mark: '18.00', absence: 'none' }],
      grades: [{ id: 'g1', examId: 'exam-ar', studentId: 'student-1', marksObtained: '11', status: 'graded' }, { id: 'g2', examId: 'exam-ar', studentId: 'student-2', marksObtained: '9', status: 'graded' }],
    });
    await service.reconcile('user');
    expect(state.grades.find(grade => grade.id === 'g1')).toMatchObject({ marksObtained: '18' });
    expect(state.marks.find(mark => mark.studentId === 'student-2')).toMatchObject({ mark: '9', absence: 'none' });
    expect(state.touched).toEqual(['in_progress']);
    // A sent grid keeps its cells: only its marks reach Grades.
    const sent = link({ sheet: { exportedAt: '2026-11-10 10:00:00', status: 'exported' }, grades: [{ id: 'g2', examId: 'exam-ar', studentId: 'student-2', marksObtained: '9', status: 'graded' }] });
    await sent.service.reconcile('user');
    expect(sent.state.marks).toEqual([]);
  });
});

describe('Which School test questions a class report counts', () => {
  // A stored question may still carry fields the list no longer has; only its id and label are read.
  const parts = [{ id: 'q1', label: 'السؤال 1', points: 4 }, { id: 'q2', label: 'السؤال 2' }];
  const assessment = (over: Record<string, unknown> = {}) => ({ id: 'assessment-1', title: 'فرض', parts, ...over });
  const cellsOf = (theSheet: ReturnType<typeof sheet>, exams: Record<string, unknown>[]) => linkCells([theSheet] as never, exams as never, controls);

  it('takes the linked Planning exam\'s questions, with their column', () => {
    const theSheet = sheet();
    const found = partTests(theSheet as never, cellsOf(theSheet, [exam({ parts })]), [assessment()] as never);
    expect(found).toEqual([
      { id: 'q1', label: 'السؤال 1', source: 'exam', testId: 'exam-ar', testTitle: 'العربية', componentCode: '1' },
      { id: 'q2', label: 'السؤال 2', source: 'exam', testId: 'exam-ar', testTitle: 'العربية', componentCode: '1' },
    ]);
  });

  it('falls back to the only assessment with parts for a one-column grid, and to nothing uncertain', () => {
    const theSheet = sheet();
    const cells = cellsOf(theSheet, [exam()]);
    expect(partTests(theSheet as never, cells, [assessment()] as never).map(part => [part.source, part.testId])).toEqual([['assessment', 'assessment-1'], ['assessment', 'assessment-1']]);
    expect(partTests(theSheet as never, cells, [assessment(), assessment({ id: 'assessment-2' })] as never)).toEqual([]);
  });

  it('gives each primary column the assessment named like it, never one test twice', () => {
    const theSheet = sheet({ kind: 'components', maxMark: 10, components: [{ code: '1001', name: 'الإملاء' }, { code: '1002', name: 'القراءة' }] });
    const found = partTests(theSheet as never, [], [assessment({ id: 'dictation', title: 'الاملاء' })] as never);
    expect([...new Set(found.map(part => `${part.componentCode}:${part.testId}`))]).toEqual(['1001:dictation']);
  });
});
