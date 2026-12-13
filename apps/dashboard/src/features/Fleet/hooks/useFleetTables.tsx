'use client'

import React, { useMemo } from 'react';
import { AlertTriangle, Paperclip, Wallet } from 'lucide-react';
import { useTranslation } from 'najm-i18n/react';
import { MAINTENANCE_OPERATION_VALUES } from '@sms/contracts';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';
import type { MaintenanceRecord } from '@/services/maintenanceApi';
import type { RefuelRecord } from '@/services/refuelApi';
import { customOperationChoices, operationsLabel } from '../config/fleetOptions';

/** A filter value naming one of the school's own operations rather than a listed one. */
const CUSTOM_FILTER_PREFIX = 'custom:';
const matchesOperation = (row: MaintenanceRecord, value: unknown) => {
  if (!value) return true;
  const wanted = String(value);
  if (!wanted.startsWith(CUSTOM_FILTER_PREFIX)) return row.operations.includes(wanted as never);
  const name = wanted.slice(CUSTOM_FILTER_PREFIX.length);
  return row.customOperations.some((item) => item.toLocaleLowerCase() === name);
};
import { entryMonths } from '../config/fleetFigures';

type Consumption = (row: { id: string; vehicleId: string }) => { value: number | null; high: boolean };

const vehicleLabel = (row: { vehicle: { name: string; licensePlate: string } | null }) => row.vehicle?.name ?? '';
const sameValue = (value: unknown, wanted: unknown) => !wanted || String(value) === String(wanted);

/** The marks after a record: its invoice is kept, it is in the expenses. */
const RecordMarks = ({ hasReceipt, expenseStatus }: { hasReceipt: boolean; expenseStatus: string | null }) => {
  const { t } = useTranslation();
  return (
    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
      {hasReceipt && <Paperclip className="h-3.5 w-3.5" aria-label={t('fleet.receipt.attached')} />}
      {expenseStatus && <span title={`${t('fleet.table.inExpenses')} · ${t(`status.${expenseStatus}`)}`}><Wallet className="h-3.5 w-3.5" aria-label={t('fleet.table.inExpenses')} /></span>}
    </span>
  );
};

export function useMaintenanceColumns() {
  const { t } = useTranslation();
  const { majorMoney, displayDateOnly, number } = useSchoolFormat();
  return useMemo(() => {
    const km = (value: unknown) => value == null || value === '' ? null : number(Number(value));
    return [
    {
      id: 'serviceDate',
      accessorKey: 'serviceDate',
      header: t('fleet.table.date'),
      enableSorting: true,
      filterFn: (row: { original: MaintenanceRecord }, _id: string, month: unknown) => !month || row.original.serviceDate.startsWith(String(month)),
      cell: ({ getValue }) => <span className="text-sm whitespace-nowrap">{displayDateOnly(getValue())}</span>,
    },
    {
      id: 'vehicleId',
      accessorFn: (row: MaintenanceRecord) => row.vehicleId,
      header: t('fleet.table.vehicle'),
      enableSorting: true,
      sortingFn: (a, b) => vehicleLabel(a.original).localeCompare(vehicleLabel(b.original)),
      filterFn: (row: { original: MaintenanceRecord }, _id: string, value: unknown) => sameValue(row.original.vehicleId, value),
      meta: { exportValue: (_value: unknown, row: MaintenanceRecord) => `${vehicleLabel(row)} ${row.vehicle?.licensePlate ?? ''}`.trim() },
      cell: ({ row }) => (
        <div className="flex flex-col">
          <span className="font-medium text-sm">{row.original.vehicle?.name}</span>
          <span className="text-xs text-muted-foreground">{row.original.vehicle?.licensePlate}</span>
        </div>
      ),
    },
    {
      accessorKey: 'driverName',
      header: t('fleet.table.driver'),
      enableSorting: true,
      cell: ({ getValue }) => getValue() || <span className="text-muted-foreground">—</span>,
    },
    {
      id: 'operations',
      accessorFn: (row: MaintenanceRecord) => operationsLabel(t, row.operations, row.customOperations),
      header: t('fleet.table.operations'),
      filterFn: (row: { original: MaintenanceRecord }, _id: string, value: unknown) => matchesOperation(row.original, value),
      cell: ({ getValue }) => <span className="block min-w-48 max-w-md text-sm">{getValue()}</span>,
    },
    {
      accessorKey: 'mileage',
      header: t('fleet.table.mileage'),
      enableSorting: true,
      sortingFn: (a, b) => Number(a.original.mileage ?? 0) - Number(b.original.mileage ?? 0),
      cell: ({ getValue }) => km(getValue()) ?? <span className="text-muted-foreground">—</span>,
    },
    {
      accessorKey: 'cost',
      header: t('fleet.table.cost'),
      enableSorting: true,
      sortingFn: (a, b) => Number(a.original.cost) - Number(b.original.cost),
      cell: ({ row, getValue }) => (
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
          <span className="font-medium">{majorMoney(getValue())}</span>
          <RecordMarks hasReceipt={row.original.hasReceipt} expenseStatus={row.original.expenseStatus} />
        </span>
      ),
    },
    {
      accessorKey: 'garage',
      header: t('fleet.table.garage'),
      cell: ({ getValue }) => getValue() || <span className="text-muted-foreground">—</span>,
    },
  ];
  }, [t, majorMoney, displayDateOnly, number]);
}

