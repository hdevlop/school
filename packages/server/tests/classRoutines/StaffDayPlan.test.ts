import { describe, expect, it } from 'bun:test';
import { mergeDayPlan } from '../../src/modules/classRoutines/ClassRoutineRepository';

describe("a staff member's day from the timetable", () => {
  it('spans their first start to their last end, each with its cycle', () => {
    const plan = mergeDayPlan([
      { staffId: 's1', cycleId: 'lycee', firstStart: '10:00', lastEnd: '16:00' },
      { staffId: 's1', cycleId: 'college', firstStart: '08:30', lastEnd: '12:00' },
      { staffId: 's2', cycleId: null, firstStart: '09:00', lastEnd: '11:00' },
      { staffId: null, cycleId: 'college', firstStart: '08:00', lastEnd: '09:00' },
    ]);
    expect(plan.get('s1')).toEqual({ firstStart: '08:30', lastEnd: '16:00', firstCycleId: 'college', lastCycleId: 'lycee' });
    expect(plan.get('s2')).toEqual({ firstStart: '09:00', lastEnd: '11:00', firstCycleId: null, lastCycleId: null });
    expect(plan.size).toBe(2);
  });

  it('keeps the earlier row on a tie', () => {
    const plan = mergeDayPlan([
      { staffId: 's1', cycleId: 'college', firstStart: '08:30', lastEnd: '10:00' },
      { staffId: 's1', cycleId: 'lycee', firstStart: '08:30', lastEnd: '12:00' },
    ]);
    expect(plan.get('s1')?.firstCycleId).toBe('college');
    expect(plan.get('s1')?.lastCycleId).toBe('lycee');
  });
});
