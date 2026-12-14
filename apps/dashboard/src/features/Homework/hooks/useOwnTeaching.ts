import { useMemo } from 'react';
import { useTeachers } from '@/features/Teachers/hooks/useTeachers';
import { useTeacherOverview } from '@/features/Dashboard/hooks/useTeacherDashboard';
import type { TeachingAssignment } from '../config/homeworkTeaching';

/** `teacherId`: the teacher's own record, which their assessments name; null for other roles. */
export type OwnTeaching = { assignments: TeachingAssignment[] | null; teacherId: string | null; isLoading: boolean };

// A teacher works only where they teach. Other roles get `null`: every class,
// section and subject.
export function useOwnTeaching(isTeacher: boolean): OwnTeaching {
  const { data: overview, isLoading: isOverviewLoading } = useTeacherOverview(undefined, isTeacher);
  const { teachers, isTeachersLoading } = useTeachers({ enabled: isTeacher });
  return useMemo(() => {
    if (!isTeacher) return { assignments: null, teacherId: null, isLoading: false };
    const self = (teachers || []).find((teacher: any) => teacher.id === overview?.teacher?.id);
    return {
      assignments: Array.isArray(self?.assignments) ? self.assignments : [],
      teacherId: self?.id ?? null,
      isLoading: isOverviewLoading || isTeachersLoading,
    };
  }, [isTeacher, teachers, overview, isOverviewLoading, isTeachersLoading]);
}
