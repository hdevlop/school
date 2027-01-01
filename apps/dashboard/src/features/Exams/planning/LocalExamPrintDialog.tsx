'use client';

import { useState } from 'react';
import { ClipboardPen, Printer, Users } from 'lucide-react';
import { NButton, NDialog, NErrorState, NLoadingState, SelectInput } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { toast } from 'sonner';
import { toOfficialClassName, type ExamPlanningClass, type ExamPlanningEntry } from '@sms/contracts';
import { useYearScopedList } from '@/features/AcademicYears/hooks/useYearScopedQuery';
import { examListRead } from '@/features/Exams/hooks/useExams';
import { candidateLevel, examCandidates } from '@/features/Students/config/candidateList';
import { usePrintCandidateList } from '@/features/Students/hooks/useCandidateList';
import { studentListRead } from '@/features/Students/hooks/useStudents';
import { useSchoolPrintBranding } from '@/hooks/useSchoolPrintOptions';
import { hasFailedToLoad } from '@/services/apiError';
import { printSchoolDocument } from '@/shared/schoolPrintDocument';
import { buildConvocations, convocationGaps, type ConvocationOptions } from './convocation';
import { examTeachers } from './examTeachers';

const EVERYONE = '__all__';

/**
 * What the local exam or the June one prints, class by class: a convocation per student, the
 * candidates' list, and a copy of that list for each teacher of its subjects.
 * A student's local exam number is their row in the list; the June one is the
 * academy's, left to write in. An exam with no time has
 * no place on a convocation, so it is asked for first; the lists need none.
 */
export function LocalExamPrintDialog({ open, final, classes, entriesFor, subjects, onClose }: {
  open: boolean;
  /** The June exam and its first day; null for the local exam. */
  final: { dateFrom: string } | null;
  classes: readonly ExamPlanningClass[];
  entriesFor: (cls: ExamPlanningClass) => ExamPlanningEntry[];
  subjects: ConvocationOptions['subjects'];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { school } = useSchoolPrintBranding('ar');
  const students = useYearScopedList({ ...studentListRead, enabled: open });
  const exams = useYearScopedList({ ...examListRead, enabled: open });
  const printList = usePrintCandidateList(students.academicYear);
  const [picked, setPicked] = useState<Record<string, string>>({});
  /** The button at work: its class and what it prints. */
  const [printing, setPrinting] = useState<string | null>(null);

  const run = async (key: string, print: () => Promise<void>) => {
    setPrinting(key);
    try { await print(); }
    catch { toast.error(t('examPlanning.localExam.printFailed')); }
    finally { setPrinting(null); }
  };

  return <NDialog open={open} onOpenChange={next => { if (!next) onClose(); }} size="md" showButtons={false}
    title={t('examPlanning.localExam.print')} description={t(final ? 'examPlanning.finalExam.printHelp' : 'examPlanning.localExam.printHelp')}>
    {students.isLoading || exams.isLoading ? <NLoadingState surface="panel" label={t('common.loading')} />
      : hasFailedToLoad(students.error, students.data) || hasFailedToLoad(exams.error, exams.data) ? <NErrorState surface="panel" />
        : <div className="flex flex-col gap-4">
          {classes.map(cls => {
            const candidates = examCandidates(students.data, cls.name).map((candidate, index) => ({ ...candidate, number: index + 1 }));
            const level = candidateLevel(cls.name);
            const entries = entriesFor(cls), gaps = convocationGaps(entries);
            const teachers = examTeachers(entries, exams.data, cls.id, subjects);
            const unnamed = teachers.filter(teacher => !teacher.name).flatMap(teacher => teacher.subjects);
            const choice = picked[cls.id] ?? EVERYONE;
            const called = choice === EVERYONE ? candidates : candidates.filter(candidate => candidate.code === choice);
            const problem = !entries.length ? t('examPlanning.localExam.noExams')
              : gaps.length ? t('examPlanning.localExam.noTime', { subjects: gaps.map(entry => entry.subject).join('، ') }) : null;
            const button = (kind: string) => ({ type: 'button' as const, loading: printing === `${cls.id}:${kind}` });
            const start = (kind: string, print: () => Promise<void>) => { void run(`${cls.id}:${kind}`, print); };
            return <section key={cls.id} className="flex flex-col gap-3 rounded-lg border p-3" aria-label={toOfficialClassName(cls.name)}>
              <span className="text-sm font-medium">{toOfficialClassName(cls.name)}</span>
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2 max-sm:flex-col max-sm:items-stretch">
                  <SelectInput ariaLabel={t('examPlanning.localExam.students')} className="min-w-0 flex-1" showIcon={false} value={choice}
                    items={[{ value: EVERYONE, label: t('examPlanning.localExam.allStudents', { count: candidates.length }) },
                      ...candidates.map(candidate => ({ value: candidate.code, label: `${candidate.number} · ${candidate.fullName}` }))]}
                    onChange={value => setPicked(current => ({ ...current, [cls.id]: String(value) }))} />
                  <NButton {...button('convocations')} disabled={!!problem || !called.length || printing !== null} leftIcon={<Printer className="size-4" />}
                    onClick={() => start('convocations', () => printSchoolDocument(buildConvocations(called, entries, {
                      schoolName: school.name, schoolLogo: school.logo, assetOrigin: window.location.origin, subjects, final: final ? level : undefined,
                    })))}>{t('examPlanning.localExam.convocations')}</NButton>
                </div>
                {problem && <p className="text-xs text-destructive" role="alert">{problem}</p>}
              </div>
              {level && <div className="flex flex-col gap-1.5 border-t pt-3">
                <div className="grid grid-cols-2 gap-2 max-sm:grid-cols-1">
                  <NButton {...button('list')} variant="outline" disabled={!candidates.length || printing !== null} leftIcon={<ClipboardPen className="size-4" />}
                    onClick={() => start('list', () => printList(level, candidates, undefined, final?.dateFrom))}>{t('examPlanning.localExam.list')}</NButton>
                  <NButton {...button('teachers')} variant="outline" disabled={!candidates.length || !teachers.length || printing !== null} leftIcon={<Users className="size-4" />}
                    onClick={() => start('teachers', () => printList(level, candidates, teachers, final?.dateFrom))}>{t('examPlanning.localExam.teacherLists', { count: teachers.length })}</NButton>
                </div>
                {unnamed.length > 0 && <p className="text-xs text-muted-foreground" role="status">{t('examPlanning.localExam.noTeacher', { subjects: unnamed.join('، ') })}</p>}
              </div>}
            </section>;
          })}
        </div>}
  </NDialog>;
}
