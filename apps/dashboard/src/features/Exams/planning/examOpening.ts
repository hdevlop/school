import type { ExamControl, ExamPlanningClass } from '@sms/contracts';
import { candidateLevel, type CandidateLevel } from '@/features/Students/config/candidateList';

type PlannedClass = Pick<ExamPlanningClass, 'id' | 'name'>;

/** The June exam's own name at each level; null for an exam saved for both. */
export const finalExamKey = (level: CandidateLevel | null) =>
  level === 'CE6' ? 'examPlanning.finalExam.provincial' as const : level === '3AC' ? 'examPlanning.finalExam.regional' as const : 'examPlanning.finalExam.name' as const;

/**
 * What the exam dialog offers, from the class Planning shows or the exam being
 * changed. CE6 and 3AC sit their local and June exams on different days, so a
 * new one is opened for one level: that of the class picked, all its sections
 * together since they share one candidate list. Any other class, or all of
 * them, opens a Contrôle only.
 */
export function examOpening(classes: readonly PlannedClass[], { classId, control }: { classId: string | null; control: Pick<ExamControl, 'classIds'> | null }) {
  const levelOf = (id: string) => candidateLevel(classes.find(cls => cls.id === id)?.name ?? '');
  const from = control ? control.classIds : classId ? [classId] : [];
  const levels = new Set(from.map(levelOf));
  // A Contrôle with any other class in it cannot become a local or June exam.
  const certificate = from.length > 0 && !levels.has(undefined);
  const sitting = certificate ? classes.filter(cls => levels.has(candidateLevel(cls.name))).map(cls => cls.id) : [];
  return {
    /** Whether a local or June exam may be chosen here. */
    certificate,
    /** The one level it is for; null when none, or both in an exam saved before. */
    level: certificate && levels.size === 1 ? [...levels][0]! : null,
    /** The classes ticked to begin with: for a Contrôle, and for a local or June exam. */
    controlClassIds: from,
    certificateClassIds: control ? from : sitting,
    /** The classes that may sit the local or June exam. */
    sitting,
    /** An exam saved for both levels, or for some of a level's sections, shows its classes to change them. */
    pickCertificateClasses: !!control && certificate && (levels.size > 1 || sitting.some(id => !from.includes(id))),
  };
}
