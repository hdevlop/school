import type { Table } from '@tanstack/react-table';
import { buildSchoolPrintDocument, escapePrintHtml, schoolPrintCells, type SchoolPrintDocumentOptions } from '@/shared/schoolPrintDocument';
import { isStudentDisabled } from '@/features/Students/config/studentActivity';
import { getFeeCardSummary } from '../utils/feeCardSummary';
import { owedForFeeMonths } from './feeMonths';

type FeePrintFormat = {
  money: (value: number) => string;
  date: (value: string) => string;
  percent: (value: number) => string;
  gender: (value: string) => string;
  status: (value: 'paid' | 'overdue' | 'paying' | 'noFees') => string;
};

/** Every column the fee list can print, in print order. */
export const FEE_PRINT_COLUMNS = [
  'studentCode', 'student', 'gender', 'phone', 'class', 'section', 'paidToDate',
  'dueThroughMonth', 'overdueCount', 'lastPayment', 'owedSelected', 'status',
] as const;
export type FeePrintColumn = typeof FEE_PRINT_COLUMNS[number];

export const FEE_PRINT_COLUMN_LABEL_KEYS: Record<FeePrintColumn, string> = {
  studentCode: 'fees.table.studentCode',
  student: 'fees.table.student',
  gender: 'students.table.gender',
  phone: 'students.table.phone',
  class: 'students.table.class',
  section: 'students.table.section',
  paidToDate: 'fees.stats.paidToDate',
  dueThroughMonth: 'fees.print.dueThroughMonth',
  overdueCount: 'fees.print.overdueCount',
  lastPayment: 'fees.studentView.lastPayment',
  owedSelected: 'fees.months.owedColumn',
  status: 'fees.table.status',
};

const FEE_PRINT_COLUMN_WEIGHTS: Record<FeePrintColumn, number> = {
  studentCode: 25, student: 60, gender: 19, phone: 35, class: 16, section: 17, paidToDate: 34,
  dueThroughMonth: 42, overdueCount: 31, lastPayment: 31, owedSelected: 34, status: 26,
};

/** The student's name is what each row is about, so it is always printed. */
export const REQUIRED_FEE_PRINT_COLUMN: FeePrintColumn = 'student';
/** Hidden until the user ticks them. */
export const DEFAULT_HIDDEN_FEE_PRINT_COLUMNS: readonly FeePrintColumn[] = ['studentCode', 'gender'];

/**
 * With months ticked, the list is about those months: "Owed (selected)" is
 * offered in place of "Owed to date" and the overdue count. The ticked months
 * are named once, in the header's details.
 */
export function availableFeePrintColumns(hasMonths: boolean): FeePrintColumn[] {
  return FEE_PRINT_COLUMNS.filter(column => hasMonths
    ? column !== 'dueThroughMonth' && column !== 'overdueCount'
    : column !== 'owedSelected');
}

/** What prints: the columns offered for the mode, less the ones the user hid; never without the student. */
export function feePrintColumns(hidden: readonly string[], hasMonths: boolean): FeePrintColumn[] {
  return availableFeePrintColumns(hasMonths)
    .filter(column => column === REQUIRED_FEE_PRINT_COLUMN || !hidden.includes(column));
}

export const feePrintColumnWeights = (columns: readonly FeePrintColumn[]) => columns.map(column => FEE_PRINT_COLUMN_WEIGHTS[column]);

/** The list's ticked unpaid months, and how to name a `YYYY-MM` month. */
export type FeePrintMonths = { ticked: readonly string[]; label: (month: string) => string };

type FeePrintRow = { values: Record<FeePrintColumn, string>; progress: number | null; progressLabel: string; owed: number };

/** Print current students with assigned fees across all filtered, sorted pages. */
export function feePrintSnapshot(table: Table<any>, format: FeePrintFormat, months?: FeePrintMonths) {
  const ticked = months?.ticked.length ? months.ticked : undefined;
  const rows = table.getPrePaginationRowModel().rows
    .filter(({ original }) => Number(original.totalFees ?? 0) > 0 && !isStudentDisabled(original));
  return rows.map(({ original: data }): FeePrintRow => {
    const summary = getFeeCardSummary(data);
    const student = data.student;
    const status = !summary.hasFees ? 'noFees' : summary.isPaid ? 'paid' : summary.hasOverdue ? 'overdue' : 'paying';
    const owed = ticked ? owedForFeeMonths(data, ticked) : 0;
    return {
      values: {
        studentCode: student?.studentCode || '—',
        student: student?.name || '—',
        gender: student?.gender ? format.gender(student.gender) : '—',
        phone: student?.phone?.trim() || student?.contactPhone || '—',
        class: data.class?.name || '—',
        section: data.section?.name || '—',
        paidToDate: format.money(summary.paidAmount),
        dueThroughMonth: format.money(Number(data.dueThroughMonth ?? 0)),
        overdueCount: String(data.overdueInstallmentCount ?? 0),
        lastPayment: data.lastPayment ? format.date(data.lastPayment) : '—',
        owedSelected: format.money(owed),
        status: format.status(status),
      },
      progress: summary.hasFees ? summary.progress : null,
      progressLabel: format.percent(summary.progress),
      owed,
    };
  });
}

/**
 * `columns` picks and orders the cells; `options.columns` carries their
 * headings in the same order. `owed`, when months are ticked: the total they
 * owe, already formatted, as a second chip.
 */
export function buildFeePrintDocument(
  rows: readonly FeePrintRow[],
  columns: readonly FeePrintColumn[],
  options: SchoolPrintDocumentOptions,
  owed?: { label: string; total: string },
) {
  const e = escapePrintHtml;
  const body = rows.map(({ values, progress, progressLabel }, index) => {
    const cells = columns.map(column => column !== 'paidToDate' || progress === null ? schoolPrintCells([values[column]]) : `<td>
      <bdi>${e(values.paidToDate)}</bdi>
      <div style="display:flex;align-items:center;gap:1.5mm;margin-top:0.5mm">
        <span style="display:block;flex:1;height:1.5mm;background:#e2e8f0;border-radius:1mm;overflow:hidden"><span style="display:block;width:${Math.max(0, Math.min(100, progress))}%;height:100%;background:#16a34a"></span></span>
        <bdi style="font-size:7pt;color:#64748b;white-space:nowrap">${e(progressLabel)}</bdi>
      </div></td>`);
    return `<tr><td class="index">${index + 1}</td>${cells.join('')}</tr>`;
  }).join('');
  return buildSchoolPrintDocument({ ...options, columnWeights: feePrintColumnWeights(columns), wrapHeadings: true }, body,
    `<span class="chip">${e(options.totalLabel)} <b>${rows.length}</b></span>`
    + (owed ? ` <span class="chip">${e(owed.label)} <b><bdi>${e(owed.total)}</bdi></b></span>` : ''));
}
