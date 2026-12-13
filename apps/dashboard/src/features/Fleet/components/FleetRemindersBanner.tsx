'use client'

import React from 'react';
import Link from 'next/link';
import { AlertTriangle, ChevronRight } from 'lucide-react';
import { useTranslation } from 'najm-i18n/react';
import { isActionableReminder } from '@sms/contracts';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { useFleetReminders } from '../hooks/useFleet';

/**
 * A line on the dashboard while some bus is due: hidden when nothing is,
 * when the reminders cannot be read, and for anyone who may not read them.
 */
const FleetRemindersBanner = () => {
  const { t } = useTranslation();
  const { can, isSchoolWide } = useViewerRole();
  const allowed = isSchoolWide && can('read:maintenance');
  const { reminders } = useFleetReminders({ enabled: allowed });
  if (!allowed || !reminders) return null;
  let overdue = 0, soon = 0;
  for (const bus of reminders) for (const reminder of bus.reminders.filter(isActionableReminder)) {
    if (reminder.status === 'overdue') overdue += 1; else soon += 1;
  }
  if (!overdue && !soon) return null;
  return (
    <Link
      href="/transport-reminders"
      className="flex items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100 dark:hover:bg-amber-950/60"
    >
      <AlertTriangle className="h-4 w-4 shrink-0" />
      <span className="flex-1">
        <span className="font-semibold">{t('fleet.banner.title')}</span>{' '}
        {[overdue ? t('fleet.banner.overdue', { count: overdue }) : null, soon ? t('fleet.banner.dueSoon', { count: soon }) : null].filter(Boolean).join(' · ')}
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 rtl:rotate-180" />
    </Link>
  );
};

export default FleetRemindersBanner;
