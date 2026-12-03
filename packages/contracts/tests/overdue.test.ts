import { describe, expect, it } from 'bun:test';
import { OVERDUE_GRACE_DAYS, isPastOverdueGrace, overdueCutoff } from '../src/overdue';

describe('overdue grace days', () => {
  it('makes an installment late only once it is more than 10 days past due', () => {
    expect(OVERDUE_GRACE_DAYS).toBe(10);
    expect(isPastOverdueGrace('2026-12-01', '2026-12-03')).toBe(false);
    expect(isPastOverdueGrace('2026-12-01', '2026-12-11')).toBe(false);
    expect(isPastOverdueGrace('2026-12-01', '2026-12-12')).toBe(true);
    expect(isPastOverdueGrace('2026-11-01', '2026-12-03')).toBe(true);
  });

  it('counts calendar days across months and years', () => {
    expect(overdueCutoff('2026-12-03')).toBe('2026-11-23');
    expect(overdueCutoff('2027-01-05')).toBe('2026-12-26');
    expect(overdueCutoff('2028-03-05')).toBe('2028-02-24');
    expect(overdueCutoff('2026-12-03T10:00:00.000Z')).toBe('2026-11-23');
  });
});
