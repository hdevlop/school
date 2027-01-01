import { z } from 'zod';
import {
  isPointStep,
  EXAM_PAPER_BOLD_LIMIT,
  WRITING_FONT_VALUES, WRITING_HIGHLIGHT_VALUES, WRITING_LIMITS, WRITING_SCRIPT_VALUES, WRITING_TAB_KIND_VALUES, WRITING_TAB_LEADER_VALUES, FREE_IMAGE_CROP_MAX, FREE_CELL_LINES, FREE_CELL_PICTURE, FREE_IMAGE_CROPPED_MIN, FREE_TABLE_BORDER_VALUES, FREE_TABLE_BOX_VALUES, FREE_TABLE_PADDING_MAX, FREE_TABLE_SIZE,
  EXAM_PAPER_FIGURE_AXIS_VALUES,
  EXAM_PAPER_FIGURE_SQUARE_VALUES,
  EXAM_PAPER_IMAGE_PATTERN,
  FREE_CELL_ROOM_MAX, FREE_CELL_VERTICAL_VALUES, FREE_TABLE_LINE, FREE_TABLE_VERTICAL_VALUES,
  FREE_IMAGE_BORDER, FREE_IMAGE_RATIO, FREE_IMAGE_TOP_MAX, FREE_LINES, FREE_LINES_RULING_VALUES,
  freeCellLength,
  paperItemPictureCount,
  paperMarginFits,
  paperPictureCount,
  EXAM_PAPER_KIND_VALUES,
  EXAM_PAPER_LANGUAGE_VALUES,
  EXAM_PAPER_LIMITS as limits,
  EXAM_PAPER_MARK_VALUES,
  EXAM_PAPER_CHART_VALUES,
  EXAM_PAPER_MATCH_VALUES,
  EXAM_PAPER_REPLACEMENT_VALUES,
  EXAM_PAPER_REVIEW_VALUES,
  EXAM_PAPER_SHAPE_ALIGN_VALUES,
  EXAM_PAPER_SHAPE_MEASURE_VALUES,
  EXAM_PAPER_SHAPE_PIECE_VALUES,
  EXAM_PAPER_SHAPE_SIDE_VALUES,
  EXAM_PAPER_SHAPE_VALUES,
  EXAM_PAPER_NUMBER_STYLE_VALUES,
  EXAM_PAPER_SUB_LABEL_VALUES,
  EXAM_PAPER_NUMBERING_VALUES,
  EXAM_PAPER_SCORING_VALUES,
  EXAM_PAPER_ORIENTATION_VALUES,
  EXAM_PAPER_PAGE,
  EXAM_PAPER_PAGE_FRAME_VALUES,
  EXAM_PAPER_PAGE_NUMBER_VALUES,
  EXAM_PAPER_MEDIA_PLACE_VALUES,
  EXAM_PAPER_RULING_VALUES,
  EXAM_PAPER_SPACING_VALUES,
  EXAM_PAPER_TEXT_SIZE_VALUES,
  EXAM_QUESTION_TYPE_VALUES,
  correctChoicesFit,
  freeTextFits,
  paperRequestFits,
  paperRunningLineFits,
  tidyBold,
  tidyLooks,
  withLooks,
  EXAM_PAPER_LOOK_LIMITS,
  type ExamPaperQuestion,
} from '@sms/contracts';

