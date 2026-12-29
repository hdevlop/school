/**
 * What a mathematics paper prints beyond words: fractions and squared or
 * cubed units in the text, figures drawn on squared paper, and bar charts.
 * Pure functions, shared by the preview, the editor's checks and the tests.
 */

import type { ExamPaperFigure, ExamPaperFigureAxis } from '@sms/contracts';
import { isSchoolYear } from './schoolYears';

// ---------------------------------------------------------------------------
// Fractions and units in the text
// ---------------------------------------------------------------------------

export type MathPiece = string | { fraction: [string, string] } | { unit: string; power: string };

/**
 * "3/4" is a fraction, printed stacked, the sentence's comma or full stop
 * after it or not; "1/ 345 –" (a number then a slash), "2021/06/12", the
 * decimals of "3,4/5" and "km/h" are not. "m2", "dam3" are printed m², dam³.
 */
const MATH = /(?<![\p{Nd}/]|\p{Nd}[.,٫])(\p{Nd}+)\/(\p{Nd}+)(?!\p{Nd}|\/|[.,٫]\p{Nd})|(?<![A-Za-z])((?:k|h|da|d|c|m)?m)([23])(?![A-Za-z\d])/gu;

export function mathPieces(text: string): MathPiece[] {
  const pieces: MathPiece[] = [];
  let last = 0;
  for (const match of text.matchAll(MATH)) {
    if (isSchoolYear(text, match.index, match.index + match[0].length)) continue;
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
/**
 * `name`, for a line: "d" for (d), a straight line through its two points.
 * `text`, for words written on the figure ("3 cm", « Figure 1 »): its one
 * point is where they are centred. `free`, for a stroke drawn by hand: its
 * unnamed points joined in turn, anywhere on the squares.
 */
export type FigureShape = { points: FigurePoint[]; closed: boolean; name?: string; text?: string; free?: boolean };

/** A stroke drawn by hand: "~" then its points, "~ 2.5,3 2.8,3.4 3.1,3.6". */
const STROKE = /^\s*~\s+(.*)$/u;

/** The most characters a text written on a figure takes. */
export const FIGURE_TEXT_MAX = 40;
/** A text written on the figure: its words in straight quotes, then where: "3 cm" 5,2. */
const NOTE = /^\s*"([^"]*)"\s+(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/u;
/** A point's name as the grid takes it: a letter, then letters, digits or primes. */
export const POINT_LABEL = /^[A-Za-z][A-Za-z0-9]*['’′]*$/u;
/** Whether a shape is words written on the figure. */
export const isNote = (shape: FigureShape) => shape.text !== undefined;

const COORDINATES = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/u;
const LABEL = /^(?:[A-Za-z][A-Za-z0-9]*['’′]*|_)$/u;
/** A line's name in brackets, "(d)", "(d′)", "(Δ)": a letter, never a point's coordinates. */
const LINE_NAME = /\(\s*([A-Za-zΔ][A-Za-z0-9]*['’′]*)\s*\)/u;

/**
 * The shapes a figure gives, one per line, as labelled points on the squares
 * counted from the top left: "A 3,1 B 9,1 C 9,5 D 3,5 A". A label alone names
 * a point given before, so repeating the first one closes the shape; "_"
 * leaves a point unlabelled. A name in brackets makes the row a line, "(d)":
 * "_ 2,7 _ 14,2 (d)". Words in straight quotes and a place are written on
 * the figure: "3 cm" 6,4. The lines that cannot be read are listed, from 1.
 * `given` are shapes drawn before, as the paper's are for its answer key's,
 * whose points a label alone may name.
 */
export function parseShapes(text: string, given: readonly FigureShape[] = []): { shapes: FigureShape[]; errors: number[] } {
  const known = new Map<string, FigurePoint>();
  for (const point of given.flatMap((shape) => shape.points)) if (point.label && !known.has(point.label)) known.set(point.label, point);
  const shapes: FigureShape[] = [];
  const errors: number[] = [];
  text.split(/\r?\n/u).forEach((row, index) => {
    // Words written on the figure, read before a line's name: "(d) // (AB)" 3,4 is words.
    const note = row.match(NOTE);
    if (note) {
      const words = note[1].trim().slice(0, FIGURE_TEXT_MAX);
      if (words) shapes.push({ points: [{ label: '', x: Number(note[2]), y: Number(note[3]) }], closed: false, text: words });
      return;
    }
    const stroke = row.match(STROKE);
    if (stroke) {
      const places = stroke[1].trim().split(/\s+/u).map((token) => token.match(COORDINATES));
      if (places.length < 2 || places.some((place) => !place)) { errors.push(index + 1); return; }
      shapes.push({ points: places.map((place) => ({ label: '', x: Number(place?.[1]), y: Number(place?.[2]) })), closed: false, free: true });
      return;
    }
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
    // Ending on its first point closes it: by its name, or an unnamed one by its place again.
    const closed = points.length > 3 && (first === end || (!first.label && !end.label && first.x === end.x && first.y === end.y))
      || (points.length > 2 && first === end);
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
    .filter((shape) => shape.points.length && (!isNote(shape) || shape.text?.trim()))
    .map((shape) => {
      // Straight quotes close the words: one typed inside becomes a curly one.
      if (isNote(shape)) return `"${(shape.text ?? '').trim().replace(/"/gu, '”')}" ${coordinate(shape.points[0].x)},${coordinate(shape.points[0].y)}`;
      if (shape.free) return `~ ${shape.points.map((item) => `${coordinate(item.x)},${coordinate(item.y)}`).join(' ')}`;
      const line = shape.points.map(point);
      // Closed on its first point: by its name, or, unnamed, by its place again.
      if (shape.closed) line.push(shape.points[0].label || `${coordinate(shape.points[0].x)},${coordinate(shape.points[0].y)}`);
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

/** A figure's axis of symmetry: which way it runs and where, as `ExamPaperFigure.axis` says. */
export type FigureAxis = { direction: ExamPaperFigureAxis; at: number };

/** The figure's axis, or null for none: a figure saved before the axis could turn has a vertical one. */
export function figureAxis(figure: Pick<ExamPaperFigure, 'axis' | 'axisDirection'>): FigureAxis | null {
  return figure.axis === null ? null : { direction: figure.axisDirection ?? 'vertical', at: figure.axis };
}

/** The places an axis may take inside the frame: a column or row inside it, or for a diagonal the top edge's column it starts from. */
export function axisRange(direction: ExamPaperFigureAxis, columns: number, rows: number): { min: number; max: number } {
  switch (direction) {
    case 'vertical': return { min: 1, max: Math.max(1, columns - 1) };
    case 'horizontal': return { min: 1, max: Math.max(1, rows - 1) };
    case 'diagonal_down': return { min: 0, max: Math.max(0, columns - 1) };
    case 'diagonal_up': return { min: 1, max: Math.max(1, columns) };
  }
}

/** Where a new axis goes, or one turned another way: through the frame's middle, on a corner of the squares. */
export function middleAxis(direction: ExamPaperFigureAxis, columns: number, rows: number): number {
  const across = Math.round(columns / 2), down = Math.round(rows / 2);
  const { min, max } = axisRange(direction, columns, rows);
  // A diagonal through the middle: x − y = at falling, x + y = at rising.
  const at = direction === 'vertical' ? across : direction === 'horizontal' ? down : direction === 'diagonal_down' ? across - down : across + down;
  return Math.min(max, Math.max(min, at));
}

/**
 * The axis drawn on the frame, from edge to edge, and where its name (D)
 * goes; null when it falls outside the frame. A diagonal one starts on the
 * top edge at its column and runs at 45 degrees to the frame's edge.
 * `scale` sets the name off by its printed size, as `ShapeMarks` does.
 */
export function axisSegment(axis: FigureAxis, columns: number, rows: number, scale = 1) {
  const { direction, at } = axis;
  const { min, max } = axisRange(direction, columns, rows);
  if (!Number.isInteger(at) || at < min || at > max) return null;
  switch (direction) {
    case 'vertical':
      return { from: { x: at, y: 0 }, to: { x: at, y: rows }, name: { x: at + 0.25 * scale, y: 0.85 * scale, anchor: 'start' as const } };
    case 'horizontal':
      return { from: { x: 0, y: at }, to: { x: columns, y: at }, name: { x: columns - 0.25 * scale, y: at - 0.3 * scale, anchor: 'end' as const } };
    case 'diagonal_down': {
      const run = Math.min(rows, columns - at);
      return { from: { x: at, y: 0 }, to: { x: at + run, y: run }, name: { x: at + 0.55 * scale, y: 0.75 * scale, anchor: 'start' as const } };
    }
    case 'diagonal_up': {
      const run = Math.min(rows, at);
      return { from: { x: at, y: 0 }, to: { x: at - run, y: run }, name: { x: at - 0.55 * scale, y: 0.75 * scale, anchor: 'end' as const } };
    }
  }
}

/** A point's image across the axis: on the squares' corners still, as the axis runs along them or at 45 degrees. */
export function mirrorPoint(point: { x: number; y: number }, axis: FigureAxis): { x: number; y: number } {
  const { direction, at } = axis;
  switch (direction) {
    case 'vertical': return { x: 2 * at - point.x, y: point.y };
    case 'horizontal': return { x: point.x, y: 2 * at - point.y };
    // The axis x − y = at.
    case 'diagonal_down': return { x: point.y + at, y: point.x - at };
    // The axis x + y = at.
    case 'diagonal_up': return { x: at - point.y, y: at - point.x };
  }
}

/**
 * The shapes' mirror image across the axis, each point named with a prime:
 * A → A′, (d) → (d′). Words written on the figure stay where they are, not
 * mirrored. A number is a vertical axis's column.
 */
export function mirrorShapes(shapes: readonly FigureShape[], axis: number | FigureAxis): FigureShape[] {
  const across: FigureAxis = typeof axis === 'number' ? { direction: 'vertical', at: axis } : axis;
  return shapes.filter((shape) => !isNote(shape)).map((shape) => ({
    closed: shape.closed,
    ...(shape.name ? { name: `${shape.name}′` } : {}),
    ...(shape.free ? { free: true } : {}),
    points: shape.points.map((point) => ({ label: point.label ? `${point.label}′` : '', ...mirrorPoint(point, across) })),
  }));
}

type Place = { x: number; y: number };

/**
 * A stroke drawn by hand, thinned to what its look needs: the runs that are
 * nearly straight kept as one segment (Ramer–Douglas–Peucker, `tolerance` in
 * squares), each point at a tenth of a square, so a stroke stays a short line
 * of the shapes' text.
 */
export function simplifyStroke(points: readonly Place[], tolerance = 0.08): FigurePoint[] {
  if (points.length < 3) return points.map(({ x, y }) => ({ label: '', x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }));
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = keep[points.length - 1] = true;
  const spans: Array<[number, number]> = [[0, points.length - 1]];
  while (spans.length) {
    const [start, end] = spans.pop() as [number, number];
    let far = -1, farthest = tolerance;
    for (let at = start + 1; at < end; at++) {
      const distance = segmentDistance(points[at], points[start], points[end]);
      if (distance > farthest) { far = at; farthest = distance; }
    }
    if (far < 0) continue;
    keep[far] = true;
    spans.push([start, far], [far, end]);
  }
  const kept: FigurePoint[] = [];
  points.forEach(({ x, y }, at) => {
    if (!keep[at]) return;
    const point = { label: '', x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
    const last = kept[kept.length - 1];
    if (!last || last.x !== point.x || last.y !== point.y) kept.push(point);
  });
  return kept;
}

/** How far a place is from the segment between `a` and `b`. */
export function segmentDistance(place: Place, a: Place, b: Place): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const along = length ? Math.max(0, Math.min(1, ((place.x - a.x) * dx + (place.y - a.y) * dy) / length)) : 0;
  return Math.hypot(place.x - (a.x + along * dx), place.y - (a.y + along * dy));
}

/** The box words written on a figure take: guessed from their length, as the font is the paper's. */
export function noteBox(shape: FigureShape) {
  const half = ((shape.text ?? '').length * 0.42) / 2 + 0.2;
  const { x, y } = shape.points[0];
  return { left: x - half, right: x + half, top: y - 0.55, bottom: y + 0.55 };
}

/** Whether a place is inside a closed shape's sides. */
function inside(place: Place, points: readonly Place[]): boolean {
  let within = false;
  for (let at = 0, before = points.length - 1; at < points.length; before = at++) {
    const a = points[at], b = points[before];
    if ((a.y > place.y) !== (b.y > place.y) && place.x < ((b.x - a.x) * (place.y - a.y)) / (b.y - a.y) + a.x) within = !within;
  }
  return within;
}

/**
 * The shape under a place, the last drawn first, as it lies on top: words
 * by their box, a closed shape anywhere inside it, any other by its sides
 * within `reach` squares, a line (d) along the frame. -1 when none is.
 */
export function shapeAt(shapes: readonly FigureShape[], place: Place, frame: { columns: number; rows: number }, reach = 0.4): number {
  for (let index = shapes.length - 1; index >= 0; index--) {
    const shape = shapes[index];
    const { points } = shape;
    if (isNote(shape)) {
      const box = noteBox(shape);
      if (place.x >= box.left && place.x <= box.right && place.y >= box.top && place.y <= box.bottom) return index;
      continue;
    }
    if (shape.closed && points.length > 2 && inside(place, points)) return index;
    const across = isLine(shape) ? lineAcross(points[0], points[1], frame.columns, frame.rows) : null;
    const path = across ? [...across] : shape.closed ? [...points, points[0]] : points;
    if (path.length === 1 && Math.hypot(place.x - path[0].x, place.y - path[0].y) <= reach) return index;
    for (let at = 1; at < path.length; at++) if (segmentDistance(place, path[at - 1], path[at]) <= reach) return index;
  }
  return -1;
}

/**
 * How far a shape may move and stay on the frame: the move asked, cut where
 * its furthest point would leave it. A line (d) moves by its two points.
 */
export function keptOnFrame(shape: FigureShape, dx: number, dy: number, frame: { columns: number; rows: number }) {
  const xs = shape.points.map((point) => point.x), ys = shape.points.map((point) => point.y);
  return {
    x: Math.min(frame.columns - Math.max(...xs), Math.max(-Math.min(...xs), dx)),
    y: Math.min(frame.rows - Math.max(...ys), Math.max(-Math.min(...ys), dy)),
  };
}

/**
 * The shapes with `shape` moved by dx, dy: its named points wherever they
 * are, as each is one point, a shape sharing one following it there; its
 * unnamed ones only in it.
 */
export function shifted(shapes: readonly FigureShape[], shape: FigureShape, dx: number, dy: number): FigureShape[] {
  const labels = new Set(shape.points.map((point) => point.label).filter(Boolean));
  const own = new Set(shape.points);
  return shapes.map((item) => ({
    ...item,
    points: item.points.map((point) => ((point.label ? labels.has(point.label) : own.has(point)) ? { ...point, x: point.x + dx, y: point.y + dy } : point)),
  }));
}

/**
 * A figure's shapes read: the paper's, and the answer key's, which may name
 * the paper's points by their label alone. `errors` lists the paper's lines
 * that cannot be read, `keyErrors` the key's, each counted from 1.
 */
export function figureShapes(figure: Pick<ExamPaperFigure, 'shapes' | 'keyShapes'>) {
  const paper = parseShapes(figure.shapes);
  const key = parseShapes(figure.keyShapes ?? '', paper.shapes);
  return { shapes: paper.shapes, errors: paper.errors, keyShapes: key.shapes, keyErrors: key.errors };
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

/** What a bar pulled by hand stops at: whole values between two graduations, never finer than a hand can hold. */
export function chartSnap(step: number): number {
  const lead = Math.round(step / 10 ** Math.floor(Math.log10(step) + 1e-9));
  if (lead === 1) return step >= 10 ? step / 2 : step;
  return step / lead;
}

/** What stands for words not written yet. */
export const LONG_DOTS = '……………………';
