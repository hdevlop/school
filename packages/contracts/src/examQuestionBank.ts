import type { ExamPaper, ExamPaperLanguage, ExamPaperPart, ExamPaperQuestion, ExamPaperText, ExamQuestionType, FreeBlock } from './examPaper';

/**
 * The question bank: what a teacher saved from a paper, to put on another
 * paper, this year or the next: one question, a whole exercise (a part, its
 * questions, its free writing and the reading text they are about), a
 * selection of free writing, or a whole paper to start others from (a
 * template). Kept as the paper had it, its pictures with it. A teacher's own,
 * and the ones colleagues shared.
 */

/** A question alone, a part saved whole, free writing (words, pictures, tables, answer areas), or a paper's template. */
export const EXAM_BANK_KIND_VALUES = ['question', 'exercise', 'selection', 'template'] as const;
export type ExamBankKind = (typeof EXAM_BANK_KIND_VALUES)[number];

/** The list newest first, or the most put on papers first. */
export const EXAM_BANK_SORT_VALUES = ['recent', 'used'] as const;
export type ExamBankSort = (typeof EXAM_BANK_SORT_VALUES)[number];

/**
 * A part saved whole: its title, planned points and questions, and the reading
 * text it is about, if it is. `blocks`, its free writing, each in its place
 * among the part's own questions; none for a part saved before they were kept.
 */
export interface ExamBankExercise {
  part: ExamPaperPart;
  text: ExamPaperText | null;
  blocks?: FreeBlock[];
}

/** Free writing saved from one place of a paper, in order: it belongs to no part until it is put on a paper. */
export interface ExamBankSelection {
  blocks: FreeBlock[];
}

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
  kind: ExamBankKind;
  title: string;
  /** The question's type; the first question's of an exercise or a template; null without questions. */
  type: ExamQuestionType | null;
  /** 1 for a question; an exercise's or a template's questions; 0 for a selection of writing. */
  questionCount: number;
  /** An exercise or a template that brings its reading text. */
  withText: boolean;
  /** How many times it was put on a paper. */
  uses: number;
  language: ExamPaperLanguage;
  subject: ExamBankSubject | null;
  /** The class it was written for, by name (« CE1 »): it holds from one year to the next. */
  level: string;
  /** The questions' points and the ones its free writing carries, each once. */
  points: number;
  /** The words it prints first: the first question's, else the free writing's. */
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

/** What was saved, whole: what goes on a paper. The one its kind names is set. */
export interface ExamBankEntry extends ExamBankSummary {
  question: ExamPaperQuestion | null;
  exercise: ExamBankExercise | null;
  selection: ExamBankSelection | null;
  template: ExamPaper | null;
}

/** What the builder sends to save: a question, an exercise, a selection or a template, one of them. */
export interface ExamBankSave {
  question?: ExamPaperQuestion;
  exercise?: ExamBankExercise;
  selection?: ExamBankSelection;
  template?: ExamPaper;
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
  /** One kind alone. Without it, everything but the templates, which have their own list. */
  kind?: ExamBankKind;
  sort?: ExamBankSort;
}

/** A saved question's title, from its words: their first line, cut at a word. */
export function examBankTitle(prompt: string): string {
  const line = prompt.replace(/[{}]/gu, '').split('\n').map((part) => part.trim()).find(Boolean) ?? '';
  if (line.length <= EXAM_BANK_LIMITS.title) return line;
  const cut = line.slice(0, EXAM_BANK_LIMITS.title - 1);
  const space = cut.lastIndexOf(' ');
  return `${space > EXAM_BANK_LIMITS.title / 2 ? cut.slice(0, space) : cut}…`;
}
