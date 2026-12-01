'use client';

import { useRouter } from 'next/navigation';
import { DoorOpen } from 'lucide-react';
import { NButton } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';

export const DUTY_ROSTERS_PATH = '/class-routines/gardes';

/** The timetable's way to the gate-duty rosters, which share its access. */
export default function DutyRosterLink({ className }: { className?: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <NButton
      variant="outline"
      className={className ?? 'h-10 border-border text-foreground'}
      leftIcon={<DoorOpen className="h-4 w-4" />}
      onClick={() => router.push(DUTY_ROSTERS_PATH)}
    >
      {t('dutyRosters.ui.link')}
    </NButton>
  );
}
