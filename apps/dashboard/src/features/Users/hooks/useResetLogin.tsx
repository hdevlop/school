'use client'

import React from 'react';
import { KeyRound, Mail, RectangleEllipsis } from 'lucide-react';
import { useDialog } from '@/shared/useDialog';
import { useTranslation } from 'najm-i18n/react';

import ResetLoginDialog from '../components/ResetLoginDialog';
import SetPasswordDialog from '../components/SetPasswordDialog';
import { useViewerRole } from './useViewerRole';

/**
 * Access actions for people with their own login. Pending staff invitations
 * use the same permission, fresh-state checks and audited delivery as recovery.
 */
export function useResetLogin() {
  const { t } = useTranslation();
  const { openDialog } = useDialog();
  const { can } = useViewerRole();
  const canReset = can('reset:users');

  const openReset = (userId: string, invitationApproval = false) => openDialog({
    title: t(invitationApproval ? 'staff.invitation.approve' : 'users.accessReset.title'),
    children: <ResetLoginDialog userId={userId} invitationApproval={invitationApproval} />,
    width: 'lg',
    // The dialog owns its own confirm, as on the Users page.
    showButtons: false,
  });

  const openSetPassword = (userId: string, name?: string | null) => openDialog({
    title: t('users.setPassword.title'),
    children: <SetPasswordDialog userId={userId} name={name} />,
    width: 'md',
    showButtons: false,
  });

  /**
   * The menu items for a teacher's or staff member's login, or none without
   * permission or a login: choose a new password to hand over in person, and
   * the emailed reset or invitation.
   */
  const resetItems = (userId?: string | null, { invitationApproval = false, name = null as string | null } = {}) => (canReset && userId
    ? [
      { label: t('users.setPassword.action'), icon: RectangleEllipsis, separatorBefore: true, onSelect: () => openSetPassword(userId, name) },
      { label: t(invitationApproval ? 'staff.invitation.approve' : 'users.accessReset.action'), icon: invitationApproval ? Mail : KeyRound, onSelect: () => openReset(userId, invitationApproval) },
    ]
    : []);

  return { canReset, resetItems, openReset, openSetPassword };
}
