'use client';

import { useEntityCRUD } from 'najm-kit/query/crud';
import * as classGoalApi from '@/services/classGoalApi';
import { useYearScopedList, type YearScopedRead } from '@/features/AcademicYears/hooks/useYearScopedQuery';
import type { ClassGoal } from '../config/classGoals';

/** The viewed year's class goals; the print reads the same list. */
export const classGoalListRead = { resource: 'class-goals', fetch: classGoalApi.getClassGoalsApi } satisfies YearScopedRead;

// Setting is a create that replaces the section's goal for the period; both mutations refresh every year's list.
export const useClassGoals = (options?: { enabled?: boolean }) => {
  const { enabled = true } = options || {};
  const crud = useEntityCRUD('class-goals', {
    getAll: classGoalApi.getClassGoalsApi,
    create: classGoalApi.setClassGoalApi,
    delete: classGoalApi.deleteClassGoalApi,
  });
  const { data, isLoading, isError, error } = useYearScopedList({ ...classGoalListRead, enabled });
  const { mutateAsync: setClassGoal, isLoading: isSaving } = crud.useCreate();
  const { mutateAsync: deleteClassGoal, isLoading: isDeleting } = crud.useDelete();
  return {
    classGoals: data as ClassGoal[],
    isClassGoalsLoading: isLoading,
    isError,
    error,
    setClassGoal,
    deleteClassGoal,
    isSaving,
    isDeleting,
  };
};
