/** One diploma a teacher holds. The year is unknown for text recorded before years were asked. */
export type AcademicDegree = { title: string; year: number | null };

export const ACADEMIC_DEGREES_MAX = 20;
export const ACADEMIC_DEGREE_TITLE_MAX = 500;
export const ACADEMIC_DEGREE_FIRST_YEAR = 1950;

/** "Master en mathématiques (2015)", as screens and reports write it. */
export const formatAcademicDegree = ({ title, year }: AcademicDegree): string => (year ? `${title} (${year})` : title);
