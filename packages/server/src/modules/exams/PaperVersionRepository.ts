import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { EXAM_PAPER_VERSIONS_KEPT, type ExamPaper, type ExamPaperVersion, type ExamPaperVersionReason } from '@sms/contracts';
import { usersTable as users } from '../../auth';
import { DB } from '../../database/db';
import { paperPictures, paperVersionPictures, paperVersionRecords, paperVersions } from './paperVersionSchema';
import { Repository } from '../../najm';

/** What a paper is written for, and the records that hold it: a Planning paper's are its sections' exams. */
export type PaperHolders = { owner: 'exam' | 'assessment'; ids: string[] };

export type NewPaperVersion = {
  document: ExamPaper;
  digest: string;
  pictures: { id: string; data: string }[];
  reason: ExamPaperVersionReason;
  published: boolean;
  authorId: string | null;
  savedAt: string;
};

const holder = (owner: PaperHolders['owner']) => (owner === 'exam' ? paperVersionRecords.examId : paperVersionRecords.assessmentId);

/**
 * A paper's earlier copies. It knows nothing of who may read them: it is given
 * the records a reader was already let open (ExamPaperService,
 * AssessmentPaperService), and answers for those alone.
 */
@Repository()
export class PaperVersionRepository {
  declare db: DB;

  /** The last version of each record. */
  async newest({ owner, ids }: PaperHolders) {
    if (!ids.length) return [];
    return await this.db
      .selectDistinctOn([holder(owner)], {
        recordId: holder(owner),
        id: paperVersions.id,
        digest: paperVersions.digest,
        reason: paperVersions.reason,
        published: paperVersions.published,
        authorId: paperVersions.authorId,
        keptAt: paperVersions.keptAt,
      })
      .from(paperVersionRecords)
      .innerJoin(paperVersions, eq(paperVersions.id, paperVersionRecords.versionId))
      .where(inArray(holder(owner), ids))
      .orderBy(asc(holder(owner)), desc(paperVersions.savedAt), desc(paperVersions.keptAt));
  }

  /** Which of these records hold a version of these very words, the published one first. */
  async holding({ owner, ids }: PaperHolders, digest: string) {
    if (!ids.length) return [];
    return await this.db
      .select({ recordId: holder(owner), id: paperVersions.id, published: paperVersions.published })
      .from(paperVersionRecords)
      .innerJoin(paperVersions, eq(paperVersions.id, paperVersionRecords.versionId))
      .where(and(inArray(holder(owner), ids), eq(paperVersions.digest, digest)))
      .orderBy(desc(paperVersions.published), desc(paperVersions.savedAt));
  }

  async insert({ owner, ids }: PaperHolders, { pictures, ...version }: NewPaperVersion) {
    const [{ id }] = await this.db.insert(paperVersions).values({ ...version, format: version.document.version }).returning({ id: paperVersions.id });
    // One already kept is written over by itself: that holds it until this version's link to it is saved.
    for (const picture of pictures) {
      await this.db.insert(paperPictures).values(picture).onConflictDoUpdate({ target: paperPictures.id, set: { id: picture.id } });
    }
    if (pictures.length) await this.db.insert(paperVersionPictures).values(pictures.map((picture) => ({ versionId: id, pictureId: picture.id })));
    await this.db.insert(paperVersionRecords).values(ids.map((record) => ({ versionId: id, ...(owner === 'exam' ? { examId: record } : { assessmentId: record }) })));
    return id;
  }

  async markPublished(id: string) {
    await this.db.update(paperVersions).set({ published: true, reason: 'publish' }).where(eq(paperVersions.id, id));
  }

  /** These records no longer hold the version; it goes when none does. */
  async release({ owner, ids }: PaperHolders, versionId: string) {
    await this.db.delete(paperVersionRecords).where(and(eq(paperVersionRecords.versionId, versionId), inArray(holder(owner), ids)));
  }

  /** Every version of these records. */
  async releaseAll({ owner, ids }: PaperHolders) {
    if (ids.length) await this.db.delete(paperVersionRecords).where(inArray(holder(owner), ids));
  }

  /** Lets go of what each record holds beyond its last versions, never of a published one. */
  async trim({ owner, ids }: PaperHolders, kept = EXAM_PAPER_VERSIONS_KEPT) {
    if (!ids.length) return;
    const record = holder(owner);
    const ranked = this.db
      .select({
        versionId: paperVersionRecords.versionId,
        recordId: sql<string>`${record}`.as('record_id'),
        published: paperVersions.published,
        place: sql<number>`row_number() over (partition by ${record} order by ${paperVersions.savedAt} desc, ${paperVersions.keptAt} desc)`.as('place'),
      })
      .from(paperVersionRecords)
      .innerJoin(paperVersions, eq(paperVersions.id, paperVersionRecords.versionId))
      .where(inArray(record, ids))
      .as('ranked');
    const old = await this.db.select({ versionId: ranked.versionId, recordId: ranked.recordId }).from(ranked)
      .where(and(eq(ranked.published, false), sql`${ranked.place} > ${kept}`));
    for (const { versionId, recordId } of old) await this.release({ owner, ids: [recordId] }, versionId);
  }

  /** The versions of these records, the last first, without what they hold. */
  async list({ owner, ids }: PaperHolders): Promise<ExamPaperVersion[]> {
    if (!ids.length) return [];
    return await this.db
      .select({
        id: paperVersions.id,
        reason: paperVersions.reason,
        published: paperVersions.published,
        savedAt: paperVersions.savedAt,
        author: users.name,
      })
      .from(paperVersions)
      .leftJoin(users, eq(users.id, paperVersions.authorId))
      .where(inArray(paperVersions.id, this.db.select({ id: paperVersionRecords.versionId }).from(paperVersionRecords).where(inArray(holder(owner), ids))))
      .orderBy(desc(paperVersions.savedAt), desc(paperVersions.keptAt));
  }

  /** What one of their versions holds, its pictures beside it; nothing for another paper's. */
  async read({ owner, ids }: PaperHolders, versionId: string) {
    if (!ids.length) return null;
    const [row] = await this.db
      .select({ document: paperVersions.document })
      .from(paperVersions)
      .innerJoin(paperVersionRecords, eq(paperVersionRecords.versionId, paperVersions.id))
      .where(and(eq(paperVersions.id, versionId), inArray(holder(owner), ids)))
      .limit(1);
    if (!row) return null;
    const pictures = await this.db
      .select({ id: paperPictures.id, data: paperPictures.data })
      .from(paperPictures)
      .innerJoin(paperVersionPictures, eq(paperVersionPictures.pictureId, paperPictures.id))
      .where(eq(paperVersionPictures.versionId, versionId));
    return { document: row.document, pictures };
  }
}
