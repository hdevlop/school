import type { ExamPlanningEntry } from '@sms/contracts';
import type { ListTeacher } from '@/features/Students/config/candidateList';
import { convocationSubject, type ConvocationOptions } from './convocation';

type PlannedExam = { planningEntryId?: string | null; status?: string | null; class?: { id?: string | null } | null; teacher?: { id?: string | null; name?: string | null } | null };

/**
 * Who gets a copy of the candidates' list: each teacher of these exams once,
 * with their subjects. One teacher of both sections is one copy. A subject no
 * teacher has yet keeps a copy of its own, the name left to write in.
 */
export function examTeachers(entries: readonly ExamPlanningEntry[], exams: readonly PlannedExam[], classId: string, subjects?: ConvocationOptions['subjects']): ListTeacher[] {
  const copies = new Map<string, ListTeacher>();
  const ordered = [...entries].sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? ''));
  for (const entry of ordered) {
    const subject = convocationSubject(entry.subject, subjects);
    const teachers = exams.filter(exam => exam.planningEntryId === entry.id && exam.class?.id === classId && exam.status !== 'cancelled')
      .flatMap(({ teacher }) => teacher?.id ? [{ key: teacher.id, name: teacher.name ?? '' }] : []);
    for (const { key, name } of teachers.length ? teachers : [{ key: `none:${subject}`, name: '' }]) {
      const copy = copies.get(key) ?? { name, subjects: [] };
      if (!copy.subjects.includes(subject)) copy.subjects.push(subject);
      copies.set(key, copy);
    }
  }
  return [...copies.values()];
}
