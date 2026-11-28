import 'reflect-metadata';
import { describe, expect, it } from 'bun:test';
import { Container } from 'diject';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { ScopeContext } from '../../src/auth';
import { registerYearPropertyInjector, runWithResolvedYear } from '../../src/modules/academicYears/requestYear';
import { HomeworkReportRepository } from '../../src/modules/homework/HomeworkReportRepository';
import { homeworkReportQuery } from '../../src/modules/homework/HomeworkDto';
import { HomeworkService } from '../../src/modules/homework/HomeworkService';
import { buildHomeworkReport, type HomeworkReportPupilRow, type HomeworkReportSubjectRow } from '../../src/modules/homework/homeworkReport';

const YEAR = { id: 'year-1', label: '2026-2027', reportingStartsOn: '2026-09-01', reportingEndsOn: '2027-08-31' };
const PERIOD = { from: '2026-11-01', to: '2026-11-28' };

async function capture(role: string, read: (repository: HomeworkReportRepository) => Promise<unknown>) {
  const statements: Array<{ sql: string; params: unknown[] }> = [];
  const container = Container.create();
  registerYearPropertyInjector(container);
  container.set(ScopeContext as any);
  container.set(HomeworkReportRepository as any);
  const repository = await container.resolve(HomeworkReportRepository as any) as HomeworkReportRepository & { db: unknown };
  repository.db = drizzle(async (sql, params) => { statements.push({ sql, params }); return { rows: [] }; }) as any;
  await container.run({ user: { id: 'user-1', role } }, () => runWithResolvedYear(container, YEAR as any, () => read(repository)));
  return statements;
}

// From the query's last join (the ownership subquery has only inner joins) to its grouping.
const outerWhere = (sql: string) => sql.slice(sql.lastIndexOf('left join '), sql.lastIndexOf(' group by '));

describe('the class report reads', () => {
  for (const read of ['pupils', 'subjects'] as const) {
    it(`${read}: ownership, year, period and place are one WHERE`, async () => {
      const [statement, ...others] = await capture('teacher', (repository) => repository[read]({ ...PERIOD, sectionId: 'section-1' }));
      expect(others).toEqual([]);
      const where = outerWhere(statement.sql);
      expect(where).toContain('"homework"."teacher_assignment_id"');
      expect(where).toContain('"homework"."academic_year_id" = $');
      expect(where).toContain('"homework"."date" >= $');
      expect(where).toContain('"homework"."date" <= $');
      expect(where).toContain('"placed_section"."id" = $');
      expect(statement.params).toEqual(expect.arrayContaining(['user-1', 'year-1', PERIOD.from, PERIOD.to, 'section-1']));
      // A pupil is counted in the section they sat in on the homework's date.
      expect(statement.sql).toContain('placement.valid_from <= "homework"."date"');
      expect(statement.sql.match(/ where /g)?.length).toBeGreaterThan(0);
    });
  }

  it('a class narrows by the class of the section the pupil sat in', async () => {
    const [statement] = await capture('principal', (repository) => repository.subjects({ ...PERIOD, classId: 'class-1' }));
    expect(outerWhere(statement.sql)).toContain('"placed_section"."class_id" = $');
    expect(statement.params).toContain('class-1');
  });

  it('a family reads no row: only the staff chains own the report', async () => {
    for (const role of ['parent', 'student', 'custom-role']) {
      const [statement] = await capture(role, (repository) => repository.pupils(PERIOD));
      expect(outerWhere(statement.sql), role).toContain('1 = 0');
    }
  });

  it('school-wide staff read every teacher', async () => {
    const [statement] = await capture('principal', (repository) => repository.pupils(PERIOD));
    expect(outerWhere(statement.sql)).not.toContain('1 = 0');
  });

  it('pupils come with their Massar line, subjects with their follow-up counts', async () => {
    const [pupils] = await capture('teacher', (repository) => repository.pupils(PERIOD));
    expect(pupils.sql).toContain('left join "massar_enrollments" "listed"');
    expect(pupils.sql).toContain('min("listed"."position")');
    const [subjects] = await capture('teacher', (repository) => repository.subjects(PERIOD));
    expect(subjects.sql).not.toContain('massar_enrollments');
    expect(subjects.sql).toContain('count(distinct "homework"."id") filter (where "homework_completions"."id" is not null)');
  });
});

