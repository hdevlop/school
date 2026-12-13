'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { Bus, Calendar, Coins, Droplet, FileText, Fuel, Gauge, Hash, User, Wallet } from 'lucide-react';
import { FormInput, NForm, NFormSectionHeader as FormHeader } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { useDialog } from '@/shared/useDialog';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';
import { localDateInput } from 'najm-kit/format';
import { getRefuelReceiptBlobApi, type RefuelRecord } from '@/services/refuelApi';
import { createRefuelSchema, type RefuelFormDefaults } from '../config/fuelSchemas';
import ReceiptPicker, { openReceipt } from './ReceiptPicker';
import type { ReceiptChange } from '../hooks/useFleet';
import type { FleetVehicle, FleetDriver } from './fleetTypes';

type Props = {
  record?: RefuelRecord | null;
  vehicles: FleetVehicle[];
  drivers: FleetDriver[];
  preset?: { vehicleId?: string };
  canExpense: boolean;
};

/** The fill-up form: litres and the amount paid, as on the ticket. */
const FuelForm = ({ record = null, vehicles, drivers, preset, canExpense }: Props) => {
  const { t } = useTranslation();
  const { pop } = useDialog();
  const schema = useMemo(() => createRefuelSchema(t), [t]);
  const [receipt, setReceipt] = useState<ReceiptChange>({});
  const presetVehicle = vehicles.find((vehicle) => vehicle.id === preset?.vehicleId);

  const defaultValues = {
    ...(record?.id && { id: record.id }),
    vehicleId: record?.vehicleId ?? preset?.vehicleId ?? '',
    driverId: record?.driverId ?? presetVehicle?.driver?.id ?? '',
    datetime: record?.datetime?.slice(0, 10) ?? localDateInput(),
    liters: record?.liters != null ? Number(record.liters) : '',
    totalCost: record?.totalCost != null ? Number(record.totalCost) : '',
    mileageAtRefuel: record?.mileageAtRefuel != null ? Number(record.mileageAtRefuel) : '',
    voucherNumber: record?.voucherNumber ?? '',
    station: record?.station ?? '',
    notes: record?.notes ?? '',
  };

  const handleSubmit = (values: any) => {
    pop({
      ...(record?.id ? { id: record.id } : {}),
      vehicleId: values.vehicleId,
      driverId: values.driverId || null,
      datetime: values.datetime,
      liters: values.liters,
      totalCost: values.totalCost ?? null,
      // The price per litre follows the total; the server works it out.
      costPerLiter: null,
      mileageAtRefuel: values.mileageAtRefuel ?? null,
      voucherNumber: values.voucherNumber || null,
      station: values.station || null,
      notes: values.notes || null,
      receipt,
    });
  };

  return (
    <div className="flex w-full flex-col gap-4">
      <NForm id="fuel-form" schema={schema} defaultValues={defaultValues as unknown as RefuelFormDefaults} onSubmit={handleSubmit}>
        <FuelFields record={record} vehicles={vehicles} drivers={drivers} canExpense={canExpense} />
      </NForm>
      <ReceiptPicker
        stored={!!record?.hasReceipt}
        onView={record ? () => openReceipt(() => getRefuelReceiptBlobApi(record.id), t('fleet.receipt.openFailed')) : undefined}
        value={receipt}
        onChange={setReceipt}
      />
    </div>
  );
};

const FuelFields = ({ record, vehicles, drivers, canExpense }: Pick<Props, 'record' | 'vehicles' | 'drivers' | 'canExpense'>) => {
  const { t } = useTranslation();
  const { number } = useSchoolFormat();
  const { control, setValue } = useFormContext();
  const vehicleId = useWatch({ control, name: 'vehicleId' }) as string;
  const liters = Number(useWatch({ control, name: 'liters' }));
  const total = Number(useWatch({ control, name: 'totalCost' }));
  const vehicle = vehicles.find((item) => item.id === vehicleId);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setValue('driverId', vehicle?.driver?.id ?? '', { shouldDirty: true });
  }, [vehicleId, vehicle?.driver?.id, setValue]);

  const vehicleOptions = vehicles.map((item) => ({ value: item.id, label: `${item.name} · ${item.licensePlate}` }));
  const driverOptions = drivers.map((driver) => ({ value: driver.id, label: driver.name }));
  const lastKm = vehicle?.currentMileage != null && Number(vehicle.currentMileage) > 0 ? Number(vehicle.currentMileage) : null;
  const perLiter = liters > 0 && total > 0 ? (total / liters).toFixed(2) : null;

  return (
    <>
      <FormHeader icon={Fuel} title={t('fleet.form.fillUp')} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <FormInput name="vehicleId" type="combobox" formLabel={t('fleet.form.vehicle')} placeholder={t('fleet.form.vehiclePlaceholder')}
          searchPlaceholder={t('fleet.form.searchVehicle')} emptyMessage={t('fleet.form.noVehicle')} items={vehicleOptions} icon={Bus} required />
        <FormInput name="driverId" type="combobox" formLabel={t('fleet.form.driver')} placeholder={t('fleet.form.driverPlaceholder')}
          searchPlaceholder={t('fleet.form.searchDriver')} emptyMessage={t('fleet.form.noDriver')} items={driverOptions} icon={User} />
        <FormInput name="datetime" type="date" formLabel={t('fleet.form.date')} icon={Calendar} required />
        <div className="flex flex-col gap-1">
          <FormInput name="mileageAtRefuel" type="number" formLabel={t('fleet.form.mileage')} placeholder={t('fleet.form.mileagePlaceholder')} icon={Gauge}/>
          <FieldHint text={lastKm != null ? t('fleet.form.lastMileage', { mileage: number(lastKm) }) : undefined} />
        </div>
        <FormInput name="liters" type="number" formLabel={t('fleet.form.liters')} placeholder="0" icon={Droplet} required />
        <div className="flex flex-col gap-1">
          <FormInput name="totalCost" type="number" formLabel={t('fleet.form.totalCost')} placeholder="0" icon={Coins}/>
          <FieldHint text={perLiter ? t('fleet.form.perLiter', { price: perLiter }) : undefined} />
        </div>
        <FormInput name="voucherNumber" type="text" formLabel={t('fleet.form.voucherNumber')} icon={Hash} />
        <FormInput name="station" type="text" formLabel={t('fleet.form.station')} placeholder={t('fleet.form.stationPlaceholder')} icon={Fuel} />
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

export default FuelForm;
