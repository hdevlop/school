import { and, asc, eq, inArray, notInArray } from 'drizzle-orm';
import { DB } from '../../database/db';
import { cycles, staff, staffArrivalAllowances } from '../../database/schema';
import { Repository } from '../../najm';

/**
 * The staff arrival rules beyond the school's one time: each cycle's arrival
 * time for permanent staff, and personal allowances. Neither is owned nor
 * year-scoped: the fingerprint device reads them with no session, and the
 * routes that change them are school-wide.
 */
@Repository()
export class StaffHoursRepository {
  declare db: DB;

  async listCycles() {
    return this.db.select({
      id: cycles.id,
      name: cycles.name,
      labels: cycles.labels,
      active: cycles.active,
      staffArrivalTime: cycles.staffArrivalTime,
      staffDepartureTime: cycles.staffDepartureTime,
    })
      .from(cycles)
      .orderBy(asc(cycles.sortOrder), asc(cycles.name));
  }

  /** Cycle ID → its own staff hours, for the cycles that set them. */
  async cycleHours() {
    const rows = await this.db.select({
      id: cycles.id,
      arrival: cycles.staffArrivalTime,
      departure: cycles.staffDepartureTime,
    }).from(cycles);
    return new Map(rows
      .filter((row) => row.arrival || row.departure)
      .map((row) => [row.id, { arrival: row.arrival, departure: row.departure }]));
  }

  async existingCycleIds(ids: string[]) {
    if (!ids.length) return new Set<string>();
    const rows = await this.db.select({ id: cycles.id }).from(cycles).where(inArray(cycles.id, ids));
    return new Set(rows.map((row) => row.id));
  }

  async setCycleHours(id: string, hours: { staffArrivalTime: string | null; staffDepartureTime: string | null }) {
    await this.db.update(cycles).set(hours).where(eq(cycles.id, id));
  }

  /** Everyone who works here, to choose who is excluded from attendance. */
  async listStaffChoices() {
    return this.db.select({ id: staff.id, name: staff.name, role: staff.role, attendanceExempt: staff.attendanceExempt })
      .from(staff)
      .where(inArray(staff.status, ['active', 'onLeave']))
      .orderBy(asc(staff.name));
  }

  async existingStaffIds(ids: string[]) {
    if (!ids.length) return new Set<string>();
    const rows = await this.db.select({ id: staff.id }).from(staff).where(inArray(staff.id, ids));
    return new Set(rows.map((row) => row.id));
  }

  /** Exactly these staff are excluded from attendance; everyone else is tracked. */
  async setExempt(ids: string[]) {
    await this.db.update(staff).set({ attendanceExempt: false })
      .where(ids.length ? and(eq(staff.attendanceExempt, true), notInArray(staff.id, ids)) : eq(staff.attendanceExempt, true));
    if (ids.length) await this.db.update(staff).set({ attendanceExempt: true }).where(inArray(staff.id, ids));
  }

  /** Every allowance with its staff member's name, the latest start first. */
  async listAllowances() {
    return this.db.select({
      id: staffArrivalAllowances.id,
      staffId: staffArrivalAllowances.staffId,
      staffName: staff.name,
      minutes: staffArrivalAllowances.minutes,
      startDate: staffArrivalAllowances.startDate,
      endDate: staffArrivalAllowances.endDate,
      reason: staffArrivalAllowances.reason,
    })
      .from(staffArrivalAllowances)
      .innerJoin(staff, eq(staff.id, staffArrivalAllowances.staffId))
      .orderBy(asc(staff.name), asc(staffArrivalAllowances.startDate));
  }

  /** What a scan's deadline needs: who, how many minutes, and when. */
  async allowanceRules() {
    return this.db.select({
      staffId: staffArrivalAllowances.staffId,
      minutes: staffArrivalAllowances.minutes,
      startDate: staffArrivalAllowances.startDate,
      endDate: staffArrivalAllowances.endDate,
    }).from(staffArrivalAllowances);
  }

  async addAllowance(row: { staffId: string; minutes: number; startDate: string | null; endDate: string | null; reason: string | null }) {
    const [saved] = await this.db.insert(staffArrivalAllowances).values(row).returning({ id: staffArrivalAllowances.id });
    return saved;
  }

  async removeAllowance(id: string) {
    const [removed] = await this.db.delete(staffArrivalAllowances).where(eq(staffArrivalAllowances.id, id))
      .returning({ staffId: staffArrivalAllowances.staffId, startDate: staffArrivalAllowances.startDate, endDate: staffArrivalAllowances.endDate });
    return removed ?? null;
  }
}
