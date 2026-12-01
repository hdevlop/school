'use client';

import { FEATURE_ICONS } from '@/shared/featureIcons';

import { Clock, Layers3 } from 'lucide-react';
import { SchoolPageHeader as NPageHeader } from '@/components/SchoolPageHeader';
import { NajmScroll, NEmptyState, NErrorState, NPageHeaderActions } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { useTeacherOverview } from '@/features/Dashboard/hooks/useTeacherDashboard';
import { useViewingAcademicYear } from '@/features/AcademicYears/hooks/useViewingAcademicYear';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';
import PageHeaderGlobalActions from '@/shared/PageHeaderGlobalActions';
import { useTeacherRoutine } from '../hooks/useClassRoutines';
import { ROUTINE_DAYS, type RoutineDay, type RoutineSchedule } from '../types';
import ClassRoutineSkeleton from './ClassRoutineSkeleton';
import TeacherWeek from './TeacherWeek';
import DutyRosterLink from '@/features/DutyRosters/components/DutyRosterLink';

const Chip = ({ icon: Icon, label, value }: { icon: typeof Clock; label: string; value: string }) => (
  <span className="flex min-w-0 items-center gap-2 rounded-lg border bg-card px-3 py-1.5 text-xs text-muted-foreground">
    <Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
    <span className="min-w-0 truncate" title={label}>{label}</span>
    <span className="ms-auto shrink-0 text-sm font-semibold text-foreground md:ms-0">{value}</span>
  </span>
);

// The school's business date names today; Sunday is index 0.
const weekdayOf = (date?: string | null): RoutineDay | null => {
  if (!date) return null;
  const index = new Date(`${date}T12:00:00Z`).getUTCDay();
  return ROUTINE_DAYS[(index + 6) % 7];
};

/** A teacher's Planning: their own week across every section they teach. */
export default function TeacherRoutinePage() {
  const { t } = useTranslation();
  const { number } = useSchoolFormat();
  const { viewingYear } = useViewingAcademicYear();
  const overview = useTeacherOverview();
  const teacherId = overview.data?.teacher.id;
  const routine = useTeacherRoutine(teacherId, viewingYear);
  const schedules: RoutineSchedule[] = routine.data ?? [];
  const lessonCount = schedules.reduce((total, schedule) => total + schedule.entries.length, 0);
  const loading = overview.isPending || (Boolean(teacherId) && routine.isPending);
  const failed = overview.isError || routine.isError;

  return (
    <div className="flex h-full min-h-0 min-w-0 w-full flex-1 flex-col gap-3 overflow-hidden">
      <NPageHeader
        icon={FEATURE_ICONS.classRoutines}
        title={t('classRoutines.ui.teacher.myWeekTitle')}
        subtitle={t('classRoutines.ui.teacher.myWeekSubtitle')}
        className="shrink-0"
      >
        <NPageHeaderActions>
          <DutyRosterLink />
          <PageHeaderGlobalActions />
        </NPageHeaderActions>
      </NPageHeader>

      {loading ? (
        <NajmScroll axis="y" autoHide="scroll" className="flex-1">
          <ClassRoutineSkeleton />
        </NajmScroll>
      ) : failed ? (
        <NajmScroll axis="y" autoHide="scroll" className="flex-1">
          <NErrorState
            surface="panel"
            message={t('classRoutines.ui.errors.loadFailed')}
            onRetry={() => void (overview.isError ? overview.refetch() : routine.refetch())}
          />
        </NajmScroll>
      ) : schedules.length ? (
        <>
          {/* Phones: the two counts share the full width; wider screens keep them compact. */}
          <div className="grid shrink-0 grid-cols-2 gap-2 md:flex md:flex-wrap">
            <Chip icon={Clock} label={t('classRoutines.ui.teacher.weeklyLessons')} value={number(lessonCount)} />
            <Chip icon={Layers3} label={t('classRoutines.ui.teacher.sections')} value={number(schedules.length)} />
          </div>
          <TeacherWeek schedules={schedules} today={weekdayOf(overview.data?.date)} />
        </>
      ) : (
        <NajmScroll axis="y" autoHide="scroll" className="flex-1">
          <NEmptyState
            icon={FEATURE_ICONS.classRoutines}
            title={t('classRoutines.ui.teacher.noRoutine')}
            description={t('classRoutines.ui.teacher.noRoutineDescription')}
            className="rounded-2xl border border-dashed bg-card/50 py-10"
          />
        </NajmScroll>
      )}
    </div>
  );
}
