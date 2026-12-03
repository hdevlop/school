import { useCallback } from 'react';
import type { Table } from '@tanstack/react-table';
import { useTranslation } from 'najm-i18n/react';
import { useSchoolFormat, useSchoolToday } from '@/hooks/useSchoolFormat';
import { useSchoolPrintOptions } from '@/hooks/useSchoolPrintOptions';
import { printSchoolDocument } from '@/shared/schoolPrintDocument';
import {
  buildFeePrintDocument, feePrintColumns, feePrintSnapshot, FEE_PRINT_COLUMN_LABEL_KEYS, type FeePrintColumn,
} from '../config/feePrint';
import type { FeePaymentDateRange } from '../config/feeListFilters';
import { useFeeMonthLabel } from './useFeeMonthLabel';

export function useFeesPrint({ academicYear, details, unpaidMonths = [], paymentDateRange, hiddenColumns = [] }: {
  academicYear?: string | null;
  /** Columns the user left out; see `useFeePrintColumns`. */
  hiddenColumns?: readonly FeePrintColumn[];
  details: readonly { label: string; value: string }[];
  unpaidMonths?: readonly string[];
  paymentDateRange?: FeePaymentDateRange;
}) {
  const { t } = useTranslation();
  const { majorMoney, displayDateOnly, percentFromHundred } = useSchoolFormat();
  const today = useSchoolToday();
  const printOptions = useSchoolPrintOptions();
  const monthLabel = useFeeMonthLabel('long');

  return useCallback((table: Table<any> | null) => {
    if (!table) return;
    const asOfDate: string = table.getPrePaginationRowModel().rows[0]?.original.asOfDate ?? today;
    const months = unpaidMonths.length ? unpaidMonths : undefined;
    const rows = feePrintSnapshot(table, {
      money: majorMoney,
      date: displayDateOnly,
      percent: percentFromHundred,
      gender: value => value === 'M' ? t('common.male') : value === 'F' ? t('common.female') : value,
      status: value => value === 'noFees' ? t('fees.studentView.noFees') : t(`fees.status.${value}`),
    }, { ticked: unpaidMonths, label: monthLabel });
    const monthDetail = months && { label: t('fees.months.column'), value: months.map(monthLabel).join(', ') };
    const owedTotal = rows.reduce((sum, row) => sum + Math.round(row.owed * 100), 0) / 100;
    const columns = feePrintColumns(hiddenColumns, Boolean(months));
    void printSchoolDocument(buildFeePrintDocument(rows, columns, printOptions({
      title: t('navigation.fees'),
      date: asOfDate,
      columns: columns.map(column => t(FEE_PRINT_COLUMN_LABEL_KEYS[column])),
      details: [
        ...(academicYear ? [{ label: t('academicYearViewing.label'), value: academicYear }] : []),
        ...details,
        ...(monthDetail ? [monthDetail] : []),
        ...(paymentDateRange ? [{
          label: t('fees.filters.paymentDates'),
          value: `${displayDateOnly(paymentDateRange.from)} – ${displayDateOnly(paymentDateRange.to)}`,
        }] : []),
      ],
      orientation: 'landscape',
    }), months ? { label: t('fees.months.totalOwed'), total: majorMoney(owedTotal) } : undefined));
  }, [academicYear, details, unpaidMonths, paymentDateRange, hiddenColumns, t, majorMoney, displayDateOnly, percentFromHundred, today, printOptions, monthLabel]);
}
