'use client';

import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import * as hoursApi from '@/services/staffHoursApi';
import type { StaffDayHours, StaffHours } from '@/services/staffHoursApi';

const HOURS_KEY = ['staff-hours'];

/** Each level's arrival time for permanent staff, and the personal arrangements. */
export function useStaffHours() {
  const query = useQuery({ queryKey: HOURS_KEY, queryFn: hoursApi.getStaffHoursApi });
  return {
    hours: (query.data?.data ?? null) as StaffHours | null,
    isLoading: query.isPending,
    error: query.error,
  };
}

/** Each staff member's expected arrival and departure on `date`, for the register. */
export function useStaffDayHours(date: string) {
  const query = useQuery({
    queryKey: [...HOURS_KEY, 'day', date],
    queryFn: () => hoursApi.getStaffDayHoursApi(date),
    enabled: Boolean(date),
  });
  return useMemo(
    () => new Map(((query.data?.data ?? []) as StaffDayHours[]).map((row) => [row.staffId, row])),
    [query.data],
  );
}

function useHoursMutation<T>(mutationFn: (input: T) => Promise<any>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (response) => {
      if (response?.message) toast.success(response.message);
      queryClient.invalidateQueries({ queryKey: HOURS_KEY });
      // A change judges the device's marks again: the register may change too.
      queryClient.invalidateQueries({ queryKey: ['attendance-staff'] });
      // Excluding someone takes them off the register's list, kept per date.
      queryClient.invalidateQueries({ predicate: (query) => String(query.queryKey[0] ?? '').startsWith('staff-attendance-roster') });
      queryClient.invalidateQueries({ queryKey: ['dashboard', 'attendance'] });
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || error?.message);
    },
  });
}

export function useSaveCycleHours() {
  return useHoursMutation(hoursApi.saveCycleHoursApi);
}

export function useSaveExemptStaff() {
  return useHoursMutation(hoursApi.saveExemptStaffApi);
}

export function useAddStaffAllowance() {
  return useHoursMutation(hoursApi.addStaffAllowanceApi);
}

export function useRemoveStaffAllowance() {
  return useHoursMutation(hoursApi.removeStaffAllowanceApi);
}
