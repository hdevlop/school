'use client'
import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useTranslation } from 'najm-i18n/react';
import { useEntityCRUD } from 'najm-kit/query/crud';
import { useYearScopedList, type YearScopedRead } from '@/features/AcademicYears/hooks/useYearScopedQuery';
import * as maintenanceApi from '@/services/maintenanceApi';
import * as refuelApi from '@/services/refuelApi';
import type { CustomOperationChoice, MaintenanceRecord, VehicleReminders } from '@/services/maintenanceApi';
import type { RefuelRecord } from '@/services/refuelApi';

/** The lists the transport pages open with. */
export const maintenanceListRead = { resource: 'maintenance', fetch: maintenanceApi.getMaintenanceApi } satisfies YearScopedRead;
export const refuelListRead = { resource: 'refuels', fetch: refuelApi.getRefuelsApi } satisfies YearScopedRead;
export const fleetRemindersRead = { resource: 'fleet-reminders', fetch: maintenanceApi.getFleetRemindersApi } satisfies YearScopedRead;

// A visit or a fill-up moves the bus's odometer, its reminders and maybe an expense.
const AFFECTED = ['vehicles', 'fleet-reminders', 'expenses'];

/** A receipt picked in the form, sent once the record is saved. */
export type ReceiptChange = { file?: File | null; remove?: boolean };

export const useMaintenance = (options?: { vehicleId?: string; enabled?: boolean }) => {
  const { vehicleId, enabled = true } = options || {};
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const crud = useEntityCRUD(['maintenance', ...AFFECTED], {
    create: maintenanceApi.createMaintenanceApi,
    update: maintenanceApi.updateMaintenanceApi,
    delete: maintenanceApi.deleteMaintenanceApi,
  });
  const read = vehicleId
    ? { resource: 'maintenance', parts: ['vehicle', vehicleId], fetch: () => maintenanceApi.getMaintenanceByVehicleApi(vehicleId) }
    : maintenanceListRead;
  const { data, isLoading, error, refetch, academicYear } = useYearScopedList({ ...read, enabled });
  const { mutateAsync: create, isLoading: isCreating } = crud.useCreate();
  const { mutateAsync: update, isLoading: isUpdating } = crud.useUpdate();
  const { mutateAsync: remove, isLoading: isDeleting } = crud.useDelete();

  // The visit is saved first, then its invoice. A refused photo leaves the
  // visit recorded, and says so.
  const saveMaintenance = useCallback(async ({ receipt, ...payload }: maintenanceApi.MaintenancePayload & { receipt?: ReceiptChange }) => {
    const saved = payload.id ? await update({ ...payload, id: payload.id }) : await create(payload);
    const id = payload.id ?? (saved as { data?: { id: string } } | undefined)?.data?.id;
    if (!id || (!receipt?.file && !receipt?.remove)) return saved;
    try {
      if (receipt.file) await maintenanceApi.attachMaintenanceReceiptApi(id, receipt.file);
      else if (receipt.remove) await maintenanceApi.removeMaintenanceReceiptApi(id);
    } catch (failure) {
      const reason = failure instanceof Error && failure.message ? failure.message : '';
      toast.error([t('fleet.receipt.uploadFailed'), reason].filter(Boolean).join(' '));
    } finally {
      await queryClient.invalidateQueries({ queryKey: ['maintenance'] });
    }
    return saved;
  }, [create, update, queryClient, t]);

  return {
    maintenance: data as MaintenanceRecord[] | undefined,
    error, refetch, academicYear,
    isLoading,
    saveMaintenance,
    deleteMaintenance: remove,
    isSaving: isCreating || isUpdating,
    isDeleting,
  };
};

export const useRefuels = (options?: { vehicleId?: string; enabled?: boolean }) => {
  const { vehicleId, enabled = true } = options || {};
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const crud = useEntityCRUD(['refuels', ...AFFECTED], {
    create: refuelApi.createRefuelApi,
    update: refuelApi.updateRefuelApi,
    delete: refuelApi.deleteRefuelApi,
  });
  const read = vehicleId
    ? { resource: 'refuels', parts: ['vehicle', vehicleId], fetch: () => refuelApi.getRefuelsByVehicleApi(vehicleId) }
    : refuelListRead;
  const { data, isLoading, error, refetch, academicYear } = useYearScopedList({ ...read, enabled });
  const { mutateAsync: create, isLoading: isCreating } = crud.useCreate();
  const { mutateAsync: update, isLoading: isUpdating } = crud.useUpdate();
  const { mutateAsync: remove, isLoading: isDeleting } = crud.useDelete();

  const saveRefuel = useCallback(async ({ receipt, ...payload }: refuelApi.RefuelPayload & { receipt?: ReceiptChange }) => {
    const saved = payload.id ? await update({ ...payload, id: payload.id }) : await create(payload);
    const id = payload.id ?? (saved as { data?: { id: string } } | undefined)?.data?.id;
    if (!id || (!receipt?.file && !receipt?.remove)) return saved;
    try {
      if (receipt.file) await refuelApi.attachRefuelReceiptApi(id, receipt.file);
      else if (receipt.remove) await refuelApi.removeRefuelReceiptApi(id);
    } catch (failure) {
      const reason = failure instanceof Error && failure.message ? failure.message : '';
      toast.error([t('fleet.receipt.uploadFailed'), reason].filter(Boolean).join(' '));
    } finally {
      await queryClient.invalidateQueries({ queryKey: ['refuels'] });
    }
    return saved;
  }, [create, update, queryClient, t]);

  return {
    refuels: data as RefuelRecord[] | undefined,
    error, refetch, academicYear,
    isLoading,
    saveRefuel,
    deleteRefuel: remove,
    isSaving: isCreating || isUpdating,
    isDeleting,
  };
};

/**
 * Names the school typed for its own operations. Kept under the maintenance
 * resource, so saving a visit refreshes the choices too.
 */
export const useCustomOperationChoices = (options?: { enabled?: boolean }) => {
  const { data, isLoading } = useYearScopedList({
    resource: 'maintenance', parts: ['custom-operations'], fetch: maintenanceApi.getCustomOperationChoicesApi, enabled: options?.enabled ?? true,
  });
  return { choices: data as CustomOperationChoice[], isLoading };
};

export const useFleetReminders = (options?: { enabled?: boolean }) => {
  const { data, isLoading, error, refetch } = useYearScopedList({ ...fleetRemindersRead, enabled: options?.enabled ?? true });
  return { reminders: data as VehicleReminders[] | undefined, isLoading, error, refetch };
};
