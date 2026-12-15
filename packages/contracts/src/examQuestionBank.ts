import type { ExamPaperLanguage, ExamPaperQuestion, ExamQuestionType } from './examPaper';

/**
 * The question bank: exercises a teacher saved from a paper, to put on
 * another paper, this year or the next. One question each, as the paper had
 * it, its pictures with it. A teacher's own, and the ones colleagues shared.
 */

/** Limits of the bank's own fields; the question keeps the paper's. */
export const EXAM_BANK_LIMITS = {
  title: 120,
  level: 60,
  search: 100,
  /** The most a list returns: a search narrows it. */
  list: 200,
  excerpt: 200,
} as const;

/** The subject a saved question belongs to. */
export interface ExamBankSubject {
  id: string;
  name: string;
  nameAr: string | null;
}

/** A saved question as the bank's list shows it: what finds and recognises it, without its pictures. */
export interface ExamBankSummary {
  id: string;
  title: string;
  type: ExamQuestionType;
  language: ExamPaperLanguage;
  subject: ExamBankSubject | null;
  /** The class it was written for, by name (« CE1 »): it holds from one year to the next. */
  level: string;
  points: number;
  /** The words it prints first. */
  excerpt: string;
  /** A picture or a drawn shape goes with it. */
  hasPicture: boolean;
  /** Colleagues see it too. */
  shared: boolean;
  /** Saved by the one reading the list. */
  mine: boolean;
  /** Theirs to rename, share or remove: the author's, or a shared one for the school's management. */
  canChange: boolean;
  /** Who saved it, when a colleague did; null for one's own, or once their account is gone. */
  author: string | null;
  updatedAt: string;
}

/** A saved question, whole: what goes on a paper. */
export interface ExamBankEntry extends ExamBankSummary {
  question: ExamPaperQuestion;
}

/** What the builder sends to save a question. */
export interface ExamBankSave {
  question: ExamPaperQuestion;
  title: string;
  subjectId: string | null;
  level: string;
  language: ExamPaperLanguage;
  shared: boolean;
}

/** A saved question renamed or shared otherwise. */
export interface ExamBankChange {
  title?: string;
  shared?: boolean;
}

/** What the bank's list is narrowed to; nothing given, every question one may use. */
export interface ExamBankFilters {
  subjectId?: string;
  level?: string;
  language?: ExamPaperLanguage;
  type?: ExamQuestionType;
  /** Words of its title or of the question. */
  q?: string;
  /** Only the reader's own. */
  mine?: boolean;
}

/** A saved question's title, from its words: their first line, cut at a word. */
export function examBankTitle(prompt: string): string {
  const line = prompt.replace(/[{}]/gu, '').split('\n').map((part) => part.trim()).find(Boolean) ?? '';
  if (line.length <= EXAM_BANK_LIMITS.title) return line;
  const cut = line.slice(0, EXAM_BANK_LIMITS.title - 1);
  const space = cut.lastIndexOf(' ');
  return `${space > EXAM_BANK_LIMITS.title / 2 ? cut.slice(0, space) : cut}…`;
}