export function useFuelColumns(consumption: Consumption) {
  const { t } = useTranslation();
  const { majorMoney, displayDateOnly, number } = useSchoolFormat();
  return useMemo(() => {
    const km = (value: unknown) => value == null || value === '' ? null : number(Number(value));
    return [
    {
      id: 'datetime',
      accessorKey: 'datetime',
      header: t('fleet.table.date'),
      enableSorting: true,
      filterFn: (row: { original: RefuelRecord }, _id: string, month: unknown) => !month || row.original.datetime.startsWith(String(month)),
      cell: ({ getValue }) => <span className="text-sm whitespace-nowrap">{displayDateOnly(String(getValue()).slice(0, 10))}</span>,
    },
    {
      id: 'vehicleId',
      accessorFn: (row: RefuelRecord) => row.vehicleId,
      header: t('fleet.table.vehicle'),
      enableSorting: true,
      sortingFn: (a, b) => vehicleLabel(a.original).localeCompare(vehicleLabel(b.original)),
      filterFn: (row: { original: RefuelRecord }, _id: string, value: unknown) => sameValue(row.original.vehicleId, value),
      meta: { exportValue: (_value: unknown, row: RefuelRecord) => `${vehicleLabel(row)} ${row.vehicle?.licensePlate ?? ''}`.trim() },
      cell: ({ row }) => (
        <div className="flex flex-col">
          <span className="font-medium text-sm">{row.original.vehicle?.name}</span>
          <span className="text-xs text-muted-foreground">{row.original.vehicle?.licensePlate}</span>
        </div>
      ),
    },
    {
      id: 'driver',
      accessorFn: (row: RefuelRecord) => row.driver?.name ?? '',
      header: t('fleet.table.driver'),
      enableSorting: true,
      cell: ({ getValue }) => getValue() || <span className="text-muted-foreground">—</span>,
    },
    {
      accessorKey: 'liters',
      header: t('fleet.table.liters'),
      enableSorting: true,
      sortingFn: (a, b) => Number(a.original.liters) - Number(b.original.liters),
      cell: ({ getValue }) => `${number(Number(getValue()))} L`,
    },
    {
      accessorKey: 'totalCost',
      header: t('fleet.table.cost'),
      enableSorting: true,
      sortingFn: (a, b) => Number(a.original.totalCost ?? 0) - Number(b.original.totalCost ?? 0),
      cell: ({ row, getValue }) => (
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
          {getValue() != null ? <span className="font-medium">{majorMoney(getValue())}</span> : <span className="text-muted-foreground">—</span>}
          <RecordMarks hasReceipt={row.original.hasReceipt} expenseStatus={row.original.expenseStatus} />
        </span>
      ),
    },
    {
      accessorKey: 'mileageAtRefuel',
      header: t('fleet.table.mileage'),
      enableSorting: true,
      sortingFn: (a, b) => Number(a.original.mileageAtRefuel ?? 0) - Number(b.original.mileageAtRefuel ?? 0),
      cell: ({ getValue }) => km(getValue()) ?? <span className="text-muted-foreground">—</span>,
    },
    {
      id: 'consumption',
      accessorFn: (row: RefuelRecord) => consumption(row).value ?? '',
      header: t('fleet.table.consumption'),
      enableSorting: true,
      cell: ({ row }) => {
        const { value, high } = consumption(row.original);
        if (value == null) return <span className="text-muted-foreground">—</span>;
        return (
          <span className={`inline-flex items-center gap-1 whitespace-nowrap ${high ? 'font-semibold text-amber-700 dark:text-amber-400' : ''}`}>
            {high && <AlertTriangle className="h-3.5 w-3.5" aria-label={t('fleet.table.highConsumption')} />}
            {value.toFixed(1)}
          </span>
        );
      },
    },
    {
      accessorKey: 'voucherNumber',
      header: t('fleet.table.voucher'),
      cell: ({ getValue }) => getValue() || <span className="text-muted-foreground">—</span>,
    },
  ];
  }, [t, majorMoney, displayDateOnly, number, consumption]);
}

