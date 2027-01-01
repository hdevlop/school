import type { ExamPaperBold } from './examPaperBold';
import { toAppClassName } from './classNames';
import { arabicSubjectName, foldSubjectName } from './subjectNames';

/**
 * An exam's paper (la copie · ورقة الامتحان): the reading text, parts and
 * questions a teacher builds in the exam builder, printed for the pupils who
 * sit the exam. It is stored on the exam record as a draft and, once
 * published, as the final version the staff print. Pupils and families never
 * read it online.
 */

/** What a question asks the pupil to do; each prints its own answer space. */
export const EXAM_QUESTION_TYPE_VALUES = [
  'mcq', 'true_false', 'short_answer', 'fill_blank', 'reorder', 'writing', 'matching', 'table', 'transform',
  // Words the pupil underlines or circles in sentences; words the pupil sorts into columns.
  'mark', 'classify',
  // A picture with numbered points the pupil names (or a picture to answer about).
  'label',
  // Mathematics: operations to set out and solve, a figure to draw or complete, a bar chart to read,
  // a word problem with room to work it out and to answer.
  'operations', 'figure', 'chart', 'problem',
] as const;
export type ExamQuestionType = (typeof EXAM_QUESTION_TYPE_VALUES)[number];

/**
 * How the pupil marks a « mark » question's words: underlines them
 * (souligne · ضع خطا تحت) or circles them (entoure · ضع دائرة حول).
 */
export const EXAM_PAPER_MARK_VALUES = ['underline', 'circle'] as const;
export type ExamPaperMark = (typeof EXAM_PAPER_MARK_VALUES)[number];

/**
 * How the pupil answers a matching question: joins each word to its meaning
 * with a line between two dots (relie · صل بخط), or colours both the same
 * colour, the two columns printed in a table (colorie · ألون بنفس اللون).
 */
export const EXAM_PAPER_MATCH_VALUES = ['line', 'color'] as const;
export type ExamPaperMatch = (typeof EXAM_PAPER_MATCH_VALUES)[number];

/**
 * What a bar chart asks: to read the bars the paper prints, or to draw them
 * from the values (أمثل ... بالأعمدة, Représente par un diagramme): the paper
 * then prints the values in a table and an empty chart, the answer key the bars.
 */
export const EXAM_PAPER_CHART_VALUES = ['read', 'draw'] as const;
export type ExamPaperChart = (typeof EXAM_PAPER_CHART_VALUES)[number];

/**
 * How the questions are numbered: 1 to the last across the paper, or from 1
 * again in each part (I-1, II-1), as official papers do.
 */
export const EXAM_PAPER_NUMBERING_VALUES = ['paper', 'part'] as const;
export type ExamPaperNumbering = (typeof EXAM_PAPER_NUMBERING_VALUES)[number];

/**
 * How a question's number prints: in a circle beside its words, or as its
 * exercise's name on a line of its own, « Exercice 2 : », the words under it;
 * or `plain`, « 2) », as a teacher types it: no circle, no band behind a
 * heading and no instruction set bold by the paper, on lines as tight as the
 * writing's. A Word paper recognised keeps its own look so.
 */
export const EXAM_PAPER_NUMBER_STYLE_VALUES = ['circle', 'exercise', 'plain'] as const;
export type ExamPaperNumberStyle = (typeof EXAM_PAPER_NUMBER_STYLE_VALUES)[number];

/** What an exercise's sub-questions are labelled with, where its teacher chose: a b c, أ ب ج or 1 2 3. */
export const EXAM_PAPER_SUB_LABEL_VALUES = ['latin', 'arabic', 'digits'] as const;
export type ExamPaperSubLabels = (typeof EXAM_PAPER_SUB_LABEL_VALUES)[number];

/**
 * What the exam's total marks are given for: the whole paper, or its first
 * part alone, each other part then having a score of its own (a French paper
 * out of 20 and an Arabic one out of 10 on the same sheets).
 */
export const EXAM_PAPER_SCORING_VALUES = ['paper', 'part'] as const;
export type ExamPaperScoring = (typeof EXAM_PAPER_SCORING_VALUES)[number];

/**
 * How large the questions print: the whole paper's size, or one question's
 * own. Normal is the paper's usual size (12.5 pt in Arabic, 11.5 pt in
 * French); the school's Word papers use large to largest (14, 16, 18 pt in
 * Arabic) for the young classes.
 */
export const EXAM_PAPER_TEXT_SIZE_VALUES = ['small', 'normal', 'large', 'xlarge', 'xxlarge'] as const;
export type ExamPaperTextSize = (typeof EXAM_PAPER_TEXT_SIZE_VALUES)[number];

/** Each size as a share of the normal one. */
export const EXAM_PAPER_TEXT_SCALE: Readonly<Record<ExamPaperTextSize, number>> = {
  small: 0.9, normal: 1, large: 1.12, xlarge: 1.28, xxlarge: 1.44,
};

/** The room between one question and the next, and between the lines of each: tight, as before, or airy. */
export const EXAM_PAPER_SPACING_VALUES = ['compact', 'normal', 'airy'] as const;
export type ExamPaperSpacing = (typeof EXAM_PAPER_SPACING_VALUES)[number];

/**
 * How a question's answer lines are drawn: dotted, or ruled as a Seyès
 * exercise book is (a heavy line under each writing line, three fine ones
 * above it, squares and a red margin), for handwriting, copying and
 * dictation; large for the youngest pupils.
 */
export const EXAM_PAPER_RULING_VALUES = ['dotted', 'seyes', 'seyes_large'] as const;
export type ExamPaperRuling = (typeof EXAM_PAPER_RULING_VALUES)[number];

/** Where a question's picture and shape print: under its instruction, before its answer, or after its answer. */
export const EXAM_PAPER_MEDIA_PLACE_VALUES = ['before', 'after'] as const;
export type ExamPaperMediaPlace = (typeof EXAM_PAPER_MEDIA_PLACE_VALUES)[number];

/** The exam the paper's header names: provincial (CEP), local, or a class test. */
export const EXAM_PAPER_KIND_VALUES = ['provincial', 'local', 'continuous'] as const;
export type ExamPaperKind = (typeof EXAM_PAPER_KIND_VALUES)[number];

/** The language the paper prints in, which sets its direction and fixed labels. */
export const EXAM_PAPER_LANGUAGE_VALUES = ['fr', 'ar'] as const;
export type ExamPaperLanguage = (typeof EXAM_PAPER_LANGUAGE_VALUES)[number];

/**
 * Where a paper stands: none written, a draft never published, published, or
 * published then changed (the staff still print the published version).
 * Derived from the record, never stored.
 */
export const EXAM_PAPER_STATUS_VALUES = ['none', 'draft', 'published', 'modified'] as const;
export type ExamPaperStatus = (typeof EXAM_PAPER_STATUS_VALUES)[number];

/**
 * Why the AI import asks the teacher to check a question, one short reason
 * the editor shows in the paper's language: an answer the AI proposed, a
 * picture or drawing it could not copy, words it could not read, a table it
 * rebuilt, a type it guessed, a picture the builder cut out of the page
 * where the AI placed it, or a shape it drew from the bank in place of the
 * paper's drawing, a calculation that seems to have lost its operation
 * signs (« 8,24 km 3,17 dam = ….. m »), or a mistake the AI saw in the
 * paper itself and copied as printed (« Les diviseurs commun »), or words
 * of a Word file the AI left out of a question, found by checking the
 * reading against the file itself; or a question the teacher marked to look
 * at again (`marked`).
 */
export const EXAM_PAPER_REVIEW_VALUES = ['answer', 'picture', 'drawing', 'unclear', 'table', 'type', 'cropped', 'shape', 'signs', 'mistake', 'missing', 'marked'] as const;
export type ExamPaperReview = (typeof EXAM_PAPER_REVIEW_VALUES)[number];

export const EXAM_PAPER_LIMITS = {
  title: 200,
  headerField: 160,
  textTitle: 200,
  textBody: 8000,
  freeBlocks: 350,
  freeRuns: 2400,
  freeTableRows: 100,
  freeTableColumns: 12,
  freeCharacters: 60_000,
  freeLines: 1200,
  // Includes the existing inline pictures (up to 13.2 million base64 characters).
  requestBytes: 16 * 1024 * 1024,
  textSource: 300,
  parts: 20,
  partTitle: 200,
  /** Every question of the paper, all parts together. */
  questions: 150,
  prompt: 2000,
  choices: 8,
  choiceText: 300,
  sentences: 12,
  sentence: 400,
  expected: 2000,
  lines: 30,
  points: 100,
  totalPoints: 1000,
  /** The exam's own total marks reach 1000 too. */
  finalScale: 1000,
  /** Matching and transform rows. */
  pairs: 20,
  pairText: 300,
  tableColumns: 8,
  tableRows: 20,
  cell: 300,
  /**
   * A figure's squares across and down, counted in 5 mm squares (half as many
   * in 1 cm squares), and its shapes as written, strokes drawn by hand included.
   */
  figureColumns: 36,
  figureRows: 40,
  shapes: 6000,
  /**
   * A picture as stored, a data: URL, in characters (about 3 bytes for 4): the
   * builder makes it smaller until it fits. And the pictures one paper holds.
   */
  image: 600_000,
  images: 12,
  /**
   * A small picture standing for an answer choice or a matching row's word (a
   * drawing of a cat to join to « قط »): printed a few centimetres wide, so
   * kept far smaller than a question's picture. And how many one paper holds.
   */
  itemPicture: 150_000,
  itemPictures: 60,
  /** The prompt lines that may have a picture beside them, counted from its first. */
  linePictures: 30,
  /** The empty room a question may leave after it, in writing lines (7.5 mm each). */
  spaceAfter: 10,
  /** A question's items printed side by side on one line, at most. */
  perLine: 3,
  /** A picture's width on the paper, in per cent of the writing width. */
  imageWidthMin: 20,
  imageWidthMax: 100,
  /** The numbered points on a picture. */
  labels: 20,
  /** A shape's measure as printed ("14 dm"), its corner letters, the pieces a joined shape has. */
  shapeMeasure: 40,
  shapeCorners: 8,
  shapePieces: 6,
  /** A shape's longest side on the paper, in millimetres; and a piece's size, in the paper's unit. */
  shapeSizeMin: 25,
  shapeSizeMax: 100,
  shapePieceMax: 100_000,
  /** A question's printed order (`order`): as many as a classify question's words. */
  order: 160,
  /** The AI import's note on a question to check. */
  id: 24,
} as const;