const id = z.string().trim().min(1).max(limits.id);
const text = (max: number) => z.string().max(max);
const tableLine = z.object({ width: z.number().min(FREE_TABLE_LINE.min).max(FREE_TABLE_LINE.max), color: z.string().regex(/^[0-9a-f]{6}$/) }).strict();
/** A cell's own line at a side; null: none there. */
const cellLine = tableLine.nullable().optional();
const cellRoom = z.number().min(0).max(FREE_CELL_ROOM_MAX);
/** Points go in steps of a quarter of a point. */
const paperPoints = (max: number) => z.number().min(0).max(max).refine(
  isPointStep,
  { message: 'validationMessages.examPaperPointStep' },
);
/** Bold, italic or underlined runs of a text up to `max` long: offsets into it. */
const runs = (max: number) => {
  const offset = z.number().int().min(0).max(max);
  return z.array(z.object({ start: offset, end: offset }).strict()).max(EXAM_PAPER_BOLD_LIMIT).optional();
};
/** A text's runs as stored: on whole characters of it, in order and merged; none at all when empty. */
const tidyRuns = <T extends object, K extends string>(value: T, key: K, text: string, sent: { start: number; end: number }[] | undefined) => {
  const tidy = tidyBold(text, sent);
  return tidy.length ? { ...value, [key]: tidy } : value;
};
/** A margin, in millimetres to the tenth. */
const margin = z.number().min(EXAM_PAPER_PAGE.marginMin).max(EXAM_PAPER_PAGE.marginMax).refine(paperMarginFits);
/** A running header or footer: one line. */
const runningLine = text(EXAM_PAPER_PAGE.running).refine(paperRunningLineFits);
const unique = <T extends { id: string }>(items: T[]) => new Set(items.map((item) => item.id)).size === items.length;
/** A picture as the paper keeps it: a data: URL, PNG, JPEG or WebP, at most `max` characters. */
/** A side cut from a picture, in per cent of it. */
const cut = z.number().min(0).max(FREE_IMAGE_CROP_MAX);
const picture = (max: number) => z.string().max(max, { message: 'validationMessages.examPaperImageTooLarge' })
  .regex(EXAM_PAPER_IMAGE_PATTERN, { message: 'validationMessages.examPaperImage' });
/** An answer choice's or a matching row's small picture. */
const itemPicture = picture(limits.itemPicture).optional();
/** A prompt line's picture, "" for a line without. */
const linePicture = z.string().max(limits.itemPicture, { message: 'validationMessages.examPaperImageTooLarge' })
  .refine((value) => value === '' || EXAM_PAPER_IMAGE_PATTERN.test(value), { message: 'validationMessages.examPaperImage' });

/** Words' formatting, in free writing, in a table's cells and in a question's texts: one style for a range. */
const writingRun = z.object({
  start: z.number().int().nonnegative(), end: z.number().int().positive(),
  bold: z.literal(true).optional(), italic: z.literal(true).optional(), underline: z.literal(true).optional(),
  size: z.enum(EXAM_PAPER_TEXT_SIZE_VALUES).optional(),
  pt: z.number().min(WRITING_LIMITS.pt.min).max(WRITING_LIMITS.pt.max).multipleOf(0.5).optional(),
  font: z.enum(WRITING_FONT_VALUES).optional(),
  color: z.string().regex(/^[0-9a-f]{6}$/).optional(),
  highlight: z.enum(WRITING_HIGHLIGHT_VALUES).optional(),
  strike: z.literal(true).optional(),
  script: z.enum(WRITING_SCRIPT_VALUES).optional(),
}).strict();

