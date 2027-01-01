/**
 * What « Enregistrer sous » creates from an assessment: the same class,
 * sections, subject, teacher, day, duration and marks, under `title`. Its
 * status is left to the server; its planning stays the first one's.
 */

type Ref = { id?: string | null } | null | undefined;

export type CopiedAssessment = {
  description?: string | null;
  type?: string | null;
  date: string;
  duration?: number | null;
  totalMarks?: number | string | null;
  passingMarks?: number | string | null;
  instructions?: string | null;
  parts?: unknown[] | null;
  classId?: string | null; class?: Ref;
  sectionId?: string | null; section?: Ref;
  sectionIds?: string[] | null;
  subjectId?: string | null; subject?: Ref;
  teacherId?: string | null; teacher?: Ref;
};

/** The longest title the API takes. */
const TITLE_MAX = 200;

export function assessmentCopyInput(assessment: CopiedAssessment, title: string): Record<string, unknown> {
  const number = (value: number | string | null | undefined) => (value === null || value === undefined || value === '' ? undefined : Number(value));
  const sectionIds = assessment.sectionIds?.length ? assessment.sectionIds : [assessment.sectionId || assessment.section?.id].filter((id): id is string => Boolean(id));
  return {
    title: title.slice(0, TITLE_MAX),
    description: assessment.description ?? '',
    instructions: assessment.instructions ?? '',
    type: assessment.type || undefined,
    date: assessment.date,
    duration: assessment.duration ?? 60,
    totalMarks: number(assessment.totalMarks),
    passingMarks: number(assessment.passingMarks),
    parts: assessment.parts ?? [],
    classId: assessment.classId || assessment.class?.id || '',
    sectionIds,
    sectionId: sectionIds[0],
    subjectId: assessment.subjectId || assessment.subject?.id || '',
    teacherId: assessment.teacherId || assessment.teacher?.id || '',
  };
}
