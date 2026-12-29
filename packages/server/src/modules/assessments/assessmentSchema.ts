import { date, index, integer, jsonb, pgEnum, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

import { createRef, idField, numericField, timestamps } from '../../database/shared';
import { getEnumValues } from '../../shared/enums';
import { paperWriting } from '../exams/examSchema';
import { teacherAssignmentRef } from '../teachers/teacherSchema';
import { academicYears } from '../academicYears/AcademicYearSchema';
import type { AssessmentPlanning, ExamPaper, TestPart } from '@sms/contracts';

export const assessmentTypeEnum = pgEnum('assessmentType', getEnumValues('assessmentType'));
export const assessmentStatusEnum = pgEnum('assessmentStatus', getEnumValues('assessmentStatus'));
export const submissionTypeEnum = pgEnum('submissionType', getEnumValues('submissionType'));

export const assessments = pgTable('assessments', {
  id: idField(),
  teacherAssignmentId: teacherAssignmentRef('restrict'),
  academicYearId: text('academic_year_id').references(() => academicYears.id, { onDelete: 'restrict' }),
  title: text('title').notNull(),
  description: text('description'),
  type: assessmentTypeEnum('type').notNull().default('quiz'),
  date: date('date').notNull(),
  duration: integer('duration'),
  totalMarks: numericField('total_marks').notNull(),
  passingMarks: numericField('passing_marks').notNull(),
  instructions: text('instructions'),
  status: assessmentStatusEnum('status').notNull().default('scheduled'),
  sectionIds: jsonb('section_ids').$type<string[]>(),
  planning: jsonb('planning').$type<AssessmentPlanning>(),
  // Its questions or exercises, counted in the class report after the Contrôle.
  parts: jsonb('parts').$type<TestPart[]>(),
  // The paper the exam builder writes for it, as for an exam: the draft every
  // save replaces, and the version last published, which the staff print.
  paper: jsonb('paper').$type<ExamPaper>(),
  publishedPaper: jsonb('published_paper').$type<ExamPaper>(),
  paperUpdatedAt: timestamp('paper_updated_at', { mode: 'string' }),
  paperPublishedAt: timestamp('paper_published_at', { mode: 'string' }),
  ...paperWriting,
  ...timestamps,
}, (table) => [index('assessments_year_date_idx').on(table.academicYearId, table.date)]);

export const assessmentRef = createRef('assessment_id', () => assessments.id);