/** One question, as a paper keeps it; the question bank keeps it the same way. */
export const examPaperQuestionDto = z.object({
  id,
  type: z.enum(EXAM_QUESTION_TYPE_VALUES),
  prompt: text(limits.prompt),
  points: paperPoints(limits.points),
  ungraded: z.boolean().optional(),
  planned: paperPoints(limits.points).optional(),
  // A choice's picture, a matching row's on either side: added with picture answers, none on a paper saved before.
  choices: z.array(z.object({ id, text: text(limits.choiceText), picture: itemPicture }).strict())
    .max(limits.choices)
    .refine(unique, { message: 'validationMessages.examPaperDuplicateId' }),
  correctChoiceId: id.nullable(),
  correctChoiceIds: z.array(id).max(limits.choices).optional(),
  answer: z.boolean().nullable(),
  expected: text(limits.expected),
  lines: z.number().int().min(0).max(limits.lines),
  sentences: z.array(text(limits.sentence)).max(limits.sentences),
  // Added with matching, tables and transforms: a paper saved before has none.
  pairs: z.array(z.object({
    id, left: text(limits.pairText), right: text(limits.pairText), leftPicture: itemPicture, rightPicture: itemPicture,
    // A problem's answer box among its questions, and its own height.
    box: z.literal(true).optional(),
    lines: z.number().int().min(1).max(limits.lines).optional(),
  }).strict())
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
    axisDirection: z.enum(EXAM_PAPER_FIGURE_AXIS_VALUES).optional(),
    shapes: text(limits.shapes),
    keyShapes: text(limits.shapes).optional(),
    mirror: z.boolean().optional(),
    square: z.union([z.literal(EXAM_PAPER_FIGURE_SQUARE_VALUES[0]), z.literal(EXAM_PAPER_FIGURE_SQUARE_VALUES[1])]).optional(),
  }).strict().default({ grid: true, columns: 32, rows: 10, axis: null, shapes: '' }),
  // Added with underlined words and « mark » questions: a paper saved before has neither.
  underline: runs(limits.prompt),
  // Added with bold and italic words on the paper's bar: a paper saved before has none.
  bold: runs(limits.prompt),
  italic: runs(limits.prompt),
  // Added with the ribbon's colours, fonts and sizes on a question's words: a paper saved before has none.
  looks: z.array(z.object({
    at: z.string().min(1).max(EXAM_PAPER_LOOK_LIMITS.name), runs: z.array(writingRun).max(EXAM_PAPER_LOOK_LIMITS.runs),
  }).strict()).max(EXAM_PAPER_LOOK_LIMITS.texts).optional(),
  mark: z.enum(EXAM_PAPER_MARK_VALUES).optional(),
  // Added with matching questions answered by colouring: a paper saved before has none.
  match: z.enum(EXAM_PAPER_MATCH_VALUES).optional(),
  // Added with charts the pupil draws: a paper saved before has only charts to read.
  chart: z.enum(EXAM_PAPER_CHART_VALUES).optional(),
  // Added with « label » questions: a picture, kept in the paper as a data: URL, and its numbered points;
  // since the AI import, a picture on any question (a figure cut out of the paper).
  image: z.object({
    src: picture(limits.image),
    width: z.number().int().min(limits.imageWidthMin).max(limits.imageWidthMax),
  }).strict().optional(),
  // Added with the shape bank: a shape the paper draws under the instruction.
  shape: z.object({
    kind: z.enum(EXAM_PAPER_SHAPE_VALUES),
    measures: z.partialRecord(z.enum(EXAM_PAPER_SHAPE_MEASURE_VALUES), text(limits.shapeMeasure)),
    corners: text(limits.shapeCorners),
    pieces: z.array(z.object({
      kind: z.enum(EXAM_PAPER_SHAPE_PIECE_VALUES),
      across: z.number().positive().max(limits.shapePieceMax),
      down: z.number().positive().max(limits.shapePieceMax),
      acrossLabel: text(limits.shapeMeasure),
      downLabel: text(limits.shapeMeasure),
      side: z.enum(EXAM_PAPER_SHAPE_SIDE_VALUES),
      align: z.enum(EXAM_PAPER_SHAPE_ALIGN_VALUES),
      to: z.number().int().min(0).max(limits.shapePieces - 1).optional(),
    }).strict()).max(limits.shapePieces),
    size: z.number().int().min(limits.shapeSizeMin).max(limits.shapeSizeMax),
  }).strict().optional(),
  labels: z.array(z.object({
    id,
    x: z.number().min(0).max(100),
    y: z.number().min(0).max(100),
    text: text(limits.pairText),
  }).strict())
    .max(limits.labels)
    .refine(unique, { message: 'validationMessages.examPaperDuplicateId' })
    .optional(),
  // Added with the AI import: the order the paper read printed its items in, and why to check it.
  order: z.array(z.number().int().min(0).max(limits.order - 1)).max(limits.order).optional(),
  review: z.enum(EXAM_PAPER_REVIEW_VALUES).optional(),
  // Added with text size and spacing: a paper saved before prints at the paper's size, with no room added.
  textSize: z.enum(EXAM_PAPER_TEXT_SIZE_VALUES).optional(),
  spaceAfter: z.number().int().min(0).max(limits.spaceAfter).optional(),
  perLine: z.number().int().min(1).max(limits.perLine).optional(),
  linePictures: z.array(linePicture).max(limits.linePictures, { message: 'validationMessages.examPaperTooManyImages' }).optional(),
  ruling: z.enum(EXAM_PAPER_RULING_VALUES).optional(),
  mediaPlace: z.enum(EXAM_PAPER_MEDIA_PLACE_VALUES).optional(),
  // Added with pictures between two paragraphs of the words: a paper saved before has them under all of them.
  linesBeside: z.boolean().optional(),
  pictureLine: z.number().int().min(0).max(limits.prompt).optional(),
  pageBreak: z.boolean().optional(),
  sub: z.boolean().optional(),
  subLabels: z.enum(EXAM_PAPER_SUB_LABEL_VALUES).optional(),
}).strict()
  .refine((question) => correctChoicesFit(question as ExamPaperQuestion), { message: 'validationMessages.examPaperCorrectChoices' })
  .transform(({ underline, bold, italic, looks, ...rest }) => {
    const styled = tidyRuns(tidyRuns(tidyRuns(rest, 'underline', rest.prompt, underline), 'bold', rest.prompt, bold), 'italic', rest.prompt, italic);
    // Only of a text the question has, on whole characters of it, whatever arrives.
    return withLooks(styled as ExamPaperQuestion, tidyLooks(rest, looks));
  });

