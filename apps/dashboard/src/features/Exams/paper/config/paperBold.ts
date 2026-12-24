import { EXAM_PAPER_TEXT_STYLES, tidyBold, type ExamPaperBold, type ExamPaperText, type ExamPaperTextStyle } from '@sms/contracts';

/**
 * The reading text's bold runs, as the builder edits them; its underlined
 * runs, and a question's, follow the same rules. A run covers whole
 * words: a bold edge inside an Arabic word would print it in two faces and
 * break its letters' joining. Every change to the text moves the runs with
 * the words they cover.
 */

const words = new Intl.Segmenter(undefined, { granularity: 'word' });

/** The words of the text (letters or digits, never spaces or punctuation), in order. */
function wordSpans(text: string): ExamPaperBold[] {
  const spans: ExamPaperBold[] = [];
  for (const { index, segment, isWordLike } of words.segment(text)) {
    if (isWordLike) spans.push({ start: index, end: index + segment.length });
  }
  return spans;
}

/**
 * Runs widened to whole words: an edge inside a word moves to that word's
 * edge, and spaces at a run's edges are left out (a run of spaces alone goes).
 */
export function boldWords(text: string, runs: readonly ExamPaperBold[] | undefined): ExamPaperBold[] {
  const tidy = tidyBold(text, runs);
  if (!tidy.length) return tidy;
  const spans = wordSpans(text);
  return tidyBold(text, tidy.map((run) => {
    let start = spans.find((word) => word.start < run.start && run.start < word.end)?.start ?? run.start;
    let end = spans.find((word) => word.start < run.end && run.end < word.end)?.end ?? run.end;
    while (start < end && /\s/u.test(text[start])) start += 1;
    while (end > start && /\s/u.test(text[end - 1])) end -= 1;
    return { start, end };
  }));
}

/**
 * The runs once the text changed from `before` to `after` (typing, pasting,
 * a spelling correction): the edit is what lies between the two texts' common
 * start and common end. A run before it stays, one after it moves by the
 * change in length, and one the edit falls inside grows or shrinks with it.
 * Text typed right after a run is not bold and text typed right before one is
 * not either, unless it joins the run's word.
 */
export function rebaseBold(before: string, after: string, runs: readonly ExamPaperBold[] | undefined): ExamPaperBold[] {
  if (!runs?.length) return [];
  if (before === after) return tidyBold(after, runs);
  let prefix = 0;
  const shortest = Math.min(before.length, after.length);
  while (prefix < shortest && before[prefix] === after[prefix]) prefix += 1;
  let suffix = 0;
  while (suffix < shortest - prefix && before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) suffix += 1;
  const oldEnd = before.length - suffix;
  const newEnd = after.length - suffix;
  const shift = after.length - before.length;

  const moved = runs.map(({ start, end }) => ({
    // A start at the edit moves past what was inserted there; an end at it stays.
    start: start >= oldEnd ? start + shift : start <= prefix ? start : newEnd,
    end: end <= prefix ? end : end >= oldEnd ? end + shift : prefix,
  }));
  return boldWords(after, moved.filter((run) => run.start < run.end));
}

/** The text with a change applied: a new `body` moves its bold, italic and underlined runs, unless the change sets them too. */
export function patchText(text: ExamPaperText, patch: Partial<ExamPaperText>): ExamPaperText {
  let next: ExamPaperText = { ...text, ...patch };
  for (const style of EXAM_PAPER_TEXT_STYLES) {
    const runs = style in patch
      ? boldWords(next.body, patch[style])
      : patch.body !== undefined && patch.body !== text.body ? rebaseBold(text.body, patch.body, text[style]) : text[style];
    if (runs?.length) next = { ...next, [style]: runs };
    else {
      const { [style]: _none, ...plain } = next;
      next = plain;
    }
  }
  return next;
}

/** Which styles every word from `start` to `end` of `body` has: the reading text as typed on the paper, maybe not kept yet. */
export function textStylesAt(text: ExamPaperText, body: string, start: number, end: number): Record<ExamPaperTextStyle, boolean> {
  const typed = patchText(text, { body });
  return { bold: isBoldAt(body, typed.bold, start, end), italic: isBoldAt(body, typed.italic, start, end), underline: isBoldAt(body, typed.underline, start, end) };
}

/** The reading text with `body` typed, and `style` toggled on its words from `start` to `end` (toggleBold's way). */
export function withTextStyleToggled(text: ExamPaperText, body: string, style: ExamPaperTextStyle, start: number, end: number): ExamPaperText {
  const typed = patchText(text, { body });
  const result = toggleBold(body, typed[style], start, end);
  return result ? patchText(typed, { [style]: result.runs }) : typed;
}

/** The word an offset is in, or beside. */
export const wordAt = (text: string, at: number): ExamPaperBold | null => wordSpans(text).find((word) => word.start <= at && at <= word.end) ?? null;

/** The selection with its edge spaces left out, or the word the caret is in when nothing is selected. */
function boldTarget(text: string, start: number, end: number): ExamPaperBold | null {
  if (start === end) return wordSpans(text).find((word) => word.start <= start && start <= word.end) ?? null;
  let from = Math.min(start, end);
  let to = Math.max(start, end);
  while (from < to && /\s/u.test(text[from])) from += 1;
  while (to > from && /\s/u.test(text[to - 1])) to -= 1;
  return from < to ? { start: from, end: to } : null;
}

/** Whether every word of the selection is already bold. */
export function isBoldAt(text: string, runs: readonly ExamPaperBold[] | undefined, start: number, end: number): boolean {
  const target = boldTarget(text, start, end);
  if (!target || !runs?.length) return false;
  const [widened] = boldWords(text, [target]);
  return Boolean(widened) && runs.some((run) => run.start <= widened.start && widened.end <= run.end);
}

/**
 * Bold on or off for the selection, widened to whole words: off when it is
 * all bold already, on otherwise. Returns the runs and the words it covered,
 * or null when the selection holds no word.
 */
export function toggleBold(text: string, runs: readonly ExamPaperBold[] | undefined, start: number, end: number):
  { runs: ExamPaperBold[]; range: ExamPaperBold } | null {
  const target = boldTarget(text, start, end);
  const [range] = target ? boldWords(text, [target]) : [];
  if (!range) return null;
  const current = tidyBold(text, runs);
  if (isBoldAt(text, current, start, end)) {
    const left = current.flatMap((run) => [
      { start: run.start, end: Math.min(run.end, range.start) },
      { start: Math.max(run.start, range.end), end: run.end },
    ]).filter((run) => run.start < run.end);
    return { runs: boldWords(text, left), range };
  }
  return { runs: boldWords(text, [...current, range]), range };
}
