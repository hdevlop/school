import { describe, expect, it } from 'bun:test';
import { examStatusOn } from '../src/examStatus';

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
