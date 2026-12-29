import type { ExamPaper } from '@sms/contracts';
import type { FreeSelection } from './paperFreeText';
import { BLOCK } from './paperPages';
import { partTexts, readingText } from './paperTexts';

/** Where the words that differ end in `after`: what is the same is read from the start first, so that words taken away never leave the caret inside the one before. */
function changedTo(before: string, after: string) {
  const shortest = Math.min(before.length, after.length);
  let start = 0;
  while (start < shortest && before[start] === after[start]) start++;
  let same = 0;
  while (same < shortest - start && before.at(-1 - same) === after.at(-1 - same)) same++;
  return after.length - same;
}

/**
 * The text an undo or a redo changed, and where in it, for the caret to follow
 * what was taken back: a question's words, a part's title or the reading text
 * by their field, or the writing's.
 * `field`, the one being typed in, first. An answer is left alone, for only
 * the key shows it. Null when no text says something else: the caret stays.
 */
export function changedText(before: ExamPaper, after: ExamPaper, field?: string): { field: string; at: number } | { writing: FreeSelection } | null {
  const texts = (paper: ExamPaper) => [
    ...partTexts(paper).flatMap((part) => part.questions.flatMap((question) => question.texts)).filter((text) => !text.answer),
    // Known on the sheet by their block. One left with no words may print nothing to go to.
    ...partTexts(paper).map(({ partId, title }) => ({ ...title, key: BLOCK.part(partId) })),
    ...readingText(paper).map((text) => ({ ...text, key: BLOCK.text })),
  ];
  const old = new Map(texts(before).map(({ key, text }) => [key, text]));
  const changed = texts(after).filter(({ key, text }) => old.has(key) && old.get(key) !== text && (text.trim() || !(key === BLOCK.text || key.startsWith(BLOCK.part('')))));
  const question = changed.find(({ key }) => key === field) ?? changed[0];
  if (question) return { field: question.key, at: changedTo(old.get(question.key)!, question.text) };
  const written = new Map((before.freeBlocks ?? []).map((block) => [block.id, block]));
  for (const block of after.freeBlocks ?? []) {
    const was = written.get(block.id);
    if (block === was || block.kind !== 'text' || was?.kind !== 'text') continue;
    const [from, to] = [was.paragraphs.join('\n'), block.paragraphs.join('\n')];
    if (from === to) continue;
    const at = changedTo(from, to);
    return { writing: { partId: block.partId, beforeQuestionId: block.beforeQuestionId, id: block.id, start: at, end: at } };
  }
  return null;
}
