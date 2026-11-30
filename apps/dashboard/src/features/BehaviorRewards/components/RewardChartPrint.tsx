'use client';

import { useMemo, useState } from 'react';
import type { Table } from '@tanstack/react-table';
import { Printer } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { NButton, useNajmFormat, useTableStore } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { monthsBetween } from '@sms/contracts/academic-years';
import { useAcademicYearScope, yearScopedQueryOptions } from '@/features/AcademicYears/hooks/useYearScopedQuery';
import { useViewingAcademicYear, useViewingYearCalendar } from '@/features/AcademicYears/hooks/useViewingAcademicYear';
import { studentListRead } from '@/features/Students/hooks/useStudents';
import { teacherListRead } from '@/features/Teachers/hooks/useTeachers';
import { useSchoolFormat, useSchoolToday } from '@/hooks/useSchoolFormat';
import { useSchoolPrintBranding } from '@/hooks/useSchoolPrintOptions';
import { MobileFeatureActions } from '@/shared/FeatureActions';
import { printSchoolDocument } from '@/shared/schoolPrintDocument';
import { useDialog } from '@/shared/useDialog';
import { LANGUAGE_VALUES, type Language } from '@sms/contracts';
import type { RewardPrintValues } from '../config/behaviorRewardSchemas';
import { translateIn } from '../config/behaviorRewardOptions';
import {
  buildRewardCharts, chartPeriodLabel, chartPeriods, markTeachers, parsePeriodKey, periodColumns, periodKey, recentWeeks, starsOfTheWeek,
  type ChartReward, type ChartStudent,
} from '../config/rewardChart';
import { goalSections, printedGoal, type ClassGoal } from '../config/classGoals';
import { classGoalListRead } from '../hooks/useClassGoals';
import { certificateRewardsFromTable, type CertificateReward } from '../config/rewardCertificatePrint';
import { useCertificatePrint } from './RewardCertificatesButton';
import { buildRewardChartDocument, buildStarOfTheWeekDocument, buildTeacherGuideDocument } from '../config/rewardChartDocument';
import RewardPrintForm, { REWARD_PRINT_FORM_ID } from './RewardPrintForm';

type Props = {
  /** The table's class and section filters; none prints every section the reader can see. */
  classId: string;
  sectionId: string;
  disabled?: boolean;
};

// A sheet starts in the interface's language; one the catalog lacks falls back to French.
const printLanguage = (language: string): Language =>
  ((LANGUAGE_VALUES as readonly string[]).includes(language) ? language : 'fr') as Language;

/**
 * Every print of the page behind one button and one dialog: the star chart
 * over a month, a semester or the year, with each section's class goal as its
 * teacher set it (in the page header, beforehand, so whoever prints types
 * nothing); the star of the week; the certificates of the rewards checked in
 * the table; the teacher's guide. The chart and the star print one sheet per
 * section in the table's class filter (or every section the reader teaches or
 * oversees), from the rewards the table shows: its category, type, subject and
 * search filters apply too.
 */
