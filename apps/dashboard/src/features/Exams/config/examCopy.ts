/**
 * What « Dupliquer » creates from an exam of the list: the same exam (class,
 * sections, subject, teacher, day, duration, marks), outside Planning, under
 * `title`. Its status is left to the server, which dates it. A Planning row
 * stands for one exam per section, each with its section's teacher: the copy
 * keeps every section when one teacher has them all, else the first exam's.
 */

type Ref = { id?: string | null; name?: string | null } | null | undefined;

export type CopiedExam = {
  id: string;
  title?: string | null;
  description?: string | null;
  type?: string | null;
  date: string;
  startTime?: string | null;
  endTime?: string | null;
  duration?: number | null;
  totalMarks?: number | string | null;
  passingMarks?: number | string | null;
  roomNumber?: number | string | null;
  instructions?: string | null;
  parts?: unknown[] | null;
  classId?: string | null;
  class?: Ref;
  sectionId?: string | null;
  section?: Ref;
  sectionIds?: string[] | null;
  subjectId?: string | null;
  subject?: Ref;
  teacherId?: string | null;
  teacher?: Ref;
  members?: CopiedExam[];
};

/** The longest title the API takes. */
const TITLE_MAX = 200;

const teacherOf = (exam: CopiedExam) => exam.teacherId || exam.teacher?.id || '';
const sectionsOf = (exam: CopiedExam) =>
  exam.sectionIds?.length ? exam.sectionIds : [exam.sectionId || exam.section?.id].filter((id): id is string => Boolean(id));

export function examCopyInput(exam: CopiedExam, title: string): Record<string, unknown> {
  const members = exam.members?.length ? exam.members : [exam];
  const first = members[0];
  const oneTeacher = new Set(members.map(teacherOf)).size === 1;
  const sectionIds = [...new Set((oneTeacher ? members : [first]).flatMap(sectionsOf))];
  const number = (value: number | string | null | undefined) => (value === null || value === undefined || value === '' ? undefined : Number(value));
  return {
    title: title.slice(0, TITLE_MAX),
    description: first.description ?? '',
    instructions: first.instructions ?? '',
    type: first.type || undefined,
    date: first.date,
    startTime: first.startTime || undefined,
    endTime: first.endTime || undefined,
    duration: first.duration ?? 60,
    totalMarks: number(first.totalMarks),
    passingMarks: number(first.passingMarks),
    roomNumber: number(first.roomNumber),
    parts: first.parts ?? [],
    classId: first.classId || first.class?.id || undefined,
    sectionIds,
    sectionId: sectionIds[0],
    subjectId: first.subjectId || first.subject?.id || '',
    teacherId: teacherOf(first),
  };
}
