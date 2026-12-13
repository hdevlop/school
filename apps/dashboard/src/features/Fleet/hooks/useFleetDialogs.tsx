'use client'

import React, { useCallback } from 'react';
import { useTranslation } from 'najm-i18n/react';
import type { MaintenanceOperation } from '@sms/contracts';
import { useDialog } from '@/shared/useDialog';
import { useVehicles } from '@/features/Vehicles/hooks/useVehicles';
import { useDrivers } from '@/features/Drivers/hooks/useDrivers';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { useAcademicYearScope } from '@/features/AcademicYears/hooks/useYearScopedQuery';
import { withAcademicYear } from '@/features/AcademicYears/utils/yearScope';
import type { MaintenanceRecord } from '@/services/maintenanceApi';
import type { RefuelRecord } from '@/services/refuelApi';
import MaintenanceForm from '../components/MaintenanceForm';
import FuelForm from '../components/FuelForm';
import { operationsLabel } from '../config/fleetOptions';
import { useMaintenance, useRefuels } from './useFleet';
import type { FleetDriver, FleetVehicle } from '../components/fleetTypes';

/**
 * Opening the visit and fill-up forms, from any transport page. Each dialog
 * writes to the year the page showed when it opened.
 */
export function useFleetDialogs() {
  const { t } = useTranslation();
  const { openDialog, confirmDelete } = useDialog();
  const { academicYear } = useAcademicYearScope();
  const { isSchoolWide, can } = useViewerRole();
  // An expense is written past ownership: the route asks for both.
  const canExpense = isSchoolWide && can('create:expenses');
  const canWrite = can('create:maintenance') || can('update:maintenance') || can('create:refuel') || can('update:refuel');
  const { vehicles } = useVehicles({ enabled: canWrite });
  const { drivers } = useDrivers({ enabled: canWrite });
  const { saveMaintenance, deleteMaintenance, isSaving: isSavingVisit, isDeleting: isDeletingVisit } = useMaintenance({ enabled: false });
  const { saveRefuel, deleteRefuel, isSaving: isSavingFuel, isDeleting: isDeletingFuel } = useRefuels({ enabled: false });

  const fleet = (vehicles ?? []).filter((vehicle: FleetVehicle) => vehicle.status !== 'retired') as FleetVehicle[];
  const people = (drivers ?? []).map((driver: any) => ({ id: driver.id, name: driver.name })) as FleetDriver[];

  const openMaintenanceForm = useCallback((record?: MaintenanceRecord | null, preset?: { vehicleId?: string; operations?: readonly MaintenanceOperation[] }) => {
    const targetYear = academicYear;
    openDialog({
      title: record ? `${t('fleet.dialogs.editVisit')} - ${record.vehicle?.name ?? ''}` : t('fleet.dialogs.newVisit'),
      className: 'max-w-3xl',
      children: <MaintenanceForm record={record} vehicles={fleet} drivers={people} preset={preset} canExpense={canExpense} />,
      primaryButton: {
        form: 'maintenance-form',
        text: t('common.save'),
        loading: isSavingVisit,
        onClick: async (data) => { await withAcademicYear(targetYear, () => saveMaintenance(data)); },
      },
    });
  }, [academicYear, openDialog, t, fleet, people, canExpense, isSavingVisit, saveMaintenance]);

  const openFuelForm = useCallback((record?: RefuelRecord | null, preset?: { vehicleId?: string }) => {
    const targetYear = academicYear;
    openDialog({
      title: record ? `${t('fleet.dialogs.editFillUp')} - ${record.vehicle?.name ?? ''}` : t('fleet.dialogs.newFillUp'),
      className: 'max-w-3xl',
      children: <FuelForm record={record} vehicles={fleet} drivers={people} preset={preset} canExpense={canExpense} />,
      primaryButton: {
        form: 'fuel-form',
        text: t('common.save'),
        loading: isSavingFuel,
        onClick: async (data) => { await withAcademicYear(targetYear, () => saveRefuel(data)); },
      },
    });
  }, [academicYear, openDialog, t, fleet, people, canExpense, isSavingFuel, saveRefuel]);

  const confirmDeleteMaintenance = useCallback((record: MaintenanceRecord) => {
    const targetYear = academicYear;
    confirmDelete({
      title: t('common.delete'),
      warningText: record.expenseId ? t('fleet.dialogs.deleteWithExpense') : t('common.deleteConfirm'),
      cancelText: t('common.cancel'),
      itemName: `${record.vehicle?.name ?? ''} · ${operationsLabel(t, record.operations, record.customOperations)}`,
      confirmText: t('common.delete'),
      loading: isDeletingVisit,
      onConfirm: async () => { await withAcademicYear(targetYear, () => deleteMaintenance(record.id)); },
    });
  }, [academicYear, confirmDelete, t, isDeletingVisit, deleteMaintenance]);

  const confirmDeleteRefuel = useCallback((record: RefuelRecord) => {
    const targetYear = academicYear;
    confirmDelete({
      title: t('common.delete'),
      warningText: record.expenseId ? t('fleet.dialogs.deleteWithExpense') : t('common.deleteConfirm'),
      cancelText: t('common.cancel'),
      itemName: `${record.vehicle?.name ?? ''} · ${Number(record.liters)} L`,
      confirmText: t('common.delete'),
      loading: isDeletingFuel,
      onConfirm: async () => { await withAcademicYear(targetYear, () => deleteRefuel(record.id)); },
    });
  }, [academicYear, confirmDelete, t, isDeletingFuel, deleteRefuel]);

  return { openMaintenanceForm, openFuelForm, confirmDeleteMaintenance, confirmDeleteRefuel, vehicles: fleet };
}
