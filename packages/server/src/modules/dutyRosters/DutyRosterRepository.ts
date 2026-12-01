import { and, asc, eq, inArray, ne } from 'drizzle-orm';

import { DB } from '../../database/db';
import { dutyRosterDays, dutyRosters, dutyRosterTurns, staff } from '../../database/schema';
import { Repository } from '../../najm';
import { Year } from '../academicYears/requestYear';
import type { ResolvedAcademicYear } from '../academicYears/AcademicYearValidator';
import type { DutyRosterGroup } from './dutyRosterSchema';

export type DutyRosterDayRow = typeof dutyRosterDays.$inferInsert;
export type DutyRosterTurnRow = typeof dutyRosterTurns.$inferInsert;

@Repository()
export class DutyRosterRepository {
  declare db: DB;
  @Year() private readonly year!: ResolvedAcademicYear;

  // A roster belongs to the year stored on it.
  private inSelectedYear() {
    return eq(dutyRosters.academicYear, this.year.label);
  }

  /** The week the first staff member of each cell holds when a roster names none. */
  yearStartsOn() {
    return this.year.instructionStartsOn;
  }

  async list() {
    return this.db.select().from(dutyRosters)
      .where(this.inSelectedYear())
      .orderBy(asc(dutyRosters.sortOrder), asc(dutyRosters.name));
  }

  async findById(id: string) {
    const [roster] = await this.db.select().from(dutyRosters)
      .where(and(this.inSelectedYear(), eq(dutyRosters.id, id)))
      .limit(1);
    return roster;
  }

  async findByName(name: string, excludeId?: string) {
    const [roster] = await this.db.select({ id: dutyRosters.id }).from(dutyRosters)
      .where(and(
        this.inSelectedYear(),
        eq(dutyRosters.name, name),
        ...(excludeId ? [ne(dutyRosters.id, excludeId)] : []),
      ))
      .limit(1);
    return roster;
  }

  async getDays(rosterIds: readonly string[]) {
    if (!rosterIds.length) return [];
    return this.db.select().from(dutyRosterDays)
      .where(inArray(dutyRosterDays.rosterId, [...rosterIds]));
  }

  async getTurns(rosterIds: readonly string[]) {
    if (!rosterIds.length) return [];
    return this.db.select({
      rosterId: dutyRosterTurns.rosterId,
      dayOfWeek: dutyRosterTurns.dayOfWeek,
      groupId: dutyRosterTurns.groupId,
      position: dutyRosterTurns.position,
      staffId: dutyRosterTurns.staffId,
      staffName: staff.name,
    })
      .from(dutyRosterTurns)
      .innerJoin(staff, eq(dutyRosterTurns.staffId, staff.id))
      .where(inArray(dutyRosterTurns.rosterId, [...rosterIds]))
      .orderBy(asc(dutyRosterTurns.position));
  }

  async findStaffIds(ids: readonly string[]) {
    if (!ids.length) return [];
    const rows = await this.db.select({ id: staff.id }).from(staff).where(inArray(staff.id, [...ids]));
    return rows.map((row) => row.id);
  }

  async nextSortOrder() {
    const rows = await this.list();
    return rows.reduce((highest, roster) => Math.max(highest, roster.sortOrder + 1), 0);
  }

  async create(data: { name: string; groups: DutyRosterGroup[]; rotationStartsOn: string | null; sortOrder: number }) {
    const [roster] = await this.db.insert(dutyRosters)
      .values({ ...data, academicYear: this.year.label })
      .returning({ id: dutyRosters.id });
    return roster;
  }

  async update(id: string, data: { name: string; groups: DutyRosterGroup[]; rotationStartsOn: string | null; sortOrder?: number }) {
    await this.db.update(dutyRosters).set(data)
      .where(and(this.inSelectedYear(), eq(dutyRosters.id, id)));
  }

  async replaceCells(rosterId: string, days: DutyRosterDayRow[], turns: DutyRosterTurnRow[]) {
    await this.db.delete(dutyRosterTurns).where(eq(dutyRosterTurns.rosterId, rosterId));
    await this.db.delete(dutyRosterDays).where(eq(dutyRosterDays.rosterId, rosterId));
    if (days.length) await this.db.insert(dutyRosterDays).values(days);
    if (turns.length) await this.db.insert(dutyRosterTurns).values(turns);
  }

  async delete(id: string) {
    await this.db.delete(dutyRosters).where(and(this.inSelectedYear(), eq(dutyRosters.id, id)));
  }
}
