import { describe, expect, it } from 'bun:test';
import { EXAM_PAPER_SHAPE_MEASURES, EXAM_PAPER_SHAPE_VALUES, type ExamPaperShape } from '@sms/contracts';
import { createQuestion } from '@/features/Exams/paper/config/examPaperModel';
import { importedQuestion } from '@/features/Exams/paper/config/paperImport';
import {
  changeShapeKind, cornerLetters, drawShape, emptyShape, measureLength, placePieces, SHAPE_STYLE, STARTING_PIECES, type ShapeDrawing,
} from '@/features/Exams/paper/config/paperShapes';

const shape = (change: Partial<ExamPaperShape>): ExamPaperShape => ({ ...emptyShape(), ...change });

/** Every number a path holds, as x, y pairs. */
function pathPoints(drawing: ShapeDrawing) {
  return [...drawing.faces, ...drawing.lines, ...drawing.hidden].flatMap((d) =>
    [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/gu)].map((match) => ({ x: Number(match[1]), y: Number(match[2]) })));
}
function extent(drawing: ShapeDrawing) {
  const points = pathPoints(drawing);
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
}

describe('a shape’s measures', () => {
  it('read as lengths in millimetres when they name a unit, French or Arabic, else as their number', () => {
    expect(measureLength('14 dm')).toBe(1400);
    expect(measureLength('3,5 cm')).toBe(35);
    expect(measureLength('2 m')).toBe(2000);
    expect(measureLength('8 سم')).toBe(80);
    expect(measureLength('12')).toBe(12);
    expect(measureLength('x')).toBeNull();
    expect(measureLength('0 cm')).toBeNull();
  });

  it('give a rectangle its proportions when their units agree, within bounds a pupil can read', () => {
    const half = extent(drawShape(shape({ kind: 'rectangle', measures: { length: '10 cm', width: '5 cm' }, size: 60 })));
    expect(half.width).toBeCloseTo(60, 0);
    expect(half.height).toBeCloseTo(30, 0);
    // 2 m by 80 cm is 0.4 once both are millimetres.
    const mixed = extent(drawShape(shape({ kind: 'rectangle', measures: { length: '2 m', width: '80 cm' }, size: 50 })));
    expect(mixed.height / mixed.width).toBeCloseTo(0.4, 2);
    // A sliver stays a rectangle.
    const thin = extent(drawShape(shape({ kind: 'rectangle', measures: { length: '1 km', width: '1 mm' }, size: 50 })));
    expect(thin.height / thin.width).toBeCloseTo(0.25, 2);
  });

  it('take a corner’s letter with its primes', () => {
    expect(cornerLetters('ABCD')).toEqual(['A', 'B', 'C', 'D']);
    expect(cornerLetters("A'B'C")).toEqual(["A'", "B'", 'C']);
  });
});

describe('every shape in the bank', () => {
  it('draws within its size, every measure printed once and every letter of a flat shape', () => {
    for (const kind of EXAM_PAPER_SHAPE_VALUES) {
      const measures = Object.fromEntries(EXAM_PAPER_SHAPE_MEASURES[kind].map((name, index) => [name, `${index + 3} cm`]));
      const drawing = drawShape(shape({ kind, measures, corners: 'ABCD', pieces: kind === 'joined' ? STARTING_PIECES.map((piece) => ({ ...piece, acrossLabel: '6 m' })) : [], size: 50 }));
      const { width, height } = extent(drawing);
      expect(Math.max(width, height)).toBeCloseTo(50, 0);
      expect(drawing.width).toBeGreaterThan(width);
      expect(drawing.height).toBeGreaterThan(height);
      for (const value of Object.values(measures)) expect(drawing.texts.filter((text) => text.text === value)).toHaveLength(1);
      for (const text of drawing.texts) {
        expect(Number.isFinite(text.x) && Number.isFinite(text.y)).toBe(true);
        // Inside the frame, which holds it.
        expect(text.x).toBeGreaterThan(0);
        expect(text.y).toBeGreaterThan(0);
        expect(text.x).toBeLessThan(drawing.width);
        expect(text.y).toBeLessThan(drawing.height);
      }
      const letters = drawing.texts.filter((text) => text.corner).length;
      expect(letters).toBe(['square', 'rectangle', 'parallelogram', 'trapezoid', 'rhombus'].includes(kind) ? 4 : ['triangle', 'right_triangle', 'circle'].includes(kind) ? 3 : 0);
    }
  });

  it('dashes a solid’s hidden edges and a height', () => {
    expect(drawShape(shape({ kind: 'cuboid' })).hidden).toHaveLength(3);
    expect(drawShape(shape({ kind: 'triangle' })).hidden).toHaveLength(0);
    expect(drawShape(shape({ kind: 'triangle', measures: { height: '4 cm' } })).hidden).toHaveLength(1);
  });
});

