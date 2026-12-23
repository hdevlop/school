import { compareClassNames } from '@sms/contracts';
import { examSectionNames, groupPlannedExams, type ExamRow } from '../hooks/useExamsTableColumns';

/** A planned exam, one for all its sections. */
export type ImportExam = ExamRow & { members?: ExamRow[]; totalMarks?: number | string | null };
export type ImportOption = { id: string; name: string };

const byDay = (left: ImportExam, right: ImportExam) =>
  `${left.date} ${left.startTime ?? ''}`.localeCompare(`${right.date} ${right.startTime ?? ''}`);
const optionsOf = (refs: Array<ExamRow['class']>, compare: (left: string, right: string) => number): ImportOption[] =>
  [...new Map(refs.flatMap((ref) => (ref?.id ? [[ref.id, { id: ref.id, name: ref.name ?? ref.id }] as const] : []))).values()]
    .sort((left, right) => compare(left.name, right.name));

/** Whether something is written in its paper, whichever section it was written from. */
export const isWritten = (exam: ImportExam) => (exam.members ?? [exam]).some((member) => member.hasPaper);
export const importSections = (exam: ImportExam) => examSectionNames(exam).join(', ');

/**
 * Which exam an imported paper is for, as far as Planning tells: the class and
 * the subject of the folder or of the next exam without a paper, then that
 * exam. A past exam is offered, never chosen for the teacher.
 */
export function importChoices(rows: readonly ExamRow[], { teacherId, classId, subjectId, today }: {
  /** One teacher's exams only, for whoever reads everyone's. */
  teacherId?: string;
  classId?: string;
  subjectId?: string;
  today: string;
}) {
  const own = rows.filter((exam) => exam.status !== 'cancelled' && exam.class?.id && exam.date
    && (!teacherId || (exam.teacher as { id?: string } | null | undefined)?.id === teacherId));
  const exams = (groupPlannedExams([...own]) as ImportExam[]).sort(byDay);
  const nextOf = (some: ImportExam[]) => {
    const ahead = some.filter((exam) => exam.date >= today);
    return ahead.find((exam) => !isWritten(exam)) ?? ahead[0] ?? null;
  };

  const classes = optionsOf(exams.map((exam) => exam.class), compareClassNames);
  const inClass = (id: string | undefined) => exams.filter((exam) => exam.class?.id === id);
  const chosenClass = classes.find(({ id }) => id === classId)?.id ?? nextOf(exams)?.class?.id ?? (classes.length === 1 ? classes[0].id : undefined);

  const taught = inClass(chosenClass);
  const subjects = optionsOf(taught.map((exam) => exam.subject as ExamRow['class']), (left, right) => left.localeCompare(right));
  const chosenSubject = subjects.find(({ id }) => id === subjectId)?.id
    ?? (nextOf(taught)?.subject as ExamRow['class'])?.id ?? (subjects.length === 1 ? subjects[0].id : undefined);

  const planned = taught.filter((exam) => (exam.subject as ExamRow['class'])?.id === chosenSubject);
  return {
    classes, subjects, classId: chosenClass, subjectId: chosenSubject,
    ahead: planned.filter((exam) => exam.date >= today),
    // The latest first: the one a teacher files late is most often the last.
    past: planned.filter((exam) => exam.date < today).reverse(),
    suggested: nextOf(planned),
  };
}

/** A new assessment's name, from the file's: « controle_maths-3AC.docx » is « controle maths 3AC ». */
export const titleFromFile = (name: string) =>
  name.replace(/\.[a-z0-9]{1,5}$/iu, '').replace(/[_-]+/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, 200);
