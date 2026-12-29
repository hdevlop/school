import { date, index, integer, jsonb, pgEnum, pgTable, text, time, timestamp } from 'drizzle-orm/pg-core';

import { createRef, idField, numericField, timestamps } from '../../database/shared';
import { getEnumValues } from '../../shared/enums';
import { usersTable as users } from '../../auth';
import { teacherAssignmentRef } from '../teachers/teacherSchema';
import { academicYears } from '../academicYears/AcademicYearSchema';
import type { ExamPaper, TestPart } from '@sms/contracts';

export const examTypeEnum = pgEnum('examType', getEnumValues('examType'));
export const examStatusEnum = pgEnum('examStatus', getEnumValues('examStatus'));
export const examSecurityEnum = pgEnum('examSecurity', getEnumValues('examSecurity'));

/** Who saved a paper last, and since when they have been writing it: what says whether a save begins a new sitting (see paperVersions.ts). */
export const paperWriting = {
  paperSavedBy: text('paper_saved_by').references(() => users.id, { onDelete: 'set null' }),
  paperSittingAt: timestamp('paper_sitting_at', { mode: 'string' }),
};

export const exams = pgTable('exams', {
  id: idField(),
  teacherAssignmentId: teacherAssignmentRef('restrict'),
  academicYearId: text('academic_year_id').references(() => academicYears.id, { onDelete: 'restrict' }),
  title: text('title').notNull(),
  description: text('description'),
  type: examTypeEnum('type').notNull().default('midterm'),
  date: date('date').notNull(),
  startTime: time('start_time'),
  endTime: time('end_time'),
  duration: integer('duration').notNull(),
  totalMarks: numericField('total_marks').notNull(),
  passingMarks: numericField('passing_marks').notNull(),
  roomNumber: text('room_number'),
  instructions: text('instructions'),
  status: examStatusEnum('status').notNull().default('scheduled'),
  sectionIds: jsonb('section_ids').$type<string[]>(),
  // Its questions or exercises, counted in the class report after the Contrôle.
  parts: jsonb('parts').$type<TestPart[]>(),
  // The Planning entry this exam comes from (one exam per section); Planning keeps it in sync.
  planningEntryId: text('planning_entry_id'),
  // The paper the exam builder writes: the draft every save replaces, and the
  // version last published, which the staff print. Pupils never read either.
  paper: jsonb('paper').$type<ExamPaper>(),
  publishedPaper: jsonb('published_paper').$type<ExamPaper>(),
  paperUpdatedAt: timestamp('paper_updated_at', { mode: 'string' }),
  paperPublishedAt: timestamp('paper_published_at', { mode: 'string' }),
  ...paperWriting,
  ...timestamps,
}, (table) => [index('exams_year_date_idx').on(table.academicYearId, table.date), index('exams_planning_entry_idx').on(table.planningEntryId)]);

export const examRef = createRef('exam_id', () => exams.id);
