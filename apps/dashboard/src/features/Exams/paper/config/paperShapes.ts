import {
  EXAM_PAPER_LIMITS,
  EXAM_PAPER_SHAPE_MEASURES,
  EXAM_PAPER_SHAPE_SIZE,
  type ExamPaperShape,
  type ExamPaperShapeKind,
  type ExamPaperShapeMeasure,
  type ExamPaperShapePiece,
  type ExamPaperShapeSide,
} from '@sms/contracts';

/**
 * The shape bank's drawings: a shape and its measures as clean lines, the
 * way a textbook prints them, in place of a figure cut out of a scanned page.
 * The measures give the proportions when their units agree, kept within
 * bounds a pupil can read; the drawing is never to scale. Everything is in
 * millimetres on the paper: the shape's longest side is `shape.size`, and the
 * measures and letters keep their printed size whatever that is.
 */

export type ShapePoint = { x: number; y: number };

export interface ShapeText {
  x: number;
  y: number;
  text: string;
  /** A corner's letter, printed bold; else a measure. */
  corner: boolean;
}

export interface ShapeDrawing {
  /** Its frame on the paper, labels included, in millimetres. */
  width: number;
  height: number;
  /** SVG paths: the faces shaded, the edges, the hidden edges dashed, and the marks (right angles, equal sides). */
  faces: string[];
  lines: string[];
  hidden: string[];
  marks: string[];
  dots: ShapePoint[];
  texts: ShapeText[];
}

export const SHAPE_STYLE = {
  measureFont: 3.2,
  cornerFont: 3.4,
  /** Between a side and its measure, a corner and its letter. */
  gap: 1.3,
  tick: 1.8,
  rightAngle: 2.2,
  margin: 0.8,
} as const;

/** The flat shapes, whose corners take letters; the solids and a joined shape take none. */
export const LETTERED_SHAPES: readonly ExamPaperShapeKind[] = ['square', 'rectangle', 'triangle', 'right_triangle', 'circle', 'parallelogram', 'trapezoid', 'rhombus'];

/** Millimetres in each unit a paper writes a length in, French or Arabic. */
const UNITS: ReadonlyArray<[RegExp, number]> = [
  [/^(?:km|كلم|كم)$/u, 1e6], [/^hm$/u, 1e5], [/^dam$/u, 1e4], [/^(?:dm|دسم)$/u, 100],
  [/^(?:cm|سم)$/u, 10], [/^(?:mm|مم|ملم)$/u, 1], [/^(?:m|م)$/u, 1e3],
];

