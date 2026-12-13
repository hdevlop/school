import { and, count, desc, eq, sql } from 'drizzle-orm';
import { DB } from '../../../database/db';
import { drivers, expenses, maintenance, staff, vehicles } from '../../../database/schema';
import { Repository } from '../../../najm';
import { Year } from '../../academicYears/requestYear';
import type { ResolvedAcademicYear } from '../../academicYears/AcademicYearValidator';
import { inReportingInterval } from '../../academicYears/academicRecordYear';

/** What a list or a page shows; the receipt's stored name stays on the server. */
const maintenanceSelect = {
  id: maintenance.id,
  vehicleId: maintenance.vehicleId,
  driverId: maintenance.driverId,
  serviceDate: maintenance.serviceDate,
  mileage: maintenance.mileage,
  operations: maintenance.operations,
  customOperations: maintenance.customOperations,
  cost: maintenance.cost,
  garage: maintenance.garage,
  hasReceipt: sql<boolean>`${maintenance.receiptFile} is not null`,
  expenseId: maintenance.expenseId,
  expenseStatus: expenses.status,
  notes: maintenance.notes,
  createdAt: maintenance.createdAt,
  updatedAt: maintenance.updatedAt,
  vehicle: {
    id: vehicles.id,
    name: vehicles.name,
    licensePlate: vehicles.licensePlate,
  },
  driverName: staff.name,
};

export type MaintenanceRow = typeof maintenance.$inferSelect;

/** A garage visit belongs to the year holding its service day. */
@Repository()
export class MaintenanceRepository {
  @Year() private readonly year!: ResolvedAcademicYear;
  declare db: DB;

  private inSelectedYear() {
    return inReportingInterval(maintenance.serviceDate, this.year);
  }

  private query() {
    return this.db
      .select(maintenanceSelect)
      .from(maintenance)
      .leftJoin(vehicles, eq(maintenance.vehicleId, vehicles.id))
      .leftJoin(drivers, eq(maintenance.driverId, drivers.id))
      .leftJoin(staff, eq(drivers.staffId, staff.id))
      .leftJoin(expenses, eq(maintenance.expenseId, expenses.id));
  }

  async getAll() {
    return await this.query()
      .where(this.inSelectedYear())
      .orderBy(desc(maintenance.serviceDate), desc(maintenance.createdAt));
  }

  async getById(id: string) {
    const [row] = await this.query()
      .where(and(eq(maintenance.id, id), this.inSelectedYear()))
      .limit(1);
    return row ?? null;
  }

  async getByVehicleId(vehicleId: string) {
    return await this.query()
      .where(and(eq(maintenance.vehicleId, vehicleId), this.inSelectedYear()))
      .orderBy(desc(maintenance.serviceDate), desc(maintenance.createdAt));
  }

  /** The stored row, receipt and expense included, for a change in this year. */
  async getRowById(id: string): Promise<MaintenanceRow | null> {
    const [row] = await this.db.select().from(maintenance)
      .where(and(eq(maintenance.id, id), this.inSelectedYear()))
      .limit(1);
    return row ?? null;
  }

  async getCount() {
    const [result] = await this.db.select({ count: count() }).from(maintenance).where(this.inSelectedYear());
    return { count: Number(result?.count ?? 0) };
  }

  /**
   * Each bus's latest oil change, in every year: the next one is due from it
   * whichever year it was recorded in.
   */
  async lastOilChanges() {
    return await this.db
      .selectDistinctOn([maintenance.vehicleId], {
        vehicleId: maintenance.vehicleId,
        serviceDate: maintenance.serviceDate,
        mileage: maintenance.mileage,
      })
      .from(maintenance)
      .where(sql`${maintenance.operations} @> '["oilChange"]'::jsonb`)
      .orderBy(maintenance.vehicleId, desc(maintenance.serviceDate), sql`${maintenance.mileage} desc nulls last`);
  }

  /**
   * The school's own operations, most used first, from every year: a name
   * typed once is offered to every bus. A name no visit uses any more drops
   * out of the list.
   */
  async customOperationChoices() {
    const rows = await this.db.execute(sql`
      SELECT min(name) AS name, count(*)::int AS uses
      FROM ${maintenance}, jsonb_array_elements_text(${maintenance.customOperations}) AS name
      GROUP BY lower(name)
      ORDER BY uses DESC, min(name)
      LIMIT 100`);
    return (rows as unknown as { name: string; uses: number }[]).map((row) => ({ name: row.name, uses: Number(row.uses) }));
  }

  async create(data: typeof maintenance.$inferInsert) {
    const [created] = await this.db.insert(maintenance).values(data).returning();
    return created;
  }

  async update(id: string, data: Partial<typeof maintenance.$inferInsert>) {
    const [updated] = await this.db.update(maintenance).set(data)
      .where(and(eq(maintenance.id, id), this.inSelectedYear()))
      .returning();
    return updated;
  }

  async delete(id: string) {
    const [deleted] = await this.db.delete(maintenance)
      .where(and(eq(maintenance.id, id), this.inSelectedYear()))
      .returning();
    return deleted;
  }

  async deleteAll() {
    const deleted = await this.db.delete(maintenance).where(this.inSelectedYear()).returning();
    return { deletedCount: deleted.length, deletedMaintenances: deleted };
  }

  async clearForSeedReset() {
    return await this.db.delete(maintenance);
  }
}
