import { and, eq } from 'drizzle-orm';
import { DB } from '../../database/db';
import { parents, students } from '../../database/schema';
import { Repository } from '../../najm';
import { Owned, ScopeContext, type OwnedWhere } from '../../auth';
import { Student } from './StudentGuards';
import { Parent } from '../parents/ParentGuards';

/**
 * Whether the signed-in account may see a pupil's or a parent's photo: the
 * one who may read the record may see its photo, by the same ownership rules
 * (StudentGuards, ParentGuards). School-wide roles see every one. Not
 * year-scoped: a teacher who taught a pupil in any year still knows their
 * face, as the Student rule already says. Read by PrivateStorageGuard.
 */
@Repository()
export class PhotoAccessRepository {
  declare _scopeCtx: ScopeContext;
  declare db: DB;

  @Owned(Student)
  private studentWhere!: OwnedWhere;

  @Owned(Parent)
  private parentWhere!: OwnedWhere;

  async canSeeStudent(id: string): Promise<boolean> {
    const [row] = await this.db.select({ id: students.id }).from(students)
      .where(and(this.studentWhere(), eq(students.id, id))).limit(1);
    return Boolean(row);
  }

  async canSeeParent(id: string): Promise<boolean> {
    const [row] = await this.db.select({ id: parents.id }).from(parents)
      .where(and(this.parentWhere(), eq(parents.id, id))).limit(1);
    return Boolean(row);
  }
}
