import { compareClassNames, foldSubjectName, toAppClassName } from '@sms/contracts';
import { examSectionNames, groupPlannedExams, type ExamRow } from '../hooks/useExamsTableColumns';
import { headingNames, saysPlace, type PaperHeading } from './paperHeading';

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

type SubjectRef = { id?: string; name?: string | null } | null | undefined;
const subjectOf = (exam: ImportExam) => exam.subject as SubjectRef;

/**
 * The exams a paper's heading may be of: its level's, in the subject it names,
 * then by their own name when the heading holds one (« Dictée » in Français).
 */
function examsNamed(exams: ImportExam[], { heading, text }: ImportPaper): ImportExam[] {
  const ofLevel = exams.filter((exam) => !heading.levels.length || heading.levels.includes(toAppClassName(exam.class?.name ?? '').toUpperCase()));
  const inSubject = (pick: 'direct' | 'related') => ofLevel.filter((exam) => heading.subjects.some((subject) => subject[pick].includes(subjectOf(exam)?.id ?? '')));
  const direct = inSubject('direct');
  const ofSubject = !heading.subjects.length ? ofLevel : direct.length ? direct : inSubject('related');
  const byName = ofSubject.filter((exam) => {
    const title = exam.title?.trim();
    return title && foldSubjectName(title) !== foldSubjectName(subjectOf(exam)?.name ?? '') && headingNames(text, title);
  });
  return byName.length ? byName : ofSubject;
}

export type ImportPaper = { heading: PaperHeading; text: string };

/**
 * Which exam an imported paper is for, as far as Planning tells: the class and
 * the subject of the folder, of what the paper itself says, or of the next
 * exam without a paper, then that exam. A past exam is offered, never chosen
 * for the teacher; nor is any when the paper names a class or a subject that
 * has none (`unplanned`).
 */
export function importChoices(rows: readonly ExamRow[], { teacherId, classId, subjectId, paper, today }: {
  /** One teacher's exams only, for whoever reads everyone's. */
  teacherId?: string;
  classId?: string;
  subjectId?: string;
  /** What the paper says at its top; left out of what the teacher chose by hand. */
  paper?: ImportPaper;
  today: string;
}) {
  const own = rows.filter((exam) => exam.status !== 'cancelled' && exam.class?.id && exam.date
    && (!teacherId || (exam.teacher as { id?: string } | null | undefined)?.id === teacherId));
  const exams = (groupPlannedExams([...own]) as ImportExam[]).sort(byDay);
  const nextOf = (some: ImportExam[]) => {
    const ahead = some.filter((exam) => exam.date >= today);
    return ahead.find((exam) => !isWritten(exam)) ?? ahead[0] ?? null;
  };

  const read = paper && saysPlace(paper.heading) ? examsNamed(exams.filter((exam) => (!classId || exam.class?.id === classId) && (!subjectId || subjectOf(exam)?.id === subjectId)), paper) : null;
  // Past exams alone still tell the class and the subject; the teacher then chooses.
  const named = read && (nextOf(read) ?? read.at(-1) ?? null);

  const classes = optionsOf(exams.map((exam) => exam.class), compareClassNames);
  const inClass = (id: string | undefined) => exams.filter((exam) => exam.class?.id === id);
  const chosenClass = classes.find(({ id }) => id === (classId ?? named?.class?.id))?.id ?? nextOf(exams)?.class?.id ?? (classes.length === 1 ? classes[0].id : undefined);

  const taught = inClass(chosenClass);
  const subjects = optionsOf(taught.map((exam) => exam.subject as ExamRow['class']), (left, right) => left.localeCompare(right));
  const chosenSubject = subjects.find(({ id }) => id === (subjectId ?? subjectOf(named ?? ({} as ImportExam))?.id))?.id
    ?? (nextOf(taught)?.subject as ExamRow['class'])?.id ?? (subjects.length === 1 ? subjects[0].id : undefined);

  const planned = taught.filter((exam) => (exam.subject as ExamRow['class'])?.id === chosenSubject);
  return {
    classes, subjects, classId: chosenClass, subjectId: chosenSubject,
    ahead: planned.filter((exam) => exam.date >= today),
    // The latest first: the one a teacher files late is most often the last.
    past: planned.filter((exam) => exam.date < today).reverse(),
    suggested: read ? nextOf(read.filter((exam) => planned.includes(exam))) : nextOf(planned),
    unplanned: read?.length === 0,
  };
}

/** A new assessment's name, from the file's: « controle_maths-3AC.docx » is « controle maths 3AC ». */
export const titleFromFile = (name: string) =>
  name.replace(/\.[a-z0-9]{1,5}$/iu, '').replace(/[_-]+/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, 200);