/** The pictures a paper takes: PNG, JPEG or WebP, never SVG (which may carry script). */
export const EXAM_PAPER_IMAGE_PATTERN = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/u;

/**
 * A question's picture: a diagram, a map, a photograph. Kept inside the paper,
 * so it prints, publishes and is backed up with it.
 */
export interface ExamPaperImage {
  /** A data: URL, PNG, JPEG or WebP (EXAM_PAPER_IMAGE_PATTERN). */
  src: string;
  /** Its width on the paper, in per cent of the writing width. */
  width: number;
}

/**
 * A numbered point on a question's picture, where the pupil names what it
 * points at: its place in per cent of the picture's width and height, and its
 * name, which the answer key writes.
 */
export interface ExamPaperLabel {
  id: string;
  x: number;
  y: number;
  text: string;
}

/** A matching row (left matches right; the paper shuffles the right column) or a transform row (given → answer). */
export interface ExamPaperPair {
  id: string;
  left: string;
  right: string;
  /**
   * A matching row's pictures, a data: URL each (EXAM_PAPER_IMAGE_PATTERN):
   * printed in place of the words on that side, or above them when both are
   * there (« أصل كل صورة باسمها »). Optional: none on a paper saved before.
   */
  leftPicture?: string;
  rightPicture?: string;
  /**
   * A problem's row that is an answer box (Opérations beside Réponse), not a
   * question: its questions and boxes print in their order, as many boxes
   * after a question as the teacher puts. Optional: a problem with none prints
   * a box under each of its questions, as one saved before.
   */
  box?: boolean;
  /** A problem's box: its height in writing lines. Optional: absent, the problem's own (`lines`). */
  lines?: number;
}

/** A table to fill in: the cells left empty are the pupil's to write. */
export interface ExamPaperTable {
  columns: string[];
  rows: string[][];
}

/** A figure's square on the printed paper, in millimetres. */
export const EXAM_PAPER_FIGURE_SQUARE_VALUES = [5, 10] as const;
export type ExamPaperFigureSquare = (typeof EXAM_PAPER_FIGURE_SQUARE_VALUES)[number];

/**
 * Which way a figure's axis of symmetry runs: up the page, across it, or
 * at 45 degrees, falling to the right (diagonal_down, as \) or rising to
 * the right (diagonal_up, as /).
 */
export const EXAM_PAPER_FIGURE_AXIS_VALUES = ['vertical', 'horizontal', 'diagonal_down', 'diagonal_up'] as const;
export type ExamPaperFigureAxis = (typeof EXAM_PAPER_FIGURE_AXIS_VALUES)[number];

/**
 * Where a pupil draws: squared paper (5 mm or 1 cm squares) or a blank box, with an
 * optional axis of symmetry and the shapes the paper gives, one per
 * line as labelled points on the squares: "A 3,1 B 9,1 C 9,5 D 3,5 A" (the
 * first label repeated closes the shape; an angle "A 2,1 O 6,7 B 12,7" stays
 * open). A line named "(d)" at the end of its row is a straight line drawn
 * across the frame: "_ 2,7 _ 14,2 (d)".
 */
export interface ExamPaperFigure {
  grid: boolean;
  columns: number;
  rows: number;
  /**
   * Where the axis of symmetry is, or null for none: the column a vertical
   * axis stands on, the row a horizontal one runs along, or the column where
   * a diagonal one meets the top edge.
   */
  axis: number | null;
  /** Which way the axis runs. Optional, for papers saved before it: absent means vertical. */
  axisDirection?: ExamPaperFigureAxis;
  shapes: string;
  /**
   * What only the answer key draws, in green, written as `shapes` is: the
   * height to trace, the figure to complete or reproduce. A label `shapes`
   * gives names that point. Optional, for papers saved before it: absent
   * means none.
   */
  keyShapes?: string;
  /**
   * The answer key draws the shapes' mirror image across the axis, in green:
   * the pupil's copy gives one half, the key the whole figure. Optional, for
   * papers saved before it: absent means no.
   */
  mirror?: boolean;
  /**
   * A square's side on the printed paper, in millimetres: 5, as an exercise
   * book's squares, or 10, one centimetre, for lengths measured with a ruler.
   * Optional, for papers saved before it: absent means 5.
   */
  square?: ExamPaperFigureSquare;
}

/**
 * The shape bank: shapes the paper draws itself, in clean lines with their
 * measures, in place of a drawing cut out of a scanned page. Flat shapes,
 * a shape joined from pieces (« cette figure »: a rectangle with a square on
 * top), and solids.
 */
export const EXAM_PAPER_SHAPE_VALUES = [
  'square', 'rectangle', 'triangle', 'right_triangle', 'circle', 'parallelogram', 'trapezoid', 'rhombus',
  'joined',
  'cube', 'cuboid', 'cylinder', 'pyramid', 'cone',
] as const;
export type ExamPaperShapeKind = (typeof EXAM_PAPER_SHAPE_VALUES)[number];

/** Every measure a shape can print along a side, a height or a radius. */
export const EXAM_PAPER_SHAPE_MEASURE_VALUES = [
  'side', 'length', 'width', 'height', 'base', 'top', 'left', 'right', 'hypotenuse',
  'radius', 'diameter', 'long_diagonal', 'short_diagonal', 'edge',
] as const;
export type ExamPaperShapeMeasure = (typeof EXAM_PAPER_SHAPE_MEASURE_VALUES)[number];

/**
 * The measures each shape prints, in the order the editor lists them. A
 * rectangle's length is across, its width down; a triangle's base is its
 * bottom side, left and right its other two; a trapezoid's base is its long
 * side, at the bottom, and top its short one; a cuboid's width is its depth.
 */
export const EXAM_PAPER_SHAPE_MEASURES = {
  square: ['side'],
  rectangle: ['length', 'width'],
  triangle: ['base', 'left', 'right', 'height'],
  right_triangle: ['base', 'height', 'hypotenuse'],
  circle: ['radius', 'diameter'],
  parallelogram: ['base', 'side', 'height'],
  trapezoid: ['base', 'top', 'height', 'side'],
  rhombus: ['side', 'long_diagonal', 'short_diagonal'],
  joined: [],
  cube: ['edge'],
  cuboid: ['length', 'width', 'height'],
  cylinder: ['radius', 'diameter', 'height'],
  pyramid: ['base', 'height'],
  cone: ['radius', 'height'],
} as const satisfies Record<ExamPaperShapeKind, readonly ExamPaperShapeMeasure[]>;

/** A new shape's longest side on the paper, in millimetres: about a third of the writing width. */
export const EXAM_PAPER_SHAPE_SIZE = 50;

/** A joined shape's pieces: a rectangle (a square when its sides are equal), a triangle, a half circle. */
export const EXAM_PAPER_SHAPE_PIECE_VALUES = ['rectangle', 'triangle', 'half_circle'] as const;
export type ExamPaperShapePieceKind = (typeof EXAM_PAPER_SHAPE_PIECE_VALUES)[number];
/** The side of the piece before it a piece stands against. */
export const EXAM_PAPER_SHAPE_SIDE_VALUES = ['top', 'bottom', 'left', 'right'] as const;
export type ExamPaperShapeSide = (typeof EXAM_PAPER_SHAPE_SIDE_VALUES)[number];
/** How a piece lines up along that side: with its left (or top) end, centred, or with its right (or bottom) end. */
export const EXAM_PAPER_SHAPE_ALIGN_VALUES = ['start', 'center', 'end'] as const;
export type ExamPaperShapeAlign = (typeof EXAM_PAPER_SHAPE_ALIGN_VALUES)[number];

/**
 * A piece of a joined shape: its size across and down in the paper's unit,
 * which gives the drawing its proportions, and the measures printed along
 * them ("" for none). A triangle's or half circle's base lies against the
 * piece before it; across and down are still its width and height.
 */
export interface ExamPaperShapePiece {
  kind: ExamPaperShapePieceKind;
  across: number;
  down: number;
  acrossLabel: string;
  downLabel: string;
  /** Where it stands against the piece before it, or the one `to` names; the first piece's is not used. */
  side: ExamPaperShapeSide;
  align: ExamPaperShapeAlign;
  /**
   * The piece it stands against, counted from 0, when it is not the one
   * before it: a rectangle with a half circle at each end. Optional: absent
   * means the piece before.
   */
  to?: number;
}

/**
 * A shape from the bank, drawn by the paper: its measures as printed, which
 * also give its proportions when their units agree, its corner letters, and
 * how large it prints. Not drawn to scale, as on most papers.
 */