/** A line over a paragraph, under it or both: one of them at least. */
const paragraphLine = tableLine.extend({ space: z.number().min(0).max(WRITING_LIMITS.lineSpace).optional() }).strict();
const paragraphLines = z.union([z.object({ top: paragraphLine, bottom: paragraphLine.optional() }).strict(), z.object({ bottom: paragraphLine }).strict()]);
/** What a paragraph, or an exercise's title, is drawn on: a colour, lines, or both. */
const paragraphBox = { shading: z.string().regex(/^[0-9a-f]{6}$/).optional(), lines: paragraphLines.optional() };

/** A part as a paper keeps it; the question bank keeps an exercise's the same way. */
export const examPaperPartDto = z.object({
  id,
  scoreGroup: z.number().int().nonnegative().safe().optional(),
  title: text(limits.partTitle),
  titleBox: z.object(paragraphBox).strict().refine((box) => box.shading !== undefined || box.lines !== undefined).optional(),
  planned: paperPoints(limits.totalPoints),
  questions: z.array(examPaperQuestionDto),
}).strict();

/** The reading text as a paper keeps it; the question bank keeps an exercise's the same way. */
export const examPaperTextDto = z.object({
  none: z.boolean(),
  title: text(limits.textTitle),
  body: text(limits.textBody),
  source: text(limits.textSource).default(''),
  bold: runs(limits.textBody),
  underline: runs(limits.textBody),
  italic: runs(limits.textBody),
  lineNumbers: z.boolean().optional(),
}).strict()
  // Runs are stored on whole characters of the text they belong to, in order and merged,
  // whatever offsets arrive: a run never ends between an Arabic letter and its diacritics.
  // The text itself is stored as typed, never normalized.
  .transform(({ bold, underline, italic, ...rest }) =>
    tidyRuns(tidyRuns(tidyRuns(rest, 'bold', rest.body, bold), 'underline', rest.body, underline), 'italic', rest.body, italic));

/** A number from `min` to `max` by `1/parts`, read without the float's dust (1.15 by hundredths). */
const shares = (min: number, max: number, parts: number) => z.number().min(min).max(max)
  .refine((value) => Math.abs(Math.round(value * parts) - value * parts) < 1e-9, { message: 'validationMessages.examPaperWritingStep' });
/** An exact indent, a first line or a tab stop's place, in points by twentieths (Word's twips). */
const length = shares(-WRITING_LIMITS.length, WRITING_LIMITS.length, 20);
const lineSpacing = z.union([
  z.object({ lines: shares(WRITING_LIMITS.lines.min, WRITING_LIMITS.lines.max, 100) }).strict(),
  z.object({ pt: shares(WRITING_LIMITS.linePt.min, WRITING_LIMITS.linePt.max, 20) }).strict(),
]);
const tabStops = z.array(z.object({ at: length, kind: z.enum(WRITING_TAB_KIND_VALUES), leader: z.enum(WRITING_TAB_LEADER_VALUES).optional() }).strict())
  .max(WRITING_LIMITS.tabs)
  .refine((stops) => stops.every((stop, index) => index === 0 || stop.at > stops[index - 1].at), { message: 'validationMessages.examPaperTabOrder' });
