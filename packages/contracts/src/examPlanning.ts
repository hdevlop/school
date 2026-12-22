import { foldSubjectName } from './subjectNames';

export type ExamPlanningEntry = {
  id: string;
  date: string;
  subject: string;
  lessons: string[];
  /** From "08:30" to "09:30"; none until the school sets them. */
  startTime?: string;
  endTime?: string;
  /** A teacher's exam the school has yet to give its day: it sits on its Contrôle's first day until then. */
  toPlace?: true;
};

/** How long an exam lasts while Planning gives it no time. */
export const PLANNING_DEFAULT_DURATION = 60;

const minutesOf = (time: string) => { const [hours, minutes] = time.split(':').map(Number); return hours * 60 + minutes; };

/** "09:30": a time some minutes later, within the day. */
export function addPlanningMinutes(time: string, minutes: number) {
  const total = Math.min(minutesOf(time) + minutes, 23 * 60 + 59);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** Minutes from start to end, or the default while either is missing. */
export function planningDuration(startTime?: string | null, endTime?: string | null) {
  return startTime && endTime ? minutesOf(endTime) - minutesOf(startTime) : PLANNING_DEFAULT_DURATION;
}

export type ExamPlanningClass = {
  id: string;
  name: string;
  visible: boolean;
  months: Record<string, ExamPlanningEntry[]>;
  /** The class's cycle (primary, collège...), read for grouping; never exported or imported. */
  cycle?: { id: string; name: string; labels: Record<string, string> | null; order: number } | null;
};

/** The school year starts in September: September–January is semester one. */
export function examPlanningSemester(month: string): 1 | 2 {
  const number = Number(month.slice(5, 7));
  return number >= 9 || number === 1 ? 1 : 2;
}

export function examPlanningMonths(academicYear: string): string[] {
  const start = Number(academicYear.slice(0, 4));
  if (!Number.isInteger(start) || start < 1900) return [];
  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(start, 8 + index, 1));
    return date.toISOString().slice(0, 7);
  });
}

/** A level is a class name (CE2, 3APG), compared without case or outer spaces. */
export const sameSubjectLevel = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * A level's own sub-subject list for a subject; a level without one uses the
 * school's list. `massar` marks a list read from the year's Massar subjects:
 * a level that has one is taught exactly Massar's subjects, with Massar's
 * parts as their sub-subjects (none for a subject Massar marks as a whole).
 */
export type SubjectLevelList = { subjectId: string; level: string; names: string[]; massar?: boolean };

/**
 * The subjects as one level (class name) is taught them: each subject's
 * sub-subjects are the level's own list when it has one, the school's
 * otherwise. A level Massar describes keeps only the subjects Massar lists.
 */
export function subjectsForLevel<S extends { id: string; subSubjects: ReadonlyArray<{ name: string }> }>(subjects: readonly S[], levels: readonly SubjectLevelList[], level: string): Array<S & { subSubjects: Array<{ name: string }> }> {
  const own = levels.filter(list => sameSubjectLevel(list.level, level));
  const massarOnly = own.some(list => list.massar);
  return subjects.flatMap(subject => {
    const list = own.find(item => item.subjectId === subject.id);
    if (massarOnly && !list?.massar) return [];
    return [{ ...subject, subSubjects: list ? list.names.map(name => ({ name })) : subject.subSubjects.map(part => ({ name: part.name })) }];
  });
}

type CatalogSubject = { id: string; name: string; nameAr?: string | null; subSubjects: ReadonlyArray<{ name: string }> };

/**
 * What Planning reads a name against (GET /exam-planning/subjects): every
 * subject with the school's sub-subjects, and the level lists in force,
 * Massar's for a level it describes and the level's own otherwise.
 */
export type PlanningSubjectCatalog = { subjects: readonly CatalogSubject[]; levels: readonly SubjectLevelList[] };

/** The level lists in force: Massar's, and each level's own where Massar describes no such level. */
export const planningCatalogLevels = (massar: readonly SubjectLevelList[], own: readonly SubjectLevelList[]): SubjectLevelList[] =>
  [...massar, ...own.filter(list => !massar.some(item => sameSubjectLevel(item.level, list.level)))];

/**
 * The subject a Planning name is an exam of in one class (its level is its
 * name). The class's own subjects decide first, as its subject picker shows
 * them: a subject of that name, then one with a sub-subject of that name.
 * Only a name the class's lists lack is looked up in every list. The server
 * check, the exam it makes and the dashboard read names only through this,
 * so a teacher is never offered an exam the server then calls another
 * subject's. Null while Subjects has the name nowhere.
 */
export function resolveClassPlanningSubject(name: string, catalog: PlanningSubjectCatalog, level: string): string | null {
  const folded = foldSubjectName(name);
  if (!folded) return null;
  const named = (list: readonly CatalogSubject[]) => list.find(subject => foldSubjectName(subject.name) === folded || (!!subject.nameAr && foldSubjectName(subject.nameAr) === folded))?.id;
  const partOf = (list: readonly CatalogSubject[]) => list.find(subject => subject.subSubjects.some(part => foldSubjectName(part.name) === folded))?.id;
  const own = subjectsForLevel(catalog.subjects, catalog.levels, level);
  const everywhere = catalog.subjects.map(subject => ({
    ...subject, subSubjects: [...subject.subSubjects, ...catalog.levels.filter(list => list.subjectId === subject.id).flatMap(list => list.names.map(part => ({ name: part })))],
  }));
  return named(own) ?? partOf(own) ?? named(everywhere) ?? partOf(everywhere) ?? null;
}

const sameEntry = (a: ExamPlanningEntry, b: ExamPlanningEntry) => a.date === b.date && a.subject.trim() === b.subject.trim()
  && (a.startTime ?? null) === (b.startTime ?? null) && (a.endTime ?? null) === (b.endTime ?? null) && !!a.toPlace === !!b.toPlace
  && a.lessons.length === b.lessons.length && a.lessons.every((line, index) => line.trim() === b.lessons[index]?.trim());

/**
 * What saving a month changes: every entry added or removed, and both the
 * old and the new version of an entry edited. An entry left as it was is
 * not a change, wherever it sits in the list.
 */
export function changedPlanningEntries(before: readonly ExamPlanningEntry[], after: readonly ExamPlanningEntry[]): ExamPlanningEntry[] {
  const previous = new Map(before.map(entry => [entry.id, entry])), next = new Map(after.map(entry => [entry.id, entry]));
  const changed: ExamPlanningEntry[] = [];
  for (const entry of before) { const now = next.get(entry.id); if (!now || !sameEntry(entry, now)) changed.push(entry); }
  for (const entry of after) { const was = previous.get(entry.id); if (!was || !sameEntry(was, entry)) changed.push(entry); }
  return changed;
}