/** Bus, month and (for visits) operation: the questions the paper sheet answered by scrolling. */
export function useFleetFilters(kind: 'maintenance' | 'fuel', rows: readonly (MaintenanceRecord | RefuelRecord)[]) {
  const { t } = useTranslation();
  const { displayMonth } = useMonthLabel();
  return useMemo(() => {
    const vehicles = new Map<string, string>();
    for (const row of rows) if (row.vehicle) vehicles.set(row.vehicleId, row.vehicle.name);
    const days = rows.map((row) => 'serviceDate' in row ? row.serviceDate : row.datetime.slice(0, 10));
    const filters: any[] = [
      {
        name: 'vehicleId',
        placeholder: t('fleet.filters.vehicle'),
        type: 'select',
        showIcon: false,
        options: [...vehicles].sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value, label })),
        className: 'w-full lg:w-44',
      },
      {
        name: kind === 'maintenance' ? 'serviceDate' : 'datetime',
        placeholder: t('fleet.filters.month'),
        type: 'select',
        showIcon: false,
        options: entryMonths(days).map((month) => ({ value: month, label: displayMonth(month) })),
        className: 'w-full lg:w-44',
      },
    ];
    if (kind === 'maintenance') filters.push({
      name: 'operations',
      placeholder: t('fleet.filters.operation'),
      type: 'select',
      showIcon: false,
      options: [
        ...MAINTENANCE_OPERATION_VALUES.map((value) => ({ value, label: t(`fleet.operations.${value}`) })),
        // The school's own operations the listed visits name.
        ...customOperationChoices([], rows.flatMap((row) => 'customOperations' in row ? row.customOperations : []))
          .sort((a, b) => a.localeCompare(b))
          .map((name) => ({ value: `${CUSTOM_FILTER_PREFIX}${name.toLocaleLowerCase()}`, label: name })),
      ],
      className: 'w-full lg:w-48',
    });
    return filters;
  }, [t, kind, rows, displayMonth]);
}

/** "November 2026" in the interface language, from "2026-11". */
export function useMonthLabel() {
  const { language } = useTranslation();
  return useMemo(() => {
    const format = new Intl.DateTimeFormat(language || undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const short = new Intl.DateTimeFormat(language || undefined, { month: 'short', timeZone: 'UTC' });
    return {
      displayMonth: (month: string) => format.format(new Date(`${month}-01T00:00:00Z`)),
      shortMonth: (month: string) => short.format(new Date(`${month}-01T00:00:00Z`)),
    };
  }, [language]);
}
