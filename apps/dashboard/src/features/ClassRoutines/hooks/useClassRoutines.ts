'use client';

import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from 'najm-auth/client/react';
import { toast } from 'sonner';
import { withAcademicYear } from '@/features/AcademicYears/utils/yearScope';
import * as routineApi from '@/services/classRoutineApi';
import { useTranslation } from 'najm-i18n/react';
import type { RoutineClassSections, RoutineSchedule, RoutineScheduleSummary } from '../types';

const payload = (response: any, fallback: any) => response?.data ?? fallback;
const errorMessage = (error: any, fallback: string) => error?.response?.data?.message || error?.message || fallback;

export const useRoutinePeriods = () => useQuery({
  queryKey: ['class-routines', 'periods'],
  queryFn: routineApi.getRoutinePeriodsApi,
  select: (response) => payload(response, []),
});

type RoutineActor = { id?: string; role?: string } | null;

// The cache key and request of each timetable read. The hooks and the page
// warm-up both build their query here, so a warmed answer lands where the page reads.

/** The classes and sections a reader may pick in a year. */
export const routineClassSectionsQuery = (academicYear: string | undefined, actor: RoutineActor) => ({
  queryKey: ['class-routines', 'sections', academicYear, actor?.id, actor?.role],
  queryFn: () => withAcademicYear(academicYear, () => routineApi.getRoutineClassSectionsApi()),
});

// The year travels as X-Academic-Year: a query value that disagreed with
// the header would be refused.
/** The year's weeks, without their lessons. */
export const routineListQuery = ({ academicYear, ...filters }: Record<string, any>) => ({
  queryKey: ['class-routines', 'list', academicYear, filters],
  queryFn: () => withAcademicYear(academicYear, () => routineApi.getClassRoutinesApi(filters)),
});

/** One week with its lessons. */
export const routineQuery = (id: string | undefined, academicYear?: string) => ({
  queryKey: ['class-routines', id],
  queryFn: () => withAcademicYear(academicYear, () => routineApi.getClassRoutineApi(id)),
});

/** A teacher's own week. */
export const teacherRoutineQuery = (teacherId: string | undefined, academicYear?: string) => ({
  queryKey: ['class-routines', 'teacher', teacherId, academicYear],
  queryFn: () => withAcademicYear(academicYear, () => routineApi.getTeacherRoutineApi(teacherId)),
});

/** The week a section opens on: its published one, else a draft, else the first. */
export const openingRoutine = <T extends { status?: string }>(schedules: readonly T[]): T | undefined =>
  schedules.find((item) => item.status === 'published')
  || schedules.find((item) => item.status === 'draft')
  || schedules[0];

// The timetable endpoint supplies each reader's allowed class selection.
export const useRoutineClassSections = (academicYear?: string) => {
  const { user } = useAuth();
  const actor = user as RoutineActor;
  return useQuery({
    ...routineClassSectionsQuery(academicYear, actor),
    select: (response): RoutineClassSections => payload(response, { classes: [], sections: [] }),
    enabled: Boolean(academicYear && actor?.id),
  });
};

export const useRoutineAssignments =(sectionId?: string) => useQuery({
  queryKey: ['class-routines', 'assignments', sectionId],
  queryFn: () => routineApi.getRoutineAssignmentsApi(sectionId),
  select: (response) => payload(response, []),
  enabled: Boolean(sectionId),
});

export const useRoutineSubjects = (enabled = true) => useQuery({
  queryKey: ['class-routines', 'subjects'],
  queryFn: routineApi.getRoutineSubjectsApi,
  select: (response) => payload(response, []),
  enabled,
});

export const useRoutineDutyCandidates = (enabled = true) => useQuery({
  queryKey: ['class-routines', 'duty-candidates'],
  queryFn: routineApi.getRoutineDutyCandidatesApi,
  select: (response) => payload(response, []),
  enabled,
});

export const useRoutineList = (filters: Record<string, any>, enabled = true) => useQuery({
  ...routineListQuery(filters),
  select: (response): RoutineScheduleSummary[] => payload(response, []),
  enabled,
});

/** Load visible weeks in parallel and share the individual routine cache. */
export const useRoutineDetails = (ids: readonly string[], academicYear?: string) => useQueries({
  queries: ids.map((id) => ({
    ...routineQuery(id, academicYear),
    select: (response: any): RoutineSchedule => payload(response, null),
  })),
});

export const useRoutine = (id?: string, academicYear?: string) => useQuery({
  ...routineQuery(id, academicYear),
  select: (response): RoutineSchedule | null => payload(response, null),
  enabled: Boolean(id),
});

export const useTeacherRoutine = (teacherId?: string, academicYear?: string) => useQuery({
  ...teacherRoutineQuery(teacherId, academicYear),
  select: (response) => payload(response, []),
  enabled: Boolean(teacherId),
});

export function useRoutineMutations() {
  const client = useQueryClient();
  const { t } = useTranslation();
  const invalidate = async () => client.invalidateQueries({ queryKey: ['class-routines'] });
  const useNamedMutation = (fn: (variables: any) => Promise<any>, success: string) => useMutation<any, any, any>({
    mutationFn: fn,
    onSuccess: async () => {
      await invalidate();
      toast.success(success);
    },
    onError: (error) => toast.error(errorMessage(error, t('classRoutines.ui.messages.saveError'))),
  });

  return {
    createSchedule: useNamedMutation(routineApi.createClassRoutineApi, t('classRoutines.ui.messages.routineCreated')),
    updateSchedule: useNamedMutation(routineApi.updateClassRoutineApi, t('classRoutines.ui.messages.routineUpdated')),
    updateLayout: useNamedMutation(routineApi.updateRoutineLayoutApi, t('classRoutines.ui.messages.timesUpdated')),
    updateLayouts: useNamedMutation(routineApi.updateRoutineLayoutsApi, t('classRoutines.ui.messages.timesUpdated')),
    deleteSchedule: useNamedMutation(routineApi.deleteClassRoutineApi, t('classRoutines.ui.messages.routineDeleted')),
    publishSchedule: useNamedMutation(routineApi.publishClassRoutineApi, t('classRoutines.ui.messages.routinePublished')),
    archiveSchedule: useNamedMutation(routineApi.archiveClassRoutineApi, t('classRoutines.ui.messages.routineArchived')),
    createEntry: useNamedMutation(routineApi.createRoutineEntryApi, t('classRoutines.ui.messages.lessonAdded')),
    updateEntry: useNamedMutation(routineApi.updateRoutineEntryApi, t('classRoutines.ui.messages.lessonUpdated')),
    deleteEntry: useNamedMutation(routineApi.deleteRoutineEntryApi, t('classRoutines.ui.messages.lessonRemoved')),
    createDuty: useNamedMutation(routineApi.createRoutineDutyApi, t('classRoutines.ui.messages.supervisionAssigned')),
    updateDuty: useNamedMutation(routineApi.updateRoutineDutyApi, t('classRoutines.ui.messages.supervisionUpdated')),
    deleteDuty: useNamedMutation(routineApi.deleteRoutineDutyApi, t('classRoutines.ui.messages.supervisionRemoved')),
    createPeriod: useNamedMutation(routineApi.createRoutinePeriodApi, t('classRoutines.ui.messages.periodCreated')),
    updatePeriod: useNamedMutation(routineApi.updateRoutinePeriodApi, t('classRoutines.ui.messages.periodUpdated')),
    // The import sheet reports the outcome and any refusal itself.
    importRoutines: useMutation<any, any, any>({ mutationFn: routineApi.importClassRoutinesApi, onSuccess: invalidate }),
  };
}
