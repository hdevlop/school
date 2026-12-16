import { describe, expect, it } from 'bun:test';
import { createQuestion, questionIssues } from '@/features/Exams/paper/config/examPaperModel';
import {
  axisRange, axisSegment, figureAxis, figureShapes, keptOnFrame, middleAxis, mirrorPoint, mirrorShapes, parseShapes, shapeAt, shifted,
  simplifyStroke, writeShapes,
} from '@/features/Exams/paper/config/paperMath';

describe('a figure axis that turns', () => {
  it('reads a paper saved before the axis could turn as a vertical axis', () => {
    expect(figureAxis({ axis: 16 })).toEqual({ direction: 'vertical', at: 16 });
    expect(figureAxis({ axis: null, axisDirection: 'horizontal' })).toBeNull();
    expect(figureAxis({ axis: 5, axisDirection: 'diagonal_up' })).toEqual({ direction: 'diagonal_up', at: 5 });
  });

  it('mirrors a point across each direction, onto the squares corners', () => {
    const point = { x: 3, y: 1 };
    expect(mirrorPoint(point, { direction: 'vertical', at: 8 })).toEqual({ x: 13, y: 1 });
    expect(mirrorPoint(point, { direction: 'horizontal', at: 4 })).toEqual({ x: 3, y: 7 });
    // x − y = 0: the diagonal from the top left corner swaps across and down.
    expect(mirrorPoint(point, { direction: 'diagonal_down', at: 0 })).toEqual({ x: 1, y: 3 });
    // x + y = 10
    expect(mirrorPoint(point, { direction: 'diagonal_up', at: 10 })).toEqual({ x: 9, y: 7 });
    // A point on the axis stays where it is.
    expect(mirrorPoint({ x: 6, y: 4 }, { direction: 'diagonal_up', at: 10 })).toEqual({ x: 6, y: 4 });
  });

  it('mirrors twice back to the shape', () => {
    const { shapes } = parseShapes('A 2,1 B 5,1 C 5,3 A');
    for (const direction of ['vertical', 'horizontal', 'diagonal_down', 'diagonal_up'] as const) {
      const axis = { direction, at: 6 };
      expect(mirrorShapes(mirrorShapes(shapes, axis), axis)[0].points.map(({ x, y }) => [x, y])).toEqual([[2, 1], [5, 1], [5, 3]]);
    }
    // A number is still a vertical axis's column.
    expect(mirrorShapes(shapes, 8)[0].points[0]).toEqual({ label: 'A′', x: 14, y: 1 });
  });

  it('draws the axis from edge to edge, and nothing outside the frame', () => {
    expect(axisSegment({ direction: 'vertical', at: 16 }, 32, 10)).toMatchObject({ from: { x: 16, y: 0 }, to: { x: 16, y: 10 } });
    expect(axisSegment({ direction: 'horizontal', at: 5 }, 32, 10)).toMatchObject({ from: { x: 0, y: 5 }, to: { x: 32, y: 5 } });
    // Falling from column 4 on the top edge: to the bottom edge, or to the right edge first.
    expect(axisSegment({ direction: 'diagonal_down', at: 4 }, 32, 10)).toMatchObject({ from: { x: 4, y: 0 }, to: { x: 14, y: 10 } });
    expect(axisSegment({ direction: 'diagonal_down', at: 28 }, 32, 10)).toMatchObject({ to: { x: 32, y: 4 } });
    expect(axisSegment({ direction: 'diagonal_up', at: 6 }, 32, 10)).toMatchObject({ from: { x: 6, y: 0 }, to: { x: 0, y: 6 } });
    expect(axisSegment({ direction: 'horizontal', at: 10 }, 32, 10)).toBeNull();
    expect(axisSegment({ direction: 'vertical', at: 0 }, 32, 10)).toBeNull();
    expect(axisSegment({ direction: 'diagonal_down', at: 2.5 }, 32, 10)).toBeNull();
  });

  it('puts a new or turned axis through the middle, inside its range', () => {
    expect(middleAxis('vertical', 32, 10)).toBe(16);
    expect(middleAxis('horizontal', 32, 10)).toBe(5);
    expect(middleAxis('diagonal_down', 32, 10)).toBe(11);
    expect(middleAxis('diagonal_up', 32, 10)).toBe(21);
    // A tall frame: the falling diagonal through the middle would start left of the frame.
    expect(middleAxis('diagonal_down', 6, 20)).toBe(0);
    expect(axisRange('diagonal_up', 32, 10)).toEqual({ min: 1, max: 32 });
  });
});

