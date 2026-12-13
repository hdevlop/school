'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { Bus, Calendar, Coins, FileText, Gauge, Store, User, Wallet } from 'lucide-react';
import { FormInput, NForm, NFormSectionHeader as FormHeader } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { MaintenanceOperation } from '@sms/contracts';
import { useDialog } from '@/shared/useDialog';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';
import { localDateInput } from 'najm-kit/format';
import { getMaintenanceReceiptBlobApi, type MaintenanceRecord } from '@/services/maintenanceApi';
import { createMaintenanceSchema } from '../config/maintenanceSchemas';
import OperationsField from './OperationsField';
import ReceiptPicker, { openReceipt } from './ReceiptPicker';
import type { ReceiptChange } from '../hooks/useFleet';
import type { FleetVehicle, FleetDriver } from './fleetTypes';

type Props = {
  record?: MaintenanceRecord | null;
  vehicles: FleetVehicle[];
  drivers: FleetDriver[];
  /** A new visit started from a bus or a reminder. */
  preset?: { vehicleId?: string; operations?: readonly MaintenanceOperation[] };
  /** The viewer may write expenses: the box is offered. */
  canExpense: boolean;
};

/** The garage-visit form, with its invoice outside the form fields. */
const MaintenanceForm = ({ record = null, vehicles, drivers, preset, canExpense }: Props) => {
  const { t } = useTranslation();
  const { pop } = useDialog();
  const schema = useMemo(() => createMaintenanceSchema(t), [t]);
  const [receipt, setReceipt] = useState<ReceiptChange>({});

  const presetVehicle = vehicles.find((vehicle) => vehicle.id === preset?.vehicleId);
  const defaultValues = {
    ...(record?.id && { id: record.id }),
    vehicleId: record?.vehicleId ?? preset?.vehicleId ?? '',
    driverId: record?.driverId ?? presetVehicle?.driver?.id ?? '',
    serviceDate: record?.serviceDate ?? localDateInput(),
    mileage: record?.mileage != null ? Number(record.mileage) : '',
    operations: record?.operations ?? [...(preset?.operations ?? [])],
    customOperations: record?.customOperations ?? [],
    cost: record?.cost != null ? Number(record.cost) : '',
    garage: record?.garage ?? '',
    notes: record?.notes ?? '',
  };

  const handleSubmit = (values: any) => {
    pop({
      ...(record?.id ? { id: record.id } : {}),
      vehicleId: values.vehicleId,
      driverId: values.driverId || null,
      serviceDate: values.serviceDate,
      mileage: values.mileage ?? null,
      operations: values.operations,
      customOperations: values.customOperations,
      cost: values.cost,
      garage: values.garage || null,
      notes: values.notes || null,
      // Only someone who may write expenses changes the link; leaving it out keeps it as it is.
      receipt,
    });
  };

  return (
    <div className="flex w-full flex-col gap-4">
      <NForm id="maintenance-form" schema={schema} defaultValues={defaultValues} onSubmit={handleSubmit}>
        <MaintenanceFields record={record} vehicles={vehicles} drivers={drivers} canExpense={canExpense} />
      </NForm>
      <ReceiptPicker
        stored={!!record?.hasReceipt}
        onView={record ? () => openReceipt(() => getMaintenanceReceiptBlobApi(record.id), t('fleet.receipt.openFailed')) : undefined}
        value={receipt}
        onChange={setReceipt}
      />
    </div>
  );
};

const MaintenanceFields = ({ record, vehicles, drivers, canExpense }: Pick<Props, 'record' | 'vehicles' | 'drivers' | 'canExpense'>) => {
  const { t } = useTranslation();
  const { number } = useSchoolFormat();
  const { control, setValue } = useFormContext();
  const vehicleId = useWatch({ control, name: 'vehicleId' }) as string;
  const vehicle = vehicles.find((item) => item.id === vehicleId);
  const first = useRef(true);

  // Choosing a bus brings its driver, as the paper sheet paired them.
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setValue('driverId', vehicle?.driver?.id ?? '', { shouldDirty: true });
  }, [vehicleId, vehicle?.driver?.id, setValue]);

  const vehicleOptions = vehicles.map((item) => ({ value: item.id, label: `${item.name} · ${item.licensePlate}` }));
  const driverOptions = drivers.map((driver) => ({ value: driver.id, label: driver.name }));
  const lastKm = vehicle?.currentMileage != null && Number(vehicle.currentMileage) > 0 ? Number(vehicle.currentMileage) : null;

  return (
    <>
      <FormHeader icon={Bus} title={t('fleet.form.visit')} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <FormInput name="vehicleId" type="combobox" formLabel={t('fleet.form.vehicle')} placeholder={t('fleet.form.vehiclePlaceholder')}
          searchPlaceholder={t('fleet.form.searchVehicle')} emptyMessage={t('fleet.form.noVehicle')} items={vehicleOptions} icon={Bus} required />
        <FormInput name="driverId" type="combobox" formLabel={t('fleet.form.driver')} placeholder={t('fleet.form.driverPlaceholder')}
          searchPlaceholder={t('fleet.form.searchDriver')} emptyMessage={t('fleet.form.noDriver')} items={driverOptions} icon={User} />
        <FormInput name="serviceDate" type="date" formLabel={t('fleet.form.date')} icon={Calendar} required />
        <div className="flex flex-col gap-1">
          <FormInput name="mileage" type="number" formLabel={t('fleet.form.mileage')} placeholder={t('fleet.form.mileagePlaceholder')} icon={Gauge}/>
          <FieldHint text={lastKm != null ? t('fleet.form.lastMileage', { mileage: number(lastKm) }) : undefined} />
        </div>
      </div>

      <OperationsField />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <FormInput name="cost" type="number" formLabel={t('fleet.form.cost')} placeholder="0" icon={Coins} required />
        <FormInput name="garage" type="text" formLabel={t('fleet.form.garage')} placeholder={t('fleet.form.garagePlaceholder')} icon={Store} />
      </div>
      <FormInput name="notes" type="textarea" formLabel={t('fleet.form.notes')} icon={FileText} />
      <ExpenseNote record={record} canExpense={canExpense} />
    </>
  );
};

/**
 * Where the price goes. There is no switch: a new record goes to the
 * expenses by default (the server decides, for whoever may write them), and
 * an edit keeps the link as it is.
 */
const ExpenseNote = ({ record, canExpense }: { record?: { expenseId: string | null; expenseStatus: string | null } | null; canExpense: boolean }) => {
  const { t } = useTranslation();
  const text = record?.expenseId
    ? record.expenseStatus === 'paid' ? t('fleet.form.expensePaid') : t('fleet.form.expenseLinked', { status: t(`status.${record.expenseStatus ?? 'pending'}`) })
    : !record && canExpense ? t('fleet.form.expenseAuto') : null;
  return text ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Wallet className="h-4 w-4 shrink-0" />{text}</p> : null;
};

/** A line under a field: the last reading, the price per litre. */
const FieldHint = ({ text }: { text?: string }) => text ? <p className="text-xs text-muted-foreground">{text}</p> : null;

export default MaintenanceForm;
