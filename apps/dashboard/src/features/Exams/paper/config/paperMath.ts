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
/** `name`, for a line: "d" for (d), a straight line through its two points. */
export type FigureShape = { points: FigurePoint[]; closed: boolean; name?: string };

const COORDINATES = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/u;
const LABEL = /^(?:[A-Za-z][A-Za-z0-9]*['’′]*|_)$/u;
/** A line's name in brackets, "(d)", "(d′)", "(Δ)": a letter, never a point's coordinates. */
const LINE_NAME = /\(\s*([A-Za-zΔ][A-Za-z0-9]*['’′]*)\s*\)/u;

/**
 * The shapes a figure gives, one per line, as labelled points on the squares
 * counted from the top left: "A 3,1 B 9,1 C 9,5 D 3,5 A". A label alone names
 * a point given before, so repeating the first one closes the shape; "_"
 * leaves a point unlabelled. A name in brackets makes the row a line, "(d)":
 * "_ 2,7 _ 14,2 (d)". The lines that cannot be read are listed, from 1.
 */
export function parseShapes(text: string): { shapes: FigureShape[]; errors: number[] } {
  const known = new Map<string, FigurePoint>();
  const shapes: FigureShape[] = [];
  const errors: number[] = [];
  text.split(/\r?\n/u).forEach((row, index) => {
    const named = row.match(LINE_NAME);
    const raw = named ? row.replace(LINE_NAME, ' ') : row;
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
    const shape: FigureShape = { points: closed ? points.slice(0, -1) : points, closed };
    if (named) shape.name = named[1];
    shapes.push(shape);
  });
  return { shapes, errors };
}

/** A coordinate as the shapes' text writes it: 3, 7.5. */
const coordinate = (value: number) => String(Math.round(value * 100) / 100);

/**
 * Shapes back to the text `parseShapes` reads, one per line. A labelled point
 * is written with its place the first time and by its name after, so a point
 * shared by two shapes stays one point, and a closed shape ends on its first
 * name: "A 3,1 B 9,1 C 9,5 A".
 */
export function writeShapes(shapes: readonly FigureShape[]): string {
  const written = new Set<string>();
  const point = (item: FigurePoint) => {
    if (!item.label) return `${coordinate(item.x)},${coordinate(item.y)}`;
    if (written.has(item.label)) return item.label;
    written.add(item.label);
    return `${item.label} ${coordinate(item.x)},${coordinate(item.y)}`;
  };
  return shapes
    .filter((shape) => shape.points.length)
    .map((shape) => {
      const line = shape.points.map(point);
      if (shape.closed && shape.points[0].label) line.push(shape.points[0].label);
      if (shape.name) line.push(`(${shape.name})`);
      return line.join(' ');
    })
    .join('\n');
}

/** The first capital letter no point uses yet, then A1, B1…: the name a point placed on the grid gets. */
export function nextLabel(shapes: readonly FigureShape[]): string {
  const used = new Set(shapes.flatMap((shape) => shape.points.map((point) => point.label)));
  for (let round = 0; ; round++) {
    for (let letter = 0; letter < 26; letter++) {
      const label = String.fromCharCode(65 + letter) + (round ? String(round) : '');
      if (!used.has(label)) return label;
    }
  }
}

/** The first line name no line uses yet: d, d′, d″, then d1, d2…: the name a line drawn on the grid gets. */
export function nextLineName(shapes: readonly FigureShape[]): string {
  const used = new Set(shapes.map((shape) => shape.name));
  for (const name of ['d', 'd′', 'd″']) if (!used.has(name)) return name;
  for (let at = 1; ; at++) if (!used.has(`d${at}`)) return `d${at}`;
}

/** Whether a shape is drawn as a straight line across the frame: a name and two points. */
export const isLine = (shape: FigureShape) => Boolean(shape.name) && !shape.closed && shape.points.length === 2;

/**
 * The straight line through `a` and `b`, cut at the frame's edges: where a
 * line (d) starts and ends on the paper. Null for two points in one place.
 */
export function lineAcross(a: { x: number; y: number }, b: { x: number; y: number }, columns: number, rows: number) {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return null;
  let from = -Infinity, to = Infinity;
  for (const [start, step, end] of [[a.x, dx, columns], [a.y, dy, rows]] as const) {
    if (Math.abs(step) < 1e-9) continue;
    const t1 = (0 - start) / step, t2 = (end - start) / step;
    from = Math.max(from, Math.min(t1, t2));
    to = Math.min(to, Math.max(t1, t2));
  }
  if (from > to) return null;
  return [{ x: a.x + dx * from, y: a.y + dy * from }, { x: a.x + dx * to, y: a.y + dy * to }] as const;
}

/**
 * Where a line's name goes: inside the frame near the line's end, set off to
 * one side so it never sits on the line.
 */
export function lineNamePlace(end: { x: number; y: number }, start: { x: number; y: number }, frame: { columns: number; rows: number }, scale = 1) {
  const length = Math.hypot(end.x - start.x, end.y - start.y) || 1;
  const ux = (end.x - start.x) / length, uy = (end.y - start.y) / length;
  // Back from the edge along the line, then off to whichever side leaves the name furthest inside the frame.
  const back = { x: end.x - ux * 1.4 * scale, y: end.y - uy * 1.4 * scale };
  const sides = [1, -1].map((sign) => ({ x: back.x + sign * uy * 0.7 * scale, y: back.y - sign * ux * 0.7 * scale }));
  const room = (place: { x: number; y: number }) => Math.min(place.x, frame.columns - place.x, place.y, frame.rows - place.y);
  return room(sides[0]) >= room(sides[1]) ? sides[0] : sides[1];
}

/** The shapes' mirror image across the vertical axis at column `axis`, each point named with a prime: A → A′, (d) → (d′). */
export function mirrorShapes(shapes: readonly FigureShape[], axis: number): FigureShape[] {
  return shapes.map((shape) => ({
    closed: shape.closed,
    ...(shape.name ? { name: `${shape.name}′` } : {}),
    points: shape.points.map((point) => ({ label: point.label ? `${point.label}′` : '', x: 2 * axis - point.x, y: point.y })),
  }));
}

/** A figure's square on the paper, in millimetres: 5 unless it says 1 cm. */
export const figureSquare = (figure: { square?: number }) => (figure.square === 10 ? 10 : 5);

/**
 * The most squares a figure takes across and down at a square's size: as
 * much paper as the limits give in 5 mm squares, so a figure in 1 cm squares
 * prints at its real size instead of shrunk to the page.
 */
export function figureSizeLimits(square: number, limits: { figureColumns: number; figureRows: number }) {
  return { columns: Math.floor((limits.figureColumns * 5) / square), rows: Math.floor((limits.figureRows * 5) / square) };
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