export interface ExamPaperShape {
  kind: ExamPaperShapeKind;
  /** The measures printed, by name ("14 dm"); one absent or "" prints none. */
  measures: Partial<Record<ExamPaperShapeMeasure, string>>;
  /**
   * Its corner letters, in order: a four-sided shape's from the top left
   * going clockwise, a triangle's from the top then bottom left and bottom
   * right, a circle's centre then the points on it; "" for none.
   */
  corners: string;
  /** A joined shape's pieces, in order; [] for any other. */
  pieces: ExamPaperShapePiece[];
  /** Its longest side on the paper, in millimetres. */
  size: number;
}

export interface ExamPaperChoice {
  id: string;
  text: string;
  /**
   * A picture the pupil ticks or colours (« ألون الجواب الصحيح »), its words
   * printed under it; a data: URL (EXAM_PAPER_IMAGE_PATTERN). Optional: none on
   * a paper saved before.
   */
  picture?: string;
}

/** Every small picture a question's choices and matching rows hold, in order. */
export function questionItemPictures(question: {
  choices?: readonly ExamPaperChoice[]; pairs?: readonly ExamPaperPair[]; linePictures?: readonly string[];
}): string[] {
  const pictures: string[] = [];
  for (const picture of question.linePictures ?? []) if (picture) pictures.push(picture);
  for (const choice of question.choices ?? []) if (choice.picture) pictures.push(choice.picture);
  for (const pair of question.pairs ?? []) {
    if (pair.leftPicture) pictures.push(pair.leftPicture);
    if (pair.rightPicture) pictures.push(pair.rightPicture);
  }
  return pictures;
}

/**
 * One question. Every type's fields are kept whatever the type, so changing
 * the type of a question loses none of what was typed.
 */
export interface ExamPaperQuestion {
  id: string;
  type: ExamQuestionType;
  /**
   * The question, the instruction, or a true/false statement. A « mark »
   * question writes each word to mark between braces where it stands,
   * « Le chat {mange} la souris » : the paper prints the word plain, the
   * answer key marks it.
   */
  prompt: string;
  /**
   * Words of the prompt printed underlined on the pupil's paper (« le mot
   * souligné »), as runs into `prompt`. Optional: none on a paper saved before.
   */
  underline?: ExamPaperBold[];
  /** Words of the prompt printed bold, as runs into `prompt`, beside its instruction's own bold. Optional. */
  bold?: ExamPaperBold[];
  /** Words of the prompt printed in italics, as runs into `prompt`. Optional. */
  italic?: ExamPaperBold[];
  /**
   * How the words of its texts look beyond that: colour, highlight, font,
   * size, and any format of its choices, rows and cells (examPaperLooks).
   * Optional: none on a paper saved before.
   */
  looks?: ExamPaperLook[];
  /** In steps of a quarter (`isPointStep`). 0 is a mark still to give, unless `ungraded` says it is meant. */
  points: number;
  /** Worth nothing on purpose: an example, a warm-up. Read only while `points` is 0. Optional: absent, 0 is still to give. */
  ungraded?: boolean;
  /**
   * The marks its exercise should carry, on a question over sub-questions, as
   * a part's: printed beside its number, and the builder warns when its
   * questions differ. Ignored on any other. Optional: absent or 0, what its
   * questions add up to.
   */
  planned?: number;
  /** A multiple-choice question's answers. */
  choices: ExamPaperChoice[];
  correctChoiceId: string | null;
  /**
   * The right answers where several may be (« Je coche les bonnes réponses »),
   * in place of `correctChoiceId`, which is then null. Empty: several are
   * asked for and none is given yet. Optional: absent, there is one.
   */
  correctChoiceIds?: string[];
  /**
   * A true/false statement's answer; null until chosen. A question with
   * several statements keeps them in `pairs` instead: the statement → "true"
   * or "false".
   */
  answer: boolean | null;
  /** The answer key: an expected answer, the missing words, correction criteria, or a problem's working. */
  expected: string;
  /** The answer lines printed under a short answer or a writing task; a problem's working box, in lines. */
  lines: number;
  /** A reorder question's sentences, in the correct order; the paper shuffles them. */
  sentences: string[];
  /**
   * Matching pairs, transform rows, operations (the operation → its result),
   * a chart's bars (the label → its value), true/false statements or a
   * problem's questions (the question → its answer).
   */
  pairs: ExamPaperPair[];
  table: ExamPaperTable;
  /** A transform question's first row is the worked example, printed filled in. */
  example: boolean;
  figure: ExamPaperFigure;
  /** How a « mark » question's words are marked. Optional: absent means underline. */
  mark?: ExamPaperMark;
  /** How a matching question is answered. Optional: absent means joined by a line. */
  match?: ExamPaperMatch;
  /** Whether a chart's bars are read or drawn by the pupil. Optional: absent means read. */
  chart?: ExamPaperChart;
  /**
   * A « label » question's picture; on any other question, a picture printed
   * under its instruction (a figure with its measures, cut out of the paper
   * by the AI import). Optional: none on a paper saved before.
   */
  image?: ExamPaperImage;
  /**
   * A shape from the bank printed under the instruction, drawn by the paper
   * (the AI import draws one in place of a figure it recognises). Optional:
   * none on a paper saved before.
   */
  shape?: ExamPaperShape;
  /** The numbered points on the picture. Optional: none on a paper saved before. */
  labels?: ExamPaperLabel[];
  /**
   * The order an imported paper printed a reorder question's sentences, a
   * matching question's second column or a classify question's word list in:
   * `order[k]` is the item printed k-th, so the paper prints as the original
   * did. Optional: absent, or no longer one per item once the teacher adds or
   * removes one, the paper mixes them itself (`shuffledOrder`).
   */
  order?: number[];
  /**
   * Set by the AI import on a question the teacher should check, with the
   * reason. Cleared once checked; never printed.
   */
  review?: ExamPaperReview;
  /** The question's own size, over the paper's. Optional: absent, it prints at the paper's size. */
  textSize?: ExamPaperTextSize;
  /**
   * Empty room left after the question, in writing lines, as a Word paper
   * leaves blank lines. Optional: absent means none beyond the paper's spacing.
   */
  spaceAfter?: number;
  /**
   * How many of the question's items print side by side on one line (fill-in
   * lines, rows to transform, statements, sentences, answers to choose), as a
   * Word paper sets two to a line. Optional: absent, the type lays them out
   * itself (a transform's short words two to a line, answers in a row, the
   * rest one under the other).
   */
  perLine?: number;
  /**
   * A picture beside a line of the prompt, by the line's place in it ("" for
   * a line without): a fill-in sentence with its picture at the end, as a Word
   * paper sets one after each sentence, or a picture beside the instruction.
   * Follows its line when lines are added or taken away. Optional: none on a
   * paper saved before.
   */
  linePictures?: string[];
  /** How its answer lines are drawn. Optional: absent means dotted. */
  ruling?: ExamPaperRuling;
  /**
   * The first of its `lines` begins right after its words and runs to the end
   * of that line, « Pourquoi ? ……… », as a teacher types it; the others are
   * under it. Dotted lines only. Optional: absent, they are all under it.
   */
  linesBeside?: boolean;
  /** Where its picture and shape print. Optional: absent means before its answer, under the instruction. */
  mediaPlace?: ExamPaperMediaPlace;
  /**
   * The line of the prompt its picture prints under, from 0, when others
   * follow it: a picture between two paragraphs, as in a Word paper. Follows
   * its line when lines are added or taken away. Optional: absent, or past the
   * last line but one, the picture prints where `mediaPlace` says.
   */
  pictureLine?: number;
  /**
   * The question starts a new page, its part's heading with it when it is
   * the part's first, as a Word paper's page break before it. Optional.
   */
  pageBreak?: boolean;
  /**
   * A sub-question of the question before it: it prints a letter, a) b) c)
   * (أ ب ج in an Arabic exercise, or as `subLabels` says), under that question's number instead of a
   * number of its own, as « 3) Observe l'image. a) … b) … ». Keeps its own
   * type, answer and points. Ignored on a part's first question. Optional:
   * absent on a paper saved before.
   */
  sub?: boolean;
  /** How its sub-questions are labelled. Optional: absent means the letters of the exercise's language. */
  subLabels?: ExamPaperSubLabels;
}

export interface ExamPaperPart {
  id: string;
  /** The score this part is in where each has its own, in their order: kept once its heading no longer tells it. */
  scoreGroup?: number;
  title: string;
  /** The colour behind its title and the lines over and under it, as Word drew them round the heading it was read from. Optional: absent means none. */
  titleBox?: Pick<WritingLayout, 'shading' | 'lines'>;
  /** The points this part should carry; the builder warns when its questions differ. */
  planned: number;
  questions: ExamPaperQuestion[];
}

/** How the A4 sheet is held. */
export const EXAM_PAPER_ORIENTATION_VALUES = ['portrait', 'landscape'] as const;
export type ExamPaperOrientation = (typeof EXAM_PAPER_ORIENTATION_VALUES)[number];

/** A page's number at its foot: « 1 / 3 », « 1 », or none. */
export const EXAM_PAPER_PAGE_NUMBER_VALUES = ['total', 'number', 'none'] as const;
export type ExamPaperPageNumber = (typeof EXAM_PAPER_PAGE_NUMBER_VALUES)[number];

/** The border around each page, instead of the paper's usual double line: one thick line, or none. */
export const EXAM_PAPER_PAGE_FRAME_VALUES = ['thick', 'none'] as const;
export type ExamPaperPageFrame = (typeof EXAM_PAPER_PAGE_FRAME_VALUES)[number];

