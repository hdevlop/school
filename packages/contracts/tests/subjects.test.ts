import { describe, expect, it } from 'bun:test';
import { schoolSubjectsData, schoolSubjectsForClass, schoolSubjectsForLevels } from '../src/subjects';
import { foldSubjectName } from '../src/subjectNames';
import { subjectsForLevel } from '../src/examPlanning';

describe('Moroccan subject defaults', () => {
  it('keeps legacy IDs available without seeding separate history and geography as defaults', () => {
    expect(schoolSubjectsData.find(subject => subject.id === 'SB05')?.code).toBe('HIST');
    expect(schoolSubjectsData.find(subject => subject.id === 'SB06')?.code).toBe('GEO');
    const defaults = schoolSubjectsForLevels(['Maternelle', 'Primaire', 'Collège', 'Lycée']);
    const codes = defaults.map(subject => subject.code);
    expect(codes).toContain('HG');
    for (const code of ['HIST', 'GEO', 'AMZ']) expect(codes).not.toContain(code);
    expect(new Set(defaults.map(subject => subject.id)).size).toBe(defaults.length);
  });

  it('gives preschool the common subjects and primary science instead of secondary sciences', () => {
    const preschool = schoolSubjectsForLevels(['Maternelle']);
    expect(preschool).toHaveLength(6);
    expect(preschool.map(subject => subject.code).sort()).toEqual(['AR', 'FR', 'MATH', 'EI', 'ART', 'PE'].sort());
    const primaryCodes = schoolSubjectsForLevels(['Primaire']).map(subject => subject.code);
    expect(primaryCodes).toEqual(expect.arrayContaining(['AR', 'FR', 'MATH', 'EI', 'SCI', 'HG', 'ART', 'PE', 'COM']));
    for (const code of ['PHY', 'SVT', 'ENG', 'INFO']) expect(primaryCodes).not.toContain(code);
    const collegeCodes = schoolSubjectsForLevels(['Collège']).map(subject => subject.code);
    expect(collegeCodes).toEqual(expect.arrayContaining(['PHY', 'SVT', 'ENG', 'EI', 'HG']));
    expect(collegeCodes).not.toContain('SCI');
  });

  it('starts social studies in primary year four, including official class aliases', () => {
    for (const name of ['CP', 'CE1', 'CE2', '1APG', '2APG', '3APG']) {
      expect(schoolSubjectsForClass({ name, level: 'Primaire' }).some(subject => subject.code === 'HG')).toBe(false);
    }
    for (const name of ['CM1', 'CM2', 'CE6', '4APG', '5APG', '6APG']) {
      expect(schoolSubjectsForClass({ name, level: 'Primaire' }).some(subject => subject.code === 'HG')).toBe(true);
    }
  });

  it('takes a union for multiple levels, recognizes translated labels and rejects unknown levels', () => {
    const primary = schoolSubjectsForLevels(['Primaire']);
    expect(schoolSubjectsForLevels(['الابتدائي'])).toEqual(primary);
    expect(schoolSubjectsForLevels(['Primaire', 'Primary School'])).toEqual(primary);
    expect(schoolSubjectsForLevels([])).toEqual([]);
    expect(() => schoolSubjectsForLevels(['University'])).toThrow('Unknown school level');
  });

  it('gives each default sub-subject one subject: no name twice, none a subject name or Arabic name', () => {
    const arabic = schoolSubjectsData.flatMap(subject => 'nameAr' in subject && subject.nameAr ? [subject.nameAr] : []);
    const names = [...schoolSubjectsData.map(subject => subject.name), ...arabic, ...schoolSubjectsData.flatMap(subject => subject.subSubjects ?? [])].map(foldSubjectName);
    expect(new Set(names).size).toBe(names.length);
    const primary = schoolSubjectsForLevels(['Primaire']).find(subject => subject.code === 'FR')!;
    expect(primary.subSubjects).toEqual(expect.arrayContaining(['Grammaire', 'Dictée', 'Étude du son']));
  });

  it('names Arabic subjects by their Arabic name, not as one of their own sub-subjects', () => {
    const byCode = (code: string) => schoolSubjectsData.find(subject => subject.code === code)!;
    expect(byCode('AR')).toMatchObject({ nameAr: 'اللغة العربية' });
    expect(byCode('AR').subSubjects).not.toContain('اللغة العربية');
    // Éducation islamique starts with the Quran only; each level adds what it teaches.
    expect(byCode('EI')).toMatchObject({ nameAr: 'التربية الإسلامية', subSubjects: ['القرآن الكريم'] });
  });
});

describe('a level (class name) taught its own sub-subjects', () => {
  const subjects = [
    { id: 'islam', name: 'Éducation islamique', subSubjects: [{ name: 'القرآن الكريم' }] },
    { id: 'ar', name: 'العربية', subSubjects: [{ name: 'القراءة' }, { name: 'الإملاء' }] },
  ];
  it("uses the level's own list, even an empty one, and the school's list elsewhere", () => {
    const levels = [{ subjectId: 'islam', level: 'CE2', names: ['القرآن الكريم', 'التزكية'] }, { subjectId: 'ar', level: '3APG', names: [] }];
    const ce2 = subjectsForLevel(subjects, levels, ' ce2 ');
    expect(ce2.find(subject => subject.id === 'islam')?.subSubjects).toEqual([{ name: 'القرآن الكريم' }, { name: 'التزكية' }]);
    expect(ce2.find(subject => subject.id === 'ar')?.subSubjects).toEqual([{ name: 'القراءة' }, { name: 'الإملاء' }]);
    expect(subjectsForLevel(subjects, levels, '3APG').find(subject => subject.id === 'ar')?.subSubjects).toEqual([]);
  });

  it("teaches a level Massar describes only Massar's subjects, with Massar's parts", () => {
    const levels = [
      { subjectId: 'ar', level: 'CE2', names: ['التعبير الكتابي', 'القراءة'], massar: true },
      { subjectId: 'islam', level: 'CM1', names: ['التزكية'] },
    ];
    expect(subjectsForLevel(subjects, levels, 'CE2')).toEqual([
      { id: 'ar', name: 'العربية', subSubjects: [{ name: 'التعبير الكتابي' }, { name: 'القراءة' }] },
    ]);
    // A level without a Massar list keeps every subject.
    expect(subjectsForLevel(subjects, levels, 'CM1').map(subject => subject.id)).toEqual(['islam', 'ar']);
  });
});
