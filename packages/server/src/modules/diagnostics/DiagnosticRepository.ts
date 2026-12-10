import { desc, eq, sql } from 'drizzle-orm';
import { Repository } from '../../najm';
import type { DB } from '../../database/db';
import { rolesTable as roles, usersTable as users } from '../../auth';
import { diagnosticReports } from './DiagnosticSchema';

const summary = {
  id: diagnosticReports.id,
  createdAt: diagnosticReports.createdAt,
  userId: diagnosticReports.userId,
  userName: users.name,
  userEmail: users.email,
  roleName: roles.name,
  findings: diagnosticReports.findings,
  pingMs: diagnosticReports.pingMs,
  downloadKbps: diagnosticReports.downloadKbps,
  page: diagnosticReports.page,
};

@Repository()
export class DiagnosticRepository {
  declare db: DB;

  /** Newest first: the admin reads what came in today. */
  list(limit = 200) {
    return this.db.select(summary).from(diagnosticReports)
      .leftJoin(users, eq(users.id, diagnosticReports.userId))
      .leftJoin(roles, eq(roles.id, users.roleId))
      .orderBy(desc(diagnosticReports.createdAt))
      .limit(limit);
  }

  async find(id: string) {
    const [row] = await this.db.select({ ...summary, report: diagnosticReports.report }).from(diagnosticReports)
      .leftJoin(users, eq(users.id, diagnosticReports.userId))
      .leftJoin(roles, eq(roles.id, users.roleId))
      .where(eq(diagnosticReports.id, id));
    return row;
  }

  async userName(userId: string) {
    const [row] = await this.db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, userId));
    return row?.name || row?.email || null;
  }

  async create(input: typeof diagnosticReports.$inferInsert) {
    const [row] = await this.db.insert(diagnosticReports).values(input).returning({ id: diagnosticReports.id });
    return row;
  }

  async remove(id: string) {
    const [row] = await this.db.delete(diagnosticReports).where(eq(diagnosticReports.id, id)).returning({ id: diagnosticReports.id });
    return row;
  }

  /** The database's own time for the smallest query: the server's share of a slow read. */
  async timeTrivialQuery() {
    const started = performance.now();
    await this.db.execute(sql`select 1`);
    return Math.round((performance.now() - started) * 10) / 10;
  }
}