/** The room around the writing, in millimetres to the tenth, each side as it is on the sheet whatever the paper's direction. */
export interface ExamPaperMargins { top: number; right: number; bottom: number; left: number }

/** An A4 sheet held upright and the margins a paper has unless told otherwise; how far each may go; how long a running line is. */
export const EXAM_PAPER_PAGE = {
  width: 210,
  height: 297,
  margins: { top: 10, right: 9, bottom: 11, left: 9 },
  marginMin: 8,
  marginMax: 40,
  running: 120,
} as const;

/** Whether a paper takes a margin: within its limits, in millimetres to the tenth. */
export const paperMarginFits = (mm: number) => mm >= EXAM_PAPER_PAGE.marginMin && mm <= EXAM_PAPER_PAGE.marginMax
  && Math.abs(mm * 10 - Math.round(mm * 10)) < 1e-6;
/** Whether a paper takes a running header or footer: one line, not too long. */
export const paperRunningLineFits = (line: string) => line.length <= EXAM_PAPER_PAGE.running && /^[^\r\n\u0000\u2028\u2029]*$/u.test(line);

/** The paper's page setup. Each optional: absent means as every paper was before it could be set. */
export interface ExamPaperPage {
  orientation?: ExamPaperOrientation;
  margins?: ExamPaperMargins;
  /** A line at the top of each page after the first, which has the school's own header. */
  header?: string;
  /** A line at the foot of every page. */
  footer?: string;
  /** Absent: « 1 / 3 » on a paper of several pages, nothing on a paper of one. */
  numbers?: ExamPaperPageNumber;
  /** Absent: the double line every paper had. */
  frame?: ExamPaperPageFrame;
}

export interface ExamPaperHeader {
  kind: ExamPaperKind;
  subject: string;
  /** The part of the subject a class test covers: "الفهم المقروء", "Grammaire". */
  component: string;
  level: string;
  session: string;
  /** As printed: "1h30". */
  duration: string;
  direction: string;
  school: string;
  /**
   * What the questions add up to, and the scale the mark is written on. Both
   * are the exam's total marks, which the teacher sets on the exam: the paper
   * never chooses its own (see `withExamScale`).
   */
  totalPoints: number;
  finalScale: number;
  /**
   * A class test prints no points unless asked (as the school's papers);
   * a standardized exam always prints them.
   */
  showPoints: boolean;
  /** False when a Word letterhead is already in the editable body. Older papers show the school header. */
  showLetterhead?: boolean;
  /** The subject's coefficient, as printed: « 2 ». Optional: none on a paper saved before, and none printed when empty. */
  coefficient?: string;
  /** The official title of a certificate's exam, a line each, in place of the class test's. From the exam, never typed: see `officialTitle`. */
  officialTitle?: string[];
  /** Optional: absent means across the paper. */
  numbering?: ExamPaperNumbering;
  /** Optional: absent means a circle, as before. */
  numberStyle?: ExamPaperNumberStyle;
  /** Optional: absent means the whole paper, as before. */
  scoring?: ExamPaperScoring;
  /** How large the questions print. Optional: absent means normal, as before. */
  textSize?: ExamPaperTextSize;
  /** The room between questions and between lines. Optional: absent means normal, as before. */
  spacing?: ExamPaperSpacing;
  /** The sheet, its margins and its running lines. Optional: absent means A4 upright with the usual margins, as before. */
  page?: ExamPaperPage;
}

/** "1h30", "45 min" or "2h": an exam's duration as a paper prints it. */
export function durationLabel(minutes: number) {
  if (!Number.isFinite(minutes) || minutes <= 0) return '';
  const hours = Math.floor(minutes / 60), rest = Math.round(minutes % 60);
  if (!hours) return `${rest} min`;
  return rest ? `${hours}h${String(rest).padStart(2, '0')}` : `${hours}h`;
}

/** "juin 2027" or "يونيو 2027": the session an exam's date falls in. */
export function sessionLabel(date: string, language: ExamPaperLanguage) {
  const day = new Date(`${date}T12:00:00`);
  if (Number.isNaN(day.getTime())) return '';
  return new Intl.DateTimeFormat(language === 'ar' ? 'ar-MA' : 'fr-MA', { month: 'long', year: 'numeric' }).format(day);
}

const ORDINALS = {
  fr: ['Première', 'Deuxième', 'Troisième', 'Quatrième', 'Cinquième', 'Sixième'],
  ar: ['الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة'],
  arLevel: ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس'],
} as const;

/**
 * The primary year a class code names: CP 1, CE1 2, CE2 3, CM1 4, CM2 5, and
 * CE3 to CE6 their own number (3 to 6), as Moroccan schools name them.
 */
function primaryYear(code: string): number | null {
  const name = code.trim().toUpperCase().replace(/\s+/gu, '');
  if (name === 'CP') return 1;
  const ce = name.match(/^CE([1-6])$/u);
  if (ce) return Number(ce[1]) <= 2 ? Number(ce[1]) + 1 : Number(ce[1]);
  const cm = name.match(/^CM([12])$/u);
  if (cm) return Number(cm[1]) + 3;
  return null;
}

/**
 * The level a paper prints, from the exam's class: "CE6" is "Sixième année
 * primaire" or "السنة السادسة ابتدائي" on an exam, and "المستوى السادس"
 * (Niveau 6) on a class test, as the school's papers write it. A class the
 * codes do not name prints as it is called.
 */
export function levelLabel(className: string, language: ExamPaperLanguage, classTest: boolean) {
  const year = primaryYear(className);
  if (!year) return className.trim();
  if (language === 'ar') return classTest ? `المستوى ${ORDINALS.arLevel[year - 1]}` : `السنة ${ORDINALS.ar[year - 1]} ابتدائي`;
  return classTest ? `Niveau ${year}` : `${ORDINALS.fr[year - 1]} année primaire`;
}

/** What the exam record says that the paper prints: set on the exam, never on its paper. */
export interface ExamPaperFacts {
  title: string;
  subject: { name: string; nameAr?: string | null } | null;
  className: string | null;
  date: string;
  /** Minutes. */
  duration: number;
  totalMarks: number;
  /** The Contrôle Planning places the exam in, which a class test prints; null when none holds its date. */
  control: ExamPaperControl | null;
  /** Made from Planning: a class test, whatever a template says. */
  planned: boolean;
  /** The certificate's exam Planning places it in, local or June; left out, none. */
  certificate?: 'local' | 'final' | null;
}

/** The levels that end with a certificate: how the official title names each, and its June exam. */
const CERTIFICATE_LEVELS = {
  CE6: { level: 'السنة السادسة من التعليم الابتدائي', final: 'الامتحان الموحد الإقليمي لنيل شهادة الدروس الابتدائية' },
  '3AC': { level: 'السنة الثالثة من التعليم الثانوي الإعدادي', final: 'الامتحان الموحد الجهوي لنيل شهادة السلك الإعدادي' },
} as const;

/**
 * What heads a certificate's exam, a line each: the exam, its subject, the
 * level and the school year. Always in Arabic, whatever the paper is written
 * in, as the ministry's own and the convocations are. Null for any other.
 */
export function officialTitle({ certificate, className, subject, date }: Pick<ExamPaperFacts, 'certificate' | 'className' | 'subject' | 'date'>): string[] | null {
  const level = Object.entries(CERTIFICATE_LEVELS).find(([name]) => name === toAppClassName(className ?? ''))?.[1];
  if (!certificate || !level) return null;
  const [year, month] = date.split('-').map(Number), start = month >= 9 ? year : year - 1;
  return [
    certificate === 'final' ? level.final : 'الامتحان الموحد المحلي على صعيد المؤسسة',
    ...(subject ? [`في مادة ${arabicSubjectName(subject)}`] : []),
    level.level,
    ...(start ? [`${start} - ${start + 1}`] : []),
  ];
}

/** A Contrôle as a class test prints it: its semester and its number there. */
export interface ExamPaperControl {
  term: 1 | 2;
  number: number;
}

/**
 * The subjects taught, and so set, in Arabic whatever they are called:
 * Arabic, Islamic education, history and geography (« HG », social studies),
 * and civic education, which goes with them.
 */
const ARABIC_SUBJECTS = /arab|عرب|islam|إسلام|اسلام|histoire|g[ée]ograph|hist\.?[\s-]*g[ée]o|^\s*h\.?\s*[-/&.]?\s*g\.?\s*$|social|civique|citoyennet|اجتماعيات|تاريخ|جغرافي|مواطن/iu;

/**
 * The language a subject's papers are written in: Arabic for a subject (or a
 * part of one, as « الإملاء ») named in Arabic letters, or one taught in
 * Arabic (« Arabe », « Éducation islamique », « Histoire-Géographie », « HG »).
 */
export function subjectPaperLanguage(name: string | null | undefined): ExamPaperLanguage {
  if (!name?.trim()) return 'fr';
  const letter = name.match(/\p{L}/u)?.[0];
  return ARABIC_SUBJECTS.test(name) || (letter !== undefined && /\p{Script=Arabic}/u.test(letter)) ? 'ar' : 'fr';
}

/** "المراقبة المستمرة 1 للأسدس الأول" or "Contrôle continu 1 – Semestre 1": a class test's line. */
export function controlLabel(control: ExamPaperControl, language: ExamPaperLanguage) {
  if (language === 'ar') return `المراقبة المستمرة ${control.number} للأسدس ${ORDINALS.arLevel[control.term - 1]}`;
  return `Contrôle continu ${control.number} – Semestre ${control.term}`;
}

