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

/** The styles a text's words take, each kept as its own runs beside the text. */
export const EXAM_PAPER_TEXT_STYLES = ['bold', 'italic', 'underline'] as const;
export type ExamPaperTextStyle = (typeof EXAM_PAPER_TEXT_STYLES)[number];
/** A text's styled runs, by style; a style with none is absent. */
export type ExamPaperStyles = Partial<Record<ExamPaperTextStyle, readonly ExamPaperBold[]>>;
/** A piece of text and the styles over all of it. */
export type StyledPiece = { text: string } & Record<ExamPaperTextStyle, boolean>;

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

/**
 * The part of the whole text's runs that falls on one piece of it: `text`
 * stands at offset `from` of the whole. The piece cut where a run starts or
 * ends, each part saying whether a run covers it: one part when none does.
 */
export function runPieces(text: string, from: number, runs: readonly ExamPaperBold[] | undefined): Array<{ text: string; on: boolean }> {
  const to = from + text.length;
  const inside = (runs ?? [])
    .map((run) => ({ start: Math.max(run.start, from) - from, end: Math.min(run.end, to) - from }))
    .filter((run) => run.start < run.end)
    .sort((a, b) => a.start - b.start);
  if (!inside.length) return text ? [{ text, on: false }] : [];
  const pieces: Array<{ text: string; on: boolean }> = [];
  let at = 0;
  for (const run of inside) {
    const start = Math.max(run.start, at);
    if (start > at) pieces.push({ text: text.slice(at, start), on: false });
    if (run.end > start) pieces.push({ text: text.slice(start, run.end), on: true });
    at = Math.max(at, run.end);
  }
  if (at < text.length) pieces.push({ text: text.slice(at), on: false });
  return pieces;
}

/** The text cut where it turns bold, italic or underlined, each piece saying which it is, for printing. */
export function styledPieces(text: string, styles: ExamPaperStyles): StyledPiece[] {
  const runs = Object.fromEntries(EXAM_PAPER_TEXT_STYLES.map((style) => [style, tidyBold(text, styles[style])])) as Record<ExamPaperTextStyle, ExamPaperBold[]>;
  const cuts = [...new Set([0, text.length, ...EXAM_PAPER_TEXT_STYLES.flatMap((style) => runs[style].flatMap((run) => [run.start, run.end]))])].sort((a, b) => a - b);
  const covers = (style: ExamPaperTextStyle, at: number) => runs[style].some((run) => run.start <= at && at < run.end);
  const same = (a: StyledPiece, b: StyledPiece) => EXAM_PAPER_TEXT_STYLES.every((style) => a[style] === b[style]);
  const pieces: StyledPiece[] = [];
  for (let index = 0; index < cuts.length - 1; index++) {
    const start = cuts[index];
    const piece = { text: text.slice(start, cuts[index + 1]), bold: covers('bold', start), italic: covers('italic', start), underline: covers('underline', start) };
    const last = pieces[pieces.length - 1];
    if (last && same(last, piece)) last.text += piece.text;
    else if (piece.text) pieces.push(piece);
  }
  return pieces;
}

/**
 * styledPieces for one piece of a longer text: `text` stands at offset `from`
 * of it, and the runs count from the longer text's start.
 */
export function styledPiecesAt(text: string, from: number, styles: ExamPaperStyles): StyledPiece[] {
  const shifted = Object.fromEntries(EXAM_PAPER_TEXT_STYLES.map((style) => [style, (styles[style] ?? [])
    .map((run) => ({ start: Math.max(run.start - from, 0), end: Math.min(run.end - from, text.length) }))
    .filter((run) => run.start < run.end)])) as ExamPaperStyles;
  return styledPieces(text, shifted);
}

/** Whether a text has any styled word. */
export const hasStyles = (styles: ExamPaperStyles) => EXAM_PAPER_TEXT_STYLES.some((style) => Boolean(styles[style]?.length));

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
