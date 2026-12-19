import { z } from 'zod';
import {
  EXAM_BANK_KIND_VALUES,
  EXAM_BANK_LIMITS as bank,
  EXAM_BANK_SORT_VALUES,
  EXAM_PAPER_LANGUAGE_VALUES,
  EXAM_PAPER_LIMITS as limits,
  EXAM_QUESTION_TYPE_VALUES,
  paperItemPictureCount,
  paperPictureCount,
  paperRequestFits,
  type ExamPaperQuestion,
} from '@sms/contracts';
import { examPaperDto, examPaperFreeBlocksDto, examPaperPartDto, examPaperQuestionDto, examPaperTextDto, freeBlocksPlaced } from '../exams/ExamPaperDto';

const id = z.string().trim().min(1).max(limits.id);
const title = z.string().trim().min(1).max(bank.title);

/** The pictures a paper allows, counted over the questions it would take. */
const withinPictureLimits = (questions: ExamPaperQuestion[]) =>
  questions.filter((question) => question.image).length <= limits.images
  && paperItemPictureCount({ parts: [{ questions }] }) <= limits.itemPictures;
/** A part's or a selection's pictures, its questions' and its writing's, as many as a paper takes. */
const withinPaperPictures = (paper: Parameters<typeof paperPictureCount>[0] & Parameters<typeof paperItemPictureCount>[0]) =>
  paperPictureCount(paper) <= limits.images && paperItemPictureCount(paper) <= limits.itemPictures;

/** A part saved whole, its free writing and its reading text: checked as a paper checks them, pictures included. */
const exerciseDto = z.object({
  part: examPaperPartDto.refine((part) => part.questions.length <= limits.questions, {
    message: 'validationMessages.questionBankExerciseSize',
  }).refine((part) => new Set(part.questions.map((question) => question.id)).size === part.questions.length, {
    message: 'validationMessages.examPaperDuplicateId',
  }).refine((part) => withinPictureLimits(part.questions as ExamPaperQuestion[]), {
    message: 'validationMessages.examPaperTooManyImages',
  }),
  text: examPaperTextDto.nullable(),
  blocks: examPaperFreeBlocksDto.optional(),
}).strict().refine(({ part, blocks }) => part.questions.length > 0 || Boolean(blocks?.length), {
  message: 'validationMessages.questionBankExerciseSize',
}).refine(({ part, blocks }) => !blocks || (blocks.every((block) => block.partId === part.id) && freeBlocksPlaced(blocks, [part])), {
  message: 'validationMessages.examPaperFreeText',
}).refine(({ part, blocks }) => withinPaperPictures({ parts: [part as { questions: ExamPaperQuestion[] }], freeBlocks: blocks }), {
  message: 'validationMessages.examPaperTooManyImages',
}).refine((exercise) => !exercise.blocks?.length || paperRequestFits(exercise), { message: 'validationMessages.examPaperFreeText' });

/** Free writing saved from a paper: in no part, as it waits for one. */
const selectionDto = z.object({
  blocks: examPaperFreeBlocksDto.refine((blocks) => blocks.length > 0 && freeBlocksPlaced(blocks, []), {
    message: 'validationMessages.examPaperFreeText',
  }).refine((blocks) => withinPaperPictures({ parts: [], freeBlocks: blocks }), {
    message: 'validationMessages.examPaperTooManyImages',
  }),
}).strict().refine(paperRequestFits, { message: 'validationMessages.examPaperFreeText' });

/** What is saved from a paper: a question, an exercise, a selection of writing or the paper as a template, one of them. */
export const saveBankQuestionDto = z.object({
  question: examPaperQuestionDto.refine((question) => withinPictureLimits([question as ExamPaperQuestion]), {
    message: 'validationMessages.examPaperTooManyImages',
  }).optional(),
  exercise: exerciseDto.optional(),
  selection: selectionDto.optional(),
  template: examPaperDto.optional(),
  title,
  subjectId: id.nullable(),
  level: z.string().trim().max(bank.level),
  language: z.enum(EXAM_PAPER_LANGUAGE_VALUES),
  shared: z.boolean(),
}).strict().refine((body) => [body.question, body.exercise, body.selection, body.template].filter((content) => content !== undefined).length === 1, {
  message: 'validationMessages.questionBankOneContent',
});

/** A saved question renamed, or shared otherwise: one or both. */
export const changeBankQuestionDto = z.object({
  title: title.optional(),
  shared: z.boolean().optional(),
}).strict().refine((change) => change.title !== undefined || change.shared !== undefined, {
  message: 'validationMessages.questionBankNothingToChange',
});

/** The list's filters and order, from the query string. */
export const bankFiltersDto = z.object({
  subjectId: id.optional(),
  level: z.string().trim().max(bank.level).optional(),
  language: z.enum(EXAM_PAPER_LANGUAGE_VALUES).optional(),
  type: z.enum(EXAM_QUESTION_TYPE_VALUES).optional(),
  kind: z.enum(EXAM_BANK_KIND_VALUES).optional(),
  q: z.string().trim().max(bank.search).optional(),
  mine: z.enum(['true', 'false']).optional(),
  sort: z.enum(EXAM_BANK_SORT_VALUES).optional(),
}).strict();

export const bankQuestionIdParam = z.object({ id }).strict();

export type SaveBankQuestionDto = z.infer<typeof saveBankQuestionDto>;
export type ChangeBankQuestionDto = z.infer<typeof changeBankQuestionDto>;
export type BankFiltersDto = z.infer<typeof bankFiltersDto>;