/**
 * The paper as its exam describes it: its name, subject (in the paper's
 * language), level, session and duration come from the exam, and so does its
 * scale. A class test prints the Contrôle Planning places it in
 * ("المراقبة المستمرة 1 للأسدس الأول"), else the one its teacher chose.
 */
/** Whether the exam is named after its whole subject, in either of the subject's names. */
const namesSubject = (facts: ExamPaperFacts) => {
  const title = foldSubjectName(facts.title);
  return Boolean(title && facts.subject && [facts.subject.name, facts.subject.nameAr].some((name) => name && foldSubjectName(name) === title));
};

export function withExamFacts(paper: ExamPaper, facts: ExamPaperFacts): ExamPaper {
  const kind = facts.planned ? 'continuous' : paper.header.kind;
  const classTest = kind === 'continuous';
  const subject = facts.subject ? ((paper.language === 'ar' && facts.subject.nameAr?.trim()) || facts.subject.name) : paper.header.subject;
  const { officialTitle: _before, ...own } = paper.header;
  const official = classTest ? officialTitle(facts) : null;
  const header: ExamPaperHeader = {
    ...own,
    ...(official ? { officialTitle: official } : {}),
    kind,
    subject,
    // A class test's component (Expression orale, الإملاء) is its exam's name; one named after its
    // whole subject (« Français ») has none, or the subject would print twice.
    component: classTest ? (namesSubject(facts) ? '' : facts.title.trim() || paper.header.component) : paper.header.component,
    level: facts.className ? levelLabel(facts.className, paper.language, classTest) : paper.header.level,
    session: classTest
      ? (facts.control ? controlLabel(facts.control, paper.language) : paper.header.session)
      : sessionLabel(facts.date, paper.language) || paper.header.session,
    duration: durationLabel(facts.duration) || paper.header.duration,
  };
  return withExamScale({ ...paper, title: facts.title.trim() || paper.title, header }, facts.totalMarks);
}

/**
 * The paper on its exam's scale: the questions add up to the exam's total
 * marks and the pupil's mark is written out of them, with no conversion. An
 * exam without a total keeps the paper's own.
 */
export function withExamScale(paper: ExamPaper, totalMarks: number): ExamPaper {
  if (!(totalMarks > 0) || totalMarks > EXAM_PAPER_LIMITS.totalPoints) return paper;
  if (paper.header.totalPoints === totalMarks && paper.header.finalScale === totalMarks) return paper;
  return { ...paper, header: { ...paper.header, totalPoints: totalMarks, finalScale: totalMarks } };
}

/** Whether the paper prints and checks points: always for an exam, when asked for a class test. */
export const examPaperShowsPoints = (header: Pick<ExamPaperHeader, 'kind' | 'showPoints'>) =>
  header.kind !== 'continuous' || header.showPoints;

export interface ExamPaperText {
  none: boolean;
  title: string;
  body: string;
  /** Where the text comes from, printed under it: "Adapté de : UNICEF France". */
  source?: string;
  /** Words printed in bold (a vowelization exercise's words to vowelize); none on a paper saved before. */
  bold?: ExamPaperBold[];
  /** Words printed underlined; none on a paper saved before. */
  underline?: ExamPaperBold[];
  /** Words printed in italics; none on a paper saved before. */
  italic?: ExamPaperBold[];
  /** Every fifth printed line numbered in the margin, for questions that send the pupil to « ligne 5 ». */
  lineNumbers?: boolean;
}

/**
 * A font chosen for some words of free writing, as Word names its fonts; none
 * is the paper's own. Where a computer lacks one, a font the app sends of the
 * same kind draws it (`writingFonts` in the dashboard), and the editor says so.
 */
export const WRITING_FONT_VALUES = ['times', 'arial', 'calibri', 'comic', 'handwriting', 'traditionalArabic', 'ruqaa'] as const;
export type WritingFont = (typeof WRITING_FONT_VALUES)[number];

/** Word's highlight colours, by its own names: the bar offers the first five, a Word file may bring any. */
export const WRITING_HIGHLIGHT_VALUES = [
  'yellow', 'green', 'cyan', 'magenta', 'lightGray',
  'red', 'blue', 'darkYellow', 'darkGreen', 'darkCyan', 'darkMagenta', 'darkRed', 'darkBlue', 'darkGray', 'black',
] as const;
export type WritingHighlight = (typeof WRITING_HIGHLIGHT_VALUES)[number];

/**
 * Free writing's exact sizes and room: a size in points (in halves), the
 * steps a paragraph is indented (1.27 cm each, Word's), and the room before or
 * after a paragraph, in points.
 */
export const WRITING_LIMITS = {
  pt: { min: 6, max: 72 }, indent: 6, space: 72,
  /** An exact indent, the first line's or a tab stop's place, in points by twentieths (Word's twips), either way. */
  length: 1584,
  /** Line spacing said exactly: a multiple of a line by hundredths, or a height in points by twentieths. */
  lines: { min: 0.5, max: 5 }, linePt: { min: 1, max: 400 },
  /** Tab stops a paragraph keeps, as Word. */
  tabs: 64,
  /** How far a line over or under a paragraph may stand from its words, in points, as Word. */
  lineSpace: 31,
} as const;

/** How the words after a tab stand on its stop: from it, around it, up to it, their decimal sign on it; or a line drawn there, no stop. */
export const WRITING_TAB_KIND_VALUES = ['start', 'center', 'end', 'decimal', 'bar'] as const;
export type WritingTabKind = (typeof WRITING_TAB_KIND_VALUES)[number];
/** What fills the room a tab leaves before its stop. */
export const WRITING_TAB_LEADER_VALUES = ['dot', 'hyphen', 'underscore', 'middleDot'] as const;
export type WritingTabLeader = (typeof WRITING_TAB_LEADER_VALUES)[number];
/** A tab stop: its place from the writing room's start in the paragraph's direction, in points (`WRITING_LIMITS.length`). */
export type WritingTabStop = { at: number; kind: WritingTabKind; leader?: WritingTabLeader };
/** Words raised or lowered, as « 1er », « H₂O ». */
export const WRITING_SCRIPT_VALUES = ['sub', 'super'] as const;
export type WritingScript = (typeof WRITING_SCRIPT_VALUES)[number];
/** Line spacing said exactly: Word's multiple of a line, or an exact height in points. */
export type WritingLineSpacing = { lines: number } | { pt: number };

/** Unscored writing. A null part precedes all parts, a null question ends its part. */
export interface WritingStyle {
  bold?: true;
  italic?: true;
  underline?: true;
  size?: ExamPaperTextSize;
  /** An exact size, in points (halves, `WRITING_LIMITS.pt`): over `size`, and never scaled with the paper's text size. */
  pt?: number;
  font?: WritingFont;
  /** The words' colour, six hexadecimal digits in lower case; none is the paper's black. */
  color?: string;
  highlight?: WritingHighlight;
  /** Struck through. */
  strike?: true;
  /** Below or above the line, smaller. */
  script?: WritingScript;
}

export type WritingRun = WritingStyle & { start: number; end: number };
/** How one text of a question looks: the text by its name in it (`prompt`, `choice:<id>`, `pair:<id>:left`…, see examPaperLooks), its styled words as runs into it. */
export interface ExamPaperLook { at: string; runs: WritingRun[] }
/** A line over or under a paragraph; `space`: how far from its words, in points (`WRITING_LIMITS.lineSpace`), none being against them. */
export type WritingLine = FreeTableLine & { space?: number };
export interface WritingLayout {
  title?: true;
  align?: 'left' | 'center' | 'right' | 'justify';
  spacing?: ExamPaperSpacing;
  direction?: 'ltr' | 'rtl';
  list?: 'bullet' | 'number';
  /** Steps in from the line's start, 1 to `WRITING_LIMITS.indent`. */
  indent?: number;
  /** Room before and after the paragraph, in points (`WRITING_LIMITS.space`), over its lines' own. */
  before?: number;
  after?: number;
  /** Line spacing said exactly, over `spacing`. */
  lineSpacing?: WritingLineSpacing;
  /** Exact indents, in points (`WRITING_LIMITS.length`): the start, over `indent`; the end; the first line from the start, below zero a hanging one. */
  indentStart?: number;
  indentEnd?: number;
  firstLine?: number;
  /** Word's tab stops, in order, at most `WRITING_LIMITS.tabs`. */
  tabs?: WritingTabStop[];
  /** The colour behind the paragraph, six hexadecimal digits in lower case. */
  shading?: string;
  /** A line over it, under it or both: never none. */
  lines?: { top?: WritingLine; bottom?: WritingLine };
  /**
   * The paragraph is an instruction worth marks without being a guided
   * question: quarter points, more than 0, at most `EXAM_PAPER_LIMITS.points`.
   * Counted once in the paper's total and printed beside it when the paper
   * shows points. Text such as « (2 pts) » typed in it stays text.
   */
  points?: number;
  /**
   * Its marks are those its own words give, « (2 pts) », where they stand:
   * nothing else is printed beside it, and `points` follows the words. Without
   * `points`, the words no longer give any: a mark to complete.
   */
  pointsWritten?: true;
  /**
   * The paragraph begins a new page, as after Word's page break: on screen and
   * in print. Never carried to the paragraph Enter makes after it.
   */
  pageBreak?: true;
  /** Word's « Keep with next »: never the last of a page, an instruction with what it is about. */
  keepNext?: true;
}