export function RewardChartPrint({ classId, sectionId, disabled }: Props) {
  const { t, language } = useTranslation();
  // The table's rows are the rewards, which carry what the chart and the certificates each read.
  const table: Table<ChartReward & CertificateReward> | null = useTableStore.use.table();
  const { displayDateOnly } = useSchoolFormat();
  const { openDialog } = useDialog();
  const selected = Object.values(useTableStore.use.rowSelection()).filter(Boolean).length;
  const certificates = useCertificatePrint();
  const queryClient = useQueryClient();
  const scope = useAcademicYearScope();
  const { timeZone } = useNajmFormat();
  const { viewingYear } = useViewingAcademicYear();
  const year = useViewingYearCalendar();
  const today = useSchoolToday();
  const { school, isSettingsLoading } = useSchoolPrintBranding(language);
  const [printing, setPrinting] = useState(false);

  const yearMonths = useMemo(() => (year ? monthsBetween(year.instructionStartsOn, year.instructionEndsOn) : []), [year]);
  const periods = useMemo(() => (yearMonths.length ? chartPeriods(yearMonths, today) : []), [yearMonths, today]);
  const weeks = useMemo(() => (year ? recentWeeks(today, year.instructionStartsOn, year.instructionEndsOn) : []), [year, today]);

  const sheetOptions = (lang: Language) => {
    // Under the title, the school's other language: French under Arabic, Arabic under French.
    const second = lang === 'ar' ? 'fr' : lang === 'fr' ? 'ar' : null;
    return {
      t: translateIn(lang), language: lang, assetOrigin: window.location.origin, yearLabel: viewingYear ?? '', printedOn: displayDateOnly(today),
      school: { ...school, name: (lang === 'ar' && school.nameAr) || school.name },
      caption: second ? translateIn(second) : null,
    };
  };

  const loadStudents = async () => {
    const response = await queryClient.fetchQuery({ ...yearScopedQueryOptions(studentListRead, scope), staleTime: 60_000 });
    return ((response as { data?: ChartStudent[] })?.data ?? []) as ChartStudent[];
  };

  // The viewed year's class goals, fetched afresh: a teacher may have just set one.
  const loadGoals = async () => {
    const response = await queryClient.fetchQuery({ ...yearScopedQueryOptions(classGoalListRead, scope), staleTime: 0 });
    return ((response as { data?: ClassGoal[] })?.data ?? []) as ClassGoal[];
  };

  // The user ids of the school's teachers, or null when the reader may not list them.
  const teacherUserIds = async () => {
    try {
      const response = await queryClient.fetchQuery({ ...yearScopedQueryOptions(teacherListRead, scope), staleTime: 60_000 });
      const teachers = ((response as { data?: { userId?: string | null }[] })?.data ?? []);
      return new Set(teachers.map((teacher) => teacher.userId).filter((id): id is string => Boolean(id)));
    } catch {
      return null;
    }
  };

  const print = async (values: RewardPrintValues) => {
    setPrinting(true);
    try {
      if (values.sheet === 'certificates') {
        if (!table || !selected) toast.info(t('behaviorRewards.certificates.selectToPrint'));
        else await certificates.print(certificateRewardsFromTable(table), values.language);
        return;
      }
      if (values.sheet === 'guide') {
        await printSchoolDocument(buildTeacherGuideDocument(sheetOptions(values.language)));
        return;
      }
      const students = await loadStudents();
      // Every page of the table, its filters applied; an administrator's rewards
      // count their stars, but the sheet names only the teachers who gave them.
      const rewards = markTeachers(table ? table.getPrePaginationRowModel().rows.map((row) => row.original) : [], await teacherUserIds());

      if (values.sheet === 'star') {
        const week = weeks.find((item) => item.from === values.week);
        const stars = week ? starsOfTheWeek(students, rewards, { week, timeZone, classId, sectionId }) : [];
        if (!stars.length) {
          toast.info(t('behaviorRewards.star.empty'));
          return;
        }
        const sheetT = translateIn(values.language);
        await printSchoolDocument(buildStarOfTheWeekDocument(stars, {
          ...sheetOptions(values.language), categoryLabel: (category) => sheetT(`behaviorRewards.categories.${category}`),
          photoOf: (pupilId) => students.find((student) => student.id === pupilId)?.image,
        }));
        return;
      }

      const period = parsePeriodKey(values.period);
      if (!period) return;
      // Goals that cannot be read leave each section its suggested goal rather than stop the print.
      const goals = await loadGoals().catch(() => [] as ClassGoal[]);
      const roll = new Map(goalSections(students, { classId, sectionId }).map((section) => [section.id, section]));
      const sections = buildRewardCharts(students, rewards, { columns: periodColumns(period, yearMonths), timeZone, classId, sectionId });
      if (!sections.length) {
        toast.info(t('behaviorRewards.chart.empty', { period: chartPeriodLabel(period, t) }));
        return;
      }
      await printSchoolDocument(buildRewardChartDocument(sections, {
        ...sheetOptions(values.language), periodLabel: chartPeriodLabel(period, translateIn(values.language)),
        goalFor: (id) => printedGoal(goals, roll.get(id), period, yearMonths, values.language),
      }));
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : t(`behaviorRewards.${values.sheet}.failed`));
    } finally {
      setPrinting(false);
    }
  };

  const label = t('behaviorRewards.chart.dialogTitle');
  const open = () => {
    void openDialog({
      title: label,
      children: (
        <RewardPrintForm periods={periods} weeks={weeks} selected={selected}
          defaults={{
            // Pupils checked in the table are there to get their certificates.
            sheet: selected ? 'certificates' : 'chart',
            language: printLanguage(language), period: periods[0] ? periodKey(periods[0]) : '', week: weeks[0]?.from ?? '',
          }} />
      ),
      primaryButton: {
        form: REWARD_PRINT_FORM_ID,
        text: label,
        onClick: async (values: RewardPrintValues) => { await print(values); },
      },
    });
  };

  return (
    <MobileFeatureActions>
      <NButton type="button" variant="outline" size="icon" className="relative shrink-0" aria-label={label} title={label}
        disabled={disabled || !table || printing || !scope.ready || isSettingsLoading || certificates.disabled || !periods.length}
        leftIcon={<Printer className="size-4" />} onClick={open}>
        {selected > 0 && (
          <span aria-hidden className="absolute -end-1.5 -top-1.5 grid min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-primary-foreground tabular-nums">
            {selected}
          </span>
        )}
      </NButton>
    </MobileFeatureActions>
  );
}
