import { and, asc, desc, eq, gt, inArray, isNull, lt, max, min, ne, or, sql } from 'drizzle-orm';

import { DB } from '../../database/db';
import {
  classes,
  routineDuties,
  routineEntries,
  routinePeriods,
  routineSchedules,
  settings,
  sections,
  staff,
  subjects,
  teacherAssignments,
  teachers,
} from '../../database/schema';
import { Repository } from '../../najm';
import { Year } from '../academicYears/requestYear';
import type { ResolvedAcademicYear } from '../academicYears/AcademicYearValidator';
import type { RoutineListQuery } from './ClassRoutineDto';
import { DEFAULT_TEACHING_DAYS, type RoutineDay } from '@sms/contracts/routines';
import { managesGrade } from '../staff/monitorScope';
import { ScopeContext } from '../../auth';
import { supervisesClass } from '../staff/supervisorScope';

export type RoutineReader = { id: string; role: string };

/** One staff member's day: their first start and last end, and the cycle each is in. */
export type StaffDay = { firstStart: string; lastEnd: string; firstCycleId: string | null; lastCycleId: string | null };

/**
 * Folds rows of (staff, cycle, first start, last end) into each staff member's
 * day; the earliest start and the latest end each decide a cycle, and an
 * earlier row wins a tie.
 */
export function mergeDayPlan(rows: readonly { staffId: string | null; cycleId: string | null; firstStart: string | null; lastEnd: string | null }[]) {
  const plan = new Map<string, StaffDay>();
  for (const row of rows) {
    if (!row.staffId || !row.firstStart || !row.lastEnd) continue;
    const known = plan.get(row.staffId);
    if (!known) {
      plan.set(row.staffId, { firstStart: row.firstStart, lastEnd: row.lastEnd, firstCycleId: row.cycleId ?? null, lastCycleId: row.cycleId ?? null });
      continue;
    }
    if (row.firstStart < known.firstStart) {
      known.firstStart = row.firstStart;
      known.firstCycleId = row.cycleId ?? null;
    }
    if (row.lastEnd > known.lastEnd) {
      known.lastEnd = row.lastEnd;
      known.lastCycleId = row.cycleId ?? null;
    }
  }
  return plan;
}

@Repository()
export class ClassRoutineRepository {
  declare db: DB;
  declare _scopeCtx: ScopeContext;
  @Year() private readonly year!: ResolvedAcademicYear;

  // A timetable belongs to the year stored on it, its class's year.
  private inSelectedYear() {
    return eq(routineSchedules.academicYear, this.year.label);
  }

  private supervisorClassScope() {
    const reader = this._scopeCtx?.getUser();
    return reader?.role === 'supervisor' ? supervisesClass(classes.id, reader.id) : undefined;
  }

  async clearForSeedReset() {
    await this.db.delete(routineEntries);
    await this.db.delete(routineDuties);
    await this.db.delete(routinePeriods);
    await this.db.delete(routineSchedules);
  }

  async getSchoolTeachingDays() {
    const [school] = await this.db.select({ teachingDays: settings.teachingDays }).from(settings)
      .orderBy(desc(settings.createdAt)).limit(1);
    return school?.teachingDays ?? [...DEFAULT_TEACHING_DAYS];
  }

  async getSchoolDay() {
    const [school] = await this.db.select({
      schoolStartTime: settings.schoolStartTime,
      schoolEndTime: settings.schoolEndTime,
      lunchBreakDuration: settings.lunchBreakDuration,
    }).from(settings).orderBy(desc(settings.createdAt)).limit(1);
    return school;
  }

  async getPeriods(includeInactive = false, scheduleId?: string) {
    const conditions = [scheduleId
      ? eq(routinePeriods.scheduleId, scheduleId)
      : isNull(routinePeriods.scheduleId)];
    if (!includeInactive) conditions.push(eq(routinePeriods.isActive, true));
    return this.db.select().from(routinePeriods)
      .where(and(...conditions))
      .orderBy(asc(routinePeriods.sortOrder));
  }

