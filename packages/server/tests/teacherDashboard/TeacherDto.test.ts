import { describe, expect, it } from 'bun:test';
import { createTeacherDto, updateTeacherDto } from '../../src/modules/teachers/TeacherDto';

const teacher = {
  name: 'Youssef Idrissi', cin: 'AB123456', email: 'youssef@example.ma',
  phone: '+212612345678', address: '12 Rue Hassan II, Rabat', hireDate: '2026-09-01',
};

describe('teacher degrees', () => {
  const degrees = (academicDegrees: unknown) => updateTeacherDto.safeParse({ academicDegrees });

  it('keeps each degree with its year, or none when it is not known', () => {
    expect(degrees([{ title: ' Master ', year: '2015' }, { title: 'Licence' }]).data?.academicDegrees)
      .toEqual([{ title: 'Master', year: 2015 }, { title: 'Licence', year: null }]);
    expect(degrees([]).data?.academicDegrees).toEqual([]);
  });

  it('refuses a blank degree, an impossible year and the old single text', () => {
    const nextYear = new Date().getFullYear() + 2;
    for (const refused of [[{ title: ' ', year: 2015 }], [{ title: 'Master', year: 1900 }], [{ title: 'Master', year: nextYear }], [{ title: 'Master', year: 2015.5 }], 'Master']) {
      expect(degrees(refused).success, JSON.stringify(refused)).toBe(false);
    }
  });
});

describe('teacher address validation', () => {
  it.each([undefined, null, '', '   '])('rejects creating a teacher without an address (%j)', address => {
    expect(createTeacherDto.safeParse({ ...teacher, address }).success).toBe(false);
  });

  it.each([null, '', '   '])('rejects clearing an address on update (%j)', address => {
    expect(updateTeacherDto.safeParse({ address }).success).toBe(false);
  });

  it('trims valid addresses and retains the length limit', () => {
    expect(createTeacherDto.parse({ ...teacher, address: '  Rabat  ' }).address).toBe('Rabat');
    expect(updateTeacherDto.parse({ address: '  Rabat  ' }).address).toBe('Rabat');
    expect(createTeacherDto.safeParse({ ...teacher, address: 'A'.repeat(501) }).success).toBe(false);
    expect(updateTeacherDto.safeParse({ address: 'A'.repeat(501) }).success).toBe(false);
  });

  it('keeps unrelated partial updates possible', () => {
    expect(updateTeacherDto.parse({ name: 'Youssef Idrissi' })).toEqual({ name: 'Youssef Idrissi' });
  });
});
