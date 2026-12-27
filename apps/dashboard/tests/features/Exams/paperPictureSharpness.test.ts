import { describe, expect, it } from 'bun:test';
import { cellPictureSides, redrawnWidth } from '@/features/Exams/paper/config/paperImage';

/** The longer side najm-editor's `redrawPicture` draws for a width asked in millimetres: 200 dots to the inch. */
const drawn = (width: number) => Math.ceil(width / (25.4 / 200));
const dpi = (pixels: number, mm: number) => pixels / (mm / 25.4);

describe('how sharp a Word table’s picture is kept', () => {
  it('a tall diagram is as sharp as it prints, by its height', () => {
    // The nervous system of the 6ème paper, 884 × 1599, printed 48 mm wide.
    const side = drawn(redrawnWidth(48, { width: 884, height: 1599 }));
    expect(dpi(side, 48 * (1599 / 884))).toBeCloseTo(300, -1);
  });

  it('a wide one by its width', () => {
    expect(dpi(drawn(redrawnWidth(100, { width: 1600, height: 800 })), 100)).toBeCloseTo(300, -1);
  });

  it('a cut one by the part of it that shows', () => {
    // Half its width gone, a square is twice as high as it is wide.
    const crop = { left: 25, top: 0, right: 25, bottom: 0 };
    expect(redrawnWidth(40, { width: 1000, height: 1000 }, crop)).toBeCloseTo(redrawnWidth(80, { width: 1000, height: 1000 }));
  });

  it('one put in a cell by hand is first tried no less sharp than it prints', () => {
    expect(cellPictureSides(48, 0.55)[0]).toBe(1200);
    expect(cellPictureSides(48, 2)[0]).toBe(700);
    expect(cellPictureSides(10, 1)).toEqual([200]);
    // Then smaller, until it is light enough.
    expect(cellPictureSides(48, 0.55)).toEqual([1200, 900, 700, 500, 400, 300, 200]);
  });
});