describe('what only the answer key draws', () => {
  it('reads the key against the paper: a label alone names the paper point', () => {
    const read = figureShapes({ shapes: 'A 2,8 B 10,8 C 6,2 A', keyShapes: 'C H 6,8' });
    expect(read.keyErrors).toEqual([]);
    expect(read.keyShapes[0].points).toEqual([{ label: 'C', x: 6, y: 2 }, { label: 'H', x: 6, y: 8 }]);
    // A papers saved before the key has none.
    expect(figureShapes({ shapes: 'A 1,1' })).toMatchObject({ keyShapes: [], keyErrors: [] });
    expect(figureShapes({ shapes: '', keyShapes: 'C H 6,8' }).keyErrors).toEqual([1]);
  });

  it('flags a figure whose key cannot be read, as one whose paper cannot', () => {
    const figure = createQuestion('figure', { prompt: 'Trace la hauteur issue de C.' });
    expect(questionIssues({ ...figure, figure: { ...figure.figure, shapes: 'A 2,8 B 10,8 C 6,2 A', keyShapes: 'C H 6,8' } })).not.toContain('shapes');
    expect(questionIssues({ ...figure, figure: { ...figure.figure, shapes: 'A 2,8', keyShapes: 'Z H 6,8' } })).toContain('shapes');
  });
});

describe('words written on a figure', () => {
  it('reads and writes them as quoted words and a place', () => {
    const { shapes, errors } = parseShapes('A 1,1 B 5,1\n"3 cm" 3,2\n"(d) // (AB)" 4,6');
    expect(errors).toEqual([]);
    expect(shapes[1]).toEqual({ points: [{ label: '', x: 3, y: 2 }], closed: false, text: '3 cm' });
    // Brackets inside the words are words, never a line's name.
    expect(shapes[2].text).toBe('(d) // (AB)');
    expect(shapes[2].name).toBeUndefined();
    expect(writeShapes(shapes)).toBe('A 1,1 B 5,1\n"3 cm" 3,2\n"(d) // (AB)" 4,6');
  });

  it('writes a straight quote typed inside as a curly one, and drops emptied words', () => {
    const text = writeShapes([
      { points: [{ label: '', x: 2, y: 2 }], closed: false, text: 'le "milieu"' },
      { points: [{ label: '', x: 4, y: 4 }], closed: false, text: '  ' },
    ]);
    expect(text).toBe('"le ”milieu”" 2,2');
    expect(parseShapes(text).shapes[0].text).toBe('le ”milieu”');
  });

  it('leaves words in place when the key mirrors the shapes', () => {
    const { shapes } = parseShapes('A 1,1 B 3,1\n"Figure 1" 2,4');
    expect(mirrorShapes(shapes, 8)).toHaveLength(1);
  });
});

