'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useTranslation } from 'najm-i18n/react';
import { withAcademicYear } from '@/features/AcademicYears/utils/yearScope';
import * as rosterApi from '@/services/dutyRosterApi';
import type { DutyRoster, DutyRosterDraft } from '../types';

const errorMessage = (error: any, fallback: string) => error?.response?.data?.message || error?.message || fallback;

// The year travels as X-Academic-Year, so the key names it too.
export const useDutyRosters = (academicYear?: string) => useQuery({
  queryKey: ['duty-rosters', academicYear],
  queryFn: () => withAcademicYear(academicYear, () => rosterApi.getDutyRostersApi()),
  select: (response: any): DutyRoster[] => response?.data ?? [],
  enabled: Boolean(academicYear),
});

/** Writes go to the year the page shows, whatever the tab selects meanwhile. */
export function useDutyRosterMutations(academicYear?: string) {
  const client = useQueryClient();
  const { t } = useTranslation();
  const useNamed = <V,>(fn: (variables: V) => Promise<any>, success: string) => useMutation<any, any, V>({
    mutationFn: (variables) => withAcademicYear(academicYear, () => fn(variables)),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['duty-rosters'] });
      toast.success(success);
    },
    onError: (error) => toast.error(errorMessage(error, t('dutyRosters.ui.messages.saveError'))),
  });
  return {
    create: useNamed((draft: DutyRosterDraft) => rosterApi.createDutyRosterApi(draft), t('dutyRosters.ui.messages.created')),
    update: useNamed(({ id, draft }: { id: string; draft: DutyRosterDraft }) => rosterApi.updateDutyRosterApi({ id, ...draft }), t('dutyRosters.ui.messages.updated')),
    remove: useNamed((id: string) => rosterApi.deleteDutyRosterApi(id), t('dutyRosters.ui.messages.deleted')),
  };
}
