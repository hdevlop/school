'use client'

import React from 'react';
import { NBadge, type BadgeColor } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { FleetReminder, FleetReminderStatus } from '@sms/contracts';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';

const STATUS_COLORS: Record<FleetReminderStatus, BadgeColor> = {
  overdue: 'destructive', dueSoon: 'warning', ok: 'success', unknown: 'neutral',
};

/** Late, soon, fine or not known: always a word beside the colour. */
export const ReminderStatusBadge = ({ status }: { status: FleetReminderStatus }) => {
  const { t } = useTranslation();
  return <NBadge color={STATUS_COLORS[status]} label={t(`fleet.reminders.statuses.${status}`)} look="soft" />;
};

/** "due at 152,000 km · 1,200 km left · last 11/11/2026", in the reader's words. */
export function useReminderDetail() {
  const { t } = useTranslation();
  const { displayDateOnly, number } = useSchoolFormat();
  return (reminder: FleetReminder) => {
    if (reminder.status === 'unknown') {
      return reminder.kind === 'oilChange' ? t('fleet.reminders.noOilChange') : t('fleet.reminders.noDate');
    }
    const parts: string[] = [];
    if (reminder.dueKm != null) {
      parts.push(t('fleet.reminders.dueAt', { km: number(reminder.dueKm) }));
      if (reminder.kmLeft != null) parts.push(reminder.kmLeft < 0
        ? t('fleet.reminders.kmLate', { km: number(Math.abs(reminder.kmLeft)) })
        : t('fleet.reminders.kmLeft', { km: number(reminder.kmLeft) }));
    }
    if (reminder.dueOn) {
      parts.push(t('fleet.reminders.dueOn', { date: displayDateOnly(reminder.dueOn) }));
      if (reminder.daysLeft != null) parts.push(reminder.daysLeft < 0
        ? t('fleet.reminders.daysLate', { count: Math.abs(reminder.daysLeft) })
        : t('fleet.reminders.daysLeft', { count: reminder.daysLeft }));
    }
    if (reminder.kind === 'oilChange' && reminder.lastOn) parts.push(t('fleet.reminders.lastDone', { date: displayDateOnly(reminder.lastOn) }));
    return parts.join(' · ');
  };
}
