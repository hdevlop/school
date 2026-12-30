import type { ExamPaperQuestion } from '@sms/contracts';
import { isMathLine } from './paperMath';

/**
 * A question's picture between two paragraphs of its words (`pictureLine`):
 * which one it prints under, and how it follows them while they are typed.
 * Under the last one it is where a picture is by itself, and nothing is said.
 */

type Placed = Pick<ExamPaperQuestion, 'type' | 'prompt' | 'image' | 'mediaPlace' | 'pictureLine'>;

/** The paragraph the picture prints under, before others; null where it prints under all the words, or after the answer. */
export function pictureUnder({ type, prompt, image, mediaPlace, pictureLine }: Placed): number | null {
  // A « label » question's picture is its answer's, with its points.
  if (pictureLine === undefined || !image || type === 'label' || mediaPlace === 'after') return null;
  return pictureLine < prompt.split('\n').length - 1 ? pictureLine : null;
}

/** The room over a picture and under it, in millimetres, as the paper leaves it (PAPER_CSS: `.q-pic`). An equation's own is one with it: over the picture the picture's is larger, under it the equation's, which it brings. */
const ROOM = { over: 2, under: 1 };
/**
 * That paragraph where the words are the document's own text: its place in
 * them, and the room left with the picture under it, in millimetres.
 */
export function picturedParagraph(prompt: string, line: number) {
  const lines = prompt.split('\n');
  const under = isMathLine(lines[line + 1] ?? '') ? 0 : ROOM.under;
  return { offset: lines.slice(0, line).reduce((sum, each) => sum + each.length + 1, 0), room: ROOM.over + under, under };
}

/** The question with its picture under this paragraph of its words; under them all with null, or under the last. */
export function withPictureLine<T extends Placed>(question: T, line: number | null): T {
  const { pictureLine: _was, ...rest } = question;
  if (line === null || line < 0 || line >= question.prompt.split('\n').length - 1) return rest as T;
  const { mediaPlace: _place, ...placed } = rest;
  return { ...placed, pictureLine: line } as unknown as T;
}

/** The paragraph a picture put at the caret stands under, as in Word: the one the caret is in, or the one before it from its very start. */
export function lineAtCaret(words: string, caret: number): number {
  const before = words.slice(0, caret).split('\n');
  const line = before.length - 1;
  return line > 0 && !before[line] && words.split('\n')[line] ? line - 1 : line;
}

/**
 * Where a picture under paragraph `line` of `before` stands in `after`, the
 * same words changed in one place. What stands after it stays after it, so a
 * paragraph begun at the end of the one over it is over it too; begun after
 * it (`caret`, where the change was made), it is under it.
 */
export function movedPictureLine(before: string, after: string, line: number, caret?: number): number {
  const [old, next] = [before.split('\n'), after.split('\n')];
  const shared = Math.min(old.length, next.length);
  let head = 0;
  while (head < shared && old[head] === next[head]) head += 1;
  let tail = 0;
  while (tail < shared - head && old[old.length - 1 - tail] === next[next.length - 1 - tail]) tail += 1;
  const under = old.slice(0, line + 1).join('\n').length + 1;
  if (head > line && caret !== undefined && caret >= under) return line;
  if (old.length - 1 - line <= tail) return Math.max(0, next.length - (old.length - line));
  if (head > line) return line;
  // The paragraphs on both sides of it are one now, or gone.
  return Math.max(0, next.length - tail - 1);
}

/** The question once changed, its picture still between the same words, unless the change placed it itself; with no picture, no place for one. */
export function withPictureKept<T extends Placed>(before: Placed, after: T, caret?: number): T {
  if (after.pictureLine === undefined) return after;
  if (!after.image) { const { pictureLine: _gone, ...rest } = after; return rest as T; }
  if (after.prompt === before.prompt || after.pictureLine !== before.pictureLine) return after;
  return withPictureLine(after, movedPictureLine(before.prompt, after.prompt, after.pictureLine, caret));
}

/** The picture one paragraph up or down in the words; null where they end. Down from the last but one, it is under them all. */
export function pictureMoved(question: ExamPaperQuestion, delta: -1 | 1): ExamPaperQuestion | null {
  const last = question.prompt.split('\n').length - 1;
  const at = pictureUnder(question) ?? last;
  if (!question.image || question.type === 'label' || question.mediaPlace === 'after' || at + delta < 0 || at + delta > last) return null;
  return withPictureLine(question, at + delta);
}