/** A paragraph's layout, in both. */
const paragraphLayout = z.object({
  index: z.number().int().nonnegative(),
  title: z.literal(true).optional(),
  align: z.enum(['left', 'center', 'right', 'justify']).optional(),
  spacing: z.enum(EXAM_PAPER_SPACING_VALUES).optional(),
  direction: z.enum(['ltr', 'rtl']).optional(),
  list: z.enum(['bullet', 'number']).optional(),
  indent: z.number().int().min(1).max(WRITING_LIMITS.indent).optional(),
  before: z.number().min(0).max(WRITING_LIMITS.space).optional(),
  after: z.number().min(0).max(WRITING_LIMITS.space).optional(),
  lineSpacing: lineSpacing.optional(),
  indentStart: length.optional(),
  indentEnd: length.optional(),
  firstLine: length.optional(),
  tabs: tabStops.optional(),
  ...paragraphBox,
}).strict();

/** Free writing as a paper keeps it, its words, tables, pictures and answer areas; the question bank keeps a selection's the same way. */
export const examPaperFreeBlocksDto = z.array(z.discriminatedUnion('kind', [z.object({
  id: id.regex(/^[a-zA-Z0-9_-]+$/),
  kind: z.literal('text'),
  partId: id.nullable(),
  beforeQuestionId: id.nullable(),
  runs: z.array(writingRun).max(limits.freeRuns).optional(),
  layout: z.array(paragraphLayout.extend({
    points: paperPoints(limits.points).refine((value) => value > 0, { message: 'validationMessages.examPaperPointStep' }).optional(),
    pointsWritten: z.literal(true).optional(),
    pageBreak: z.literal(true).optional(),
    keepNext: z.literal(true).optional(),
  }).strict()).max(limits.freeLines).optional(),
  paragraphs: z.array(text(limits.freeCharacters).regex(/^[^\r\u0000\u2028\u2029]*$/u)).min(1).max(limits.freeLines),
}).strict(), z.object({
  id: id.regex(/^[a-zA-Z0-9_-]+$/),
  kind: z.literal('table'),
  partId: id.nullable(),
  beforeQuestionId: id.nullable(),
  // How many characters a cell holds goes by the table's columns: freeTextFits.
  rows: z.array(z.array(text(freeCellLength(1))).min(1).max(limits.freeTableColumns)).min(1).max(limits.freeTableRows),
  align: z.array(z.enum(['left', 'center', 'right'])).min(1).max(limits.freeTableColumns),
  header: z.boolean(),
  // How they fit the rows and columns is checked with the rest of the free writing (freeTextFits).
  placement: z.object({
    left: z.number().min(0).max(100), width: z.number().min(1).max(100), padding: z.number().min(0).max(FREE_TABLE_PADDING_MAX),
    color: z.string().regex(/^[0-9a-f]{6}$/).optional(), boxes: z.enum(FREE_TABLE_BOX_VALUES).optional(), middle: z.literal(true).optional(),
  }).strict().optional(),
  widths: z.array(z.number().min(FREE_TABLE_SIZE.column).max(100)).max(limits.freeTableColumns).optional(),
  heights: z.array(z.number().min(FREE_TABLE_SIZE.rowMin).max(FREE_TABLE_SIZE.rowMax).nullable()).max(limits.freeTableRows).optional(),
  merges: z.array(z.object({
    row: z.number().int().nonnegative(), column: z.number().int().nonnegative(),
    rows: z.number().int().positive(), columns: z.number().int().positive(),
  }).strict()).max(limits.freeTableRows * limits.freeTableColumns).optional(),
  borders: z.enum(FREE_TABLE_BORDER_VALUES).optional(),
  shading: z.array(z.object({
    row: z.number().int().nonnegative(), column: z.number().int().nonnegative(), color: z.string().regex(/^[0-9a-f]{6}$/),
  }).strict()).max(limits.freeTableRows * limits.freeTableColumns).optional(),
  look: z.object({
    outside: tableLine.optional(), inside: tableLine.optional(), vertical: z.enum(FREE_TABLE_VERTICAL_VALUES).optional(),
    padding: z.object({ top: cellRoom, end: cellRoom, bottom: cellRoom, start: cellRoom }).strict().optional(),
  }).strict().optional(),
  cellLooks: z.array(z.object({
    row: z.number().int().nonnegative(), column: z.number().int().nonnegative(), vertical: z.enum(FREE_CELL_VERTICAL_VALUES).optional(),
    lines: z.object({ top: cellLine, end: cellLine, bottom: cellLine, start: cellLine }).strict().optional(),
  }).strict()).max(limits.freeTableRows * limits.freeTableColumns).optional(),
  formats: z.array(z.object({
    row: z.number().int().nonnegative(), column: z.number().int().nonnegative(),
    runs: z.array(writingRun).max(freeCellLength(1)).optional(), layout: z.array(paragraphLayout).max(FREE_CELL_LINES).optional(),
  }).strict()).max(limits.freeTableRows * limits.freeTableColumns).optional(),
  pictures: z.array(z.object({
    row: z.number().int().nonnegative(), column: z.number().int().nonnegative(), src: picture(limits.itemPicture),
    width: z.number().min(FREE_CELL_PICTURE.min).max(FREE_CELL_PICTURE.max), ratio: z.number().min(FREE_IMAGE_RATIO.min).max(FREE_IMAGE_RATIO.max),
    align: z.enum(['left', 'center', 'right']).optional(), below: z.literal(true).optional(),
  }).strict()).max(limits.itemPictures).optional(),
}).strict(), z.object({
  id: id.regex(/^[a-zA-Z0-9_-]+$/),
  kind: z.literal('image'),
  partId: id.nullable(),
  beforeQuestionId: id.nullable(),
  src: picture(limits.image),
  // How narrow or wide its shape and its crop let it be: freeTextFits.
  width: z.number().min(FREE_IMAGE_CROPPED_MIN).max(limits.imageWidthMax),
  ratio: z.number().min(FREE_IMAGE_RATIO.min).max(FREE_IMAGE_RATIO.max),
  align: z.enum(['left', 'center', 'right']),
  // How the sides cut and the width beside text fit is checked with the rest of the free writing (freeTextFits).
  wrap: z.literal(true).optional(),
  crop: z.object({ left: cut, top: cut, right: cut, bottom: cut }).strict().optional(),
  // Below zero only over the words: freeTextFits.
  inset: z.object({ left: z.number().min(0).max(100), top: z.number().min(-FREE_IMAGE_TOP_MAX).max(FREE_IMAGE_TOP_MAX) }).strict().optional(),
  over: z.enum(['front', 'behind']).optional(),
  foot: z.literal(true).optional(),
  border: z.object({ width: z.number().min(FREE_IMAGE_BORDER.min).max(FREE_IMAGE_BORDER.max), color: z.string().regex(/^[0-9a-f]{6}$/), shadow: z.literal(true).optional() }).strict().optional(),
}).strict(), z.object({
  id: id.regex(/^[a-zA-Z0-9_-]+$/),
  kind: z.literal('lines'),
  partId: id.nullable(),
  beforeQuestionId: id.nullable(),
  count: z.number().int().min(FREE_LINES.min).max(FREE_LINES.max),
  ruling: z.enum(FREE_LINES_RULING_VALUES),
  keep: z.literal(true).optional(),
}).strict()])).max(limits.freeBlocks)
  .refine(unique, { message: 'validationMessages.examPaperDuplicateId' })
  .refine(freeTextFits, { message: 'validationMessages.examPaperFreeText' });

