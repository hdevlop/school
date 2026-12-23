'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'najm-i18n/react';
import { auth } from '@/najm.auth';
import { useDialog } from '@/shared/useDialog';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { usesTeacherDashboard } from '@/features/Dashboard/config/dashboardAudience';
import { getOwnTeacherProfileApi, updateOwnTeacherProfileApi } from '@/services/teacherApi';
import OwnProfileForm from '../components/OwnProfileForm';

const OWN_PROFILE_KEY = ['teacher-own-profile'] as const;

/** A teacher whose role may change their own details. The route finds the record by the account. */
export function useCanEditOwnProfile() {
  const { role, can } = useViewerRole();
  return usesTeacherDashboard(role) && can('update:own-profile');
}

export const useOwnTeacherProfile = (enabled = true) =>
  useQuery({ queryKey: OWN_PROFILE_KEY, queryFn: getOwnTeacherProfileApi, enabled });

export function useUpdateOwnTeacherProfile() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: updateOwnTeacherProfileApi,
    onSuccess: async (profile, changes) => {
      client.setQueryData(OWN_PROFILE_KEY, profile);
      // The account shows the name, and the server renewed its tokens for the
      // new one. The save stands if this refresh fails.
      if (changes.name) {
        await auth.client.refresh().then(() => auth.client.fetchUser()).catch(() => undefined);
      }
      // The name, phone and address also show on the profile sheet and the home page.
      await Promise.all([
        client.invalidateQueries({ queryKey: ['staff', 'me'] }),
        client.invalidateQueries({ queryKey: ['dashboard', 'teacher'] }),
      ]);
    },
  });
}

export function useEditOwnProfile() {
  const { t } = useTranslation();
  const { openDialog } = useDialog();
  return () => openDialog({
    title: t('teachers.ownProfile.edit'),
    children: <OwnProfileForm />,
    width: 'xl',
    // The form owns its own buttons, so a refused save stays beside its field values.
    showButtons: false,
  });
}
