import type { ExamPaper, ExamPaperQuestion } from './examPaper';

/**
 * The optional pieces the paper gained with continuous editing (December
 * 2026), still in version 1. A page or a server from before them cannot open,
 * keep or save a paper that has one: `reads` is how it is told apart.
 *
 * `pointsWritten`: marks said by a paragraph's own words. `pictureLine`: a
 * picture between two paragraphs of a question. `correctChoiceIds`: several
 * right answers. `ungraded`: worth nothing on purpose. `planned`: an
 * exercise's own marks over its questions. `marked`: a question its teacher
 * wants to look at again.
 */
export const EXAM_PAPER_PIECE_VALUES = ['pointsWritten', 'pictureLine', 'correctChoiceIds', 'ungraded', 'planned', 'marked', 'scoreGroup'] as const;
export type ExamPaperPiece = (typeof EXAM_PAPER_PIECE_VALUES)[number];

/**
 * What this build reads of a paper, sent with each save. A piece added to the
 * format later takes the next number, here and in `examPaperNeeds`, so that a
 * page opened before it never writes over a paper that has one.
 */
export const EXAM_PAPER_READS = 3;

type Written = Pick<ExamPaper, 'parts' | 'freeBlocks'>;

const HOLDS: Record<Exclude<ExamPaperPiece, 'pointsWritten' | 'scoreGroup'>, (question: ExamPaperQuestion) => boolean> = {
  pictureLine: (question) => question.pictureLine !== undefined,
  correctChoiceIds: (question) => question.correctChoiceIds !== undefined,
  ungraded: (question) => question.ungraded !== undefined,
  planned: (question) => question.planned !== undefined,
  marked: (question) => question.review === 'marked',
};

/** Which of those pieces a paper has. */
export function examPaperPieces({ parts, freeBlocks }: Written): ReadonlySet<ExamPaperPiece> {
  const found = new Set<ExamPaperPiece>();
  if (freeBlocks?.some((block) => block.kind === 'text' && block.layout?.some((paragraph) => paragraph.pointsWritten))) found.add('pointsWritten');
  if (parts.some((part) => part.scoreGroup !== undefined)) found.add('scoreGroup');
  for (const question of parts.flatMap((part) => part.questions)) {
    for (const [piece, holds] of Object.entries(HOLDS)) if (holds(question)) found.add(piece as ExamPaperPiece);
  }
  return found;
}

/** What a page must read to be trusted with this paper: 1, what every build does, or more. */
export const examPaperNeeds = (paper: Written | null | undefined) => {
  if (!paper) return 1;
  const pieces = examPaperPieces(paper);
  return pieces.has('scoreGroup') ? 3 : pieces.size ? 2 : 1;
};

/** Whether a page that says it `reads` so much may write over these copies; one from before the question says nothing. */
export const readsPapers = (reads: number | undefined, copies: readonly (Written | null | undefined)[]) => copies.every((copy) => examPaperNeeds(copy) <= (reads ?? 1));
