'use client'

import React, { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { Bus, Plus } from 'lucide-react';
import { permissionMenuItem } from '@/shared/actionPermissions';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { NEmptyState, NErrorState, NForbiddenState, NPageHeaderActions } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { PermissionButton } from '@/components/PermissionButton';
import { SchoolPageHeader as NPageHeader } from '@/components/SchoolPageHeader';
import { SchoolTable as NTable } from '@/components/SchoolTable';
import { FEATURE_ICONS } from '@/shared/featureIcons';
import { useDialog } from '@/shared/useDialog';
import PageHeaderGlobalActions from '@/shared/PageHeaderGlobalActions';
import { RecordCardSkeleton } from '@/shared/CardSkeletons';
import { hasFailedToLoad, isAuthorizationError, isCountUnknown } from '@/services/apiError';
import type { RefuelRecord } from '@/services/refuelApi';
import { consumptionByRefuel, HIGH_CONSUMPTION_RATIO } from '../config/fleetFigures';
import { useRefuels } from '../hooks/useFleet';
import { useFleetDialogs } from '../hooks/useFleetDialogs';
import { useFleetFilters, useFuelColumns } from '../hooks/useFleetTables';
import FleetKpis from './FleetKpis';
import FuelCard from './FuelCard';
import FuelReportButton from './FuelReportButton';

const FuelCardSkeleton = () => <RecordCardSkeleton rows={4} />;

/** Every fill-up, with what each bus burns per 100 km. */
function FuelTable() {
  const { t } = useTranslation();
  const router = useRouter();
  const viewer = useViewerRole();
  const { openDialog } = useDialog();
  const { refuels, error, isLoading, academicYear } = useRefuels();
  const rows = useMemo(() => refuels ?? [], [refuels]);
  const consumption = useMemo(() => consumptionByRefuel(rows), [rows]);
  const columns = useFuelColumns(consumption);
  const filters = useFleetFilters('fuel', rows);
  const { openFuelForm, confirmDeleteRefuel } = useFleetDialogs();

  const handleView = (fill: RefuelRecord) => openDialog({
    title: t('fleet.dialogs.viewFillUp'),
    children: <FuelCard data={fill} />,
    showButtons: false,
  });

  // Between the table's own Edit and Delete.
  const openVehicle = (fill: RefuelRecord) => [permissionMenuItem(viewer, 'read:vehicles', {
    label: t('fleet.actions.openVehicle'), icon: Bus, onSelect: () => router.push(`/vehicles/${fill.vehicleId}`),
  })];

  return (
    <div className="flex h-full w-full flex-col gap-3">
      <NPageHeader
        icon={FEATURE_ICONS.fuel}
        title={t('navigation.fuel')}
        subtitle={isCountUnknown(error, refuels, isLoading) ? undefined : t('fleet.subtitle.fillUps', { count: rows.length })}
      >
        <NPageHeaderActions>
          <FuelReportButton rows={rows} academicYear={academicYear} disabled={isLoading} />
          <PageHeaderGlobalActions />
        </NPageHeaderActions>
      </NPageHeader>

      <FleetKpis />
      <p className="text-xs text-muted-foreground">{t('fleet.table.consumptionHint', { percent: Math.round((HIGH_CONSUMPTION_RATIO - 1) * 100) })}</p>

      <NTable
        exportTitle={t('navigation.fuel')}
        permissionResource="refuel"
        data={rows}
        columns={columns}
        filters={filters}
        onCreate={() => openFuelForm()}
        onView={handleView}
        onEdit={(fill) => openFuelForm(fill)}
        onDelete={confirmDeleteRefuel}
        rowActions={openVehicle}
        loading={isLoading}
        error={hasFailedToLoad(error, refuels) ? error : null}
        renderError={(currentError) => (
          isAuthorizationError(currentError) ? <NForbiddenState surface="panel" /> : <NErrorState surface="panel" />
        )}
        renderCard={FuelCard}
        renderCardSkeleton={FuelCardSkeleton}
        addButtonText={t('fleet.actions.addFillUp')}
        renderEmpty={() => (
          <NEmptyState
            surface="panel"
            icon={FEATURE_ICONS.fuel}
            title={t('emptyStates.fuel.title')}
            description={t('emptyStates.fuel.description')}
            action={(
              <PermissionButton permission="create:refuel" size="sm" onClick={() => openFuelForm()}>
                <Plus className="h-4 w-4" />
                {t('fleet.actions.addFillUp')}
              </PermissionButton>
            )}
          />
        )}
        renderFilteredEmpty={() => (
          <NEmptyState surface="panel" icon={FEATURE_ICONS.fuel} title={t('emptyStates.filtered.title')} description={t('emptyStates.filtered.description')} />
        )}
      />
    </div>
  );
}

export default FuelTable;
