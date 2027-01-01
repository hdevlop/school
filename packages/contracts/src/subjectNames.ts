/**
 * How School compares subject and sub-subject names: case, accents, extra
 * spaces and the Arabic letter forms people type interchangeably (أ إ آ → ا,
 * ة → ه) do not make two names different. Planning finds a subject by name.
 */
export const foldSubjectName = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').trim().toLowerCase().replace(/\s+/g, ' ');

/** The ministry's names, for subjects School holds in French only. */
const ARABIC_SUBJECTS: ReadonlyArray<[arabic: string, ...names: string[]]> = [
  ['اللغة العربية', 'العربية', 'arabe', 'langue arabe'],
  ['اللغة الفرنسية', 'français', 'langue française'],
  ['اللغة الإنجليزية', 'anglais', 'langue anglaise'],
  ['الرياضيات', 'mathématiques', 'maths', 'math'],
  ['العلوم الفيزيائية', 'physique-chimie', 'physique chimie', 'sciences physiques', 'pc'],
  ['علوم الحياة والأرض', 'sciences de la vie et de la terre', 'svt'],
  ['النشاط العلمي', 'éveil scientifique', 'activité scientifique', 'activités scientifiques'],
  ['الاجتماعيات', 'histoire-géographie', 'histoire géographie', 'histoire-géo'],
  ['التربية الإسلامية', 'éducation islamique'],
  ['المعلوميات', 'informatique'],
];

/** A subject as an Arabic document names it: School's Arabic name, the ministry's, or its own. */
export function arabicSubjectName({ name, nameAr }: { name: string; nameAr?: string | null }) {
  const key = foldSubjectName(name);
  return nameAr?.trim() || ARABIC_SUBJECTS.find(([, ...names]) => names.some(other => foldSubjectName(other) === key))?.[0] || name.trim();
}
