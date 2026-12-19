import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, jsonb, pgTable, text } from 'drizzle-orm/pg-core';
import type { ExamBankExercise, ExamBankKind, ExamBankSelection, ExamPaper, ExamPaperLanguage, ExamPaperQuestion } from '@sms/contracts';

import { createRef, idField, timestamps } from '../../database/shared';
import { usersTable as users } from '../../auth';
import { subjectRef } from '../subjects/subjectSchema';

/**
 * The question bank: a question saved from an exam paper, a whole exercise
 * (a part, its free writing, and the reading text it is about), a selection of
 * free writing, or a paper to start others from (a template), for this year or
 * the next. Not tied to a school year, an exam or a class: the class
 * is kept by its name (« CE1 »), which holds from one year to the next. Kept
 * whole, its pictures (data: URLs) with it.
 */
export const examQuestionBank = pgTable('exam_question_bank', {
  id: idField(8),
  // Who saved it. A shared question outlives its author's account.
  authorId: createRef('author_id', () => users.id)('set null'),
  title: text('title').notNull(),
  subjectId: subjectRef('set null'),
  level: text('level').notNull().default(''),
  language: text('language').$type<ExamPaperLanguage>().notNull(),
  // What its kind names: the others are empty.
  kind: text('kind').$type<ExamBankKind>().notNull().default('question'),
  question: jsonb('question').$type<ExamPaperQuestion>(),
  exercise: jsonb('exercise').$type<ExamBankExercise>(),
  selection: jsonb('selection').$type<ExamBankSelection>(),
  template: jsonb('template').$type<ExamPaper>(),
  // Colleagues see it too; otherwise its author alone.
  shared: boolean('shared').notNull().default(true),
  // The papers it was put on.
  uses: integer('uses').notNull().default(0),
  ...timestamps,
}, (table) => [
  index('exam_question_bank_author_idx').on(table.authorId),
  index('exam_question_bank_subject_level_idx').on(table.subjectId, table.level),
  check('exam_question_bank_content_check', sql`num_nonnulls(${table.question}, ${table.exercise}, ${table.selection}, ${table.template}) = 1 AND (
    (${table.kind} = 'question' AND ${table.question} IS NOT NULL)
    OR (${table.kind} = 'exercise' AND ${table.exercise} IS NOT NULL)
    OR (${table.kind} = 'selection' AND ${table.selection} IS NOT NULL)
    OR (${table.kind} = 'template' AND ${table.template} IS NOT NULL))`),
]);

export type ExamQuestionBankRow = typeof examQuestionBank.$inferSelect;
export type NewExamQuestionBankRow = typeof examQuestionBank.$inferInsert;
