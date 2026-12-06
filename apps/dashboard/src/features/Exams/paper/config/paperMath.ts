/**
 * What a mathematics paper prints beyond words: fractions and squared or
 * cubed units in the text, figures drawn on squared paper, and bar charts.
 * Pure functions, shared by the preview, the editor's checks and the tests.
 */

// ---------------------------------------------------------------------------
// Fractions and units in the text
// ---------------------------------------------------------------------------

export type MathPiece = string | { fraction: [string, string] } | { unit: string; power: string };

/**
 * "3/4" is a fraction, printed stacked; "1/ 345 –" (a number then a slash),
 * "2021/06/12" and "km/h" are not. "m2", "dam3" are printed m², dam³.
 */
const MATH = /(?<![\d/.,])(\d+)\/(\d+)(?![\d/.,])|(?<![A-Za-z])((?:k|h|da|d|c|m)?m)([23])(?![A-Za-z\d])/gu;

export function mathPieces(text: string): MathPiece[] {
  const pieces: MathPiece[] = [];
  let last = 0;
  for (const match of text.matchAll(MATH)) {
    if (match.index > last) pieces.push(text.slice(last, match.index));
    pieces.push(match[1] !== undefined ? { fraction: [match[1], match[2]] } : { unit: match[3], power: match[4] });
    last = match.index + match[0].length;
  }
  if (last < text.length) pieces.push(text.slice(last));
  return pieces;
}

const ARABIC = /[؀-ۿ]/u;
const LATIN_WORD = /[A-Za-zÀ-ÿ]{4,}/u;

/**
 * A line that is a calculation rather than a sentence: "(5/2 − 7/6) ÷ (3/4 +
 * 4/5) =" or "345 – (24,56 + 7,298) =". An Arabic paper prints it left to
 * right, as it is written, rather than letting the sentence's direction
 * reorder its brackets.
 */
export function isMathLine(line: string) {
  const text = line.trim();
  return /\d/u.test(text) && /[=+×x÷:*–−-]/u.test(text) && !ARABIC.test(text) && !LATIN_WORD.test(text);
}

// ---------------------------------------------------------------------------
// Figures on squared paper
// ---------------------------------------------------------------------------

export type FigurePoint = { label: string; x: number; y: number };
export type FigureShape = { points: FigurePoint[]; closed: boolean };

const COORDINATES = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/u;
const LABEL = /^(?:[A-Za-z][A-Za-z0-9]*['’]*|_)$/u;

/**
 * The shapes a figure gives, one per line, as labelled points on the squares
 * counted from the top left: "A 3,1 B 9,1 C 9,5 D 3,5 A". A label alone names
 * a point given before, so repeating the first one closes the shape; "_"
 * leaves a point unlabelled. The lines that cannot be read are listed, from 1.
 */
export function parseShapes(text: string): { shapes: FigureShape[]; errors: number[] } {
  const known = new Map<string, FigurePoint>();
  const shapes: FigureShape[] = [];
  const errors: number[] = [];
  text.split(/\r?\n/u).forEach((raw, index) => {
    const tokens = raw.replace(/\s*[,;]\s*/gu, ',').replace(/[()]/gu, ' ').trim().split(/\s+/u).filter(Boolean);
    if (!tokens.length) return;
    const points: FigurePoint[] = [];
    let pending: string | null = null;
    let broken = false;
    const settle = () => {
      if (pending === null) return;
      const given = known.get(pending);
      if (given) points.push(given);
      else broken = true;
      pending = null;
    };
    for (const token of tokens) {
      const place = token.match(COORDINATES);
      if (place) {
        const point = { label: pending && pending !== '_' ? pending : '', x: Number(place[1]), y: Number(place[2]) };
        if (point.label) known.set(point.label, point);
        points.push(point);
        pending = null;
      } else if (LABEL.test(token)) {
        settle();
        pending = token;
      } else {
        broken = true;
      }
    }
    settle();
    if (broken || !points.length) { errors.push(index + 1); return; }
    const first = points[0], end = points[points.length - 1];
    const closed = points.length > 2 && first === end;
    shapes.push({ points: closed ? points.slice(0, -1) : points, closed });
  });
  return { shapes, errors };
}

/** Where a point's label goes: away from its shape's middle, so it never sits on a side. */
export function labelOffset(point: FigurePoint, shape: FigureShape, distance = 0.6) {
  const middle = shape.points.reduce((sum, item) => ({ x: sum.x + item.x / shape.points.length, y: sum.y + item.y / shape.points.length }), { x: 0, y: 0 });
  let dx = point.x - middle.x, dy = point.y - middle.y;
  const length = Math.hypot(dx, dy);
  if (length < 0.01) { dx = 0; dy = -1; } else { dx /= length; dy /= length; }
  return { x: point.x + dx * distance, y: point.y + dy * distance };
}

// ---------------------------------------------------------------------------
// Bar charts
// ---------------------------------------------------------------------------

/** A bar's value as typed: "17 430", "2,5" or "2.5". */
export function chartValue(text: string): number | null {
  const cleaned = text.replace(/[\s  ]/gu, '').replace(',', '.');
  if (!/^-?\d+(?:\.\d+)?$/u.test(cleaned)) return null;
  return Number(cleaned);
}

/** The axis: a round step (1, 2 or 5 times a power of ten) giving five to ten graduations. */
export function chartScale(max: number): { top: number; step: number } {
  if (!(max > 0)) return { top: 10, step: 1 };
  const rough = max / 8;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((factor) => factor * power).find((candidate) => max / candidate <= 10) ?? 10 * power;
  return { top: Math.ceil(max / step) * step, step };
}
