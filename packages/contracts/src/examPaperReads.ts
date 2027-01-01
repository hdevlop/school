import type { ExamPaper, ExamPaperQuestion, WritingLayout } from './examPaper';

/**
 * The optional pieces the paper gained with continuous editing (December
 * 2026), still in version 1. A page or a server from before them cannot open,
 * keep or save a paper that has one: `reads` is how it is told apart.
 *
 * `pointsWritten`: marks said by a paragraph's own words. `pictureLine`: a
 * picture between two paragraphs of a question. `correctChoiceIds`: several
 * right answers. `ungraded`: worth nothing on purpose. `planned`: an
 * exercise's own marks over its questions. `marked`: a question its teacher
 * wants to look at again. `paragraphBox`: a colour behind a paragraph, or a
 * line over or under it. `plainLook`: a paper numbered as typed, « 1) ».
 * `linesBeside`: the room to answer in begins on the question's own line.
 * `titleBox`: a colour behind an exercise's title, or a line over or under it.
 * `quarterPoints`: a mark that is no half point, « 0,25 ».
 * `wordHeader`: the header of a Word file, kept aside under the school's.
 */
export const EXAM_PAPER_PIECE_VALUES = ['pointsWritten', 'pictureLine', 'correctChoiceIds', 'ungraded', 'planned', 'marked', 'scoreGroup', 'paragraphBox', 'plainLook', 'linesBeside', 'titleBox', 'quarterPoints', 'wordHeader'] as const;
export type ExamPaperPiece = (typeof EXAM_PAPER_PIECE_VALUES)[number];

/**
 * What this build reads of a paper, sent with each save. A piece added to the
 * format later takes the next number, here and in `examPaperNeeds`, so that a
 * page opened before it never writes over a paper that has one.
 */
export const EXAM_PAPER_READS = 7;

type Written = Pick<ExamPaper, 'parts' | 'freeBlocks' | 'wordHeader'> & Partial<Pick<ExamPaper, 'header'>>;

const HOLDS: Record<Exclude<ExamPaperPiece, 'pointsWritten' | 'scoreGroup' | 'paragraphBox' | 'plainLook' | 'titleBox' | 'quarterPoints' | 'wordHeader'>, (question: ExamPaperQuestion) => boolean> = {
  pictureLine: (question) => question.pictureLine !== undefined,
  correctChoiceIds: (question) => question.correctChoiceIds !== undefined,
  ungraded: (question) => question.ungraded !== undefined,
  planned: (question) => question.planned !== undefined,
  marked: (question) => question.review === 'marked',
  linesBeside: (question) => question.linesBeside !== undefined,
};

const boxed = (layout: readonly WritingLayout[] | undefined) => Boolean(layout?.some((paragraph) => paragraph.shading !== undefined || paragraph.lines !== undefined));

const quarter = (points: number | undefined) => points !== undefined && !Number.isInteger(points * 2);
const hasQuarters = ({ header, parts, freeBlocks }: Written) => quarter(header?.totalPoints) || quarter(header?.finalScale)
  || parts.some((part) => quarter(part.planned) || part.questions.some((question) => quarter(question.points) || quarter(question.planned)))
  || Boolean(freeBlocks?.some((block) => block.kind === 'text' && block.layout?.some((paragraph) => quarter(paragraph.points))));

/** Which of those pieces a paper has. */
export function examPaperPieces(paper: Written): ReadonlySet<ExamPaperPiece> {
  const { header, parts, freeBlocks } = paper;
  const found = new Set<ExamPaperPiece>();
  if (hasQuarters(paper)) found.add('quarterPoints');
  if (paper.wordHeader !== undefined) found.add('wordHeader');
  if (freeBlocks?.some((block) => block.kind === 'text' && block.layout?.some((paragraph) => paragraph.pointsWritten))) found.add('pointsWritten');
  if (freeBlocks?.some((block) => (block.kind === 'text' ? boxed(block.layout) : block.kind === 'table' && block.formats?.some((format) => boxed(format.layout))))) found.add('paragraphBox');
  if (header?.numberStyle === 'plain') found.add('plainLook');
  if (parts.some((part) => part.scoreGroup !== undefined)) found.add('scoreGroup');
  if (parts.some((part) => part.titleBox !== undefined)) found.add('titleBox');
  for (const question of parts.flatMap((part) => part.questions)) {
    for (const [piece, holds] of Object.entries(HOLDS)) if (holds(question)) found.add(piece as ExamPaperPiece);
  }
  return found;
}

/** What a page must read to be trusted with this paper: 1, what every build does, or more. */
export const examPaperNeeds = (paper: Written | null | undefined) => {
  if (!paper) return 1;
  const pieces = examPaperPieces(paper);
  return pieces.has('wordHeader') ? 7 : pieces.has('quarterPoints') ? 6 : pieces.has('plainLook') || pieces.has('linesBeside') || pieces.has('titleBox') ? 5 : pieces.has('paragraphBox') ? 4 : pieces.has('scoreGroup') ? 3 : pieces.size ? 2 : 1;
};

/** Whether a page that says it `reads` so much may write over these copies; one from before the question says nothing. */
export const readsPapers = (reads: number | undefined, copies: readonly (Written | null | undefined)[]) => copies.every((copy) => examPaperNeeds(copy) <= (reads ?? 1));
