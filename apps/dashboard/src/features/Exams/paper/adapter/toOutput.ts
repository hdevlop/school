import { withLooks, type ExamPaper, type ExamPaperQuestion } from '@sms/contracts';
import type { EditorDocument } from 'najm-editor';
import { toDocument } from './toDocument';

/** Who a print, a copy or a file is for: the pupils, or whoever corrects. */
export type OutputAudience = 'pupil' | 'key';

export type PaperOutput =
  | { status: 'done'; audience: OutputAudience; paper: ExamPaper; document: EditorDocument; showKey: boolean }
  | { status: 'refused'; reason: 'not-allowed' };

/**
 * What a question's pupil copy never draws: its correct choice, its true or
 * false, its expected answer, the figure only the key draws. What the pupil
 * copy draws from (the blanks in its words, the sentences it mixes, the pairs
 * it crosses) stays, and the paper's renderer keeps it from the pupils as it
 * does today.
 */
function forPupils(question: ExamPaperQuestion): ExamPaperQuestion {
  const { keyShapes: _keyShapes, ...figure } = question.figure;
  const { correctChoiceIds: _several, ...plain } = question;
  return withLooks({ ...plain, correctChoiceId: null, answer: null, expected: '', figure }, (question.looks ?? []).filter(({ at }) => at !== 'expected'));
}

/**
 * The paper as one audience gets it, before anything draws, copies, prints or
 * exports it. The key goes only to a caller allowed to see it; the pupils'
 * paper holds none of the answers their copy does not draw, so nothing made
 * of it can carry them. The editor's document holds no answer for either:
 * a question is there by its id alone.
 */
export function toOutput(paper: ExamPaper, audience: OutputAudience, { canSeeKey }: { canSeeKey: boolean }): PaperOutput {
  if (audience === 'key' && !canSeeKey) return { status: 'refused', reason: 'not-allowed' };
  const shown = audience === 'key' ? paper : { ...paper, parts: paper.parts.map((part) => ({ ...part, questions: part.questions.map(forPupils) })) };
  return { status: 'done', audience, paper: shown, document: toDocument(shown), showKey: audience === 'key' };
}