  async getPeriod(id: string) {
    const [period] = await this.db.select().from(routinePeriods).where(eq(routinePeriods.id, id)).limit(1);
    return period;
  }

  async createPeriod(data: typeof routinePeriods.$inferInsert) {
    const [created] = await this.db.insert(routinePeriods).values(data).returning();
    return created;
  }

  async createPeriods(data: (typeof routinePeriods.$inferInsert)[]) {
    return this.db.insert(routinePeriods).values(data).returning();
  }

  async updatePeriod(id: string, data: Partial<typeof routinePeriods.$inferInsert>) {
    const [updated] = await this.db.update(routinePeriods).set(data).where(eq(routinePeriods.id, id)).returning();
    return updated;
  }

  async deletePeriods(ids: string[]) {
    if (!ids.length) return [];
    return this.db.delete(routinePeriods).where(inArray(routinePeriods.id, ids)).returning();
  }

  async list(filters: RoutineListQuery = {}, includeArchived = false) {
    const conditions = [this.inSelectedYear(), this.supervisorClassScope()];
    if (filters.sectionId) conditions.push(eq(routineSchedules.sectionId, filters.sectionId));
    if (filters.status) conditions.push(eq(routineSchedules.status, filters.status));
    else if (!includeArchived) conditions.push(inArray(routineSchedules.status, ['draft', 'published']));
    if (filters.classId) conditions.push(eq(sections.classId, filters.classId));

    return this.db.select({
      id: routineSchedules.id,
      sectionId: routineSchedules.sectionId,
      academicYear: routineSchedules.academicYear,
      name: routineSchedules.name,
      status: routineSchedules.status,
      activeDays: routineSchedules.activeDays,
      layoutConfig: routineSchedules.layoutConfig,
      publishedAt: routineSchedules.publishedAt,
      createdAt: routineSchedules.createdAt,
      updatedAt: routineSchedules.updatedAt,
      sectionName: sections.name,
      classId: classes.id,
      className: classes.name,
      classAcademicYear: classes.academicYear,
      roomNumber: sections.roomNumber,
    })
      .from(routineSchedules)
      .innerJoin(sections, eq(routineSchedules.sectionId, sections.id))
      .innerJoin(classes, eq(sections.classId, classes.id))
      .where(and(...conditions))
      .orderBy(desc(routineSchedules.updatedAt));
  }

  async getSchedule(id: string) {
    const [schedule] = await this.db.select({
      id: routineSchedules.id,
      sectionId: routineSchedules.sectionId,
      academicYear: routineSchedules.academicYear,
      name: routineSchedules.name,
      status: routineSchedules.status,
      activeDays: routineSchedules.activeDays,
      layoutConfig: routineSchedules.layoutConfig,
      publishedAt: routineSchedules.publishedAt,
      publishedBy: routineSchedules.publishedBy,
      createdAt: routineSchedules.createdAt,
      updatedAt: routineSchedules.updatedAt,
      sectionName: sections.name,
      classId: classes.id,
      className: classes.name,
      roomNumber: sections.roomNumber,
    })
      .from(routineSchedules)
      .innerJoin(sections, eq(routineSchedules.sectionId, sections.id))
      .innerJoin(classes, eq(sections.classId, classes.id))
      .where(and(eq(routineSchedules.id, id), this.inSelectedYear(), this.supervisorClassScope()))
      .limit(1);
    return schedule;
  }

  /**
   * Who teaches a lesson: the teacher it names, else the teacher assigned to
   * the timetable's section for the lesson's subject (the earliest assignment
   * when several share it). A timetable built or imported with subjects alone
   * still reaches each teacher's Planning, and follows the Teachers page when
   * an assignment changes. Needs `routine_entries` and `routine_schedules` in
   * the query, and `teacher_assignments` joined on the lesson's own assignment.
   */
  private lessonTeacherId() {
    return sql<string | null>`coalesce(${teacherAssignments.teacherId}, (
      select section_assignment.teacher_id from teacher_assignments section_assignment
      where section_assignment.section_id = ${routineSchedules.sectionId}
        and section_assignment.subject_id = ${routineEntries.subjectId}
        and section_assignment.teacher_id is not null
      order by section_assignment.created_at, section_assignment.id
      limit 1))`;
  }

