import subjects from './fixtures/data/subjects.json';
import { schoolCycleForLevel } from './academicStructure';
import { toAppClassName } from './classNames';

/**
 * A catalogue subject: its Arabic name (nameAr) finds it from Planning's
 * Arabic rows, and its sub-subjects are the school's default list.
 */
export type SchoolSubjectDefault = { id: string; code: string; name: string; nameAr?: string; description: string; subSubjects?: string[] };

/** One catalogue, including legacy IDs still referenced by older demo records. */
export const schoolSubjectsData: SchoolSubjectDefault[] = subjects;

type SchoolCycle = NonNullable<ReturnType<typeof schoolCycleForLevel>>['name'];

const subjectCodesByCycle: Record<SchoolCycle, readonly string[]> = {
  // Preschool uses the school's common subjects; it has none of its own.
  Maternelle: ['AR', 'FR', 'MATH', 'EI', 'ART', 'PE'],
  Primaire: ['AR', 'FR', 'MATH', 'EI', 'SCI', 'HG', 'ART', 'PE', 'COM'],
  Collège: ['AR', 'FR', 'MATH', 'EI', 'HG', 'PHY', 'SVT', 'ENG', 'PE', 'INFO', 'ART'],
  // Common secondary catalogue only; filière-specific subjects remain school-owned.
  Lycée: ['AR', 'FR', 'MATH', 'EI', 'HG', 'PHY', 'SVT', 'ENG', 'PE', 'INFO'],
};

/** Select catalogue defaults, without attaching subjects to classes or years. */
export function schoolSubjectsForLevels(levels: readonly string[]) {
  const codes = new Set(levels.flatMap(level => {
    const cycle = schoolCycleForLevel(level);
    if (!cycle) throw new Error(`Unknown school level "${level}"`);
    return subjectCodesByCycle[cycle.name];
  }));
  return schoolSubjectsData.filter(subject => codes.has(subject.code));
}

/** Demo assignments also respect the start of social studies in primary year four. */
export function schoolSubjectsForClass(schoolClass: { name: string; level: string }) {
  const selected = schoolSubjectsForLevels([schoolClass.level]);
  const earlyPrimary = schoolCycleForLevel(schoolClass.level)?.name === 'Primaire'
    && ['CP', 'CE1', 'CE2'].includes(toAppClassName(schoolClass.name).toUpperCase());
  return earlyPrimary ? selected.filter(subject => subject.code !== 'HG') : selected;
}

/** Exact former defaults; a school-customized record must never match by code alone. */
export const legacySchoolSubjectDefaults: Record<string, { name: string; description: string }> = {
  // The name the national evaluation (PNEA) and the 2021 curriculum's guides give النشاط العلمي.
  SCI: {
    name: 'Activité scientifique',
    description: 'Éveil scientifique au primaire : observation, expérimentation, vivant, matière et environnement',
  },
  PHY: {
    name: 'Physique',
    description: 'Physique et chimie, mécanique, électricité et thermodynamique',
  },
  SVT: {
    name: 'Sciences de la Vie et de la Terre',
    description: 'Biologie, géologie, écologie et sciences naturelles',
  },
  ENG: {
    name: 'English',
    description: 'English language and literature',
  },
  PE: {
    name: 'Éducation Physique',
    description: 'Sport et éducation physique',
  },
};
