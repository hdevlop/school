'use client'

import React, { useMemo, useState } from 'react';
import { FileText, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { NButton, SelectInput } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { useSchoolFormat, useSchoolToday } from '@/hooks/useSchoolFormat';
import { useSchoolPrintOptions } from '@/hooks/useSchoolPrintOptions';
import { printSchoolDocument } from '@/shared/schoolPrintDocument';
import { useDialog } from '@/shared/useDialog';
import type { RefuelRecord } from '@/services/refuelApi';
import { entryMonths } from '../config/fleetFigures';
import { buildFuelReport } from '../config/fuelReport';
import { buildFuelReportDocument } from '../config/fuelReportDocument';
import { useMonthLabel } from '../hooks/useFleetTables';

const ALL_BUSES = 'all';

type Props = {
  /** The viewed school year's fill-ups, as the Fuel page lists them. */
  rows: readonly RefuelRecord[];
  academicYear?: string | null;
};

/** Chooses the month and the bus: every bus on one sheet, or one bus's fill-ups. */
function FuelReportChoice({ rows, academicYear }: Props) {
  const { t } = useTranslation();
  const { pop } = useDialog();
  const { majorMoney, number, currency, displayDateOnly } = useSchoolFormat();
  const { displayMonth } = useMonthLabel();
  const printOptions = useSchoolPrintOptions();
  const today = useSchoolToday();
  const [chosenMonth, setChosenMonth] = useState('');
  const [busId, setBusId] = useState(ALL_BUSES);

  const months = useMemo(() => entryMonths(rows.map((row) => row.datetime)), [rows]);
  const buses = useMemo(() => {
    const names = new Map(rows.map((row) => [row.vehicleId, row.vehicle?.name ?? '']));
    return [...names].sort((a, b) => a[1].localeCompare(b[1], undefined, { numeric: true })).map(([value, label]) => ({ value, label }));
  }, [rows]);
  const month = chosenMonth || (months[0] ?? '');
  const vehicleId = busId === ALL_BUSES ? undefined : busId;
  const empty = !rows.some((row) => row.datetime.startsWith(month) && (!vehicleId || row.vehicleId === vehicleId));

  const print = async () => {
    const report = buildFuelReport(rows, { month, vehicleId });
    const bus = vehicleId ? report.buses[0] : undefined;
    const sheet = printOptions({
      title: t('fleet.report.title'),
      date: today,
      columns: [],
      details: [
        ...(academicYear ? [{ label: t('fleet.report.year'), value: academicYear }] : []),
        ...(bus ? [{ label: t('fleet.report.bus'), value: [bus.name, bus.plate].filter(Boolean).join(' · ') }] : []),
        { label: t('fleet.report.printedOn'), value: displayDateOnly(today) },
      ],
    });
    void pop();
    try {
      await printSchoolDocument(buildFuelReportDocument(report, {
        ...sheet, t,
        date: displayMonth(month),
        singleBus: Boolean(vehicleId),
        inProgress: today.startsWith(month),
        previousMonthLabel: displayMonth(report.previousMonth),
        number: (value, digits = 0) => number(value, { minimumFractionDigits: digits, maximumFractionDigits: Math.max(digits, 2) }),
        // The app shows whole dirhams; a price per km and an invoice need the cents.
        money: (value) => currency === 'MAD' ? `${number(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\u00a0dh` : majorMoney(value),
        day: displayDateOnly,
      }));
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : t('fleet.report.printFailed'));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">{t('fleet.report.month')}</span>
        <SelectInput ariaLabel={t('fleet.report.month')} value={month} onChange={setChosenMonth} showIcon={false} className="w-full"
          items={months.map((value) => ({ value, label: displayMonth(value) }))} />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">{t('fleet.report.bus')}</span>
        <SelectInput ariaLabel={t('fleet.report.bus')} value={vehicleId ?? ALL_BUSES} onChange={setBusId} showIcon={false} className="w-full"
          items={[{ value: ALL_BUSES, label: t('fleet.filters.vehicle') }, ...buses]} />
      </div>
      <p className="text-xs text-muted-foreground">{t(empty ? 'fleet.report.emptyMonth' : 'fleet.report.help')}</p>
      <div className="flex justify-end gap-2">
        <NButton variant="outline" onClick={() => void pop()}>{t('common.cancel')}</NButton>
        <NButton disabled={empty} onClick={print} leftIcon={<Printer className="h-4 w-4" />}>{t('fleet.report.print')}</NButton>
      </div>
    </div>
  );
}

/**
 * The Fuel page's monthly report. The choice opens in the app's own dialog
 * rather than one kept here: on a phone this button sits in the header's
 * menu, which closes and takes its content with it.
 */
export default function FuelReportButton({ disabled, ...choice }: Props & { disabled?: boolean }) {
  const { t } = useTranslation();
  const { openDialog } = useDialog();

  return (
    <NButton
      variant="outline"
      disabled={disabled || !choice.rows.length}
      leftIcon={<FileText className="h-4 w-4" />}
      onClick={() => openDialog({ title: t('fleet.report.title'), children: <FuelReportChoice {...choice} />, showButtons: false })}
    >
      {t('fleet.report.button')}
    </NButton>
  );
}
