import 'reflect-metadata';
import { describe, expect, it } from 'bun:test';
import { EXAM_PAPER_SHAPE_SIZE, EXAM_PAPER_SHAPE_VALUES } from '@sms/contracts';
import { EXAM_PAPER_IMPORT_INSTRUCTIONS, EXAM_PAPER_IMPORT_SCHEMA, pieceOf, readImportedPaper } from '../../src/modules/exams/examPaperImport';

const question = (change: Record<string, unknown> = {}) => ({ type: 'problem', instruction: 'Calcule.', points: 2, check: '', lines: [], answerLines: 0, ...change });
const one = (change: Record<string, unknown>) => readImportedPaper({ parts: [{ title: '', questions: [question(change)] }] }).parts[0].questions[0];
const box = { page: 2, left: 60, top: 45, right: 95, bottom: 70 };

describe('a figure the model recognises in the shape bank', () => {
  it('is asked for as a kind from the bank and lines of text, which keep the strict grammar small enough', () => {
    const shape = EXAM_PAPER_IMPORT_SCHEMA.properties.parts.items.properties.questions.items.properties.shape;
    expect(shape.type).toEqual(['object', 'null']);
    expect(shape.properties.kind.enum).toEqual([...EXAM_PAPER_SHAPE_VALUES]);
    expect(shape.properties.measures).toEqual({ type: 'array', items: { type: 'string' } });
    expect(shape.properties.pieces).toEqual({ type: 'array', items: { type: 'string' } });
    // The shape is the editor's reason to check, never the model's.
    const check = EXAM_PAPER_IMPORT_SCHEMA.properties.parts.items.properties.questions.items.properties.check.enum;
    expect(check).not.toContain('shape');
    expect(check).not.toContain('cropped');
    expect(EXAM_PAPER_IMPORT_INSTRUCTIONS).toContain('"rectangle 12 5 | 12 m | 5 m"');
  });

  it('reads a joined figure: each piece, a square’s side from its other one, where it stands and what is printed on it', () => {
    const read = one({
      check: '',
      picture: box,
      shape: { kind: 'joined', measures: [], corners: '', pieces: ['rectangle 14 9 | 14 dm | 9 dm', 'rectangle 7 top end | | 7 dm'] },
    });
    expect(read.shape).toEqual({
      kind: 'joined',
      measures: {},
      corners: '',
      pieces: [
        { kind: 'rectangle', across: 14, down: 9, acrossLabel: '14 dm', downLabel: '9 dm', side: 'top', align: 'center' },
        { kind: 'rectangle', across: 7, down: 7, acrossLabel: '', downLabel: '7 dm', side: 'top', align: 'end' },
      ],
      size: EXAM_PAPER_SHAPE_SIZE,
    });
    // Drawn by the editor: nothing to cut out, and the teacher compares it with the paper.
    expect(read.picture).toBeNull();
    expect(read.review).toBe('shape');
  });

  it('reads a piece’s line leniently: a decimal comma, a kind or side it does not know, no size at all', () => {
    expect(pieceOf('triangle 3,5 2 left start | 3,5 m |')).toMatchObject({ kind: 'triangle', across: 3.5, down: 2, acrossLabel: '3,5 m', downLabel: '', side: 'left', align: 'start' });
    expect(pieceOf('hexagon 4 2 upwards')).toMatchObject({ kind: 'rectangle', side: 'top', align: 'center' });
    expect(pieceOf('rectangle | 4 m | 2 m')).toBeNull();
    expect(pieceOf('rectangle 0 0')).toBeNull();
  });

  it('stands a piece against an earlier one than the piece before it when its line names it', () => {
    // A rectangle with a half circle at each end: the third piece stands against the first.
    expect(pieceOf('half_circle 5 5 left center of 1 | |', 2)).toMatchObject({ kind: 'half_circle', across: 5, down: 5, side: 'left', to: 0 });
    // The piece before it, or a piece after it, is no other piece to name.
    expect(pieceOf('half_circle 5 5 left center of 2', 2)).not.toHaveProperty('to');
    expect(pieceOf('half_circle 5 5 left center of 3', 2)).not.toHaveProperty('to');
    expect(pieceOf('rectangle 4 2 right end of 1', 1)).not.toHaveProperty('to');
  });

  it('keeps the measures its kind prints, the first of each, and the letters alone', () => {
    const read = one({
      shape: { kind: 'cuboid', measures: ['length: 8 dm', 'width : 3 dm', 'height=7 dm', 'radius: 2 dm', 'length: 9 dm', 'no name'], corners: 'A, B, C', pieces: ['rectangle 1 1'] },
    });
    expect(read.shape).toEqual({ kind: 'cuboid', measures: { length: '8 dm', width: '3 dm', height: '7 dm' }, corners: 'ABC', pieces: [], size: EXAM_PAPER_SHAPE_SIZE });
  });

  it('draws none from a kind outside the bank or a joined figure without a piece, and the picture stays to cut', () => {
    const unknown = one({ picture: box, shape: { kind: 'hexagon', measures: [], corners: '', pieces: [] } });
    expect(unknown.shape).toBeNull();
    expect(unknown.picture).toEqual(box);
    const empty = one({ picture: box, shape: { kind: 'joined', measures: [], corners: '', pieces: ['rectangle'] } });
    expect(empty.shape).toBeNull();
    expect(empty.picture).toEqual(box);
  });

  it('keeps the model’s own reason to check before the shape’s', () => {
    const read = one({ check: 'unclear', shape: { kind: 'square', measures: ['side: 4 cm'], corners: '', pieces: [] } });
    expect(read.shape?.measures).toEqual({ side: '4 cm' });
    expect(read.review).toBe('unclear');
  });
});
