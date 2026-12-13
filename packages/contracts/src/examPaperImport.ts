import type { ExamPaperLanguage, ExamPaperMark, ExamPaperMatch, ExamPaperReview, ExamQuestionType } from './examPaper';
import type { ExamPaperBold } from './examPaperBold';

/**
 * A paper read by an AI model from what the teacher gives it: a PDF, photos
 * of the pages, or the text of a Word file. The server sends it to the model
 * and answers what was read; the file is not kept, and the same file read again
 * within a few days is answered from the server's memory. The builder adds it to the
 * paper as one change the teacher can undo, to check before saving.
 */

/** What the model reads: a PDF, or pictures of the pages. */
export const EXAM_PAPER_IMPORT_MEDIA_VALUES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'] as const;
export type ExamPaperImportMedia = (typeof EXAM_PAPER_IMPORT_MEDIA_VALUES)[number];

export const EXAM_PAPER_IMPORT_LIMITS = {
  /** A Word file's text, or text pasted. */
  text: 30_000,
  /** One PDF, or the photos of one paper's pages. */
  files: 6,
  /** One file as sent, in base64 characters (about 4 for 3 bytes): a PDF of about 8 MB. */
  file: 11_000_000,
  /** Every file of one request together, in base64 characters. */
  total: 14_000_000,
  /** A photo as the browser sends it, once made smaller, as a data: URL. */
  photo: 1_500_000,
} as const;

export interface ExamPaperImportFile {
  mediaType: ExamPaperImportMedia;
  /** The file's bytes in base64, without a data: prefix. */
  data: string;
}

/** What the builder sends: text, or files; the paper's language helps the model read. */
export interface ExamPaperImportRequest {
  language: ExamPaperLanguage;
  text?: string;
  files?: ExamPaperImportFile[];
  /** Read the paper anew, not from an earlier reading of the same file: the teacher imports it again because that reading was wrong. */
  fresh?: boolean;
}

/**
 * A question as read, before the builder gives it ids. Its choices say which
 * is correct, as the paper marks it; a statement's answer, when printed, is
 * its pair's right side "true" or "false". Points are 0 when the paper
 * prints none: the builder shares the exam's points among those.
 */
export interface ImportedQuestion {
  type: ExamQuestionType;
  prompt: string;
  points: number;
  choices: { text: string; correct: boolean }[];
  expected: string;
  lines: number;
  sentences: string[];
  pairs: { left: string; right: string }[];
  table: { columns: string[]; rows: string[][] };
  example: boolean;
  mark: ExamPaperMark;
  match: ExamPaperMatch;
  /** Words of the prompt printed underlined: the labels of items set out like the first line. */
  underline: ExamPaperBold[];
  /** The order the paper printed its items in (ExamPaperQuestion.order), or [] to let the paper mix them. */
  order: number[];
  /** Why the teacher should check the question, or null when it was read as printed. */
  review: ExamPaperReview | null;
}

export interface ImportedPart {
  title: string;
  questions: ImportedQuestion[];
}

/** The paper as read: its reading text, if any, and its parts. */
export interface ExamPaperImport {
  text: { title: string; body: string } | null;
  parts: ImportedPart[];
}
