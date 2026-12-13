'use client'

import React, { useMemo } from 'react';
import Link from 'next/link';
import { FileCheck, Wrench } from 'lucide-react';
import { NButton, NEmptyState, NErrorState, NForbiddenState, NLoadingState, NPageHeaderActions } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { compareReminders, type FleetReminder, type FleetReminderStatus } from '@sms/contracts';
import { SchoolPageHeader as NPageHeader } from '@/components/SchoolPageHeader';
import { FEATURE_ICONS } from '@/shared/featureIcons';
import { useDialog } from '@/shared/useDialog';
import PageHeaderGlobalActions from '@/shared/PageHeaderGlobalActions';
import { isAuthorizationError } from '@/services/apiError';
import type { VehicleReminders } from '@/services/maintenanceApi';
import VehicleForm from '@/features/Vehicles/components/VehicleForm';
import { useVehicles } from '@/features/Vehicles/hooks/useVehicles';
import { useDrivers } from '@/features/Drivers/hooks/useDrivers';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { OIL_CHANGE_VISIT, reminderKindLabel } from '../config/fleetOptions';
import { useFleetReminders } from '../hooks/useFleet';
import { useFleetDialogs } from '../hooks/useFleetDialogs';
import { ReminderStatusBadge, useReminderDetail } from './ReminderBadge';

type Item = { vehicle: VehicleReminders['vehicle']; reminder: FleetReminder };

/** The order the groups are read in: what is late first, what is fine last. */
const GROUPS: FleetReminderStatus[] = ['overdue', 'dueSoon', 'unknown', 'ok'];

/** Oil changes and papers of every bus, grouped by how soon they fall due. */
function FleetRemindersPage() {
  const { t } = useTranslation();
  const { reminders, isLoading, error } = useFleetReminders();
  const groups = useMemo(() => {
    const items: Item[] = (reminders ?? []).flatMap(({ vehicle, reminders: list }) => list.map((reminder) => ({ vehicle, reminder })));
    items.sort((a, b) => compareReminders(a.reminder, b.reminder) || a.vehicle.name.localeCompare(b.vehicle.name));
    return GROUPS.map((status) => ({ status, items: items.filter((item) => item.reminder.status === status) }))
      .filter((group) => group.items.length);
  }, [reminders]);

  return (
    <div className="flex h-full w-full flex-col gap-3">
      <NPageHeader icon={FEATURE_ICONS.fleetReminders} title={t('navigation.fleetReminders')} subtitle={t('fleet.reminders.subtitle')}>
        <NPageHeaderActions>
          <PageHeaderGlobalActions />
        </NPageHeaderActions>
      </NPageHeader>
      {isLoading ? <NLoadingState surface="panel" />
        : error ? (isAuthorizationError(error) ? <NForbiddenState surface="panel" /> : <NErrorState surface="panel" />)
        : !groups.length ? (
          <NEmptyState surface="panel" icon={FEATURE_ICONS.fleetReminders} title={t('emptyStates.fleetReminders.title')} description={t('emptyStates.fleetReminders.description')} />
        ) : (
          <div className="flex flex-col gap-4">
            {groups.map((group) => (
              <section key={group.status} className="flex flex-col gap-2" aria-labelledby={`reminders-${group.status}`}>
                <h2 id={`reminders-${group.status}`} className="flex items-center gap-2 text-sm font-semibold">
                  <ReminderStatusBadge status={group.status} />
                  <span className="text-muted-foreground">{group.items.length}</span>
                </h2>
                <ul className="divide-y rounded-lg border bg-card">
                  {group.items.map((item) => <ReminderRow key={`${item.vehicle.id}-${item.reminder.kind}`} item={item} />)}
                </ul>
              </section>
            ))}
          </div>
        )}
    </div>
  );
}

const ReminderRow = ({ item: { vehicle, reminder } }: { item: Item }) => {
  const { t } = useTranslation();
  const detail = useReminderDetail();
  const { can } = useViewerRole();
  const { openMaintenanceForm } = useFleetDialogs();
  const openPapers = useOpenVehiclePapers();
  const isOil = reminder.kind === 'oilChange';
  return (
    <li className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col">
        <span className="text-sm">
          <Link href={`/vehicles/${vehicle.id}`} className="font-semibold hover:underline">{vehicle.name}</Link>
          <span className="text-muted-foreground"> · {vehicle.licensePlate}{vehicle.driverName ? ` · ${vehicle.driverName}` : ''}</span>
        </span>
        <span className="text-sm">
          <span className="font-medium">{reminderKindLabel(t, reminder.kind)}</span>
          <span className="text-muted-foreground"> — {detail(reminder)}</span>
        </span>
      </div>
      {reminder.status !== 'ok' && (isOil
        ? can('create:maintenance') && (
          <NButton size="sm" variant="outline" onClick={() => openMaintenanceForm(null, { vehicleId: vehicle.id, operations: OIL_CHANGE_VISIT })}>
            <Wrench className="h-4 w-4" />{t('fleet.actions.recordOilChange')}
          </NButton>
        )
        : can('update:vehicles') && (
          <NButton size="sm" variant="outline" onClick={() => openPapers(vehicle.id)}>
            <FileCheck className="h-4 w-4" />{t('fleet.actions.updatePapers')}
          </NButton>
        ))}
    </li>
  );
};

/** Opens the bus's own form, where its paper dates are kept. */
export function useOpenVehiclePapers() {
  const { t } = useTranslation();
  const { openDialog } = useDialog();
  const { can } = useViewerRole();
  const allowed = can('update:vehicles');
  const { vehicles, updateVehicle, isUpdating } = useVehicles({ enabled: allowed });
  const { drivers } = useDrivers({ enabled: allowed });
  return (vehicleId: string) => {
    const vehicle = (vehicles ?? []).find((item: { id: string }) => item.id === vehicleId);
    if (!vehicle) return;
    openDialog({
      title: `${t('vehicles.dialogs.editTitle')} - ${vehicle.name}`,
      children: <VehicleForm vehicle={vehicle} drivers={drivers ?? []} />,
      primaryButton: {
        form: 'vehicle-form',
        text: t('vehicles.dialogs.updateButton'),
        loading: isUpdating,
        onClick: async (data) => { await updateVehicle(data); },
      },
    });
  };
}

export default FleetRemindersPage;