export interface FreeTextBlock {
  /** Sorted, disjoint UTF-16 ranges in paragraphs joined by a single LF. */
  runs?: WritingRun[];
  /** Only paragraphs with explicit options, in document order. */
  layout?: (WritingLayout & { index: number })[];
  id: string;
  kind: 'text';
  partId: string | null;
  beforeQuestionId: string | null;
  /** A line feed inside a paragraph is a soft break. */
  paragraphs: string[];
}

/**
 * Cells joined into one, as Word merges them: the first cell (its top row,
 * its first column) and how many rows and columns it covers, two cells at
 * least. The words are the first cell's; the cells it covers hold none.
 */
export type FreeTableMerge = { row: number; column: number; rows: number; columns: number };

/**
 * How a cell's words are written, where they have a look of their own: the
 * ranges are offsets in the cell's text, whose line feeds each end a
 * paragraph. Points and page breaks stay with free writing's paragraphs; an
 * alignment is over its column's.
 */
export type FreeCellLayout = Omit<WritingLayout, 'points' | 'pointsWritten' | 'pageBreak' | 'keepNext'>;
export type FreeCellFormat = { row: number; column: number; runs?: WritingRun[]; layout?: (FreeCellLayout & { index: number })[] };
/** The most paragraphs a cell holds. */
export const FREE_CELL_LINES = 8;

/** The lines a table draws: every one, its outside only, those between rows only, or none. */
export const FREE_TABLE_BORDER_VALUES = ['all', 'outside', 'rows', 'none'] as const;
export type FreeTableBorders = (typeof FREE_TABLE_BORDER_VALUES)[number];

/** A column's narrowest share of the table (per cent), and a row's least and greatest set height (millimetres). */
export const FREE_TABLE_SIZE = { column: 5, rowMin: 6, rowMax: 80 } as const;

/** Cells drawn each as a box of its own, apart from the others: a rounded frame, or a speech bubble. */
export const FREE_TABLE_BOX_VALUES = ['round', 'bubble'] as const;
/**
 * Where a table narrower than the writing stands, as Word sets one: its left
 * edge and its width in per cent of the writing's, whatever the direction,
 * and the room over and under its cells' words, in millimetres.
 */
export type FreeTablePlacement = {
  left: number;
  width: number;
  padding: number;
  /** Its lines' colour, six hexadecimal digits in lower case. */
  color?: string;
  boxes?: (typeof FREE_TABLE_BOX_VALUES)[number];
  /** Words in the middle of their cell's height. */
  middle?: true;
};
/** The most room over and under a placed table's words, in millimetres. */
export const FREE_TABLE_PADDING_MAX = 10;

/** A table's line, its thickness in points and its colour, six hexadecimal digits in lower case. */
export type FreeTableLine = { width: number; color: string };
export const FREE_TABLE_LINE = { min: 0.25, max: 12 } as const;
/** What is at each side of a cell; `start` is where its columns begin: the left, or the right of a paper read from there. */
export type FreeCellSides<T> = { top?: T; end?: T; bottom?: T; start?: T };
/** The most room a cell gives its words at a side, in millimetres. */
export const FREE_CELL_ROOM_MAX = 25;
export const FREE_TABLE_VERTICAL_VALUES = ['middle', 'bottom'] as const;
export const FREE_CELL_VERTICAL_VALUES = ['top', ...FREE_TABLE_VERTICAL_VALUES] as const;
/** How a table is drawn, as Word says it: its lines around it and between its cells, the room in these, where their words stand. */
export type FreeTableLook = {
  outside?: FreeTableLine;
  inside?: FreeTableLine;
  /** In millimetres. */
  padding?: Required<FreeCellSides<number>>;
  vertical?: (typeof FREE_TABLE_VERTICAL_VALUES)[number];
};
/** What one cell has over its table's look: a line at a side (null: none there), and where its words stand. */
export type FreeCellLook = { row: number; column: number; lines?: FreeCellSides<FreeTableLine | null>; vertical?: (typeof FREE_CELL_VERTICAL_VALUES)[number] };

export type FreeTableBlock = Pick<FreeTextBlock, 'id' | 'partId' | 'beforeQuestionId'> & {
  kind: 'table';
  rows: string[][];
  align: ('left' | 'center' | 'right')[];
  header: boolean;
  /** None: as wide as the writing, its rows as tall as the paper's usual ones. */
  placement?: FreeTablePlacement;
  /** Each column's share of the width, in per cent, together 100; none: equal columns. */
  widths?: number[];
  /** Each row's least height, in millimetres; null: as its words need. None: every row as its words need. */
  heights?: (number | null)[];
  /** In reading order, never overlapping; a merge does not join the header row to the rows under it. */
  merges?: FreeTableMerge[];
  /** None: every line. */
  borders?: FreeTableBorders;
  /** Shaded cells, each once: six hexadecimal digits in lower case. A merge's colour is its first cell's. */
  shading?: { row: number; column: number; color: string }[];
  /** None: the paper's own lines, and a grey header. */
  look?: FreeTableLook;
  /** Cells drawn unlike the others, each once, in reading order. A merge's is its first cell's. */
  cellLooks?: FreeCellLook[];
  /** Cells whose words are formatted, each once, in reading order. A merge's are its first cell's. */
  formats?: FreeCellFormat[];
  /** Small pictures in cells, in reading order, several in one cell side by side. A merge's are its first cell's. */
  pictures?: FreeCellPicture[];
};

/**
 * A picture in a table's cell, over its words, or under them (`below`). A
 * data: URL like an answer choice's picture, counted with them in
 * `EXAM_PAPER_LIMITS.itemPictures`.
 */
export type FreeCellPicture = {
  row: number;
  column: number;
  src: string;
  /** In millimetres; never shown wider than its cell. */
  width: number;
  /** Its width over its height. */
  ratio: number;
  /** Over its column's. */
  align?: 'left' | 'center' | 'right';
  below?: true;
};
/** A cell's picture: how narrow and wide, and the tallest it prints, in millimetres. */
export const FREE_CELL_PICTURE = { min: 4, max: 192, height: 120 } as const;

/** Whether formatting stands within its words: ranges in order and apart, paragraphs that exist. */
function formattingFits(paragraphs: readonly string[], runs: readonly WritingRun[] = [], layout: readonly { index: number }[] = []) {
  const length = paragraphs.reduce((sum, paragraph) => sum + paragraph.length + 1, -1);
  return !layout.some((item, i, all) => !Number.isInteger(item.index) || item.index < 0 || item.index >= paragraphs.length || (i > 0 && item.index <= all[i - 1].index))
    && !runs.some((run, i, all) => !(run.start >= 0 && run.start < run.end && run.end <= length) || (i > 0 && run.start < all[i - 1].end));
}

type TableShape = Pick<FreeTableBlock, 'rows' | 'align' | 'header' | 'placement' | 'widths' | 'heights' | 'merges' | 'shading' | 'cellLooks' | 'formats'>
  & { pictures?: readonly Omit<FreeCellPicture, 'src'>[] };
/** Whether a table's widths, heights, merges, shading, cells' formatting and pictures fit its rows and columns. */
export function freeTableShapeFits(table: TableShape) {
  const columns = table.align.length;
  const rows = table.rows.length;
  const { placement, widths, heights, merges = [], shading = [], cellLooks = [], formats = [], pictures = [] } = table;
  if (placement && !(placement.left >= 0 && placement.width >= 1 && placement.left + placement.width <= 100.01
    && placement.padding >= 0 && placement.padding <= FREE_TABLE_PADDING_MAX)) return false;
  if (widths && (widths.length !== columns || widths.some((width) => !(width >= FREE_TABLE_SIZE.column && width <= 100))
    || Math.abs(widths.reduce((sum, width) => sum + width, 0) - 100) > 0.5)) return false;
  if (heights && (heights.length !== rows || heights.some((height) => height !== null && !(height >= FREE_TABLE_SIZE.rowMin && height <= FREE_TABLE_SIZE.rowMax)))) return false;
  const taken = new Set<number>();
  for (const merge of merges) {
    const { row, column } = merge;
    if (![row, column, merge.rows, merge.columns].every(Number.isInteger) || row < 0 || column < 0 || merge.rows < 1 || merge.columns < 1
      || merge.rows * merge.columns < 2 || row + merge.rows > rows || column + merge.columns > columns) return false;
    if (table.header && row === 0 && merge.rows > 1) return false;
    for (let r = row; r < row + merge.rows; r++) {
      for (let c = column; c < column + merge.columns; c++) {
        if (taken.has(r * columns + c)) return false;
        taken.add(r * columns + c);
        if ((r !== row || c !== column) && table.rows[r][c]) return false;
      }
    }
  }
  const shaded = new Set<number>();
  for (const { row, column, color } of shading) {
    if (!Number.isInteger(row) || !Number.isInteger(column) || row < 0 || column < 0 || row >= rows || column >= columns
      || !/^[0-9a-f]{6}$/.test(color) || shaded.has(row * columns + column)) return false;
    shaded.add(row * columns + column);
  }
  const looked = new Set<number>();
  for (const { row, column } of cellLooks) {
    if (table.rows[row]?.[column] === undefined || looked.has(row * columns + column)) return false;
    looked.add(row * columns + column);
  }
  const formatted = new Set<number>();
  for (const { row, column, runs, layout } of formats) {
    const words = table.rows[row]?.[column];
    if (words === undefined || formatted.has(row * columns + column) || !formattingFits(words.split('\n'), runs, layout)) return false;
    formatted.add(row * columns + column);
  }
  // A cell a merge covers holds nothing: no words, no picture.
  const covered = (row: number, column: number) => merges.some((merge) => (row !== merge.row || column !== merge.column)
    && row >= merge.row && row < merge.row + merge.rows && column >= merge.column && column < merge.column + merge.columns);
  return pictures.every(({ row, column, width, ratio }) => table.rows[row]?.[column] !== undefined && !covered(row, column)
    && width >= FREE_CELL_PICTURE.min && width <= FREE_CELL_PICTURE.max && ratio >= FREE_IMAGE_RATIO.min && ratio <= FREE_IMAGE_RATIO.max
    && width / ratio <= FREE_CELL_PICTURE.height + 0.5);
}

