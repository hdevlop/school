'use client';

import { useMemo } from 'react';
import { Target } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { NButton } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { monthsBetween } from '@sms/contracts/academic-years';
import { LANGUAGE_VALUES, type Language } from '@sms/contracts';
import { useAcademicYearScope, yearScopedQueryOptions } from '@/features/AcademicYears/hooks/useYearScopedQuery';
import { useViewingYearCalendar } from '@/features/AcademicYears/hooks/useViewingAcademicYear';
import { studentListRead } from '@/features/Students/hooks/useStudents';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { useSchoolToday } from '@/hooks/useSchoolFormat';
import { useDialog } from '@/shared/useDialog';
import { defaultGoalPeriod, goalSections } from '../config/classGoals';
import type { ChartStudent } from '../config/rewardChart';
import ClassGoalsPanel from './ClassGoalsPanel';

type Props = {
  /** The table's class and section filters; none lists every section the reader can see. */
  classId: string;
  sectionId: string;
};

/**
 * Where teachers set their classes' goals, ahead of printing, in the page
 * header beside the reward bank: setting up, not printing. The star chart then
 * prints each section's goal, whoever prints it.
 */
export function ClassGoalsButton({ classId, sectionId }: Props) {
  const { t, language } = useTranslation();
  const { can, isFamily } = useViewerRole();
  const { openDialog } = useDialog();
  const queryClient = useQueryClient();
  const scope = useAcademicYearScope();
  const year = useViewingYearCalendar();
  const today = useSchoolToday();
  const yearMonths = useMemo(() => (year ? monthsBetween(year.instructionStartsOn, year.instructionEndsOn) : []), [year]);
  const initialPeriod = defaultGoalPeriod(yearMonths, today);
  if (isFamily || !can('update:class-goals')) return null;

  const label = t('behaviorRewards.goals.button');
  const open = async () => {
    if (!initialPeriod) return;
    // The sections the reader sets goals for, from the roll; without it the dialog still opens, listing none.
    const sections = await queryClient.fetchQuery({ ...yearScopedQueryOptions(studentListRead, scope), staleTime: 60_000 })
      .then((response) => goalSections(((response as { data?: ChartStudent[] })?.data ?? []), { classId, sectionId }), () => []);
    const sheetLanguage = ((LANGUAGE_VALUES as readonly string[]).includes(language) ? language : 'fr') as Language;
    openDialog({
      title: label,
      showButtons: false,
      children: <ClassGoalsPanel sections={sections} yearMonths={yearMonths} initialPeriod={initialPeriod} language={sheetLanguage} />,
    });
  };

  return (
    <NButton type="button" variant="outline" size="sm" disabled={!scope.ready || !initialPeriod} onClick={() => { void open(); }}>
      <Target className="size-4" aria-hidden />
      {label}
    </NButton>
  );
}
