import { describe, expect, it } from 'bun:test';
import { dutyTurnIndex, weekStartOf } from '../src/routines';

describe('gate duty turns', () => {
  it('finds the Monday of any day in the week', () => {
    expect(weekStartOf('2026-09-07')).toBe('2026-09-07'); // Monday
    expect(weekStartOf('2026-09-11')).toBe('2026-09-07'); // Friday
    expect(weekStartOf('2026-09-13')).toBe('2026-09-07'); // Sunday
  });

  it('gives the first staff member the starting week, then alternates week by week', () => {
    expect(dutyTurnIndex('2026-09-07', '2026-09-10', 2)).toBe(0);
    expect(dutyTurnIndex('2026-09-07', '2026-09-17', 2)).toBe(1);
    expect(dutyTurnIndex('2026-09-07', '2026-09-24', 2)).toBe(0);
  });

  it('counts the starting week from any of its days', () => {
    expect(dutyTurnIndex('2026-09-09', '2026-09-14', 2)).toBe(1);
  });

  it('cycles through three or more in order and counts back before the start', () => {
    expect(dutyTurnIndex('2026-09-07', '2026-09-21', 3)).toBe(2);
    expect(dutyTurnIndex('2026-09-07', '2026-08-31', 3)).toBe(2);
  });

  it('keeps one staff member on duty every week', () => {
    expect(dutyTurnIndex('2026-09-07', '2027-03-02', 1)).toBe(0);
    expect(dutyTurnIndex('2026-09-07', '2027-03-02', 0)).toBe(0);
  });

  it('is unaffected by a daylight-saving change between the weeks', () => {
    expect(dutyTurnIndex('2026-10-19', '2026-11-02', 2)).toBe(0);
    expect(dutyTurnIndex('2027-03-22', '2027-04-05', 2)).toBe(0);
  });
});
