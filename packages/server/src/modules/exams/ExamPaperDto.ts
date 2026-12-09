import { z } from 'zod';
import {
  EXAM_PAPER_BOLD_LIMIT,
  EXAM_PAPER_FIGURE_SQUARE_VALUES,
  EXAM_PAPER_KIND_VALUES,
  EXAM_PAPER_LANGUAGE_VALUES,
  EXAM_PAPER_LIMITS as limits,
  EXAM_QUESTION_TYPE_VALUES,
  tidyBold,
} from '@sms/contracts';

const id = z.string().trim().min(1).max(limits.id);
const text = (max: number) => z.string().max(max);
/** Points go in steps of half a point. */
const halfPoints = (max: number) => z.number().min(0).max(max).refine(
  (value) => Number.isInteger(value * 2),
  { message: 'validationMessages.examPaperHalfPoints' },
);
/** An offset into the reading text. */
const offset = z.number().int().min(0).max(limits.textBody);
const unique = <T extends { id: string }>(items: T[]) => new Set(items.map((item) => item.id)).size === items.length;

const questionDto = z.object({
  id,
  type: z.enum(EXAM_QUESTION_TYPE_VALUES),
  prompt: text(limits.prompt),
  points: halfPoints(limits.points),
  choices: z.array(z.object({ id, text: text(limits.choiceText) }).strict())
    .max(limits.choices)
    .refine(unique, { message: 'validationMessages.examPaperDuplicateId' }),
  correctChoiceId: id.nullable(),
  answer: z.boolean().nullable(),
  expected: text(limits.expected),
  lines: z.number().int().min(0).max(limits.lines),
  sentences: z.array(text(limits.sentence)).max(limits.sentences),
  // Added with matching, tables and transforms: a paper saved before has none.
  pairs: z.array(z.object({ id, left: text(limits.pairText), right: text(limits.pairText) }).strict())
    .max(limits.pairs)
    .refine(unique, { message: 'validationMessages.examPaperDuplicateId' })
    .default([]),
  table: z.object({
    columns: z.array(text(limits.cell)).max(limits.tableColumns),
    rows: z.array(z.array(text(limits.cell)).max(limits.tableColumns)).max(limits.tableRows),
  }).strict().default({ columns: [], rows: [] }),
  example: z.boolean().default(false),
  // Added with the mathematics questions: a paper saved before has none.
  figure: z.object({
    grid: z.boolean(),
    columns: z.number().int().min(1).max(limits.figureColumns),
    rows: z.number().int().min(1).max(limits.figureRows),
    axis: z.number().int().min(0).max(limits.figureColumns).nullable(),
    shapes: text(limits.shapes),
    mirror: z.boolean().optional(),
    square: z.union([z.literal(EXAM_PAPER_FIGURE_SQUARE_VALUES[0]), z.literal(EXAM_PAPER_FIGURE_SQUARE_VALUES[1])]).optional(),
  }).strict().default({ grid: true, columns: 32, rows: 10, axis: null, shapes: '' }),
}).strict();

const partDto = z.object({
  id,
  title: text(limits.partTitle),
  planned: halfPoints(limits.totalPoints),
  questions: z.array(questionDto),
}).strict();

/**
 * The whole paper, as the builder saves it. Incomplete questions and points
 * that do not add up are the builder's warnings, never refusals: a draft is
 * saved as typed, and a teacher may publish a paper the builder warned about.
 */
export const examPaperDto = z.object({
  version: z.literal(1),
  title: text(limits.title),
  language: z.enum(EXAM_PAPER_LANGUAGE_VALUES),
  header: z.object({
    kind: z.enum(EXAM_PAPER_KIND_VALUES),
    subject: text(limits.headerField),
    component: text(limits.headerField).default(''),
    level: text(limits.headerField),
    session: text(limits.headerField),
    duration: text(limits.headerField),
    direction: text(limits.headerField),
    school: text(limits.headerField),
    totalPoints: halfPoints(limits.totalPoints),
    finalScale: halfPoints(limits.finalScale),
    showPoints: z.boolean().default(true),
  }).strict(),
  text: z.object({
    none: z.boolean(),
    title: text(limits.textTitle),
    body: text(limits.textBody),
    source: text(limits.textSource).default(''),
    bold: z.array(z.object({ start: offset, end: offset }).strict()).max(EXAM_PAPER_BOLD_LIMIT).optional(),
  }).strict()
    // Runs are stored on whole characters of the text they belong to, in order and merged,
    // whatever offsets arrive: a run never ends between an Arabic letter and its diacritics.
    // The text itself is stored as typed, never normalized.
    .transform(({ bold, ...rest }) => {
      const runs = tidyBold(rest.body, bold);
      return runs.length ? { ...rest, bold: runs } : rest;
    }),
  parts: z.array(partDto)
    .max(limits.parts)
    .refine(unique, { message: 'validationMessages.examPaperDuplicateId' })
    .refine((parts) => parts.reduce((sum, part) => sum + part.questions.length, 0) <= limits.questions, {
      message: 'validationMessages.examPaperTooManyQuestions',
    })
    .refine((parts) => unique(parts.flatMap((part) => part.questions)), {
      message: 'validationMessages.examPaperDuplicateId',
    }),
}).strict();

export const saveExamPaperDto = z.object({ paper: examPaperDto }).strict();

export type SaveExamPaperDto = z.infer<typeof saveExamPaperDto>;