describe('strokes drawn by hand', () => {
  it('reads and writes a stroke as "~" and its points', () => {
    const { shapes, errors } = parseShapes('A 1,1 B 4,1\n~ 2.5,3 2.8,3.4 3.1,3.6');
    expect(errors).toEqual([]);
    expect(shapes[1]).toEqual({ closed: false, free: true, points: [{ label: '', x: 2.5, y: 3 }, { label: '', x: 2.8, y: 3.4 }, { label: '', x: 3.1, y: 3.6 }] });
    expect(writeShapes(shapes)).toBe('A 1,1 B 4,1\n~ 2.5,3 2.8,3.4 3.1,3.6');
    // One point, or a word among the points, cannot be read.
    expect(parseShapes('~ 2,3').errors).toEqual([1]);
    expect(parseShapes('~ 2,3 x 4,5').errors).toEqual([1]);
  });

  it('thins a stroke: a straight run is one segment, each point at a tenth of a square', () => {
    const straight = Array.from({ length: 20 }, (_, at) => ({ x: 1 + at * 0.1, y: 2 + at * 0.1 }));
    expect(simplifyStroke(straight)).toEqual([{ label: '', x: 1, y: 2 }, { label: '', x: 2.9, y: 3.9 }]);
    const corner = [{ x: 0, y: 0 }, { x: 1, y: 0.01 }, { x: 2, y: 0 }, { x: 2.01, y: 1 }, { x: 2, y: 2 }];
    expect(simplifyStroke(corner).map(({ x, y }) => [x, y])).toEqual([[0, 0], [2, 0], [2, 2]]);
  });

  it('mirrors a stroke as a stroke', () => {
    expect(mirrorShapes(parseShapes('~ 1,1 2,2').shapes, 5)[0]).toMatchObject({ free: true, points: [{ x: 9, y: 1 }, { x: 8, y: 2 }] });
  });
});

describe('moving a whole shape', () => {
  const frame = { columns: 20, rows: 10 };
  const { shapes } = parseShapes('A 2,2 B 6,2 C 6,5 A\nC D 9,5\n~ 12,1 14,3\n"3 cm" 4,8');

  it('finds the shape under the pointer: inside a closed one, along the sides of the others, words by their box', () => {
    expect(shapeAt(shapes, { x: 4, y: 3 }, frame)).toBe(0);
    expect(shapeAt(shapes, { x: 7.5, y: 5.2 }, frame)).toBe(1);
    expect(shapeAt(shapes, { x: 13, y: 2.1 }, frame)).toBe(2);
    expect(shapeAt(shapes, { x: 4.5, y: 8.2 }, frame)).toBe(3);
    expect(shapeAt(shapes, { x: 17, y: 8 }, frame)).toBe(-1);
  });

  it('moves the shape and every shape sharing its named points', () => {
    const next = shifted(shapes, shapes[0], 1, 2);
    expect(next[0].points.map(({ x, y }) => [x, y])).toEqual([[3, 4], [7, 4], [7, 7]]);
    // [CD] keeps C with the triangle; D stays.
    expect(next[1].points.map(({ x, y }) => [x, y])).toEqual([[7, 7], [9, 5]]);
    expect(writeShapes(shifted(shapes, shapes[3], -1, 0)).split('\n')[3]).toBe('"3 cm" 3,8');
  });

  it('keeps the shape on the frame', () => {
    expect(keptOnFrame(shapes[0], -5, 9, frame)).toEqual({ x: -2, y: 5 });
    expect(keptOnFrame(shapes[2], 10, -3, frame)).toEqual({ x: 6, y: -1 });
  });
});

describe('points drawn without names', () => {
  it('keeps a shape of unnamed points closed, written by its first place again', () => {
    const triangle = { points: [{ label: '', x: 1, y: 1 }, { label: '', x: 5, y: 1 }, { label: '', x: 3, y: 4 }], closed: true };
    const text = writeShapes([triangle]);
    expect(text).toBe('1,1 5,1 3,4 1,1');
    const { shapes, errors } = parseShapes(text);
    expect(errors).toEqual([]);
    expect(shapes).toEqual([triangle]);
    // An open line of unnamed points stays open, and a named shape closes as before.
    expect(parseShapes('1,1 5,1').shapes[0].closed).toBe(false);
    expect(parseShapes('A 2,1 B 5,1 C 5,3 A').shapes[0]).toMatchObject({ closed: true });
    // Two unnamed points on the same place are not a closed shape of one side.
    expect(parseShapes('1,1 5,1 1,1').shapes[0].closed).toBe(false);
  });
});
