'use client'

import React, { useMemo } from 'react';
import { BellRing, Fuel, Gauge, Wrench } from 'lucide-react';
import { NStatCard } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { isActionableReminder } from '@sms/contracts';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { fleetTotals, fuelEntries, maintenanceEntries } from '../config/fleetFigures';
import { useFleetReminders, useMaintenance, useRefuels } from '../hooks/useFleet';

/**
 * The year's transport costs at a glance. Each card reads only what the
 * viewer may read; a card it may not is left out rather than shown at zero.
 */
const FleetKpis = () => {
  const { t } = useTranslation();
  const { majorMoney, number } = useSchoolFormat();
  const { can } = useViewerRole();
  const readMaintenance = can('read:maintenance');
  const readFuel = can('read:refuel');
  const visits = useMaintenance({ enabled: readMaintenance });
  const fills = useRefuels({ enabled: readFuel });
  const { reminders, isLoading: remindersLoading } = useFleetReminders({ enabled: readMaintenance });

  const totals = useMemo(() => fleetTotals([
    ...(readMaintenance ? maintenanceEntries(visits.maintenance) : []),
    ...(readFuel ? fuelEntries(fills.refuels) : []),
  ]), [readMaintenance, readFuel, visits.maintenance, fills.refuels]);
  const actionable = (reminders ?? []).reduce((sum, bus) => sum + bus.reminders.filter(isActionableReminder).length, 0);
  const loading = (readMaintenance && visits.isLoading) || (readFuel && fills.isLoading);
  const failed = (readMaintenance && visits.error) || (readFuel && fills.error);

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {readMaintenance && (
        <NStatCard icon={Wrench} label={t('fleet.kpis.maintenance')} value={visits.error ? '—' : majorMoney(totals.maintenance)} loading={visits.isLoading} />
      )}
      {readFuel && (
        <NStatCard icon={Fuel} label={t('fleet.kpis.fuel')} value={fills.error ? '—' : `${majorMoney(totals.fuel)} · ${number(Math.round(totals.liters))} L`} loading={fills.isLoading} />
      )}
      <NStatCard icon={Gauge} label={t('fleet.kpis.costPerKm')} value={failed || totals.costPerKm == null ? '—' : majorMoney(totals.costPerKm)} loading={!!loading} />
      {readMaintenance && (
        <NStatCard icon={BellRing} label={t('fleet.kpis.reminders')} value={number(actionable)} loading={remindersLoading} />
      )}
    </div>
  );
};

export default FleetKpis;
