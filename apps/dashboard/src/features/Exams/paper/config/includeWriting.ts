import { EXAM_PAPER_LIMITS, questionRuns, withQuestionRuns, type ExamPaper } from '@sms/contracts';
import { findQuestion, updateQuestion } from './examPaperModel';
import { withWritingBlock, writingAt, type FreeSelection } from './paperFreeText';
import { pictureUnder, withPictureLine } from './pictureLine';
import { CHECKBOX, convertSource, convertWriting, proposeQuestion } from './writingQuestion';
import { freeValue, replaceWriting } from './writingFormat';

/** Why writing cannot go into a question: none beside it, points or a page break of its own, a kind typed in the paper's own field, or no room left. */
export type IncludeRefusal = 'beside' | 'points' | 'type' | 'room';

/**
 * Writing beside a question made part of its words: under them where it stands
 * after the question, over them where it stands before. The question over it
 * comes first when it is between two. Its looks stay, and so does the
 * question's picture, between the same words.
 */
export function includeWriting(paper: ExamPaper, at: FreeSelection): { paper: ExamPaper; questionId: string } | { refused: IncludeRefusal } {
  const source = convertSource(paper, at);
  const part = paper.parts.find(({ id }) => id === at.partId);
  if (!source || !part) return { refused: 'beside' };
  const siblings = writingAt(paper, at.partId, at.beforeQuestionId);
  const index = siblings.findIndex(({ id }) => id === source.at.id);
  const found = part.questions.findIndex(({ id }) => id === at.beforeQuestionId);
  const place = found < 0 ? part.questions.length : found;
  const over = index === 0 && source.start === 0 ? part.questions[place - 1] : undefined;
  const under = index === siblings.length - 1 && source.end === source.value.length ? part.questions[place] : undefined;
  const question = over ?? under;
  if (!question) return { refused: 'beside' };
  // Their words say where the answers go: writing put among them would change that.
  if (question.type === 'fill_blank' || question.type === 'mark') return { refused: 'type' };
  if (source.points || source.pageBreak || source.laterBreak) return { refused: 'points' };
  const proposal = proposeQuestion(source, 'short_answer', { recognise: false });
  const taken = convertWriting(paper, source, { ...proposal, takesArea: false });
  if (!taken) return { refused: 'room' };

  const { id, prompt: words } = proposal.question;
  const runs = questionRuns(proposal.question, 'prompt');
  const before = question.prompt.trim() ? question.prompt : '';
  const prompt = (over ? [before, words] : [words, before]).filter(Boolean).join('\n');
  if (prompt.length > EXAM_PAPER_LIMITS.prompt) return { refused: 'room' };
  const shift = over && before ? before.length + 1 : 0;
  const lines = before.split('\n').length;
  const picture = pictureUnder(question) ?? (over && before && question.mediaPlace !== 'after' ? lines - 1 : null);
  const without: ExamPaper = {
    ...taken,
    parts: taken.parts.map((item) => ({ ...item, questions: item.questions.filter((each) => each.id !== id) })),
    // What stood before the writing stands before the question it is in now.
    freeBlocks: taken.freeBlocks?.map((block) => (block.beforeQuestionId === id ? { ...block, beforeQuestionId: over ? at.beforeQuestionId : question.id } : block)),
  };
  const joined = updateQuestion(without, question.id, (current) => ({ ...current, prompt }));
  const styled = updateQuestion(joined, question.id, (current) => {
    const looked = withQuestionRuns(current, 'prompt', [...questionRuns(current, 'prompt'), ...runs.map((run) => ({ ...run, start: run.start + shift, end: run.end + shift }))].sort((a, b) => a.start - b.start));
    if (!current.image || current.type === 'label' || current.mediaPlace === 'after') return looked;
    return withPictureLine(looked, picture === null ? null : picture + (over ? 0 : words.split('\n').length));
  });
  return findQuestion(styled, question.id) ? { paper: styled, questionId: question.id } : { refused: 'room' };
}

const BOX = '☐ ';

/**
 * A box to tick before each paragraph the selection touches, as a multiple
 * choice is written before it is a question; taken away when they all have
 * one. Null where there is no writing, or no room.
 */
export function withBoxes(paper: ExamPaper, at: FreeSelection): { paper: ExamPaper; at: FreeSelection } | null {
  const block = writingAt(paper, at.partId, at.beforeQuestionId).find(({ id }) => id === at.id);
  if (block?.kind !== 'text') return null;
  const value = freeValue(block);
  const [from, to] = [Math.min(at.start, at.end), Math.max(at.start, at.end)];
  let offset = 0;
  const touched = value.split('\n').flatMap((text) => {
    const start = offset;
    offset += text.length + 1;
    // A selection that ends where a paragraph begins has nothing of it.
    return start <= to && start + text.length >= from && (from === to || start < to) ? [{ start, text }] : [];
  }).filter(({ text }, _, all) => all.length === 1 || text.trim());
  if (!touched.length) return null;
  const boxed = (text: string) => CHECKBOX.test(text.trimStart().charAt(0));
  const off = touched.every(({ text }) => boxed(text));
  let next = block;
  let [start, end] = [from, to];
  for (const { start: place, text } of touched.toReversed()) {
    if (!off && boxed(text)) continue;
    const taken = off ? /^\s*\S\s?/u.exec(text)![0].length : 0;
    next = replaceWriting(next, { start: place, end: place + taken }, off ? '' : BOX);
    const by = off ? -taken : BOX.length;
    if (place <= start) start = Math.max(place, start + by);
    if (place <= end) end = Math.max(place, end + by);
  }
  const written = withWritingBlock(paper, next);
  return written && { paper: written, at: { ...at, start, end } };
}