/**
 * An ordinary picture in the paper's flow (a geometry diagram, a map): no
 * points, no numbered labels. A data: URL like a question's picture, counted
 * with them in `EXAM_PAPER_LIMITS.images`.
 */
export type FreeImageBlock = Pick<FreeTextBlock, 'id' | 'partId' | 'beforeQuestionId'> & {
  kind: 'image';
  /** PNG, JPEG or WebP (EXAM_PAPER_IMAGE_PATTERN). */
  src: string;
  /** Its width on the paper, in per cent of the writing width. */
  width: number;
  /** Its width over its height, so its height is known before it loads and it never outgrows a page. A cropped picture's width goes to the hundredth, so it keeps its size. */
  ratio: number;
  align: 'left' | 'center' | 'right';
  /** The text after it runs beside it, at its left or right side, no wider than `FREE_IMAGE_WRAP_MAX`. Without text after it, it stands alone. */
  wrap?: true;
  /** What is cut from each side, in per cent of the whole picture, which `src` keeps. `width` and `ratio` are the part shown. */
  crop?: FreeImageCrop;
  /** Where it stands freely, over what `align` says: from the writing's left side in per cent of its width, and under what is before it in millimetres. */
  inset?: { left: number; top: number };
  /**
   * Over the words after it, or behind them, taking no room of its own (a line drawn across blanks): `inset` says where,
   * `top` then from the top of what comes after it, over which it can begin (below zero). Its width goes to the hundredth.
   */
  over?: 'front' | 'behind';
  /** At the foot of its page, with what follows it there, whatever room is left over it. Never with text beside it. */
  foot?: true;
  /** A line around it, half of it over its edge, its `width` in points; `shadow`: a soft one behind it. */
  border?: { width: number; color: string; shadow?: true };
};
/** A picture's line, in points. */
export const FREE_IMAGE_BORDER = { min: 0.25, max: 12 } as const;
export type FreeImageCrop = { left: number; top: number; right: number; bottom: number };
/** The most two facing sides are cut together, and the widest a picture with text beside it may be, in per cent. */
export const FREE_IMAGE_CROP_MAX = 95;
export const FREE_IMAGE_WRAP_MAX = 60;
/** The narrowest a whole one may be, a small drawn arrow; and the most room over one, in millimetres. */
export const FREE_IMAGE_WIDTH_MIN = 5;
export const FREE_IMAGE_TOP_MAX = 250;
/** The narrowest a cropped picture may be: the least width cut to the least share. */
export const FREE_IMAGE_CROPPED_MIN = 1;

/** Whether a picture's crop leaves something to see, and the text beside it has room. */
function freeImageLookFits({ width, ratio, align, wrap, crop, foot, inset, over }: Pick<FreeImageBlock, 'width' | 'ratio'> & Partial<Pick<FreeImageBlock, 'align' | 'wrap' | 'crop' | 'foot' | 'inset' | 'over'>>) {
  if (over ? !inset || wrap || foot : inset && inset.top < 0) return false;
  if (wrap && (foot || align === 'center' || width > FREE_IMAGE_WRAP_MAX)) return false;
  const max = freeImageMaxWidth(ratio, wrap);
  if (!crop && max < EXAM_PAPER_LIMITS.imageWidthMin) return width >= FREE_IMAGE_CROPPED_MIN && width <= max;
  if (!crop && over) return width >= FREE_IMAGE_WIDTH_MIN && width <= freeImageCroppedMaxWidth(ratio);
  if (!crop) return Number.isInteger(width) && width >= FREE_IMAGE_WIDTH_MIN && width <= max;
  return width >= FREE_IMAGE_CROPPED_MIN && width <= freeImageCroppedMaxWidth(ratio) && (Object.values(crop).every((side) => side >= 0) && Object.values(crop).some((side) => side > 0)
    && crop.left + crop.right <= FREE_IMAGE_CROP_MAX && crop.top + crop.bottom <= FREE_IMAGE_CROP_MAX);
}

/** How an answer area is drawn: one of the paper's rulings, or an empty box to write in. */
export const FREE_LINES_RULING_VALUES = [...EXAM_PAPER_RULING_VALUES, 'box'] as const;
export type FreeLinesRuling = (typeof FREE_LINES_RULING_VALUES)[number];
/** An answer area's lines: three when added, one to thirty. */
export const FREE_LINES = { min: 1, max: 30, initial: 3 } as const;

/**
 * Room for the pupil's answer under an instruction: lines, a Seyès ruling or
 * an empty box, `count` writing lines high. No number and no points. Its
 * instruction is the paragraph just before it: moving that paragraph carries
 * the area along; with the paragraph deleted, the area stays on its own.
 */
export type FreeLinesBlock = Pick<FreeTextBlock, 'id' | 'partId' | 'beforeQuestionId'> & {
  kind: 'lines';
  count: number;
  ruling: FreeLinesRuling;
  /**
   * The whole area stays on the page of its instruction's last line, both
   * moving to the next page together when they do not fit. Without it, the
   * area may continue on the next page after its first line.
   */
  keep?: true;
};

export type FreeBlock = FreeTextBlock | FreeTableBlock | FreeImageBlock | FreeLinesBlock;

/** The writing width of a sheet, and the tallest an ordinary picture prints, in millimetres: a page's writing room is 276 mm. */
export const FREE_IMAGE_MM = { width: 192, height: 250 } as const;
export const FREE_IMAGE_RATIO = { min: 0.05, max: 20 } as const;

/**
 * The widest a picture of this shape may print without being taller than
 * `FREE_IMAGE_MM.height`, in per cent. One too tall for the least width is
 * drawn smaller inside it; with text beside it (`wrap`), the room it takes is
 * its own, and it is narrower than that width instead.
 */
export function freeImageMaxWidth(ratio: number, wrap = false) {
  const cropped = freeImageCroppedMaxWidth(ratio);
  if (wrap && cropped < EXAM_PAPER_LIMITS.imageWidthMin) return cropped;
  const fit = Math.floor((FREE_IMAGE_MM.height * ratio * 100) / FREE_IMAGE_MM.width);
  return Math.max(EXAM_PAPER_LIMITS.imageWidthMin, Math.min(EXAM_PAPER_LIMITS.imageWidthMax, fit));
}

/**
 * The same for a cropped picture, to the hundredth: its frame is drawn as
 * tall as its shape says, so nothing but this keeps it within a page.
 */
export function freeImageCroppedMaxWidth(ratio: number) {
  return Math.min(EXAM_PAPER_LIMITS.imageWidthMax, Math.floor((FREE_IMAGE_MM.height * ratio * 10_000) / FREE_IMAGE_MM.width) / 100);
}

/** Question pictures and ordinary pictures share one budget per paper. */
export function paperPictureCount(paper: { parts: readonly { questions: readonly { image?: unknown }[] }[]; freeBlocks?: readonly { kind: string }[] }) {
  return paper.parts.reduce((total, part) => total + part.questions.filter((question) => question.image).length, 0)
    + (paper.freeBlocks?.filter((block) => block.kind === 'image').length ?? 0);
}

/** The small pictures free writing's tables hold, counted with those of answer choices and matching rows. */
export const tablePictureCount = (blocks: readonly { kind: string; pictures?: readonly unknown[] }[] | undefined) =>
  blocks?.reduce((sum, block) => sum + (block.kind === 'table' ? block.pictures?.length ?? 0 : 0), 0) ?? 0;

/** Every small picture a paper holds: its answer choices', matching rows' and lines', and its tables'. */
export const paperItemPictureCount = (paper: {
  parts: readonly { questions: readonly Parameters<typeof questionItemPictures>[0][] }[]; freeBlocks?: Parameters<typeof tablePictureCount>[0];
}) => paper.parts.reduce((total, part) => total + part.questions.reduce((sum, question) => sum + questionItemPictures(question).length, 0), 0)
  + tablePictureCount(paper.freeBlocks);

/** A question's right answers: the several it has, else its one. */
export const correctChoicesOf = ({ correctChoiceId, correctChoiceIds }: Pick<ExamPaperQuestion, 'correctChoiceId' | 'correctChoiceIds'>): readonly string[] =>
  correctChoiceIds ?? (correctChoiceId ? [correctChoiceId] : []);

/** Whether several right answers are said one way only: each one of the question's, once, and no single answer beside them. */
export const correctChoicesFit = ({ choices, correctChoiceId, correctChoiceIds }: Pick<ExamPaperQuestion, 'correctChoiceId' | 'correctChoiceIds'> & { choices: readonly { id: string }[] }) =>
  correctChoiceIds === undefined || (correctChoiceId === null && new Set(correctChoiceIds).size === correctChoiceIds.length
    && correctChoiceIds.every((id) => choices.some((choice) => choice.id === id)));