  /**
   * Each staff member's first start and last end on a weekday of `yearLabel`,
   * from the lessons they teach (the lesson's teacher, as the timetable shows
   * it) and the duties they hold, in each section's current timetable (draft
   * or published), with the cycles their first and last ones are in. The year is named,
   * not selected: the fingerprint device asks with no selected year, for the
   * year of the scan's own date.
   */
  async getStaffDayPlan(yearLabel: string, weekday: RoutineDay) {
    const current = and(
      eq(routineSchedules.academicYear, yearLabel),
      inArray(routineSchedules.status, ['draft', 'published']),
      sql`${routineSchedules.activeDays} ? ${weekday}`,
    );
    const [lessons, duties] = await Promise.all([
      this.db.select({
        staffId: teachers.staffId,
        cycleId: classes.cycleId,
        firstStart: min(routinePeriods.startTime),
        lastEnd: max(routinePeriods.endTime),
      })
        .from(routineEntries)
        .innerJoin(routineSchedules, eq(routineEntries.scheduleId, routineSchedules.id))
        .innerJoin(routinePeriods, eq(routineEntries.periodId, routinePeriods.id))
        .leftJoin(teacherAssignments, eq(routineEntries.teacherAssignmentId, teacherAssignments.id))
        .innerJoin(teachers, eq(teachers.id, this.lessonTeacherId()))
        .leftJoin(sections, eq(sections.id, routineSchedules.sectionId))
        .leftJoin(classes, eq(classes.id, sections.classId))
        .where(and(current, eq(routineEntries.dayOfWeek, weekday)))
        .groupBy(teachers.staffId, classes.cycleId),
      this.db.select({
        staffId: routineDuties.staffId,
        cycleId: classes.cycleId,
        firstStart: min(routinePeriods.startTime),
        lastEnd: max(routinePeriods.endTime),
      })
        .from(routineDuties)
        .innerJoin(routineSchedules, eq(routineDuties.scheduleId, routineSchedules.id))
        .innerJoin(routinePeriods, eq(routineDuties.periodId, routinePeriods.id))
        .leftJoin(sections, eq(sections.id, routineSchedules.sectionId))
        .leftJoin(classes, eq(classes.id, sections.classId))
        .where(and(current, eq(routineDuties.dayOfWeek, weekday)))
        .groupBy(routineDuties.staffId, classes.cycleId),
    ]);
    return mergeDayPlan([...lessons, ...duties]);
  }

  /** The assignment a new lesson takes by default: the same teacher lessonTeacherId reads. */
  async defaultAssignmentFor(sectionId: string, subjectId: string) {
    const [row] = await this.db.select({ id: teacherAssignments.id })
      .from(teacherAssignments)
      .where(and(eq(teacherAssignments.sectionId, sectionId), eq(teacherAssignments.subjectId, subjectId), sql`${teacherAssignments.teacherId} is not null`))
      .orderBy(asc(teacherAssignments.createdAt), asc(teacherAssignments.id))
      .limit(1);
    return row?.id ?? null;
  }

