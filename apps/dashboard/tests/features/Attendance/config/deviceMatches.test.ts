import { describe, expect, it } from 'bun:test';

import { matchScore, nameTokens, suggestDeviceMatches, wordSimilarity } from '@/features/Attendance/config/deviceMatches';

const person = (deviceUserId: string, deviceName: string | null, staffId: string | null = null) => ({ deviceUserId, deviceName, staffId });

describe('device name matching', () => {
  it('ignores case, accents and punctuation', () => {
    expect(nameTokens('  OUMAÏMA  el-Idrissi ')).toEqual(['oumaima', 'el', 'idrissi']);
  });

  it('takes the usual spellings of one name as the same word', () => {
    expect(wordSimilarity('mouadeb', 'mouaddeb')).toBe(1);
    expect(wordSimilarity('khoumry', 'khoumri')).toBe(1);
    expect(wordSimilarity('saloua', 'salwa')).toBe(1);
    expect(wordSimilarity('khoumry', 'khamri')).toBeGreaterThan(0.75);
    expect(wordSimilarity('yassie', 'yassine')).toBeGreaterThan(0.75);
    expect(wordSimilarity('boui', 'bouizgaren', true)).toBe(1);
    expect(wordSimilarity('khadija', 'safri')).toBeLessThan(0.75);
  });

  it('scores the whole name above part of it, in any order', () => {
    expect(matchScore(['khadija', 'mouadeb'], ['mouaddeb', 'khadija'])).toBe(1);
    expect(matchScore(['khadija', 'mouadeb'], ['safri', 'khadija'])).toBe(0.5);
    expect(matchScore(['sara'], ['sara'])).toBe(1);
    expect(matchScore(['sara'], ['sara', 'alaoui'])).toBeCloseTo(5 / 6);
    expect(matchScore(['nobody'], ['sara', 'alaoui'])).toBe(0);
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
    { id: 's7', name: 'Mouaddeb Khadija' },
    { id: 's8', name: 'Safri Khadija' },
    { id: 's9', name: 'Hajar Benali' },
  ];

  it('suggests the person a name fits clearly best, whatever the spelling', () => {
    const picks = suggestDeviceMatches([
      person('1', 'SARA'), // "Sara" exactly beats "Sara Alaoui"
      person('2', 'IKRAM'), // two Ikrams fit as well
      person('3', 'NAJIM BOUI'), // cut short by the device
      person('4', null),
      person('5', 'Nobody Here'),
      person('6', 'KHADIJA MOUADEB'), // spelt with one d on the device
      person('7', 'HAJAR EL HOUARY'), // the first name alone
    ], staff);
    expect(Object.fromEntries(picks)).toEqual({ 1: 's6', 3: 's5', 6: 's7', 7: 's9' });
  });

  it('suggests nothing for two device IDs that fit the same person as well', () => {
    expect(suggestDeviceMatches([person('1', 'MALAK'), person('4', 'MALAK')], staff).size).toBe(0);
  });

  it('gives a person to the device ID whose name fits them better', () => {
    const picks = suggestDeviceMatches([person('1', 'MALAK'), person('4', 'MALAK BENNANI')], staff);
    expect(Object.fromEntries(picks)).toEqual({ 4: 's2' });
  });

  it('leaves linked device IDs and already linked staff alone', () => {
    const picks = suggestDeviceMatches([
      person('1', 'SARA ALAOUI', 's1'),
      person('2', 'SARA ALAOUI'),
      person('3', 'MALAK'),
    ], staff);
    expect(Object.fromEntries(picks)).toEqual({ 2: 's6', 3: 's2' });
  });
});
