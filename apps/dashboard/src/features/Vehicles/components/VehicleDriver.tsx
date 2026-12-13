"use client";

import React from 'react';
import { UserRound } from 'lucide-react';
import { NAvatar, cn } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { getStaffAvatar } from '@/features/Staff/utils/staffAvatar';

type Driver = { name?: string | null; image?: string | null; gender?: string | null } | null | undefined;

/**
 * Who drives the bus today: their photo (or the driver drawing for their
 * gender when they have none) and name, or a plain "no driver" line.
 */
export function VehicleDriver({ driver, className }: { driver: Driver; className?: string }) {
  const { t } = useTranslation();
  return (
    <div className={cn('flex items-center gap-3 rounded-lg bg-muted/50 p-2', className)}>
      {driver?.name
        ? <NAvatar src={driver.image || getStaffAvatar('driver', driver.gender)} fallback={driver.name} size="md" />
        : (
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-dashed text-muted-foreground">
            <UserRound className="h-5 w-5" aria-hidden />
          </span>
        )}
      <div className="flex min-w-0 flex-col">
        <span className="text-xs text-muted-foreground">{t('vehicles.card.driver')}</span>
        <span className={driver?.name ? 'truncate text-sm font-medium' : 'text-sm italic text-muted-foreground'}>
          {driver?.name ?? t('vehicles.card.noDriver')}
        </span>
      </div>
    </div>
  );
}
