"use client";

import React from 'react';
import { ChevronRight, Gauge, Users } from 'lucide-react';
import { NBadge } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { VehiclePhoto } from './VehiclePhoto';
import { VehicleDriver } from './VehicleDriver';

/**
 * A bus as a card: its photo, its plate and its driver. Clicking the card
 * (VehiclesTable's onRowClick) opens the bus's maintenance and fuel history.
 */
const VehicleCard = ({ data }: any) => {
  const { t } = useTranslation();
  const { number } = useSchoolFormat();
  const { can } = useViewerRole();

  if (!data) return null;

  const mileage = data.currentMileage != null && data.currentMileage !== '' ? Number(data.currentMileage) : null;
  const opensHistory = can('read:maintenance') || can('read:refuel');

  return (
    <div className="flex h-full flex-col">
      <div className="relative">
        <VehiclePhoto src={data.image} type={data.type} className="aspect-video w-full rounded-t-[inherit]" />
        <div className="absolute bottom-2 start-2 rounded-full bg-background/90 shadow-sm">
          <NBadge status={data.status} />
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-base font-semibold">{data.name}</span>
            <span className="shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-xs font-medium uppercase" dir="ltr">
              {data.licensePlate}
            </span>
          </div>
          <span className="truncate text-sm text-muted-foreground">
            {[data.brand, data.model, data.year].filter(Boolean).join(' · ')}
          </span>
        </div>

        <VehicleDriver driver={data.driver} />

        {/* Each piece stays on one line; on a narrow card the link moves under the figures. */}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <div className="flex items-center gap-3 whitespace-nowrap">
            <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5" aria-hidden />{t('vehicles.card.seats', { count: data.capacity })}</span>
            {mileage != null && <span className="flex items-center gap-1" dir="ltr"><Gauge className="h-3.5 w-3.5" aria-hidden />{number(mileage)} km</span>}
          </div>
          {opensHistory && (
            <span className="flex items-center gap-0.5 whitespace-nowrap font-medium text-primary">
              {t('vehicles.card.openHistory')}
              <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

export default VehicleCard;
