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
import type { MaintenanceRecord } from '@/services/maintenanceApi';
import { useMaintenance } from '../hooks/useFleet';
import { useFleetDialogs } from '../hooks/useFleetDialogs';
import { useFleetFilters, useMaintenanceColumns } from '../hooks/useFleetTables';
import FleetKpis from './FleetKpis';
import MaintenanceCard from './MaintenanceCard';

const MaintenanceCardSkeleton = () => <RecordCardSkeleton rows={4} badge />;

/** The garage-visit log that replaces the "réparation des transports" sheet. */
function MaintenanceTable() {
  const { t } = useTranslation();
  const router = useRouter();
  const viewer = useViewerRole();
  const { openDialog } = useDialog();
  const { maintenance, error, isLoading } = useMaintenance();
  const rows = useMemo(() => maintenance ?? [], [maintenance]);
  const columns = useMaintenanceColumns();
  const filters = useFleetFilters('maintenance', rows);
  const { openMaintenanceForm, confirmDeleteMaintenance } = useFleetDialogs();

  const handleView = (visit: MaintenanceRecord) => openDialog({
    title: t('fleet.dialogs.viewVisit'),
    children: <MaintenanceCard data={visit} />,
    showButtons: false,
  });

  // Between the table's own Edit and Delete.
  const openVehicle = (visit: MaintenanceRecord) => [permissionMenuItem(viewer, 'read:vehicles', {
    label: t('fleet.actions.openVehicle'), icon: Bus, onSelect: () => router.push(`/vehicles/${visit.vehicleId}`),
  })];

  return (
    <div className="flex h-full w-full flex-col gap-3">
      <NPageHeader
        icon={FEATURE_ICONS.maintenance}
        title={t('navigation.maintenance')}
        subtitle={isCountUnknown(error, maintenance, isLoading) ? undefined : t('fleet.subtitle.visits', { count: rows.length })}
      >
        <NPageHeaderActions>
          <PageHeaderGlobalActions />
        </NPageHeaderActions>
      </NPageHeader>

      <FleetKpis />

      <NTable
        exportTitle={t('navigation.maintenance')}
        permissionResource="maintenance"
        data={rows}
        columns={columns}
        filters={filters}
        onCreate={() => openMaintenanceForm()}
        onView={handleView}
        onEdit={(visit) => openMaintenanceForm(visit)}
        onDelete={confirmDeleteMaintenance}
        rowActions={openVehicle}
        loading={isLoading}
        error={hasFailedToLoad(error, maintenance) ? error : null}
        renderError={(currentError) => (
          isAuthorizationError(currentError) ? <NForbiddenState surface="panel" /> : <NErrorState surface="panel" />
        )}
        renderCard={MaintenanceCard}
        renderCardSkeleton={MaintenanceCardSkeleton}
        addButtonText={t('fleet.actions.addVisit')}
        renderEmpty={() => (
          <NEmptyState
            surface="panel"
            icon={FEATURE_ICONS.maintenance}
            title={t('emptyStates.maintenance.title')}
            description={t('emptyStates.maintenance.description')}
            action={(
              <PermissionButton permission="create:maintenance" size="sm" onClick={() => openMaintenanceForm()}>
                <Plus className="h-4 w-4" />
                {t('fleet.actions.addVisit')}
              </PermissionButton>
            )}
          />
        )}
        renderFilteredEmpty={() => (
          <NEmptyState surface="panel" icon={FEATURE_ICONS.maintenance} title={t('emptyStates.filtered.title')} description={t('emptyStates.filtered.description')} />
        )}
      />
    </div>
  );
}

export default MaintenanceTable;