/** A measure's length, in millimetres when it names a unit ("14 dm" is 1400), else its number ("3,5" is 3.5); null without one. */
export function measureLength(text: string | undefined): number | null {
  const match = /(\d+(?:[.,]\d+)?)\s*([^\d\s.,]*)/u.exec(text ?? '');
  if (!match) return null;
  const value = Number(match[1].replace(',', '.'));
  if (!(value > 0)) return null;
  const unit = UNITS.find(([pattern]) => pattern.test(match[2].toLowerCase()));
  return value * (unit ? unit[1] : 1);
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const point = (x: number, y: number): ShapePoint => ({ x, y });
const middle = (a: ShapePoint, b: ShapePoint) => point((a.x + b.x) / 2, (a.y + b.y) / 2);
const unit = (v: ShapePoint) => {
  const length = Math.hypot(v.x, v.y);
  return length ? point(v.x / length, v.y / length) : point(0, 0);
};
const centre = (points: ShapePoint[]) => point(
  points.reduce((sum, p) => sum + p.x, 0) / points.length,
  points.reduce((sum, p) => sum + p.y, 0) / points.length,
);
/** Points along an ellipse from one angle to another, in radians, y growing downwards (a positive sine is the front). */
const arc = (c: ShapePoint, rx: number, ry: number, from: number, to: number, steps = 36) =>
  Array.from({ length: steps + 1 }, (_, index) => {
    const angle = from + ((to - from) * index) / steps;
    return point(c.x + rx * Math.cos(angle), c.y + ry * Math.sin(angle));
  });

/** A corner's letters as typed, "ABCD" or "A'B'C'": a letter and its primes each. */
export function cornerLetters(text: string): string[] {
  return text.match(/\p{L}['’′]*/gu) ?? [];
}

/** The shape drawn at the size of its measures: what `finish` scales to the paper. */
interface Sketch {
  faces: ShapePoint[][];
  lines: ShapePoint[][];
  hidden: ShapePoint[][];
  dots: ShapePoint[];
  /** A measure along a side from a to b, set off on the side away from `inside`. */
  sides: Array<{ a: ShapePoint; b: ShapePoint; text: string; inside: ShapePoint }>;
  /** A measure beside a point, in a direction; none, centred on it. */
  notes: Array<{ at: ShapePoint; toward: ShapePoint; text: string }>;
  ticks: Array<{ a: ShapePoint; b: ShapePoint }>;
  rightAngles: Array<{ at: ShapePoint; u: ShapePoint; v: ShapePoint }>;
  corners: Array<{ at: ShapePoint; from: ShapePoint; letter: string }>;
}

const sketch = (): Sketch => ({ faces: [], lines: [], hidden: [], dots: [], sides: [], notes: [], ticks: [], rightAngles: [], corners: [] });

/** A closed outline, shaded. */
function outline(s: Sketch, points: ShapePoint[]) {
  s.faces.push(points);
  s.lines.push([...points, points[0]]);
}

function side(s: Sketch, a: ShapePoint, b: ShapePoint, text: string | undefined, inside: ShapePoint) {
  if (text?.trim()) s.sides.push({ a, b, text: text.trim(), inside });
}

function note(s: Sketch, at: ShapePoint, toward: ShapePoint, text: string | undefined) {
  if (text?.trim()) s.notes.push({ at, toward, text: text.trim() });
}

function letters(s: Sketch, points: ShapePoint[], typed: string, from = centre(points)) {
  cornerLetters(typed).slice(0, points.length).forEach((letter, index) => s.corners.push({ at: points[index], from, letter }));
}

/** Equal-side marks on every side of a closed outline. */
function ticks(s: Sketch, points: ShapePoint[]) {
  points.forEach((a, index) => s.ticks.push({ a, b: points[(index + 1) % points.length] }));
}

/**
 * A height dashed from a corner to its foot on the base, its right angle and
 * its measure, written on the side of it with more room (`toward`).
 */
function height(s: Sketch, top: ShapePoint, foot: ShapePoint, along: ShapePoint, text: string | undefined, toward: ShapePoint, base?: [ShapePoint, ShapePoint]) {
  if (!text?.trim()) return;
  s.hidden.push([top, foot]);
  // A foot past the base's end: the base is drawn on to it, dashed.
  if (base) {
    const [left, right] = base;
    if (foot.x < left.x) s.hidden.push([foot, left]);
    if (foot.x > right.x) s.hidden.push([right, foot]);
  }
  s.rightAngles.push({ at: foot, u: top, v: along });
  note(s, middle(top, foot), toward, text);
}

/** One measure's share of another, from their lengths, within [min, max]; `fallback` when either is missing. */
function share(measures: ExamPaperShape['measures'], of: ExamPaperShapeMeasure, to: ExamPaperShapeMeasure, fallback: number, min: number, max: number) {
  const whole = measureLength(measures[of]);
  const part = measureLength(measures[to]);
  return clamp(whole && part ? part / whole : fallback, min, max);
}

function flat(shape: ExamPaperShape): Sketch {
  const s = sketch();
  const m = shape.measures;
  switch (shape.kind) {
    case 'square': {
      const corners = [point(0, 0), point(1, 0), point(1, 1), point(0, 1)];
      outline(s, corners);
      ticks(s, corners);
      side(s, corners[3], corners[2], m.side, point(0.5, 0.5));
      letters(s, corners, shape.corners);
      return s;
    }
    case 'rectangle': {
      const r = share(m, 'length', 'width', 0.6, 0.25, 1.6);
      const corners = [point(0, 0), point(1, 0), point(1, r), point(0, r)];
      outline(s, corners);
      side(s, corners[3], corners[2], m.length, centre(corners));
      side(s, corners[1], corners[2], m.width, centre(corners));
      letters(s, corners, shape.corners);
      return s;
    }
    case 'triangle': {
      const base = measureLength(m.base);
      const left = measureLength(m.left);
      const right = measureLength(m.right);
      let x = 0.4;
      let y = share(m, 'base', 'height', 0.8, 0.3, 1.4);
      if (base && left && right && left + right > base && left + base > right && right + base > left) {
        x = (base * base + left * left - right * right) / (2 * base * base);
        y = Math.sqrt(Math.max(0, (left / base) ** 2 - x * x));
      }
      x = clamp(x, -0.3, 1.3);
      y = clamp(y, 0.3, 1.4);
      const corners = [point(x, 0), point(0, y), point(1, y)];
      outline(s, corners);
      const inside = centre(corners);
      side(s, corners[1], corners[2], m.base, inside);
      side(s, corners[0], corners[1], m.left, inside);
      side(s, corners[0], corners[2], m.right, inside);
      // Written on the wider side of the height: left of it when the top leans right.
      height(s, corners[0], point(x, y), x < 1 ? corners[2] : corners[1], m.height, point(x > 0.5 ? -1 : 1, 0), [corners[1], corners[2]]);
      letters(s, corners, shape.corners);
      return s;
    }
    case 'right_triangle': {
      const h = share(m, 'base', 'height', 0.7, 0.3, 2);
      const corners = [point(0, 0), point(0, h), point(1, h)];
      outline(s, corners);
      const inside = centre(corners);
      side(s, corners[1], corners[2], m.base, inside);
      side(s, corners[0], corners[1], m.height, inside);
      side(s, corners[0], corners[2], m.hypotenuse, inside);
      s.rightAngles.push({ at: corners[1], u: corners[0], v: corners[2] });
      letters(s, corners, shape.corners);
      return s;
    }
    case 'circle': {
      const c = point(0, 0);
      outline(s, arc(c, 1, 1, 0, 2 * Math.PI, 72).slice(0, -1));
      s.dots.push(c);
      const radius = m.radius?.trim();
      const diameter = m.diameter?.trim();
      const along = diameter && radius ? point(Math.cos(0.9), Math.sin(0.9)) : point(1, 0);
      if (diameter) {
        s.lines.push([point(-1, 0), point(1, 0)]);
        note(s, point(-0.45, 0), point(0, -1), diameter);
      }
      if (radius) {
        s.lines.push([c, along]);
        note(s, middle(c, along), diameter ? point(1, -0.4) : point(0, -1), radius);
      }
      const [centreLetter, ...on] = cornerLetters(shape.corners);
      if (centreLetter) s.corners.push({ at: c, from: point(0.6, -0.8), letter: centreLetter });
      [along, point(-1, 0)].forEach((at, index) => { if (on[index]) s.corners.push({ at, from: c, letter: on[index] }); });
      return s;
    }
    case 'parallelogram': {
      const h = share(m, 'base', 'height', 0.55, 0.25, 1.2);
      const slant = measureLength(m.side);
      const base = measureLength(m.base);
      const offset = clamp(slant && base ? Math.sqrt(Math.max(0, (slant / base) ** 2 - h * h)) : 0.3, 0.12, 0.7);
      const corners = [point(offset, 0), point(1 + offset, 0), point(1, h), point(0, h)];
      outline(s, corners);
      const inside = centre(corners);
      side(s, corners[3], corners[2], m.base, inside);
      side(s, corners[0], corners[3], m.side, inside);
      height(s, corners[0], point(offset, h), corners[2], m.height, point(1, 0));
      letters(s, corners, shape.corners);
      return s;
    }
    case 'trapezoid': {
      const top = share(m, 'base', 'top', 0.6, 0.2, 0.95);
      const h = share(m, 'base', 'height', 0.5, 0.25, 1);
      const offset = (1 - top) / 2;
      const corners = [point(offset, 0), point(offset + top, 0), point(1, h), point(0, h)];
      outline(s, corners);
      const inside = centre(corners);
      side(s, corners[3], corners[2], m.base, inside);
      side(s, corners[0], corners[1], m.top, inside);
      side(s, corners[0], corners[3], m.side, inside);
      height(s, corners[1], point(offset + top, h), corners[3], m.height, point(-1, 0));
      letters(s, corners, shape.corners);
      return s;
    }
    case 'rhombus': {
      const h = share(m, 'long_diagonal', 'short_diagonal', 0.62, 0.3, 0.95);
      const corners = [point(0.5, 0), point(1, h / 2), point(0.5, h), point(0, h / 2)];
      outline(s, corners);
      ticks(s, corners);
      const inside = centre(corners);
      side(s, corners[3], corners[2], m.side, inside);
      if (m.long_diagonal?.trim() || m.short_diagonal?.trim()) {
        s.hidden.push([corners[3], corners[1]], [corners[0], corners[2]]);
        note(s, point(0.75, h / 2), point(0, -1), m.long_diagonal);
        note(s, point(0.5, h * 0.25), point(1, 0), m.short_diagonal);
      }
      letters(s, corners, shape.corners);
      return s;
    }
    default:
      return s;
  }
}

/** A box seen from the front, above and to the right: the depth drawn at 45°, half its length. */
function box(s: Sketch, length: string | undefined, width: string | undefined, tall: string | undefined, h: number, w: number) {
  const depth = point(w * 0.5 * Math.SQRT1_2, -w * 0.5 * Math.SQRT1_2);
  const back = (p: ShapePoint) => point(p.x + depth.x, p.y + depth.y);
  const [a, b, c, d] = [point(0, 0), point(1, 0), point(1, h), point(0, h)];
  s.faces.push([a, b, c, d], [a, back(a), back(b), b], [b, back(b), back(c), c]);
  s.lines.push([a, b, c, d, a], [a, back(a), back(b), b], [back(b), back(c), c]);
  s.hidden.push([d, back(d)], [back(d), back(c)], [back(d), back(a)]);
  const front = middle(a, c);
  side(s, d, c, length, front);
  side(s, a, d, tall, front);
  side(s, c, back(c), width, front);
}

function solid(shape: ExamPaperShape): Sketch {
  const s = sketch();
  const m = shape.measures;
  switch (shape.kind) {
    case 'cube':
      box(s, m.edge, undefined, undefined, 1, 1);
      return s;
    case 'cuboid':
      box(s, m.length, m.width, m.height, share(m, 'length', 'height', 0.6, 0.25, 2), share(m, 'length', 'width', 0.45, 0.15, 1.2));
      return s;
    case 'cylinder': {
      const radius = measureLength(m.radius) ?? (measureLength(m.diameter) ?? 0) / 2;
      const tall = measureLength(m.height);
      const h = clamp(radius && tall ? tall / radius : 1.8, 0.5, 4);
      const ry = 0.32;
      const top = point(0, 0);
      const bottom = point(0, h);
      const front = arc(bottom, 1, ry, 0, Math.PI);
      s.faces.push([point(1, 0), point(1, h), ...front.slice(1, -1), point(-1, h), point(-1, 0)], arc(top, 1, ry, 0, 2 * Math.PI, 72));
      s.lines.push(arc(top, 1, ry, 0, 2 * Math.PI, 72), front, [point(-1, 0), point(-1, h)], [point(1, 0), point(1, h)]);
      s.hidden.push(arc(bottom, 1, ry, Math.PI, 2 * Math.PI));
      // A diameter across the top; a radius along it, or towards the front when the diameter is there too.
      const diameter = m.diameter?.trim();
      const along = diameter ? point(Math.cos(0.9), ry * Math.sin(0.9)) : point(1, 0);
      // Their measures outside the top, clear of its outline: the diameter above it, the radius past its end.
      if (diameter) {
        s.lines.push([point(-1, 0), point(1, 0)]);
        note(s, point(0, -ry), point(0, -1), diameter);
      }
      if (m.radius?.trim()) {
        s.lines.push([top, along]);
        note(s, along, diameter ? point(0.5, 1) : point(1, 0), m.radius);
      }
      if (m.diameter?.trim() || m.radius?.trim()) s.dots.push(top);
      side(s, point(-1, 0), point(-1, h), m.height, point(0, h / 2));
      return s;
    }
    case 'pyramid': {
      const depth = point(0.5 * Math.SQRT1_2, -0.5 * Math.SQRT1_2);
      const [a, b] = [point(0, 0), point(1, 0)];
      const [c, d] = [point(1 + depth.x, depth.y), point(depth.x, depth.y)];
      const foot = middle(a, c);
      const apex = point(foot.x, foot.y - share(m, 'base', 'height', 1.1, 0.5, 2.2));
      s.faces.push([apex, a, b], [apex, b, c]);
      s.lines.push([a, b, c], [apex, a], [apex, b], [apex, c]);
      s.hidden.push([a, d, c], [apex, d]);
      side(s, a, b, m.base, apex);
      if (m.height?.trim()) {
        s.hidden.push([apex, foot]);
        // Left of the height, where the front face is wider.
        note(s, middle(apex, foot), point(-1, 0), m.height);
      }
      return s;
    }
    case 'cone': {
      const h = share(m, 'radius', 'height', 2, 0.8, 4);
      const c = point(0, 0);
      const apex = point(0, -h);
      const front = arc(c, 1, 0.3, 0, Math.PI);
      s.faces.push([apex, ...front.reverse()]);
      s.lines.push(arc(c, 1, 0.3, 0, Math.PI), [point(-1, 0), apex, point(1, 0)]);
      s.hidden.push(arc(c, 1, 0.3, Math.PI, 2 * Math.PI));
      if (m.height?.trim()) {
        s.hidden.push([apex, c]);
        note(s, middle(apex, c), point(1, 0), m.height);
      }
      if (m.radius?.trim()) {
        s.lines.push([c, point(1, 0)]);
        s.dots.push(c);
        note(s, point(1, 0), point(1, 0), m.radius);
      }
      return s;
    }
    default:
      return s;
  }
}

type Placed = { x0: number; y0: number; x1: number; y1: number; piece: ExamPaperShapePiece; facing: ExamPaperShapeSide };

/** Each piece's frame, the first at the origin and each next one against the one before it, on its side and lined up as asked. */
export function placePieces(pieces: readonly ExamPaperShapePiece[]): Placed[] {
  const placed: Placed[] = [];
  pieces.forEach((piece, index) => {
    const facing: ExamPaperShapeSide = index ? piece.side : 'top';
    const upright = facing === 'top' || facing === 'bottom';
    // A half circle is half as deep as its diameter, which lies along the side it stands on.
    const w = piece.kind === 'half_circle' && !upright ? piece.down / 2 : piece.across;
    const h = piece.kind === 'half_circle' && upright ? piece.across / 2 : piece.down;
    const before = placed[piece.to !== undefined && piece.to < index ? piece.to : index - 1];
    if (!before) {
      placed.push({ x0: 0, y0: 0, x1: w, y1: h, piece, facing });
      return;
    }
    const along = (start: number, end: number, size: number) =>
      piece.align === 'start' ? start : piece.align === 'end' ? end - size : (start + end - size) / 2;
    if (upright) {
      const x0 = along(before.x0, before.x1, w);
      const y0 = facing === 'top' ? before.y0 - h : before.y1;
      placed.push({ x0, y0, x1: x0 + w, y1: y0 + h, piece, facing });
    } else {
      const y0 = along(before.y0, before.y1, h);
      const x0 = facing === 'left' ? before.x0 - w : before.x1;
      placed.push({ x0, y0, x1: x0 + w, y1: y0 + h, piece, facing });
    }
  });
  return placed;
}

const EPSILON = 1e-6;
const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0) > EPSILON;

/** Whether one side of a piece lies against another piece. */
function against(placed: readonly Placed[], index: number, edge: ExamPaperShapeSide) {
  const p = placed[index];
  return placed.some((other, at) => at !== index && (
    edge === 'bottom' ? Math.abs(other.y0 - p.y1) < EPSILON && overlap(p.x0, p.x1, other.x0, other.x1)
      : edge === 'top' ? Math.abs(other.y1 - p.y0) < EPSILON && overlap(p.x0, p.x1, other.x0, other.x1)
        : edge === 'right' ? Math.abs(other.x0 - p.x1) < EPSILON && overlap(p.y0, p.y1, other.y0, other.y1)
          : Math.abs(other.x1 - p.x0) < EPSILON && overlap(p.y0, p.y1, other.y0, other.y1)));
}

function joined(shape: ExamPaperShape): Sketch {
  const s = sketch();
  const placed = placePieces(shape.pieces);
  placed.forEach(({ x0, y0, x1, y1, piece, facing }, index) => {
    const [tl, tr, br, bl] = [point(x0, y0), point(x1, y0), point(x1, y1), point(x0, y1)];
    const inside = middle(tl, br);
    if (piece.kind === 'rectangle') {
      const corners = [tl, tr, br, bl];
      outline(s, corners);
      if (Math.abs(piece.across - piece.down) < EPSILON) ticks(s, corners);
      // Each measure on a side no other piece stands against: below or above, right or left.
      const across = !against(placed, index, 'bottom') ? [bl, br] : !against(placed, index, 'top') ? [tl, tr] : null;
      const down = !against(placed, index, 'right') ? [tr, br] : !against(placed, index, 'left') ? [tl, bl] : null;
      if (across) side(s, across[0], across[1], piece.acrossLabel, inside);
      else note(s, inside, point(0, 0), piece.acrossLabel);
      if (down) side(s, down[0], down[1], piece.downLabel, inside);
      // Pieces on both sides (a half circle at each end): inside, along its right side.
      else note(s, middle(tr, br), point(-1, 0), piece.downLabel);
      return;
    }
    if (piece.kind === 'triangle') {
      // Its base on the side it shares, its tip away from the piece before it.
      const [base, tip] = facing === 'top' ? [[bl, br], middle(tl, tr)]
        : facing === 'bottom' ? [[tl, tr], middle(bl, br)]
          : facing === 'left' ? [[tr, br], middle(tl, bl)]
            : [[tl, bl], middle(tr, br)];
      outline(s, [base[0], base[1], tip]);
      const foot = middle(base[0], base[1]);
      if (index === 0) side(s, base[0], base[1], piece.acrossLabel, tip);
      const label = facing === 'top' || facing === 'bottom' ? piece.downLabel : piece.acrossLabel;
      if (label.trim()) {
        s.hidden.push([tip, foot]);
        note(s, middle(tip, foot), facing === 'top' || facing === 'bottom' ? point(1, 0) : point(0, -1), label);
      }
      return;
    }
    // A half circle: its diameter on the side it shares, the curve away from the piece before it.
    const upright = facing === 'top' || facing === 'bottom';
    const c = facing === 'top' ? middle(bl, br) : facing === 'bottom' ? middle(tl, tr) : facing === 'left' ? middle(tr, br) : middle(tl, bl);
    const r = upright ? (x1 - x0) / 2 : (y1 - y0) / 2;
    const [from, to] = facing === 'top' ? [Math.PI, 2 * Math.PI] : facing === 'bottom' ? [0, Math.PI] : facing === 'left' ? [Math.PI / 2, 1.5 * Math.PI] : [-Math.PI / 2, Math.PI / 2];
    outline(s, arc(c, r, r, from, to));
    const label = upright ? piece.acrossLabel : piece.downLabel;
    note(s, point((c.x + (x0 + x1) / 2) / 2, (c.y + (y0 + y1) / 2) / 2), point(0, 0), label);
  });
  return s;
}

/** A text's width on the paper, about half its size a character (Arial). */
const textWidth = (text: string, size: number, bold: boolean) => text.length * size * (bold ? 0.62 : 0.55);

const round = (value: number) => Math.round(value * 100) / 100;
const path = (points: ShapePoint[], close = false) =>
  points.map((p, index) => `${index ? 'L' : 'M'}${round(p.x)} ${round(p.y)}`).join('') + (close ? 'Z' : '');

/** The sketch at its size on the paper, its measures and letters set off its sides, framed tight with a small margin. */
function finish(s: Sketch, size: number): ShapeDrawing {
  const all = [...s.faces.flat(), ...s.lines.flat(), ...s.hidden.flat(), ...s.dots];
  if (!all.length) return { width: 0, height: 0, faces: [], lines: [], hidden: [], marks: [], dots: [], texts: [] };
  const minX = Math.min(...all.map((p) => p.x));
  const minY = Math.min(...all.map((p) => p.y));
  const span = Math.max(Math.max(...all.map((p) => p.x)) - minX, Math.max(...all.map((p) => p.y)) - minY, EPSILON);
  const k = size / span;
  const at = (p: ShapePoint) => point((p.x - minX) * k, (p.y - minY) * k);

  const texts: ShapeText[] = [];
  const place = (text: string, from: ShapePoint, toward: ShapePoint, corner: boolean, extra = 0) => {
    const font = corner ? SHAPE_STYLE.cornerFont : SHAPE_STYLE.measureFont;
    const d = unit(toward);
    const reach = d.x || d.y ? SHAPE_STYLE.gap + extra + (Math.abs(d.x) * textWidth(text, font, corner)) / 2 + (Math.abs(d.y) * font) / 2 : 0;
    texts.push({ x: from.x + d.x * reach, y: from.y + d.y * reach, text, corner });
  };
  // A side marked equal: its measure stands past the mark.
  const ticked = s.ticks.map(({ a, b }) => middle(at(a), at(b)));
  for (const { a, b, text, inside } of s.sides) {
    const [p, q] = [at(a), at(b)];
    const mid = middle(p, q);
    const marked = ticked.some((t) => Math.hypot(t.x - mid.x, t.y - mid.y) < 0.01);
    let normal = unit(point(-(q.y - p.y), q.x - p.x));
    const towardInside = at(inside);
    if (normal.x * (mid.x - towardInside.x) + normal.y * (mid.y - towardInside.y) < 0) normal = point(-normal.x, -normal.y);
    place(text, mid, normal, false, marked ? SHAPE_STYLE.tick / 2 : 0);
  }
  for (const { at: where, toward, text } of s.notes) place(text, at(where), toward, false);
  for (const { at: where, from, letter } of s.corners) {
    const p = at(where);
    const away = unit(point(p.x - at(from).x, p.y - at(from).y));
    place(letter, p, away.x || away.y ? away : point(-1, -1), true);
  }

  const marks: ShapePoint[][] = [];
  for (const { a, b } of s.ticks) {
    const [p, q] = [at(a), at(b)];
    const mid = middle(p, q);
    const normal = unit(point(-(q.y - p.y), q.x - p.x));
    const half = SHAPE_STYLE.tick / 2;
    marks.push([point(mid.x - normal.x * half, mid.y - normal.y * half), point(mid.x + normal.x * half, mid.y + normal.y * half)]);
  }
  for (const { at: corner, u, v } of s.rightAngles) {
    const c = at(corner);
    const du = unit(point(at(u).x - c.x, at(u).y - c.y));
    const dv = unit(point(at(v).x - c.x, at(v).y - c.y));
    const r = SHAPE_STYLE.rightAngle;
    marks.push([point(c.x + du.x * r, c.y + du.y * r), point(c.x + (du.x + dv.x) * r, c.y + (du.y + dv.y) * r), point(c.x + dv.x * r, c.y + dv.y * r)]);
  }

  // The frame holds the lines and every text, which extends half its width and half its height around its centre.
  const xs: number[] = [];
  const ys: number[] = [];
  for (const p of [...all.map(at), ...marks.flat()]) { xs.push(p.x); ys.push(p.y); }
  for (const text of texts) {
    const font = text.corner ? SHAPE_STYLE.cornerFont : SHAPE_STYLE.measureFont;
    const half = textWidth(text.text, font, text.corner) / 2;
    xs.push(text.x - half, text.x + half);
    ys.push(text.y - font / 2, text.y + font / 2);
  }
  const left = Math.min(...xs) - SHAPE_STYLE.margin;
  const top = Math.min(...ys) - SHAPE_STYLE.margin;
  const shift = (p: ShapePoint) => point(p.x - left, p.y - top);
  const shifted = (points: ShapePoint[]) => points.map(shift);
  return {
    width: round(Math.max(...xs) + SHAPE_STYLE.margin - left),
    height: round(Math.max(...ys) + SHAPE_STYLE.margin - top),
    faces: s.faces.map((points) => path(shifted(points.map(at)), true)),
    lines: s.lines.map((points) => path(shifted(points.map(at)))),
    hidden: s.hidden.map((points) => path(shifted(points.map(at)))),
    marks: marks.map((points) => path(shifted(points))),
    dots: s.dots.map((p) => shift(at(p))),
    texts: texts.map((text) => ({ ...text, x: round(text.x - left), y: round(text.y - top) })),
  };
}

const SOLIDS: readonly ExamPaperShapeKind[] = ['cube', 'cuboid', 'cylinder', 'pyramid', 'cone'];

/** A bank shape as the paper prints it. */
export function drawShape(shape: ExamPaperShape): ShapeDrawing {
  const size = clamp(shape.size || EXAM_PAPER_SHAPE_SIZE, EXAM_PAPER_LIMITS.shapeSizeMin, EXAM_PAPER_LIMITS.shapeSizeMax);
  const s = shape.kind === 'joined' ? joined(shape) : SOLIDS.includes(shape.kind) ? solid(shape) : flat(shape);
  return finish(s, size);
}

/** A joined shape's first pieces: a rectangle with a square on it, lined up on the right, as a paper often has. */
export const STARTING_PIECES: readonly ExamPaperShapePiece[] = [
  { kind: 'rectangle', across: 6, down: 4, acrossLabel: '', downLabel: '', side: 'top', align: 'center' },
  { kind: 'rectangle', across: 3, down: 3, acrossLabel: '', downLabel: '', side: 'top', align: 'end' },
];

/** A new shape of a kind: no measure, no letter, at the usual size. */
export function emptyShape(kind: ExamPaperShapeKind = 'rectangle'): ExamPaperShape {
  return { kind, measures: {}, corners: '', pieces: kind === 'joined' ? STARTING_PIECES.map((piece) => ({ ...piece })) : [], size: EXAM_PAPER_SHAPE_SIZE };
}

/**
 * The shape as another kind: the measures both kinds print are kept, and so
 * are the letters while it stays flat; a joined shape keeps its pieces.
 */
export function changeShapeKind(shape: ExamPaperShape, kind: ExamPaperShapeKind): ExamPaperShape {
  const named: readonly ExamPaperShapeMeasure[] = EXAM_PAPER_SHAPE_MEASURES[kind];
  const measures = Object.fromEntries(Object.entries(shape.measures).filter(([name]) => named.includes(name as ExamPaperShapeMeasure)));
  return {
    ...shape,
    kind,
    measures,
    corners: LETTERED_SHAPES.includes(kind) ? shape.corners : '',
    pieces: kind === 'joined' ? (shape.pieces.length ? shape.pieces : STARTING_PIECES.map((piece) => ({ ...piece }))) : [],
  };
}
