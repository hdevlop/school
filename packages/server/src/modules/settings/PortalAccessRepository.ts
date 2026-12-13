import { desc, eq, inArray } from 'drizzle-orm';
import { DB } from '../../database/db';
import { roles, settings, users } from '../../database/schema';
import { Repository } from '../../najm';

/** The portal switches, and the accounts a closing portal signs out. */
@Repository()
export class PortalAccessRepository {

  declare db: DB;

  /** The switches of the school's settings, or null before the school is set up. */
  async switches() {
    const [row] = await this.db
      .select({
        parentAccessEnabled: settings.parentAccessEnabled,
        teacherAccessEnabled: settings.teacherAccessEnabled,
        studentAccessEnabled: settings.studentAccessEnabled,
      })
      .from(settings)
      .orderBy(desc(settings.createdAt))
      .limit(1);
    return row ?? null;
  }

  /** Every account holding one of these login roles. */
  async userIdsWithRoles(roleNames: readonly string[]): Promise<string[]> {
    if (!roleNames.length) return [];
    const rows = await this.db
      .select({ id: users.id })
      .from(users)
      .innerJoin(roles, eq(roles.id, users.roleId))
      .where(inArray(roles.name, [...roleNames]));
    return rows.map(row => row.id);
  }
}