  async getEntries(scheduleId: string) {
    return this.db.select({
      id: routineEntries.id,
      scheduleId: routineEntries.scheduleId,
      dayOfWeek: routineEntries.dayOfWeek,
      periodId: routineEntries.periodId,
      teacherAssignmentId: routineEntries.teacherAssignmentId,
      roomNumber: routineEntries.roomNumber,
      notes: routineEntries.notes,
      contentGroups: routineEntries.contentGroups,
      version: routineEntries.version,
      teacherId: teachers.id,
      teacherName: staff.name,
      subjectId: routineEntries.subjectId,
      subjectName: subjects.name,
      subjectCode: subjects.code,
    })
      .from(routineEntries)
      .innerJoin(routineSchedules, eq(routineEntries.scheduleId, routineSchedules.id))
      .innerJoin(subjects, eq(routineEntries.subjectId, subjects.id))
      .leftJoin(teacherAssignments, eq(routineEntries.teacherAssignmentId, teacherAssignments.id))
      .leftJoin(teachers, eq(teachers.id, this.lessonTeacherId()))
      .leftJoin(staff, eq(teachers.staffId, staff.id))
      .where(eq(routineEntries.scheduleId, scheduleId));
  }

  async getDuties(scheduleId: string) {
    return this.db.select({
      id: routineDuties.id,
      scheduleId: routineDuties.scheduleId,
      dayOfWeek: routineDuties.dayOfWeek,
      periodId: routineDuties.periodId,
      staffId: routineDuties.staffId,
      staffName: staff.name,
      staffRole: staff.role,
      teacherId: teachers.id,
      teacherName: staff.name,
      notes: routineDuties.notes,
    })
      .from(routineDuties)
      .innerJoin(staff, eq(routineDuties.staffId, staff.id))
      .leftJoin(teachers, eq(staff.id, teachers.staffId))
      .where(eq(routineDuties.scheduleId, scheduleId));
  }

  async getDuty(id: string) {
    const [duty] = await this.db.select().from(routineDuties).where(eq(routineDuties.id, id)).limit(1);
    return duty;
  }

  async getStaffSupervisor(id: string) {
    const [member] = await this.db.select({
      id: staff.id,
      name: staff.name,
      role: staff.role,
      teacherId: teachers.id,
    })
      .from(staff)
      .leftJoin(teachers, eq(staff.id, teachers.staffId))
      .where(eq(staff.id, id))
      .limit(1);
    return member;
  }

  async getDutyCandidates() {
    return this.db.select({
      staffId: staff.id,
      staffName: staff.name,
      staffRole: staff.role,
      teacherId: teachers.id,
    })
      .from(staff)
      .leftJoin(teachers, eq(staff.id, teachers.staffId))
      .where(eq(staff.status, 'active'))
      .orderBy(asc(staff.name));
  }

  async getEntry(id: string) {
    const [entry] = await this.db.select().from(routineEntries).where(eq(routineEntries.id, id)).limit(1);
    return entry;
  }

  async getSection(sectionId: string) {
    const [section] = await this.db.select({
      id: sections.id,
      classId: sections.classId,
      name: sections.name,
      roomNumber: sections.roomNumber,
      classAcademicYear: classes.academicYear,
    }).from(sections).innerJoin(classes, eq(sections.classId, classes.id))
      .where(and(eq(sections.id, sectionId), this.supervisorClassScope())).limit(1);
    return section;
  }

  async getAssignment(id: string) {
    const [assignment] = await this.db.select({
      id: teacherAssignments.id,
      teacherId: teacherAssignments.teacherId,
      teacherStaffId: teachers.staffId,
      sectionId: teacherAssignments.sectionId,
      classId: teacherAssignments.classId,
      subjectId: teacherAssignments.subjectId,
    })
      .from(teacherAssignments)
      .innerJoin(teachers, eq(teacherAssignments.teacherId, teachers.id))
      .where(eq(teacherAssignments.id, id))
      .limit(1);
    return assignment;
  }

  async getSubject(id: string) {
    const [subject] = await this.db.select({ id: subjects.id }).from(subjects).where(eq(subjects.id, id)).limit(1);
    return subject;
  }

  // Subjects are the school's, not a class's: any of them can be a lesson.
  async getSubjects() {
    return this.db.select({ id: subjects.id, name: subjects.name, code: subjects.code })
      .from(subjects)
      .orderBy(asc(subjects.name));
  }

