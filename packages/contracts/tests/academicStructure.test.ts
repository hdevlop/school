import { describe, expect, it } from 'bun:test';
import { academicLevelLabel, compareAcademicLevels, defaultTotalMarks, passingMarksOf, SCHOOL_ACADEMIC_CYCLES } from '../src/academicStructure';

describe('school academic stages', () => {
  it('sorts the displayed labels alphabetically, including custom levels', () => {
    const levels = ['Lycée', 'Atelier', 'Primaire', 'Maternelle', 'Collège', 'Alpha'];
    const ascending = [...levels].sort((a, b) => compareAcademicLevels(a, b, 'en'));
    expect(ascending).toEqual(['Alpha', 'Atelier', 'Lycée', 'Collège', 'Maternelle', 'Primaire']);
    expect([...levels].sort((a, b) => -compareAcademicLevels(a, b, 'en'))).toEqual([...ascending].reverse());
    expect([...levels].sort((a, b) => compareAcademicLevels(a, b, 'fr')))
      .toEqual(['Alpha', 'Atelier', 'Collège', 'Lycée', 'Maternelle', 'Primaire']);
    expect(compareAcademicLevels('alpha', 'Alpha')).toBe(0);
  });
  it('uses the same labels as the cycle catalog and preserves custom names', () => {
    for (const cycle of SCHOOL_ACADEMIC_CYCLES) {
      for (const [language, label] of Object.entries(cycle.labels)) expect(academicLevelLabel(cycle.name, language)).toBe(label);
    }
    expect(academicLevelLabel('Atelier', 'fr')).toBe('Atelier');
  });
  it('marks collège out of 20 and every other class out of 10', () => {
    const college = SCHOOL_ACADEMIC_CYCLES.find(({ name }) => name === 'Collège')!;
    for (const level of ['Collège', 'college', ...Object.values(college.labels)]) expect(defaultTotalMarks(level)).toBe(20);
    expect(defaultTotalMarks('1ère année', 'Collège')).toBe(20);
    for (const level of ['Primaire', 'Maternelle', 'الابتدائي', '', null, undefined]) expect(defaultTotalMarks(level)).toBe(10);
    expect([passingMarksOf(20), passingMarksOf(10)]).toEqual([10, 5]);
  });
});
