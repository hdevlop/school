import { DB } from '../../database/db';
import { classes, sections, staff, teacherAssignments, teachers, users } from '../../database/schema';
import { Repository } from '../../najm';
import { and, asc, eq, type SQL } from 'drizzle-orm';
import { Year } from '../academicYears/requestYear';
import type { ResolvedAcademicYear } from '../academicYears/AcademicYearValidator';
import { classRewardGoals, type NewClassRewardGoal } from './classGoalSchema';

/**
 * The class goals of the selected year. Not owned: a goal names a section's
 * target and prize, nothing about a pupil, and whoever prints a section's
 * chart reads it. Who may set one is the validator's question.
 */
@Repository()
export class ClassGoalRepository {
  @Year() private readonly year!: ResolvedAcademicYear;
  declare db: DB;

  /** The selected year's instruction months, `YYYY-MM`, which a monthly goal must fall in. */
  instructionMonths() {
    return { from: String(this.year.instructionStartsOn).slice(0, 7), to: String(this.year.instructionEndsOn).slice(0, 7) };
  }

  // One read condition: the selected year, narrowed by the read's own filter.
  private query(filter?: SQL) {
    return this.db
      .select({
        id: classRewardGoals.id,
        sectionId: classRewardGoals.sectionId,
        period: classRewardGoals.period,
        goal: classRewardGoals.goal,
        prize: classRewardGoals.prize,
        prizeIdea: classRewardGoals.prizeIdea,
        updatedAt: classRewardGoals.updatedAt,
        section: { id: sections.id, name: sections.name },
        class: { id: classes.id, name: classes.name },
        setByUser: { id: users.id, name: users.name },
      })
      .from(classRewardGoals)
      .innerJoin(sections, eq(classRewardGoals.sectionId, sections.id))
      .innerJoin(classes, eq(sections.classId, classes.id))
      .leftJoin(users, eq(classRewardGoals.setBy, users.id))
      .where(and(eq(classRewardGoals.academicYearId, this.year.id), filter));
  }

  async getAll() {
    return this.query().orderBy(asc(classes.name), asc(sections.name), asc(classRewardGoals.period));
  }

  async getById(id: string) {
    const [goal] = await this.query(eq(classRewardGoals.id, id)).limit(1);
    return goal;
  }

  async getSection(sectionId: string) {
    const [section] = await this.db.select({ id: sections.id, classId: sections.classId })
      .from(sections).where(eq(sections.id, sectionId)).limit(1);
    return section;
  }

  async isTeacherAssignedToSection(userId: string, sectionId: string) {
    const [assignment] = await this.db
      .select({ id: teacherAssignments.id })
      .from(teacherAssignments)
      .innerJoin(teachers, eq(teacherAssignments.teacherId, teachers.id))
      .innerJoin(staff, eq(teachers.staffId, staff.id))
      .where(and(eq(teacherAssignments.sectionId, sectionId), eq(staff.userId, userId)))
      .limit(1);
    return Boolean(assignment);
  }

  /** Creates the section's goal for the period, or replaces the one already set. */
  async upsert(data: Omit<NewClassRewardGoal, 'academicYearId'>) {
    const values = { ...data, academicYearId: this.year.id };
    const [saved] = await this.db.insert(classRewardGoals).values(values)
      .onConflictDoUpdate({
        target: [classRewardGoals.academicYearId, classRewardGoals.sectionId, classRewardGoals.period],
        set: { goal: values.goal, prize: values.prize, prizeIdea: values.prizeIdea, setBy: values.setBy, updatedAt: new Date().toISOString() },
      })
      .returning({ id: classRewardGoals.id });
    return this.getById(saved.id);
  }

  async delete(id: string) {
    const [deleted] = await this.db.delete(classRewardGoals)
      .where(and(eq(classRewardGoals.id, id), eq(classRewardGoals.academicYearId, this.year.id)))
      .returning({ id: classRewardGoals.id });
    return deleted;
  }
}
