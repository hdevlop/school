import { describe, expect, it } from 'bun:test';
import { examPaperStatusOn, examStatusOn } from '../src/examStatus';

describe('an exam\'s status by its day', () => {
  const today = '2026-12-07';
  it('is done once its day has passed, and under way on its day', () => {
    expect(examStatusOn('scheduled', '2026-11-13', today)).toBe('completed');
    expect(examStatusOn('rescheduled', '2026-11-13', today)).toBe('completed');
    expect(examStatusOn('active', '2026-11-13', today)).toBe('completed');
    expect(examStatusOn('scheduled', today, today)).toBe('active');
  });

  it('keeps what was set before its day, and a cancelled or completed exam always', () => {
    expect(examStatusOn('scheduled', '2026-12-20', today)).toBe('scheduled');
    expect(examStatusOn('cancelled', '2026-11-13', today)).toBe('cancelled');
    expect(examStatusOn('completed', '2026-12-20', today)).toBe('completed');
  });
});

describe("an exam paper's status by its exam's day", () => {
  const today = '2026-12-07';
  it("counts a held exam's unpublished or unwritten paper as published", () => {
    expect(examPaperStatusOn('none', 'scheduled', '2026-11-13', today)).toBe('published');
    expect(examPaperStatusOn('draft', 'scheduled', '2026-11-13', today)).toBe('published');
    expect(examPaperStatusOn('draft', 'completed', '2026-12-20', today)).toBe('published');
  });

  it('leaves an exam not yet held, a cancelled one, and a paper changed since publishing as they are', () => {
    expect(examPaperStatusOn('none', 'scheduled', today, today)).toBe('none');
    expect(examPaperStatusOn('draft', 'scheduled', '2026-12-20', today)).toBe('draft');
    expect(examPaperStatusOn('draft', 'cancelled', '2026-11-13', today)).toBe('draft');
    expect(examPaperStatusOn('modified', 'completed', '2026-11-13', today)).toBe('modified');
  });
});
