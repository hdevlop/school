import { index, integer, jsonb, pgTable, text } from 'drizzle-orm/pg-core';
import type { TeacherFileExtension } from '@sms/contracts';

import { idField, timestamps } from '../../database/shared';
import { staffRef } from '../staff/staffSchema';

/**
 * A file a teacher, or another member of staff, keeps (lessons, worksheets,
 * photos). Theirs from one year to the next, so not tied to a school year. An
 * uploaded file's bytes are in storage under the row's id; a lesson written in
 * the app is `content`. The row goes with the person, and the bytes with the
 * next sweep.
 */
export const teacherFiles = pgTable('teacher_files', {
  id: idField(12),
  staffId: staffRef('cascade').notNull(),
  // Without its extension.
  name: text('name').notNull(),
  extension: text('extension').$type<TeacherFileExtension>().notNull(),
  size: integer('size').notNull(),
  content: jsonb('content').$type<unknown>(),
  // A save names the revision it was written over, so a second tab never erases the first.
  revision: integer('revision').notNull().default(0),
  ...timestamps,
}, (table) => [index('teacher_files_staff_idx').on(table.staffId)]);

export type TeacherFileRow = typeof teacherFiles.$inferSelect;
export type NewTeacherFileRow = typeof teacherFiles.$inferInsert;
