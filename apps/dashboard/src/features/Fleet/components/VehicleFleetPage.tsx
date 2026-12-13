'use client'

import React, { useMemo } from 'react';
import Link from 'next/link';
import { ArrowLeft, BarChart3, BellRing, FileCheck, Fuel, Gauge, Plus, Users, Wrench } from 'lucide-react';
import { NBadge, NButton, NCard, NEmptyState, NErrorState, NForbiddenState, NLoadingState, NPageHeaderActions, NSkeletonChart, NStatCard } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { SchoolPageHeader as NPageHeader } from '@/components/SchoolPageHeader';
import { SchoolTable as NTable } from '@/components/SchoolTable';
import { FEATURE_ICONS } from '@/shared/featureIcons';
import { hasFailedToLoad, isAuthorizationError } from '@/services/apiError';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';
import { useVehicles } from '@/features/Vehicles/hooks/useVehicles';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { VehiclePhoto } from '@/features/Vehicles/components/VehiclePhoto';
import { VehicleDriver } from '@/features/Vehicles/components/VehicleDriver';
import { reminderKindLabel } from '../config/fleetOptions';
import { consumptionByRefuel, fleetTotals, fuelEntries, maintenanceEntries, monthlyCosts } from '../config/fleetFigures';
import { useFleetReminders, useMaintenance, useRefuels } from '../hooks/useFleet';
import { useFleetDialogs } from '../hooks/useFleetDialogs';
import { useFuelColumns, useMaintenanceColumns } from '../hooks/useFleetTables';
import FleetCostChart from './FleetCostChart';
import FuelCard from './FuelCard';
import MaintenanceCard from './MaintenanceCard';
import { ReminderStatusBadge, useReminderDetail } from './ReminderBadge';
import { useOpenVehiclePapers } from './FleetRemindersPage';

const tableError = (error: unknown, rows: unknown[] | undefined) => hasFailedToLoad(error, rows) ? error : null;
const renderTableError = (currentError: unknown) => isAuthorizationError(currentError) ? <NForbiddenState surface="panel" /> : <NErrorState surface="panel" />;

