import { z } from 'zod';
import {
  EXAM_BANK_LIMITS as bank,
  EXAM_PAPER_LANGUAGE_VALUES,
  EXAM_PAPER_LIMITS as limits,
  EXAM_QUESTION_TYPE_VALUES,
  questionItemPictures,
} from '@sms/contracts';
import { examPaperQuestionDto } from '../exams/ExamPaperDto';

const id = z.string().trim().min(1).max(limits.id);
const title = z.string().trim().min(1).max(bank.title);

/** A question saved from a paper: checked as a paper checks its questions, pictures included. */
export const saveBankQuestionDto = z.object({
  question: examPaperQuestionDto.refine((question) => questionItemPictures(question).length <= limits.itemPictures, {
    message: 'validationMessages.examPaperTooManyImages',
  }),
  title,
  subjectId: id.nullable(),
  level: z.string().trim().max(bank.level),
  language: z.enum(EXAM_PAPER_LANGUAGE_VALUES),
  shared: z.boolean(),
}).strict();

/** A saved question renamed, or shared otherwise: one or both. */
export const changeBankQuestionDto = z.object({
  title: title.optional(),
  shared: z.boolean().optional(),
}).strict().refine((change) => change.title !== undefined || change.shared !== undefined, {
  message: 'validationMessages.questionBankNothingToChange',
});

/** The list's filters, from the query string. */
export const bankFiltersDto = z.object({
  subjectId: id.optional(),
  level: z.string().trim().max(bank.level).optional(),
  language: z.enum(EXAM_PAPER_LANGUAGE_VALUES).optional(),
  type: z.enum(EXAM_QUESTION_TYPE_VALUES).optional(),
  q: z.string().trim().max(bank.search).optional(),
  mine: z.enum(['true', 'false']).optional(),
}).strict();

export const bankQuestionIdParam = z.object({ id }).strict();

export type SaveBankQuestionDto = z.infer<typeof saveBankQuestionDto>;
export type ChangeBankQuestionDto = z.infer<typeof changeBankQuestionDto>;
export type BankFiltersDto = z.infer<typeof bankFiltersDto>;
