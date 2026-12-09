'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { setUserPasswordApi } from '@/services/userApi';

export type SetPasswordVariables = {
  userId: string;
  password: string;
  requireChange: boolean;
};

/**
 * The admin-typed password for a teacher or staff member. Like the access
 * reset, the dialog owns its messaging, and the lists refresh on both paths:
 * a pending login becomes active, and a refusal means the row was stale.
 */
export const useSetUserPassword = () => {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    gcTime: 0,
    mutationFn: async ({ userId, password, requireChange }: SetPasswordVariables) =>
      setUserPasswordApi(userId, { password, requireChange }),
    onSettled: async (_result, _error, { userId }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['users'] }),
        queryClient.invalidateQueries({ queryKey: ['staff'] }),
        queryClient.invalidateQueries({ queryKey: ['teachers'] }),
        queryClient.invalidateQueries({ queryKey: ['access-reset-target', userId] }),
      ]);
    },
  });

  return {
    setPassword: mutation.mutateAsync,
    isSettingPassword: mutation.isPending,
  };
};