describe('a joined shape', () => {
  // The figure of a 6ème paper: a 14 dm by 9 dm rectangle, a square of 7 dm on top of it, lined up on the right.
  const figure = shape({
    kind: 'joined',
    pieces: [
      { kind: 'rectangle', across: 14, down: 9, acrossLabel: '14 dm', downLabel: '9 dm', side: 'top', align: 'center' },
      { kind: 'rectangle', across: 7, down: 7, acrossLabel: '', downLabel: '7 dm', side: 'top', align: 'end' },
    ],
  });

  it('stands each piece against the one before it, lined up as asked', () => {
    const [rectangle, square] = placePieces(figure.pieces);
    expect(rectangle).toMatchObject({ x0: 0, y0: 0, x1: 14, y1: 9 });
    expect(square).toMatchObject({ x0: 7, y0: -7, x1: 14, y1: 0 });
    const [, left] = placePieces([figure.pieces[0], { ...figure.pieces[1], side: 'left', align: 'start' }]);
    expect(left).toMatchObject({ x0: -7, y0: 0, x1: 0, y1: 7 });
    const [, roof] = placePieces([figure.pieces[0], { ...figure.pieces[1], kind: 'half_circle', across: 14, align: 'center' }]);
    expect(roof).toMatchObject({ x0: 0, y0: -7, x1: 14, y1: 0 });
    // A half circle at each end of the rectangle: the second one stands against the first piece.
    const end = { ...figure.pieces[1], kind: 'half_circle' as const, across: 9, down: 9, align: 'center' as const };
    const [, right, left2] = placePieces([figure.pieces[0], { ...end, side: 'right' }, { ...end, side: 'left', to: 0 }]);
    expect(right).toMatchObject({ x0: 14, y0: 0, x1: 18.5, y1: 9 });
    expect(left2).toMatchObject({ x0: -4.5, y0: 0, x1: 0, y1: 9 });
  });

  it('prints each measure off a side no other piece stands against, and marks the square’s equal sides', () => {
    const drawing = drawShape(figure);
    const at = (text: string) => drawing.texts.find((item) => item.text === text)!;
    const { width, height } = extent(drawing);
    // 14 dm under the rectangle, 9 dm on its right, 7 dm on the square's right: below and right of the middle.
    expect(at('14 dm').y).toBeGreaterThan(height);
    expect(at('9 dm').x).toBeGreaterThan(width);
    expect(at('7 dm').x).toBeGreaterThan(width);
    expect(at('7 dm').y).toBeLessThan(at('9 dm').y);
    expect(drawing.marks).toHaveLength(4);
  });
});

describe('a shape in the editor', () => {
  it('keeps what both kinds print when its kind changes, its letters while it stays flat', () => {
    const triangle = shape({ kind: 'triangle', measures: { base: '6 cm', height: '4 cm', left: '5 cm' }, corners: 'ABC' });
    expect(changeShapeKind(triangle, 'parallelogram')).toMatchObject({ kind: 'parallelogram', measures: { base: '6 cm', height: '4 cm' }, corners: 'ABC', pieces: [] });
    expect(changeShapeKind(triangle, 'pyramid')).toMatchObject({ measures: { base: '6 cm', height: '4 cm' }, corners: '' });
    expect(changeShapeKind(triangle, 'joined').pieces).toEqual(STARTING_PIECES.map((piece) => ({ ...piece })));
  });

  it('comes from the import on the question, which has no picture then', () => {
    const imported = importedQuestion({
      type: 'problem', prompt: 'Calcule.', points: 2, choices: [], expected: '', lines: 0, sentences: [], pairs: [],
      table: { columns: [], rows: [] }, example: false, mark: 'underline', match: 'line', chart: 'read', figure: null, picture: null,
      shape: shape({ kind: 'cuboid', measures: { length: '8 dm' } }), underline: [], order: [], review: 'shape',
    });
    expect(imported.shape).toMatchObject({ kind: 'cuboid', measures: { length: '8 dm' } });
    expect(imported.image).toBeUndefined();
    expect(imported.review).toBe('shape');
    expect(createQuestion('problem').shape).toBeUndefined();
    expect(SHAPE_STYLE.measureFont).toBeGreaterThan(3);
  });
});
