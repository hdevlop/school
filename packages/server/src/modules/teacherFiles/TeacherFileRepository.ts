import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { Repository } from '../../najm';
import { Owned, type OwnedWhere } from '../../auth';
import { DB } from '../../database/db';
import { staff } from '../../database/schema';
import { OwnTeacherFile } from './TeacherFileGuards';
import { teacherFiles, type NewTeacherFileRow } from './teacherFileSchema';

const fileSelect = {
  id: teacherFiles.id,
  staffId: teacherFiles.staffId,
  // Read apart from the ownership rule, which joins staff itself.
  ownerName: sql<string>`(select ${sql.identifier('owner')}.name from ${staff} as ${sql.identifier('owner')} where ${sql.identifier('owner')}.id = ${teacherFiles.staffId})`,
  name: teacherFiles.name,
  extension: teacherFiles.extension,
  size: teacherFiles.size,
  revision: teacherFiles.revision,
  createdAt: teacherFiles.createdAt,
};

@Repository()
export class TeacherFileRepository {
  declare db: DB;
  @Owned(OwnTeacherFile) private ownershipCondition!: OwnedWhere;

  /** The files the reader may see, newest first. */
  async list() {
    return this.db.select(fileSelect).from(teacherFiles)
      .where(this.ownershipCondition())
      .orderBy(desc(teacherFiles.createdAt), desc(teacherFiles.id));
  }

  async getById(id: string) {
    const [row] = await this.db.select(fileSelect).from(teacherFiles)
      .where(and(this.ownershipCondition(), eq(teacherFiles.id, id)));
    return row;
  }

  /** A lesson's document, for a file the caller already read through `getById`. */
  async contentOf(id: string) {
    const [row] = await this.db.select({ content: teacherFiles.content }).from(teacherFiles).where(eq(teacherFiles.id, id));
    return row?.content;
  }

  /** The member of staff an account belongs to. */
  async staffOfUser(userId: string) {
    const [row] = await this.db.select({ id: staff.id }).from(staff).where(eq(staff.userId, userId));
    return row?.id;
  }

  async staffExists(id: string) {
    return (await this.db.select({ id: staff.id }).from(staff).where(eq(staff.id, id))).length > 0;
  }

  /** What a person already keeps, in bytes. */
  async bytesOf(staffId: string) {
    const [row] = await this.db.select({ total: sql<string>`coalesce(sum(${teacherFiles.size}), 0)` })
      .from(teacherFiles).where(eq(teacherFiles.staffId, staffId));
    return Number(row?.total ?? 0);
  }

  async create(values: NewTeacherFileRow) {
    const [row] = await this.db.insert(teacherFiles).values(values).returning(fileSelect);
    return row;
  }

  /** Changes a file the caller already read through `getById`. */
  async rename(id: string, name: string) {
    const [row] = await this.db.update(teacherFiles).set({ name }).where(eq(teacherFiles.id, id)).returning(fileSelect);
    return row;
  }

  /** Saves a lesson over the revision it was opened at; nothing when another save came first. */
  async saveLesson(id: string, revision: number, content: unknown, size: number) {
    const [row] = await this.db.update(teacherFiles)
      .set({ content, size, revision: revision + 1 })
      .where(and(eq(teacherFiles.id, id), eq(teacherFiles.revision, revision)))
      .returning(fileSelect);
    return row;
  }

  async delete(id: string) {
    await this.db.delete(teacherFiles).where(eq(teacherFiles.id, id));
  }

  /** Which of these files still have a row, whoever they belong to: for the storage sweep. */
  async existingAmong(ids: string[]) {
    if (!ids.length) return new Set<string>();
    const rows = await this.db.select({ id: teacherFiles.id }).from(teacherFiles).where(inArray(teacherFiles.id, ids));
    return new Set(rows.map((row) => row.id));
  }
}
