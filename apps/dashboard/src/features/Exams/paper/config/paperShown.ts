import { withExamFacts, type ExamPaper, type ExamPaperFacts } from '@sms/contracts';
import { PAPER_LABELS, assessmentKind } from './paperLabels';

export type PaperSurroundings = {
  /** What the exam says of itself (name, subject, level, session, duration, total): set on the exam only. */
  facts: ExamPaperFacts;
  school: { name: string; nameAr?: string | null };
  /** An assessment's type, which heads a paper with no line typed; null for an exam. */
  assessmentType: string | null;
};

/**
 * A paper as it shows, prints and exports, from what is written: the exam as it
 * is now, whatever a template or an old draft holds, and the school's name as
 * the settings have it, in the paper's language.
 */
export const paperShown = (written: ExamPaper, surroundings: PaperSurroundings): ExamPaper => paperAsKept(withExamFacts(written, surroundings.facts), surroundings);

/**
 * An earlier copy as it stood: the name, the level, the marks it is out of as
 * they were when it was saved. Only what no copy keeps, the school's name and
 * an assessment's type, is as it is now.
 */
export function paperAsKept(described: ExamPaper, { school, assessmentType }: Omit<PaperSurroundings, 'facts'>): ExamPaper {
  const name = (described.language === 'ar' ? school.nameAr : null) || school.name;
  // An assessment's paper with no line typed heads with its type (« Arrêt bilan »), never « Contrôle continu ».
  const session = described.header.session.trim() || (assessmentType !== null ? assessmentKind(assessmentType, described.language) : '');
  return { ...described, header: { ...described.header, session, ...(name ? { school: name } : {}) } };
}

/** The name proposed for a paper that has none: its kind, then its subject. */
export const suggestedPaperTitle = (paper: ExamPaper, subject: string | null | undefined) =>
  `${PAPER_LABELS[paper.language].kinds[paper.header.kind]} – ${paper.header.subject || subject || ''}`.replace(/ – $/u, '');
