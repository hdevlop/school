import { boolean, index, jsonb, pgTable, text } from 'drizzle-orm/pg-core';
import type { ExamPaperLanguage, ExamPaperQuestion } from '@sms/contracts';

import { createRef, idField, timestamps } from '../../database/shared';
import { usersTable as users } from '../../auth';
import { subjectRef } from '../subjects/subjectSchema';

/**
 * The question bank: a question saved from an exam paper, to put on another
 * paper, this year or the next. Not tied to a school year, an exam or a
 * class: the class is kept by its name (« CE1 »), which holds from one year to
 * the next. The question is kept whole, its pictures (data: URLs) with it.
 */
export const examQuestionBank = pgTable('exam_question_bank', {
  id: idField(8),
  // Who saved it. A shared question outlives its author's account.
  authorId: createRef('author_id', () => users.id)('set null'),
  title: text('title').notNull(),
  subjectId: subjectRef('set null'),
  level: text('level').notNull().default(''),
  language: text('language').$type<ExamPaperLanguage>().notNull(),
  question: jsonb('question').$type<ExamPaperQuestion>().notNull(),
  // Colleagues see it too; otherwise its author alone.
  shared: boolean('shared').notNull().default(true),
  ...timestamps,
}, (table) => [
  index('exam_question_bank_author_idx').on(table.authorId),
  index('exam_question_bank_subject_level_idx').on(table.subjectId, table.level),
]);

export type ExamQuestionBankRow = typeof examQuestionBank.$inferSelect;
export type NewExamQuestionBankRow = typeof examQuestionBank.$inferInsert;