/** The smallest step of a mark: a quarter of a point, « 0,25 ». */
export const EXAM_PAPER_POINT_STEP = 0.25;
/** Rounded to the quarter point, so 0.1 + 0.2 never shows as 0.30000000000000004. */
export const roundPoints = (value: number) => Math.round(value / EXAM_PAPER_POINT_STEP) * EXAM_PAPER_POINT_STEP;
/** Whether a mark goes in quarter points. */
export const isPointStep = (value: number) => Number.isInteger(value / EXAM_PAPER_POINT_STEP);

/** The marks given to free-writing paragraphs: in one part's gaps (`null` before the parts), or on the whole paper. */
export function writingPoints(blocks: readonly FreeBlock[] | undefined, partId?: string | null) {
  let total = 0;
  for (const block of blocks ?? []) {
    if (block.kind !== 'text' || (partId !== undefined && block.partId !== partId)) continue;
    for (const item of block.layout ?? []) total += item.points ?? 0;
  }
  return roundPoints(total);
}

/** Keep the repeated header and a body row together even in narrow columns. A table of one column frames a text, as wide as the page. */
export const freeCellLength = (columns: number) => (columns === 1 ? 720 : Math.min(240, Math.floor(720 / columns)));

type FreeContent = Pick<FreeTextBlock, 'kind' | 'paragraphs' | 'runs' | 'layout'>
  | Pick<FreeTableBlock, 'kind' | 'rows' | 'align'> | (Pick<FreeTableBlock, 'kind'> & TableShape)
  | (Pick<FreeImageBlock, 'kind' | 'width' | 'ratio'> & Partial<Pick<FreeImageBlock, 'align' | 'wrap' | 'crop' | 'foot' | 'inset' | 'over'>>)
  | Pick<FreeLinesBlock, 'kind' | 'count'>;

export function freeTextFits(blocks: readonly FreeContent[]) {
  if (blocks.length > EXAM_PAPER_LIMITS.freeBlocks) return false;
  let characters = 0;
  let lines = 0;
  let runs = 0;
  for (const block of blocks) {
    if (block.kind === 'image') {
      if (!(block.ratio >= FREE_IMAGE_RATIO.min && block.ratio <= FREE_IMAGE_RATIO.max) || !freeImageLookFits(block)) return false;
      continue;
    }
    if (block.kind === 'lines') {
      // An answer area's lines take the paper's height as written lines do.
      if (!Number.isInteger(block.count) || block.count < FREE_LINES.min || block.count > FREE_LINES.max) return false;
      lines += block.count;
      if (lines > EXAM_PAPER_LIMITS.freeLines) return false;
      continue;
    }
    if (block.kind === 'table') {
      const width = block.align.length;
      if (!width || width > EXAM_PAPER_LIMITS.freeTableColumns || !block.rows.length ||
          block.rows.length > EXAM_PAPER_LIMITS.freeTableRows) return false;
      for (const row of block.rows) {
        if (row.length !== width) return false;
        let height = 1;
        for (const cell of row) {
          const count = cell.split('\n').length;
          if (cell.length > freeCellLength(width) || count > FREE_CELL_LINES || /[\r\u0000\u2028\u2029]/u.test(cell)) return false;
          characters += cell.length;
          height = Math.max(height, count);
        }
        lines += height;
        if (characters > EXAM_PAPER_LIMITS.freeCharacters || lines > EXAM_PAPER_LIMITS.freeLines) return false;
      }
      // A whole table (not only its words): its widths, heights, merges, shading and formatting too.
      if ('header' in block) {
        for (const format of block.formats ?? []) runs += format.runs?.length ?? 0;
        if (runs > EXAM_PAPER_LIMITS.freeRuns || !freeTableShapeFits(block)) return false;
      }
      continue;
    }
    runs += block.runs?.length ?? 0;
    if (runs > EXAM_PAPER_LIMITS.freeRuns) return false;
    if (!formattingFits(block.paragraphs, block.runs, block.layout)) return false;
    if (block.layout?.some(({ points }) => points !== undefined
      && !(points > 0 && points <= EXAM_PAPER_LIMITS.points && isPointStep(points)))) return false;
    characters += block.paragraphs.length - 1;
    for (const paragraph of block.paragraphs) {
      characters += paragraph.length;
      lines += paragraph.split('\n').length;
      if (characters > EXAM_PAPER_LIMITS.freeCharacters || lines > EXAM_PAPER_LIMITS.freeLines) return false;
    }
  }
  return true;
}

export function paperRequestFits(paper: object) {
  return new TextEncoder().encode(JSON.stringify({ paper })).byteLength <= EXAM_PAPER_LIMITS.requestBytes;
}

export interface ExamPaper {
  freeBlocks?: FreeBlock[];
  /**
   * The header a Word file opened with, when the school's takes its place on
   * the paper: kept aside, never shown nor printed, for the teacher to put
   * back. Each block stands before everything.
   */
  wordHeader?: FreeBlock[];
  version: 1;
  title: string;
  language: ExamPaperLanguage;
  header: ExamPaperHeader;
  text: ExamPaperText;
  parts: ExamPaperPart[];
}

/** One exam the paper is written for: a Planning exam has one per section. */
export interface ExamPaperTarget {
  id: string;
  section: { id: string; name: string } | null;
}

/**
 * The save a paper being written came from: its `updatedAt` as it was opened
 * or last saved, null when there was no paper. `over`: other saves the writer
 * saw and chose to replace. The server writes only over these.
 */
export interface ExamPaperRevision {
  updatedAt?: string | null;
  over?: string[];
  /** How much of the format the page reads (EXAM_PAPER_READS); none from a page opened before it was asked. */
  reads?: number;
  /** What the save does to the paper as a whole: the copy it takes the place of is kept among the paper's versions. */
  before?: ExamPaperReplacement;
}

/**
 * What replaces a paper, or much of it, at once: a file imported, a template,
 * its writing turned into questions, an earlier version, a newer copy written
 * over knowingly.
 */
export const EXAM_PAPER_REPLACEMENT_VALUES = ['import', 'template', 'convert', 'restore', 'replace'] as const;
export type ExamPaperReplacement = (typeof EXAM_PAPER_REPLACEMENT_VALUES)[number];

/**
 * Why a version of a paper was kept: it was about to be replaced
 * (EXAM_PAPER_REPLACEMENT_VALUES), it was how a paper stood before it was
 * written on again (`sitting`), its writer saved it (`save`), or it was
 * published (`publish`).
 */
export const EXAM_PAPER_VERSION_REASON_VALUES = ['sitting', 'save', 'publish', ...EXAM_PAPER_REPLACEMENT_VALUES] as const;
export type ExamPaperVersionReason = (typeof EXAM_PAPER_VERSION_REASON_VALUES)[number];

/** How many versions of a paper are kept, the published ones besides, which all are. */
export const EXAM_PAPER_VERSIONS_KEPT = 20;

/** A version of a paper, as its history lists it. */
export interface ExamPaperVersion {
  id: string;
  reason: ExamPaperVersionReason;
  published: boolean;
  /** When this copy was saved, in UTC. */
  savedAt: string;
  /** Who saved it; null for one saved before this was noted, or whose account is gone. */
  author: string | null;
}

/** The facts a paper prints, from the exam it is read with. */
export const examPaperFacts = (exam: ExamPaperState['exam']): ExamPaperFacts => ({
  title: exam.title,
  subject: exam.subject,
  className: exam.class?.name ?? null,
  date: exam.date,
  duration: exam.duration,
  totalMarks: exam.totalMarks,
  control: exam.control,
  planned: exam.planned,
  certificate: exam.certificate,
});

/** What the exam builder opens with. */
export interface ExamPaperState {
  exam: {
    id: string;
    title: string;
    date: string;
    duration: number;
    totalMarks: number;
    type: string;
    /** Made from Planning, which owns its title, subject, date and duration. */
    planned: boolean;
    /** The Contrôle Planning places it in, if any: a class test prints it and its teacher cannot change it. */
    control: ExamPaperControl | null;
    /** Planning's Contrôles its class sits in its subject, numbered for that class: what its teacher may choose when `control` is null. */
    controls: ExamPaperControl[];
    /** The certificate's exam Planning places it in, local or June: its paper prints the official title. */
    certificate?: 'local' | 'final' | null;
    subject: { id: string; name: string; nameAr: string | null } | null;
    class: { id: string; name: string } | null;
    teacher: { id: string; name: string } | null;
  };
  /** The exams one save writes: this one and the other sections' of the same Planning entry the reader may open. */
  targets: ExamPaperTarget[];
  draft: ExamPaper | null;
  published: ExamPaper | null;
  status: ExamPaperStatus;
  updatedAt: string | null;
  /** Every record one save writes, with its own last save: sections written apart hold different ones. */
  saves: { id: string; updatedAt: string | null }[];
  publishedAt: string | null;
  /** Whether papers may take the newer pieces of the format (EXAM_PAPER_NEW_EDITING): paused, the previous build still opens what is written. */
  newEditing: boolean;
  /** Whether this server checks spelling and grammar (LANGUAGETOOL_URL is set). */
  spellcheck: boolean;
  /** Whether this server reads a paper from a PDF, photos or a Word file's text with an AI model. */
  paperImport: boolean;
}

/** Whether the paper was written, published, and changed since. */
export function examPaperStatus(row: {
  hasDraft: boolean;
  hasPublished: boolean;
  updatedAt: Date | string | null;
  publishedAt: Date | string | null;
}): ExamPaperStatus {
  if (!row.hasPublished) return row.hasDraft ? 'draft' : 'none';
  if (!row.updatedAt || !row.publishedAt) return 'published';
  return new Date(row.updatedAt).getTime() > new Date(row.publishedAt).getTime() ? 'modified' : 'published';
}
