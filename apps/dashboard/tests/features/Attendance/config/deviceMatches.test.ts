import { describe, expect, it } from 'bun:test';

import { matchStrength, nameTokens, suggestDeviceMatches } from '@/features/Attendance/config/deviceMatches';

const person = (deviceUserId: string, deviceName: string | null, staffId: string | null = null) => ({ deviceUserId, deviceName, staffId });

describe('device name matching', () => {
  it('ignores case, accents and punctuation', () => {
    expect(nameTokens('  OUMAÏMA  el-Idrissi ')).toEqual(['oumaima', 'el', 'idrissi']);
  });

  it('ranks the same words above a name the device name is part of', () => {
    expect(matchStrength(['alaoui', 'sara'], ['sara', 'alaoui'])).toBe(2);
    expect(matchStrength(['hajar', 'el', 'amrani'], ['hajar', 'elamrani'])).toBe(2);
    expect(matchStrength(['hajarelamrani'], ['hajar', 'el', 'amrani'])).toBe(2);
    expect(matchStrength(['sara'], ['sara', 'alaoui'])).toBe(1);
    expect(matchStrength(['yassine', 'kha'], ['yassine', 'khalil'])).toBe(1);
    expect(matchStrength(['yassine', 'kh'], ['yassine', 'khalil'])).toBe(0);
    expect(matchStrength(['sara', 'bennani'], ['sara', 'alaoui'])).toBe(0);
  });
});

describe('suggested device matches', () => {
  const staff = [
    { id: 's1', name: 'Sara Alaoui' },
    { id: 's2', name: 'Malak Bennani' },
    { id: 's3', name: 'Ikram Tazi' },
    { id: 's4', name: 'Ikram Fassi' },
    { id: 's5', name: 'Najim Bouizgaren' },
    { id: 's6', name: 'Sara' },
  ];

  it('suggests a staff member only when the device name points at one', () => {
    const picks = suggestDeviceMatches([
      person('1', 'SARA'), // "Sara" exactly beats "Sara Alaoui"
      person('2', 'IKRAM'), // two Ikrams
      person('3', 'NAJIM BOUI'), // cut short by the device
      person('4', null),
      person('5', 'Nobody Here'),
    ], staff);
    expect([...picks]).toEqual([['1', 's6'], ['3', 's5']]);
  });

  it('suggests nothing for two device IDs that point at the same person', () => {
    const picks = suggestDeviceMatches([person('1', 'MALAK'), person('4', 'MALAK')], staff);
    expect(picks.size).toBe(0);
  });

  it('leaves linked device IDs and already linked staff alone', () => {
    const picks = suggestDeviceMatches([
      person('1', 'SARA ALAOUI', 's1'),
      person('2', 'SARA ALAOUI'),
      person('3', 'MALAK'),
    ], staff);
    expect([...picks]).toEqual([['3', 's2']]);
  });
});
