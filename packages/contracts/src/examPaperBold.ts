/**
 * Bold runs of an exam paper's reading text (texte support · النص), kept
 * beside the text rather than inside it: the text stays plain for the word
 * count and the spelling check, a `*` a teacher types stays a `*`, and the
 * server can check every run against the text it belongs to.
 *
 * An Arabic vowelization exercise (الشكل) prints the words to vowelize in
 * bold. Its diacritics (U+064B–U+0652, U+0670) are combining marks on the
 * letter before them, so a run never starts or ends between a letter and its
 * marks: every edge is snapped to a whole character (a grapheme). Nothing
 * here normalizes the text; it is stored exactly as typed.
 */

/** One bold run: `start` included, `end` excluded, counted in UTF-16 code units as `String.slice` does. */
export interface ExamPaperBold {
  start: number;
  end: number;
}

/** Runs one text may hold: a vowelization exercise bolds a few dozen words. */
export const EXAM_PAPER_BOLD_LIMIT = 400;

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Every offset of the text a character starts or ends at, in order: 0 and the text's length included. */
export function graphemeBounds(text: string): number[] {
  const bounds: number[] = [];
  for (const { index } of graphemes.segment(text)) bounds.push(index);
  bounds.push(text.length);
  return bounds;
}

/** The last bound at or before `at`, or the first at or after it. */
function snap(bounds: readonly number[], at: number, direction: 'down' | 'up') {
  let low = 0;
  let high = bounds.length - 1;
  while (low < high) {
    const middle = (low + high + (direction === 'down' ? 1 : 0)) >> 1;
    if (direction === 'down' ? bounds[middle] <= at : bounds[middle] < at) {
      if (direction === 'down') low = middle; else low = middle + 1;
    } else if (direction === 'down') high = middle - 1; else high = middle;
  }
  return bounds[low];
}

/**
 * The runs as stored: inside the text, on whole characters (a start moves
 * back to its letter, an end past the letter's diacritics), in order, with
 * overlapping and touching runs merged and empty ones dropped.
 */
export function tidyBold(text: string, runs: readonly ExamPaperBold[] | undefined): ExamPaperBold[] {
  if (!runs?.length || !text) return [];
  const bounds = graphemeBounds(text);
  const clamp = (at: number) => Math.min(text.length, Math.max(0, Number.isFinite(at) ? Math.trunc(at) : 0));
  const snapped = runs
    .map((run) => ({ start: snap(bounds, clamp(run.start), 'down'), end: snap(bounds, clamp(run.end), 'up') }))
    .filter((run) => run.start < run.end)
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: ExamPaperBold[] = [];
  for (const run of snapped) {
    const last = merged[merged.length - 1];
    if (last && run.start <= last.end) last.end = Math.max(last.end, run.end);
    else merged.push({ ...run });
  }
  return merged;
}

/** The text cut into its plain and bold pieces, in order, for printing. */
export function boldPieces(text: string, runs: readonly ExamPaperBold[] | undefined): Array<{ text: string; bold: boolean }> {
  const tidy = tidyBold(text, runs);
  if (!tidy.length) return text ? [{ text, bold: false }] : [];
  const pieces: Array<{ text: string; bold: boolean }> = [];
  let at = 0;
  for (const run of tidy) {
    if (run.start > at) pieces.push({ text: text.slice(at, run.start), bold: false });
    pieces.push({ text: text.slice(run.start, run.end), bold: true });
    at = run.end;
  }
  if (at < text.length) pieces.push({ text: text.slice(at), bold: false });
  return pieces;
}