describe('the report service', () => {
  it('checks the reader may see a class before reading', async () => {
    const calls: string[] = [];
    const validator = { ensureMayReadRoster: ({ role }: { role: string }) => { calls.push(`check:${role}`); if (role === 'parent') throw new Error('refused'); } };
    const reports = {
      subjects: async () => { calls.push('subjects'); return []; },
      pupils: async () => { calls.push('pupils'); return []; },
    };
    const service = new HomeworkService(null as any, validator as any, null as any, null as any, null as any, reports as any);
    await expect(service.report(PERIOD, { id: 'u', role: 'parent' } as any)).rejects.toThrow('refused');
    expect(calls).toEqual(['check:parent']);
    expect(await service.report(PERIOD, { id: 'u', role: 'teacher' } as any)).toEqual({ ...PERIOD, sections: [] });
    expect(calls.slice(1).sort()).toEqual(['check:teacher', 'pupils', 'subjects']);
  });
});

describe('the report query', () => {
  it('takes a period whose end is not before its start', () => {
    expect(homeworkReportQuery.safeParse({ from: '2026-11-01', to: '2026-11-01' }).success).toBe(true);
    const refused = homeworkReportQuery.safeParse({ from: '2026-11-02', to: '2026-11-01' });
    expect(refused.success).toBe(false);
    expect(refused.error?.issues[0].message).toBe('homework.errors.reportPeriod');
    expect(homeworkReportQuery.safeParse({ from: '01/11/2026', to: '2026-11-28' }).success).toBe(false);
  });
});

describe('the report assembly', () => {
  const place = (section: string, klass: string) => ({ sectionId: section, sectionName: section.slice(-1), classId: klass, className: klass });
  const counts = (checked: number, done: number, incomplete: number, notDone: number) => ({ checked, done, incomplete, notDone });
  const subjects: HomeworkReportSubjectRow[] = [
    { ...place('ce2-b', 'CE2'), subjectId: 'math', subjectName: 'Maths', teacherId: 't-2', teacherName: 'M. Bennani', given: 3, followedUp: 3, ...counts(60, 55, 2, 3) },
    { ...place('cp-a', 'CP'), subjectId: 'fr', subjectName: 'Français', teacherId: 't-1', teacherName: 'Mme Alaoui', given: 2, followedUp: 1, ...counts(20, 18, 0, 2) },
    { ...place('ce2-b', 'CE2'), subjectId: 'ar', subjectName: 'Arabe', teacherId: null, teacherName: null, given: 1, followedUp: 0, ...counts(0, 0, 0, 0) },
  ];
  const pupils: HomeworkReportPupilRow[] = [
    { ...place('ce2-b', 'CE2'), studentId: 's-2', studentName: 'Zineb', massarPosition: 1, subjectId: 'math', ...counts(3, 1, 1, 1) },
    { ...place('ce2-b', 'CE2'), studentId: 's-1', studentName: 'Amine', massarPosition: null, subjectId: 'math', ...counts(3, 3, 0, 0) },
    { ...place('ce2-b', 'CE2'), studentId: 's-2', studentName: 'Zineb', massarPosition: 1, subjectId: 'ar', ...counts(0, 0, 0, 0) },
  ];
  const report = buildHomeworkReport(PERIOD, subjects, pupils);

  it('orders sections by class, subjects by name, pupils as Massar lists them', () => {
    expect(report.sections.map((section) => section.section.id)).toEqual(['cp-a', 'ce2-b']);
    const ce2 = report.sections[1];
    expect(ce2.subjects.map((line) => line.subject.name)).toEqual(['Arabe', 'Maths']);
    expect(ce2.subjects[0].teacher).toBeNull();
    expect(ce2.pupils.map((pupil) => pupil.name)).toEqual(['Zineb', 'Amine']);
  });

  it('sums each section and each pupil from the reads', () => {
    const ce2 = report.sections[1];
    expect([ce2.given, ce2.followedUp]).toEqual([4, 3]);
    expect(ce2.counts).toEqual(counts(60, 55, 2, 3));
    expect(ce2.pupils[0].counts).toEqual(counts(3, 1, 1, 1));
    expect(Object.keys(ce2.pupils[0].bySubject).sort()).toEqual(['ar', 'math']);
    expect(report.sections[0].pupils).toEqual([]);
    expect([report.from, report.to]).toEqual([PERIOD.from, PERIOD.to]);
  });
});
