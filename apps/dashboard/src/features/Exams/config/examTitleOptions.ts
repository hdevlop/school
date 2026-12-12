/**
 * The exam's name, offered as Planning names its exams: under each subject,
 * the parts its level is taught in, as Massar lists them (Anglais › Grammar,
 * Reading; العربية › القراءة, التراكيب), or the subject itself when it has
 * none (Éducation islamique). Searched as a teacher types it: without accents or
 * Arabic diacritics, whatever form of alef, ة or ى, anywhere in the name.
 */

export type ExamTitleSubject = { id: string; name: string; subSubjects: ReadonlyArray<{ name: string }> };

/** One subject's names, under its own name; or the exam's own name the lists lack, under no subject. */
export type ExamTitleGroup = { key: string; heading: string | null; subjectId: string | null; names: string[] };

export function examTitleGroups(subjects: readonly ExamTitleSubject[], current: string): ExamTitleGroup[] {
  const groups: ExamTitleGroup[] = subjects.map((subject) => ({
    key: subject.id,
    heading: subject.name,
    subjectId: subject.id,
    // A subject taught in parts is tested in one of them, never whole.
    names: subject.subSubjects.length ? [...new Set(subject.subSubjects.map((part) => part.name))] : [subject.name],
  }));
  const offered = groups.some((group) => group.names.includes(current));
  return current && !offered ? [{ key: 'current', heading: null, subjectId: null, names: [current] }, ...groups] : groups;
}

/**
 * A name as search compares it, never as it is stored or shown: lower case,
 * Latin accents and Arabic diacritics and tatweel gone, أ إ آ ٱ read as ا,
 * ؤ as و, ئ and ى as ي, ة as ه. Decomposing (NFD) splits أ into ا and its
 * hamza, which is then dropped with the other marks.
 */
export function foldTitle(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/gu, '')
    .replace(/[ؐ-ًؚ-ٰٟۖ-ۭـ]/gu, '')
    .replace(/ٱ/gu, 'ا')
    .replace(/ة/gu, 'ه')
    .replace(/ى/gu, 'ي')
    .toLowerCase()
    .replace(/\s+/gu, ' ')
    .trim();
}

/**
 * The groups with the names the search finds: every word typed appears
 * somewhere in the name or in its subject's name ("anglais" lists all of
 * English). Groups left empty are dropped.
 */
export function searchExamTitles(groups: readonly ExamTitleGroup[], search: string): ExamTitleGroup[] {
  const words = foldTitle(search).split(' ').filter(Boolean);
  if (!words.length) return [...groups];
  return groups
    .map((group) => {
      const heading = group.heading ? foldTitle(group.heading) : '';
      return { ...group, names: group.names.filter((name) => {
        const haystack = `${foldTitle(name)} ${heading}`;
        return words.every((word) => haystack.includes(word));
      }) };
    })
    .filter((group) => group.names.length > 0);
}
