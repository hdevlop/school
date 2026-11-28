import { and, eq, gte, isNull, lte, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { Repository } from '../../najm';
import { Owned, type OwnedWhere } from '../../auth';
import { DB } from '../../database/db';
import {
  classes, homework, homeworkCompletions, massarEnrollments, sections, staff, studentEnrollmentPlacements, studentEnrollments,
  students, subjects, teacherAssignments, teachers,
} from '../../database/schema';
import { inReportingYear } from '../academicYears/academicRecordYear';
import type { ResolvedAcademicYear } from '../academicYears/AcademicYearValidator';
import { Year } from '../academicYears/requestYear';
import { inTargetSectionOnSourceDate } from '../academicSources/placedOnSourceDate';
import { Homework } from './HomeworkGuards';
import type { HomeworkReportQuery } from './HomeworkDto';
import type { HomeworkReportPupilRow, HomeworkReportSubjectRow } from './homeworkReport';

// The names inTargetSectionOnSourceDate reads its rows by.
const enrollment = alias(studentEnrollments, 'enrollment');
const placement = alias(studentEnrollmentPlacements, 'placement');
const placed = alias(sections, 'placed_section');
const placedClass = alias(classes, 'placed_class');
const listed = alias(massarEnrollments, 'listed');

const counted = (status: string) => sql<number>`(count(*) filter (where ${homeworkCompletions.status} = ${status}))::int`;
const followUpCounts = {
  checked: sql<number>`count(${homeworkCompletions.id})::int`,
  done: counted('done'),
  incomplete: counted('incomplete'),
  notDone: counted('not_done'),
};

/**
 * The class report's reads. Only the staff chains of `Homework` own its rows:
 * a family has no rule here, so it reads nothing, never the class.
 */
@Repository()
export class HomeworkReportRepository {
  @Year() private readonly year!: ResolvedAcademicYear;
  declare db: DB;
  @Owned(Homework)
  private ownedWhere!: OwnedWhere;

  /**
   * One row per homework and pupil it was given to: the pupil sat in one of
   * its target sections on its date, the section the row is counted in.
   * The follow-up is joined when one was recorded.
   */
  // A generic selection loses drizzle's row type through the joins; each read states its own.
  private given(select: Record<string, unknown>, query: HomeworkReportQuery, { massarOrder = false } = {}) {
    const rows = this.db.select(select as any).from(homework)
      .innerJoin(teacherAssignments, eq(homework.teacherAssignmentId, teacherAssignments.id))
      .innerJoin(subjects, eq(teacherAssignments.subjectId, subjects.id))
      .leftJoin(teachers, eq(teacherAssignments.teacherId, teachers.id))
      .leftJoin(staff, eq(teachers.staffId, staff.id))
      .innerJoin(enrollment, sql`true`)
      .innerJoin(placement, and(eq(placement.enrollmentId, enrollment.id), inTargetSectionOnSourceDate(homework)))
      .innerJoin(placed, eq(placed.id, placement.sectionId))
      .innerJoin(placedClass, eq(placedClass.id, placed.classId))
      .innerJoin(students, eq(students.id, enrollment.studentId))
      .leftJoin(homeworkCompletions, and(eq(homeworkCompletions.homeworkId, homework.id), eq(homeworkCompletions.studentId, students.id)))
      .$dynamic();
    // The pupil's line in Massar's list that year, for the report's order.
    const ordered = massarOrder ? rows.leftJoin(listed, and(
      eq(listed.studentId, students.id),
      eq(listed.academicYearId, enrollment.academicYearId),
      isNull(listed.leftOn),
    )) : rows;
    return ordered.where(this.condition(query));
  }

  // Ownership, year, period and place are one WHERE.
  private condition({ from, to, classId, sectionId }: HomeworkReportQuery): SQL {
    return and(
      this.ownedWhere(),
      inReportingYear(homework.academicYearId, homework.date, this.year),
      gte(homework.date, from),
      lte(homework.date, to),
      classId ? eq(placed.classId, classId) : undefined,
      sectionId ? eq(placed.id, sectionId) : undefined,
    )!;
  }

  /** Each pupil's follow-up by subject, in the section they sat in. */
  async pupils(query: HomeworkReportQuery): Promise<HomeworkReportPupilRow[]> {
    const rows = await this.given({
      sectionId: placed.id,
      sectionName: placed.name,
      classId: placedClass.id,
      className: placedClass.name,
      studentId: students.id,
      studentName: students.name,
      massarPosition: sql<number | null>`min(${listed.position})`,
      subjectId: subjects.id,
      ...followUpCounts,
    }, query, { massarOrder: true })
      .groupBy(placed.id, placed.name, placedClass.id, placedClass.name, students.id, students.name, subjects.id);
    return rows as unknown as HomeworkReportPupilRow[];
  }

  /** What each teacher gave each section in each subject, and how much of it was followed up. */
  async subjects(query: HomeworkReportQuery): Promise<HomeworkReportSubjectRow[]> {
    const rows = await this.given({
      sectionId: placed.id,
      sectionName: placed.name,
      classId: placedClass.id,
      className: placedClass.name,
      subjectId: subjects.id,
      subjectName: subjects.name,
      teacherId: teachers.id,
      teacherName: staff.name,
      given: sql<number>`count(distinct ${homework.id})::int`,
      followedUp: sql<number>`(count(distinct ${homework.id}) filter (where ${homeworkCompletions.id} is not null))::int`,
      ...followUpCounts,
    }, query)
      .groupBy(placed.id, placed.name, placedClass.id, placedClass.name, subjects.id, subjects.name, teachers.id, staff.name);
    return rows as unknown as HomeworkReportSubjectRow[];
  }
}
