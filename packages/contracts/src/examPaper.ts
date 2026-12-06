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
  // Mathematics: operations to set out and solve, a figure to draw or complete, a bar chart to read.
  'operations', 'figure', 'chart',
] as const;
export type ExamQuestionType = (typeof EXAM_QUESTION_TYPE_VALUES)[number];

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

export const EXAM_PAPER_LIMITS = {
  title: 200,
  headerField: 160,
  textTitle: 200,
  textBody: 8000,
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
  /** A figure's squares (5 mm each) across and down, and its shapes as typed. */
  figureColumns: 36,
  figureRows: 40,
  shapes: 2000,
  id: 24,
} as const;

/** A matching row (left matches right; the paper shuffles the right column) or a transform row (given → answer). */
export interface ExamPaperPair {
  id: string;
  left: string;
  right: string;
}

/** A table to fill in: the cells left empty are the pupil's to write. */
export interface ExamPaperTable {
  columns: string[];
  rows: string[][];
}

/**
 * Where a pupil draws: squared paper (5 mm squares) or a blank box, with an
 * optional vertical axis of symmetry and the shapes the paper gives, one per
 * line as labelled points on the squares: "A 3,1 B 9,1 C 9,5 D 3,5 A" (the
 * first label repeated closes the shape; an angle "A 2,1 O 6,7 B 12,7" stays
 * open).
 */
export interface ExamPaperFigure {
  grid: boolean;
  columns: number;
  rows: number;
  /** The column the vertical axis stands on, or null for none. */
  axis: number | null;
  shapes: string;
}

export interface ExamPaperChoice {
  id: string;
  text: string;
}

/**
 * One question. Every type's fields are kept whatever the type, so changing
 * the type of a question loses none of what was typed.
 */
export interface ExamPaperQuestion {
  id: string;
  type: ExamQuestionType;
  /** The question, the instruction, or a true/false statement. */
  prompt: string;
  /** In steps of 0.5. */
  points: number;
  /** A multiple-choice question's answers. */
  choices: ExamPaperChoice[];
  correctChoiceId: string | null;
  /**
   * A true/false statement's answer; null until chosen. A question with
   * several statements keeps them in `pairs` instead: the statement → "true"
   * or "false".
   */
  answer: boolean | null;
  /** The answer key: an expected answer, the missing words, or correction criteria. */
  expected: string;
  /** The answer lines printed under a short answer or a writing task. */
  lines: number;
  /** A reorder question's sentences, in the correct order; the paper shuffles them. */
  sentences: string[];
  /**
   * Matching pairs, transform rows, operations (the operation → its result),
   * a chart's bars (the label → its value) or true/false statements.
   */
  pairs: ExamPaperPair[];
  table: ExamPaperTable;
  /** A transform question's first row is the worked example, printed filled in. */
  example: boolean;
  figure: ExamPaperFigure;
}

export interface ExamPaperPart {
  id: string;
  title: string;
  /** The points this part should carry; the builder warns when its questions differ. */
  planned: number;
  questions: ExamPaperQuestion[];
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
}

export interface ExamPaper {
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

/** What the exam builder opens with. */
export interface ExamPaperState {
  exam: {
    id: string;
    title: string;
    date: string;
    duration: number;
    totalMarks: number;
    type: string;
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
  publishedAt: string | null;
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
