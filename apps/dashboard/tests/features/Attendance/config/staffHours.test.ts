import { describe, expect, it } from 'bun:test';
import { changedCycleHours, leftEarly } from '@/features/Attendance/config/staffHours';

describe('staff hours', () => {
  it('sends only the levels whose hours changed, a cleared range as the school hours', () => {
    const cycles = [
      { id: 'college', staffArrivalTime: null, staffDepartureTime: null },
      { id: 'lycee', staffArrivalTime: '08:00', staffDepartureTime: '16:00' },
      { id: 'primaire', staffArrivalTime: '08:30', staffDepartureTime: '16:30' },
    ];
    expect(changedCycleHours(cycles, {
      college: { from: '08:30', to: '16:30' },
      lycee: {},
      primaire: { from: '08:30', to: '16:30' },
    })).toEqual([
      { cycleId: 'college', staffArrivalTime: '08:30', staffDepartureTime: '16:30' },
      { cycleId: 'lycee', staffArrivalTime: null, staffDepartureTime: null },
    ]);
    expect(changedCycleHours(cycles, {})).toEqual([]);
  });

  it('tells a departure before the expected time', () => {
    expect(leftEarly('15:30', '16:30')).toBe(true);
    expect(leftEarly('16:30', '16:30')).toBe(false);
    expect(leftEarly('', '16:30')).toBe(false);
    expect(leftEarly('15:00', null)).toBe(false);
  });
});
