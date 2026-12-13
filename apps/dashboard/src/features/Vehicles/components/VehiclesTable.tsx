"use client"

import { PermissionButton } from '@/components/PermissionButton';
import { FEATURE_ICONS } from '@/shared/featureIcons';
import { SchoolPageHeader as NPageHeader } from '@/components/SchoolPageHeader';
import { NPageHeaderActions, NErrorState, NForbiddenState, NEmptyState } from 'najm-kit';
import { useDialog } from '@/shared/useDialog';
import { SchoolTable as NTable } from '@/components/SchoolTable';
import { CalendarX, Eye, Pencil, Plus, Trash2, UserRound, Wrench } from 'lucide-react';
import { useRouter } from 'next/navigation';
import React from 'react';
import VehicleForm from './VehicleForm';
import AssignDriverForm from '@/features/Drivers/components/AssignDriverForm';
import EndDriverAssignmentForm from './EndDriverAssignmentForm';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { useVehicles } from '../hooks/useVehicles';
import { useTranslation } from 'najm-i18n/react';
import VehicleCard from './VehicleCard';
import { VehicleCardSkeleton } from '@/shared/CardSkeletons';
import { useDrivers } from '@/features/Drivers/hooks/useDrivers';
import { useVehiclesTableColumns } from '../hooks/useVehiclesTableColumns';
import { useVehiclesTableFilters } from '../hooks/useVehiclesTableFilters';
import PageHeaderGlobalActions from '@/shared/PageHeaderGlobalActions';
import { hasFailedToLoad, isCountUnknown, isAuthorizationError } from '@/services/apiError';
import { useAcademicYearScope } from '@/features/AcademicYears/hooks/useYearScopedQuery';
import { withAcademicYear } from '@/features/AcademicYears/utils/yearScope';