  async getAssignmentsForSection(sectionId: string) {
    return this.db.select({
      id: teacherAssignments.id,
      classId: teacherAssignments.classId,
      sectionId: teacherAssignments.sectionId,
      teacherId: teachers.id,
      teacherName: staff.name,
      subjectId: subjects.id,
      subjectName: subjects.name,
      subjectCode: subjects.code,
    })
      .from(teacherAssignments)
      .innerJoin(teachers, eq(teacherAssignments.teacherId, teachers.id))
      .innerJoin(staff, eq(teachers.staffId, staff.id))
      .innerJoin(subjects, eq(teacherAssignments.subjectId, subjects.id))
      .where(eq(teacherAssignments.sectionId, sectionId))
      .orderBy(asc(subjects.name), asc(staff.name));
  }

  // The page's class and section filters, in the classes list's order.
  async getClassesInSelectedYear(reader?: RoutineReader) {
    return this.db.select({ id: classes.id, name: classes.name, academicYear: classes.academicYear })
      .from(classes)
      .where(and(eq(classes.academicYear, this.year.label), this.managedGrade(reader)))
      .orderBy(classes.createdAt, classes.name);
  }

  async getClassSectionsInSelectedYear(reader?: RoutineReader) {
    return this.db.select({ id: sections.id, classId: sections.classId, name: sections.name })
      .from(sections)
      .innerJoin(classes, eq(sections.classId, classes.id))
      .where(and(eq(classes.academicYear, this.year.label), this.managedGrade(reader)))
      .orderBy(sections.name);
  }

  private managedGrade(reader?: RoutineReader) {
    if (reader?.role === 'supervisor') return supervisesClass(classes.id, reader.id);
    return reader?.role === 'monitor' ? managesGrade(classes.name, reader.id) : undefined;
  }

  // Import matches a file's class and section names against the selected year's.
  async getSectionsInSelectedYear() {
    return this.db.select({ id: sections.id, name: sections.name, className: classes.name })
      .from(sections)
      .innerJoin(classes, eq(sections.classId, classes.id))
      .where(eq(classes.academicYear, this.year.label));
  }

  // Import replaces a timetable's lessons and supervision; its periods follow with the layout.
  async clearScheduleContent(scheduleId: string) {
    await this.db.delete(routineEntries).where(eq(routineEntries.scheduleId, scheduleId));
    await this.db.delete(routineDuties).where(eq(routineDuties.scheduleId, scheduleId));
  }

  // A new timetable takes the selected year.
  async createSchedule(data: Omit<typeof routineSchedules.$inferInsert, 'academicYear'>) {
    const [created] = await this.db.insert(routineSchedules)
      .values({ ...data, academicYear: this.year.label }).returning();
    return created;
  }

  async updateSchedule(id: string, data: Partial<typeof routineSchedules.$inferInsert>) {
    const [updated] = await this.db.update(routineSchedules).set(data)
      .where(and(eq(routineSchedules.id, id), this.inSelectedYear())).returning();
    return updated;
  }

  async deleteSchedule(id: string) {
    const [deleted] = await this.db.delete(routineSchedules)
      .where(and(eq(routineSchedules.id, id), this.inSelectedYear())).returning();
    return deleted;
  }

  async createEntry(data: typeof routineEntries.$inferInsert) {
    const [created] = await this.db.insert(routineEntries).values(data).returning();
    return created;
  }

  async updateEntry(id: string, data: Partial<typeof routineEntries.$inferInsert>) {
    const [updated] = await this.db.update(routineEntries).set(data).where(eq(routineEntries.id, id)).returning();
    return updated;
  }

  async updateEntryIfVersion(id: string, version: number, data: Partial<typeof routineEntries.$inferInsert>) {
    const [updated] = await this.db.update(routineEntries)
      .set({ ...data, version: sql`${routineEntries.version} + 1` })
      .where(and(eq(routineEntries.id, id), eq(routineEntries.version, version)))
      .returning();
    return updated;
  }