/** Whether every free block stands at a place its parts have: before everything, or before one of a part's questions, or at its end. */
export const freeBlocksPlaced = (
  // Optional to the compiler alone, whose nulls are not strict here: the schemas above always ask for both.
  blocks: readonly { partId?: string | null; beforeQuestionId?: string | null }[],
  parts: readonly { id: string; questions: readonly { id: string }[] }[],
) => blocks.every((block) => {
  if (block.partId === null) return block.beforeQuestionId === null;
  const part = parts.find((item) => item.id === block.partId);
  return part && (block.beforeQuestionId === null || part.questions.some((q) => q.id === block.beforeQuestionId));
});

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
    totalPoints: paperPoints(limits.totalPoints),
    finalScale: paperPoints(limits.finalScale),
    showPoints: z.boolean().default(true),
    showLetterhead: z.boolean().optional(),
    coefficient: text(limits.headerField).optional(),
    officialTitle: z.array(text(limits.headerField)).max(4).optional(),
    numbering: z.enum(EXAM_PAPER_NUMBERING_VALUES).optional(),
    numberStyle: z.enum(EXAM_PAPER_NUMBER_STYLE_VALUES).optional(),
    scoring: z.enum(EXAM_PAPER_SCORING_VALUES).optional(),
    textSize: z.enum(EXAM_PAPER_TEXT_SIZE_VALUES).optional(),
    spacing: z.enum(EXAM_PAPER_SPACING_VALUES).optional(),
    page: z.object({
      orientation: z.enum(EXAM_PAPER_ORIENTATION_VALUES).optional(),
      margins: z.object({ top: margin, right: margin, bottom: margin, left: margin }).strict().optional(),
      header: runningLine.optional(),
      footer: runningLine.optional(),
      numbers: z.enum(EXAM_PAPER_PAGE_NUMBER_VALUES).optional(),
      frame: z.enum(EXAM_PAPER_PAGE_FRAME_VALUES).optional(),
    }).strict().optional(),
  }).strict(),
  text: examPaperTextDto,
  freeBlocks: examPaperFreeBlocksDto.optional(),
  // A Word file's own header, kept aside: it stands before everything, like the writing it came from.
  wordHeader: examPaperFreeBlocksDto.refine((blocks) => blocks.length > 0 && freeBlocksPlaced(blocks, []), { message: 'validationMessages.examPaperFreeText' }).optional(),
  parts: z.array(examPaperPartDto)
    .max(limits.parts)
    .refine(unique, { message: 'validationMessages.examPaperDuplicateId' })
    .refine((parts) => parts.reduce((sum, part) => sum + part.questions.length, 0) <= limits.questions, {
      message: 'validationMessages.examPaperTooManyQuestions',
    })
    .refine((parts) => unique(parts.flatMap((part) => part.questions)), {
      message: 'validationMessages.examPaperDuplicateId',
    })
    .refine((parts) => parts.flatMap((part) => part.questions).filter((question) => question.image).length <= limits.images, {
      message: 'validationMessages.examPaperTooManyImages',
    }),
}).strict().refine(({ freeBlocks, parts }) => !freeBlocks || freeBlocksPlaced(freeBlocks, parts), { message: 'validationMessages.examPaperFreeText' })
  .refine((paper) => !(paper.freeBlocks?.length || paper.wordHeader) || paperRequestFits(paper), { message: 'validationMessages.examPaperFreeText' })
  .refine((paper) => paperPictureCount(paper) <= limits.images, { message: 'validationMessages.examPaperTooManyImages' })
  // The small ones together: answer choices', matching rows' and tables'.
  .refine(({ parts, freeBlocks }) => paperItemPictureCount({ parts, freeBlocks }) <= limits.itemPictures, { message: 'validationMessages.examPaperTooManyImages' });