function VehiclesTable() {

  const { t } = useTranslation();
  const router = useRouter();
  const { isSchoolWide, can } = useViewerRole();
  const { academicYear } = useAcademicYearScope();
  const columns = useVehiclesTableColumns();
  const rawFilters = useVehiclesTableFilters();

  const { drivers } = useDrivers();

  const {
    vehicles,
    createVehicle,
    updateVehicle,
    deleteVehicle,
    assignDriver,
    unassignDriver,
    error,
    isVehiclesLoading,
    isUpdating,
    isCreating,
    isDeleting
  } = useVehicles();

  const { openDialog, confirmDelete } = useDialog();

  const handleAddClick = () => {
    openDialog({
      title: t('vehicles.dialogs.createTitle'),
      children: <VehicleForm drivers={drivers} />,
      primaryButton: {
        form: 'vehicle-form',
        text: t('vehicles.dialogs.createButton'),
        loading: isCreating,
        onClick: async (vehicleData) => {
          await createVehicle(vehicleData);
        }
      }
    });
  };

  const handleEdit = (vehicle) => {
    openDialog({
      title: `${t('vehicles.dialogs.editTitle')} - ${vehicle.name}`,
      children: <VehicleForm vehicle={vehicle} drivers={drivers} />,
      primaryButton: {
        form: 'vehicle-form',
        text: t('vehicles.dialogs.updateButton'),
        loading: isUpdating,
        onClick: async (vehicleData) => {
          await updateVehicle(vehicleData);
        }
      }
    });
  };

  const handleView = (vehicle) => {
    openDialog({
      title: t('vehicles.dialogs.viewTitle'),
      children: <VehicleCard data={vehicle} />,
      showButtons: false,
    });
  };


  const handleDelete = (vehicle) => {
    confirmDelete({
      title: t('common.delete'),
      warningText: t('common.deleteConfirm'),
      cancelText: t('common.cancel'),
      itemName: vehicle.name,
      confirmText: t('vehicles.dialogs.deleteButton'),
      loading: isDeleting,
      onConfirm: async () => {
        await deleteVehicle(vehicle.id);
      }
    });
  };

  const handleAssignDriver = (vehicle) => {
    const openedYear = academicYear;
    openDialog({
      title: `${t('drivers.form.assignDriver')} - ${vehicle.name}`,
      children: <AssignDriverForm drivers={drivers} vehicle={vehicle} />,
      primaryButton: {
        form: 'assign-driver-form',
        text: t('common.save'),
        loading: isUpdating,
        onClick: async (assignmentData) => {
          await withAcademicYear(openedYear, () => assignDriver(assignmentData));
        }
      }
    });
  };

  // A card or row opens the bus's maintenance and fuel history; someone who
  // may read neither sees the bus's details instead.
  const opensHistory = can('read:maintenance') || can('read:refuel');
  const handleRowClick = (vehicle) => {
    if (opensHistory) router.push(`/vehicles/${vehicle.id}`);
    else handleView(vehicle);
  };

  const handleCellClick = (vehicle, columnId) => {
    if (columnId === 'driver_name') handleAssignDriver(vehicle);
  };

  // Ends the current driver's assignment; the history stays with the vehicle.
  const handleEndAssignment = (vehicle) => {
    const openedYear = academicYear;
    openDialog({
      title: `${t('vehicles.actions.endDriverAssignment')} - ${vehicle.name}`,
      children: <EndDriverAssignmentForm vehicle={vehicle} />,
      primaryButton: {
        form: 'end-driver-assignment-form',
        text: t('vehicles.dialogs.endAssignmentButton'),
        variant: 'destructive',
        onClick: async (data) => {
          await withAcademicYear(openedYear, () => unassignDriver(data));
        }
      }
    });
  };

  // NTable's built-in View/Edit/Delete exist only while no `menu.row` is
  // supplied, so they are restated beside the driver actions. The menu also
  // reaches the driver in card view, where there is no driver cell to click.
  const rowMenu = (vehicle) => [
    { label: t('common.view'), icon: Eye, onSelect: () => handleView(vehicle) },
    // The bus's garage visits, fill-ups and due dates.
    ...(opensHistory ? [{ label: t('fleet.actions.followUp'), icon: Wrench, onSelect: () => router.push(`/vehicles/${vehicle.id}`) }] : []),
    { label: t('common.edit'), permission: 'update:vehicles', icon: Pencil, onSelect: () => handleEdit(vehicle) },
    { label: t('drivers.form.assignDriver'), permission: 'update:vehicles', disabled: !isSchoolWide, icon: UserRound, onSelect: () => handleAssignDriver(vehicle) },
    ...(vehicle.activeAssignment ? [{ label: t('vehicles.actions.endDriverAssignment'), permission: 'update:vehicles', disabled: !isSchoolWide, icon: CalendarX, onSelect: () => handleEndAssignment(vehicle) }] : []),
    { label: t('common.delete'), permission: 'delete:vehicles', icon: Trash2, danger: true, separatorBefore: true, onSelect: () => handleDelete(vehicle) },
  ];

  const total = vehicles?.length ?? 0;

  return (
    <div className='flex flex-col gap-2 w-full h-full'>
      <NPageHeader
        icon={FEATURE_ICONS.vehicles}
        title={t('navigation.vehicles')}
        subtitle={isCountUnknown(error, vehicles, isVehiclesLoading) ? undefined : t('vehicles.subtitle.count', { count: total })}
      >
        <NPageHeaderActions>
          <PageHeaderGlobalActions />
        </NPageHeaderActions>
      </NPageHeader>

      <NTable
        exportTitle={t('navigation.vehicles')}
        permissionResource="vehicles"
        data={vehicles}
        columns={columns}
        onCellClick={handleCellClick}
        onRowClick={handleRowClick}
        filters={rawFilters}
        onCreate={handleAddClick}
        onView={handleView}
        onEdit={handleEdit}
        onDelete={handleDelete}
        menu={{ row: rowMenu }}
        loading={isVehiclesLoading}
        error={hasFailedToLoad(error, vehicles) ? error : null}
        renderError={(currentError) => (
          isAuthorizationError(currentError)
            ? <NForbiddenState surface="panel" />
            : <NErrorState surface="panel" />
        )}
        renderCard={VehicleCard}
        renderCardSkeleton={VehicleCardSkeleton}
        addButtonText={t('vehicles.dialogs.createButton')}
        renderEmpty={() => (
          <NEmptyState
            surface="panel"
            icon={FEATURE_ICONS.vehicles}
            title={t('emptyStates.vehicles.title')}
            description={t('emptyStates.vehicles.description')}
            action={(
              <PermissionButton permission="create:vehicles" size="sm" onClick={handleAddClick}>
                <Plus className="h-4 w-4" />
                {t('vehicles.dialogs.createButton')}
              </PermissionButton>
            )}
          />
        )}
        renderFilteredEmpty={() => (
          <NEmptyState
            surface="panel"
            icon={FEATURE_ICONS.vehicles}
            title={t('emptyStates.filtered.title')}
            description={t('emptyStates.filtered.description')}
          />
        )}
        defaultMode='cards'
      />
    </div>
  );
}

export default VehiclesTable;