  async updateEntryPeriod(id: string, periodId: string) {
    const [updated] = await this.db.update(routineEntries)
      .set({ periodId })
      .where(eq(routineEntries.id, id))
      .returning();
    return updated;
  }

  async createDuty(data: typeof routineDuties.$inferInsert) {
    const [created] = await this.db.insert(routineDuties).values(data).returning();
    return created;
  }

  async updateDuty(id: string, data: Partial<typeof routineDuties.$inferInsert>) {
    const [updated] = await this.db.update(routineDuties).set(data).where(eq(routineDuties.id, id)).returning();
    return updated;
  }

  async deleteDuty(id: string) {
    const [deleted] = await this.db.delete(routineDuties).where(eq(routineDuties.id, id)).returning();
    return deleted;
  }

  async updateDutyPeriod(id: string, periodId: string) {
    const [updated] = await this.db.update(routineDuties).set({ periodId }).where(eq(routineDuties.id, id)).returning();
    return updated;
  }

  async deleteEntry(id: string) {
    const [deleted] = await this.db.delete(routineEntries).where(eq(routineEntries.id, id)).returning();
    return deleted;
  }

  async deleteEntryIfVersion(id: string, version: number) {
    const [deleted] = await this.db.delete(routineEntries)
      .where(and(eq(routineEntries.id, id), eq(routineEntries.version, version)))
      .returning();
    return deleted;
  }

  // The section's current timetable in the selected year.
  async getPublishedForSection(sectionId: string) {
    const conditions = [
      eq(routineSchedules.sectionId, sectionId),
      inArray(routineSchedules.status, ['draft', 'published']),
      this.inSelectedYear(),
    ];
    const [schedule] = await this.db.select({ id: routineSchedules.id })
      .from(routineSchedules)
      .where(and(...conditions))
      .orderBy(
        sql`case when ${routineSchedules.status} = 'published' then 0 else 1 end`,
        desc(routineSchedules.updatedAt),
      )
      .limit(1);
    return schedule;
  }

  async teacherIdForUser(userId: string) {
    const [row] = await this.db.select({ id: teachers.id })
      .from(teachers)
      .innerJoin(staff, eq(teachers.staffId, staff.id))
      .where(eq(staff.userId, userId))
      .limit(1);
    return row?.id ?? null;
  }

  async getTeacherScheduleIdsInSelectedYear(teacherId: string) {
    return this.getTeacherScheduleIds(teacherId, this.year.label);
  }

  // A named year: the teacher dashboard reads the active year's week.
  async getTeacherScheduleIds(teacherId: string, academicYear: string) {
    // The same teacher a timetable shows on the lesson (lessonTeacherId).
    const conditions = [
      sql`${this.lessonTeacherId()} = ${teacherId}`,
      inArray(routineSchedules.status, ['draft', 'published']),
    ];
    conditions.push(eq(routineSchedules.academicYear, academicYear));
    const rows = await this.db.select({
      id: routineSchedules.id,
      sectionId: routineSchedules.sectionId,
      academicYear: routineSchedules.academicYear,
      status: routineSchedules.status,
      updatedAt: routineSchedules.updatedAt,
    })
      .from(routineEntries)
      .innerJoin(routineSchedules, eq(routineEntries.scheduleId, routineSchedules.id))
      .leftJoin(teacherAssignments, eq(routineEntries.teacherAssignmentId, teacherAssignments.id))
      .where(and(...conditions))
      .orderBy(
        sql`case when ${routineSchedules.status} = 'published' then 0 else 1 end`,
        desc(routineSchedules.updatedAt),
      );
    const currentBySection = new Map<string, string>();
    for (const row of rows) {
      const key = `${row.sectionId}:${row.academicYear}`;
      if (!currentBySection.has(key)) currentBySection.set(key, row.id);
    }
    const dutyConditions = [
      eq(teachers.id, teacherId),
      inArray(routineSchedules.status, ['draft', 'published']),
    ];
    dutyConditions.push(eq(routineSchedules.academicYear, academicYear));
    const dutyRows = await this.db.select({
      id: routineSchedules.id,
      sectionId: routineSchedules.sectionId,
      academicYear: routineSchedules.academicYear,
    })
      .from(routineDuties)
      .innerJoin(routineSchedules, eq(routineDuties.scheduleId, routineSchedules.id))
      .innerJoin(teachers, eq(routineDuties.staffId, teachers.staffId))
      .where(and(...dutyConditions));
    for (const row of dutyRows) {
      const key = `${row.sectionId}:${row.academicYear}`;
      if (!currentBySection.has(key)) currentBySection.set(key, row.id);
    }
    return [...currentBySection.values()];
  }