/** One bus's follow-up: what it cost this year, what is due, and every visit and fill-up. */
function VehicleFleetPage({ vehicleId }: { vehicleId: string }) {
  const { t } = useTranslation();
  const { majorMoney, number } = useSchoolFormat();
  const { can } = useViewerRole();
  const readMaintenance = can('read:maintenance');
  const readFuel = can('read:refuel');
  const { vehicle, isVehicleLoading } = useVehicles({ vehicleId, enabled: false });
  const visits = useMaintenance({ vehicleId, enabled: readMaintenance });
  const fills = useRefuels({ vehicleId, enabled: readFuel });
  const { reminders } = useFleetReminders({ enabled: readMaintenance });
  const { openMaintenanceForm, openFuelForm, confirmDeleteMaintenance, confirmDeleteRefuel } = useFleetDialogs();
  const openPapers = useOpenVehiclePapers();
  const detail = useReminderDetail();

  const visitRows = useMemo(() => visits.maintenance ?? [], [visits.maintenance]);
  const fillRows = useMemo(() => fills.refuels ?? [], [fills.refuels]);
  const entries = useMemo(() => [...maintenanceEntries(visitRows), ...fuelEntries(fillRows)], [visitRows, fillRows]);
  const totals = useMemo(() => fleetTotals(entries), [entries]);
  const months = useMemo(() => monthlyCosts(entries), [entries]);
  const consumption = useMemo(() => consumptionByRefuel(fillRows), [fillRows]);
  const visitColumns = useMaintenanceColumns();
  const fillColumns = useFuelColumns(consumption);
  const own = reminders?.find((bus) => bus.vehicle.id === vehicleId);
  const averageConsumption = useMemo(() => {
    const values = fillRows.map((fill) => consumption(fill).value).filter((value): value is number => value != null);
    return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  }, [fillRows, consumption]);

  if (isVehicleLoading) return <NLoadingState surface="panel" />;
  if (!vehicle) return <NEmptyState surface="panel" icon={FEATURE_ICONS.vehicles} title={t('fleet.vehicle.notFound')} />;

  const title = `${vehicle.name} · ${vehicle.licensePlate}`;
  const chartLoading = (readMaintenance && visits.isLoading) || (readFuel && fills.isLoading);
  const chartError = (readMaintenance && visits.error) || (readFuel && fills.error);

  return (
    <div className="flex h-full w-full flex-col gap-4">
      <NPageHeader
        icon={FEATURE_ICONS.vehicles}
        title={title}
        subtitle={t('fleet.vehicle.subtitle')}
      >
        <NPageHeaderActions>
          <NButton asChild variant="ghost" size="sm">
            <Link href="/vehicles"><ArrowLeft className="h-4 w-4 rtl:rotate-180" />{t('navigation.vehicles')}</Link>
          </NButton>
          {can('create:maintenance') && (
            <NButton size="sm" variant="outline" onClick={() => openMaintenanceForm(null, { vehicleId })}><Plus className="h-4 w-4" />{t('fleet.actions.addVisit')}</NButton>
          )}
          {can('create:refuel') && (
            <NButton size="sm" variant="outline" onClick={() => openFuelForm(null, { vehicleId })}><Plus className="h-4 w-4" />{t('fleet.actions.addFillUp')}</NButton>
          )}
        </NPageHeaderActions>
      </NPageHeader>

      {/* The bus and who drives it. */}
      <div className="flex flex-col gap-4 rounded-xl border bg-card p-3 sm:flex-row sm:items-center">
        <VehiclePhoto src={vehicle.image} type={vehicle.type} className="aspect-video w-full shrink-0 rounded-lg sm:w-56" />
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-lg font-semibold">{vehicle.name}</span>
            <span className="rounded-md border px-1.5 py-0.5 font-mono text-xs font-medium uppercase" dir="ltr">{vehicle.licensePlate}</span>
            <NBadge status={vehicle.status} />
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span>{[vehicle.brand, vehicle.model, vehicle.year].filter(Boolean).join(' · ')}</span>
            <span className="flex items-center gap-1"><Users className="h-4 w-4" aria-hidden />{t('vehicles.card.seats', { count: vehicle.capacity })}</span>
            {vehicle.currentMileage ? <span className="flex items-center gap-1" dir="ltr"><Gauge className="h-4 w-4" aria-hidden />{number(Number(vehicle.currentMileage))} km</span> : null}
          </div>
          <VehicleDriver driver={vehicle.driver} className="w-fit pe-4" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {readMaintenance && <NStatCard icon={Wrench} label={t('fleet.kpis.maintenance')} value={visits.error ? '—' : majorMoney(totals.maintenance)} loading={visits.isLoading} />}
        {readFuel && <NStatCard icon={Fuel} label={t('fleet.kpis.fuel')} value={fills.error ? '—' : majorMoney(totals.fuel)} loading={fills.isLoading} />}
        <NStatCard icon={Gauge} label={t('fleet.kpis.costPerKm')} value={chartError || totals.costPerKm == null ? '—' : majorMoney(totals.costPerKm)} loading={!!chartLoading} />
        {readFuel && <NStatCard icon={Fuel} label={t('fleet.kpis.averageConsumption')} value={averageConsumption == null ? '—' : `${number(averageConsumption, { maximumFractionDigits: 1 })} L/100 km`} loading={fills.isLoading} />}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <NCard
          title={t('fleet.chart.title')}
          icon={BarChart3}
          className="xl:col-span-2"
          loading={!!chartLoading}
          error={chartError || undefined}
          errorText={t('common.feedback.errorMessage')}
          skeleton={<NSkeletonChart />}
        >
          {months.length ? <FleetCostChart rows={months} /> : <p className="py-10 text-center text-sm text-muted-foreground">{t('fleet.chart.empty')}</p>}
        </NCard>

        {readMaintenance && (
          <NCard title={t('navigation.fleetReminders')} icon={BellRing}>
            <ul className="flex flex-col divide-y">
              {(own?.reminders ?? []).map((reminder) => (
                <li key={reminder.kind} className="flex flex-col gap-1 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">{reminderKindLabel(t, reminder.kind)}</span>
                    <ReminderStatusBadge status={reminder.status} />
                  </div>
                  <span className="text-xs text-muted-foreground">{detail(reminder)}</span>
                </li>
              ))}
            </ul>
            {can('update:vehicles') && (
              <NButton size="sm" variant="outline" className="mt-2 w-fit" onClick={() => openPapers(vehicleId)}>
                <FileCheck className="h-4 w-4" />{t('fleet.actions.updatePapers')}
              </NButton>
            )}
          </NCard>
        )}
      </div>

      {readMaintenance && (
        <section className="flex flex-col gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold"><Wrench className="h-4 w-4" />{t('navigation.maintenance')}</h2>
          <NTable
            exportTitle={`${t('navigation.maintenance')} - ${title}`}
            permissionResource="maintenance"
            data={visitRows}
            columns={visitColumns.filter((column) => column.id !== 'vehicleId')}
            onEdit={(visit) => openMaintenanceForm(visit)}
            onDelete={confirmDeleteMaintenance}
            loading={visits.isLoading}
            error={tableError(visits.error, visits.maintenance)}
            renderError={renderTableError}
            renderCard={MaintenanceCard}
            // One bus's year: the whole list, as long as it is, with no page to turn.
            pagination={{ pageIndex: 0, pageSize: Math.max(visitRows.length, 1) }}
            showPagination={false}
            dynamicHeight={false}
            renderEmpty={() => <NEmptyState surface="panel" icon={FEATURE_ICONS.maintenance} title={t('emptyStates.maintenance.title')} />}
          />
        </section>
      )}

      {readFuel && (
        <section className="flex flex-col gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold"><Fuel className="h-4 w-4" />{t('navigation.fuel')}</h2>
          <NTable
            exportTitle={`${t('navigation.fuel')} - ${title}`}
            permissionResource="refuel"
            data={fillRows}
            columns={fillColumns.filter((column) => column.id !== 'vehicleId')}
            onEdit={(fill) => openFuelForm(fill)}
            onDelete={confirmDeleteRefuel}
            loading={fills.isLoading}
            error={tableError(fills.error, fills.refuels)}
            renderError={renderTableError}
            renderCard={FuelCard}
            pagination={{ pageIndex: 0, pageSize: Math.max(fillRows.length, 1) }}
            showPagination={false}
            dynamicHeight={false}
            renderEmpty={() => <NEmptyState surface="panel" icon={FEATURE_ICONS.fuel} title={t('emptyStates.fuel.title')} />}
          />
        </section>
      )}
    </div>
  );
}

export default VehicleFleetPage;