/**
 * The save the page was opened or last saved with. Optional for one release
 * only: a page opened before F10a (2026-12-29) sends none and is still saved.
 * After that release, refuse a missing one with `paperReload`.
 */
const paperRevision = {
  updatedAt: z.string().max(40).nullable().optional(),
  over: z.array(z.string().max(40)).max(50).optional(),
  // How much of the format the page reads: too little for the paper it would replace, it is refused.
  reads: z.number().int().min(1).max(1000).optional(),
};

export const publishExamPaperDto = z.object({ supportsFreeText: z.boolean().optional(), ...paperRevision }).strict().nullish();
export type PublishExamPaperDto = z.infer<typeof publishExamPaperDto>;

/** The save its writer asks to keep as a version: another one made since is not kept in its name. */
export const keepExamPaperVersionDto = z.object(paperRevision).strict().nullish();
export type KeepExamPaperVersionDto = z.infer<typeof keepExamPaperVersionDto>;

/** `before`: what the save does to the paper as a whole; the copy it replaces is then kept as a version. */
export const saveExamPaperDto = z.object({ paper: examPaperDto, ...paperRevision, before: z.enum(EXAM_PAPER_REPLACEMENT_VALUES).optional() }).strict();

export type SaveExamPaperDto = z.infer<typeof saveExamPaperDto>;

export const paperVersionParam = z.object({ id: z.string().min(1), versionId: z.string().min(1).max(40) });