  async findDutyConflicts(input: {
    scheduleId: string;
    academicYear: string;
    dayOfWeek: typeof routineDuties.$inferInsert.dayOfWeek;
    staffId: string;
    startTime: string;
    endTime: string;
    excludeDutyId?: string;
  }) {
    const conditions = [
      eq(routineDuties.staffId, input.staffId),
      eq(routineDuties.dayOfWeek, input.dayOfWeek),
      ne(routineDuties.scheduleId, input.scheduleId),
      inArray(routineSchedules.status, ['draft', 'published']),
      eq(routineSchedules.academicYear, input.academicYear),
      lt(routinePeriods.startTime, input.endTime),
      gt(routinePeriods.endTime, input.startTime),
    ];
    if (input.excludeDutyId) conditions.push(ne(routineDuties.id, input.excludeDutyId));
    return this.db.select({ id: routineDuties.id })
      .from(routineDuties)
      .innerJoin(routineSchedules, eq(routineDuties.scheduleId, routineSchedules.id))
      .innerJoin(routinePeriods, eq(routineDuties.periodId, routinePeriods.id))
      .where(and(...conditions));
  }

  async findConflicts(input: {
    scheduleId: string;
    sectionId: string;
    academicYear: string;
    dayOfWeek: typeof routineEntries.$inferInsert.dayOfWeek;
    periodId: string;
    startTime: string;
    endTime: string;
    teacherId?: string;
    roomNumber?: string | null;
    excludeEntryId?: string;
  }) {
    const conditions = [
      eq(routineEntries.dayOfWeek, input.dayOfWeek),
      ne(routineEntries.scheduleId, input.scheduleId),
      inArray(routineSchedules.status, ['draft', 'published']),
      eq(routineSchedules.academicYear, input.academicYear),
      lt(routinePeriods.startTime, input.endTime),
      gt(routinePeriods.endTime, input.startTime),
      or(
        ne(routineSchedules.sectionId, input.sectionId),
        ne(routineSchedules.academicYear, input.academicYear),
      )!,
    ];
    if (input.excludeEntryId) conditions.push(ne(routineEntries.id, input.excludeEntryId));

    const rows = await this.db.select({
      entryId: routineEntries.id,
      scheduleId: routineSchedules.id,
      sectionId: routineSchedules.sectionId,
      sectionName: sections.name,
      teacherId: teacherAssignments.teacherId,
      roomNumber: routineEntries.roomNumber,
      defaultRoomNumber: sections.roomNumber,
    })
      .from(routineEntries)
      .innerJoin(routineSchedules, eq(routineEntries.scheduleId, routineSchedules.id))
      .innerJoin(routinePeriods, eq(routineEntries.periodId, routinePeriods.id))
      .innerJoin(sections, eq(routineSchedules.sectionId, sections.id))
      // A lesson with no teacher still holds its room.
      .leftJoin(teacherAssignments, eq(routineEntries.teacherAssignmentId, teacherAssignments.id))
      .where(and(...conditions));

    const targetRoom = input.roomNumber || null;
    return rows.filter((row) =>
      (!!input.teacherId && row.teacherId === input.teacherId)
      || (!!targetRoom && (row.roomNumber || row.defaultRoomNumber) === targetRoom),
    );
  }
}
