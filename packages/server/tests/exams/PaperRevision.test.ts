import { describe, expect, it } from 'bun:test';
import { nextPaperSave, paperRevisionFits } from '../../src/modules/exams/paperRevision';

const ONE = '2026-12-29 10:00:00.123', TWO = '2026-12-29 10:05:00', rows = (...saves: (string | null)[]) => saves.map((updatedAt) => ({ updatedAt }));

describe('a paper saved over the save it came from, and no other', () => {
  it('fits its own save, on every section', () => {
    expect(paperRevisionFits(rows(ONE), { updatedAt: ONE })).toBe(true);
    expect(paperRevisionFits(rows(ONE, ONE), { updatedAt: ONE })).toBe(true);
    expect(paperRevisionFits(rows(TWO), { updatedAt: ONE })).toBe(false);
    expect(paperRevisionFits(rows(ONE, TWO), { updatedAt: ONE })).toBe(false);
  });

  it('writes a section without a paper, but brings back none that was taken away', () => {
    expect(paperRevisionFits(rows(ONE, null), { updatedAt: ONE })).toBe(true);
    expect(paperRevisionFits(rows(null), { updatedAt: null })).toBe(true);
    expect(paperRevisionFits(rows(null, null), { updatedAt: ONE })).toBe(false);
    expect(paperRevisionFits(rows(ONE), { updatedAt: null })).toBe(false);
  });

  it('replaces only the other saves the writer named', () => {
    expect(paperRevisionFits(rows(ONE, TWO), { updatedAt: ONE, over: [TWO] })).toBe(true);
    expect(paperRevisionFits(rows(ONE, '2026-12-29 11:00:00'), { updatedAt: ONE, over: [TWO] })).toBe(false);
  });

  it('takes a page opened before the check at its word', () => {
    expect(paperRevisionFits(rows(TWO), {})).toBe(true);
  });

  it('gives each save a later time than the one it replaces, whatever the clock says', () => {
    const at = Date.parse('2026-12-29T10:00:00.123Z');
    expect(nextPaperSave(rows(ONE, null), at)).toBe('2026-12-29T10:00:00.124Z');
    expect(nextPaperSave(rows(TWO), at)).toBe('2026-12-29T10:05:00.001Z');
    expect(nextPaperSave(rows(null), at)).toBe('2026-12-29T10:00:00.123Z');
  });
});
