import { sql } from 'drizzle-orm';
import { boolean, check, integer, index, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';

import { usersTable as users } from '../../auth';
import { idField } from '../../database/shared';
import { assessments } from '../assessments/assessmentSchema';
import { exams } from './examSchema';
import type { ExamPaper, ExamPaperVersionReason } from '@sms/contracts';

/**
 * Earlier copies of papers, exams' and assessments'. A copy says which records
 * held it (`paperVersionRecords`): a Planning paper shared by several sections
 * is one version of each section's exam. It goes with the last record that
 * holds it, and a picture with the last version that uses it: the database's
 * own triggers see to both (migration 0178).
 */
export const paperVersions = pgTable('exam_paper_versions', {
  id: idField(12),
  /** The paper as it was stored, each large picture replaced by its name in `paperPictures`. */
  document: jsonb('document').$type<ExamPaper>().notNull(),
  /** The paper's own `version`: the format it is written in. */
  format: integer('format').notNull(),
  /** What the whole paper sums to: the same copy is not kept twice in a row. */
  digest: text('digest').notNull(),
  reason: text('reason').$type<ExamPaperVersionReason>().notNull(),
  /** Published copies stay, however old. */
  published: boolean('published').notNull().default(false),
  authorId: text('author_id').references(() => users.id, { onDelete: 'set null' }),
  savedAt: timestamp('saved_at', { mode: 'string' }).notNull(),
  keptAt: timestamp('kept_at', { mode: 'string' }).notNull().default(sql`clock_timestamp() at time zone 'utc'`),
});

export const paperVersionRecords = pgTable('exam_paper_version_records', {
  versionId: text('version_id').notNull().references(() => paperVersions.id, { onDelete: 'cascade' }),
  examId: text('exam_id').references(() => exams.id, { onDelete: 'cascade' }),
  assessmentId: text('assessment_id').references(() => assessments.id, { onDelete: 'cascade' }),
}, (table) => [
  check('exam_paper_version_records_one_owner', sql`num_nonnulls(${table.examId}, ${table.assessmentId}) = 1`),
  uniqueIndex('exam_paper_version_records_exam_idx').on(table.examId, table.versionId),
  uniqueIndex('exam_paper_version_records_assessment_idx').on(table.assessmentId, table.versionId),
  index('exam_paper_version_records_version_idx').on(table.versionId),
]);

/** A paper's picture, a data: URL, kept once for every version that shows it and named by what it holds (SHA-256). */
export const paperPictures = pgTable('exam_paper_pictures', {
  id: text('id').primaryKey().notNull(),
  data: text('data').notNull(),
});

export const paperVersionPictures = pgTable('exam_paper_version_pictures', {
  versionId: text('version_id').notNull().references(() => paperVersions.id, { onDelete: 'cascade' }),
  pictureId: text('picture_id').notNull().references(() => paperPictures.id, { onDelete: 'restrict' }),
}, (table) => [
  primaryKey({ columns: [table.versionId, table.pictureId] }),
  index('exam_paper_version_pictures_picture_idx').on(table.pictureId),
]);
