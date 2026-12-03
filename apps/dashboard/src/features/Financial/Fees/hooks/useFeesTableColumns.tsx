import { useMemo } from 'react';
import { NAvatar, NBadge } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';
import { avatarVersion } from '@/lib/avatarVersion';
import { exportLabel } from '@/shared/tableExport';
import { owedForFeeMonths, unpaidFeeMonths } from '../config/feeMonths';
import { useFeeMonthLabel } from './useFeeMonthLabel';

export const useFeesTableColumns = (unpaidMonths: readonly string[] = []) => {
  const { t } = useTranslation();
  const { majorMoney } = useSchoolFormat();
  const monthLabel = useFeeMonthLabel('short');

  return useMemo(() => {
  // The server's overdue flag, so the badges agree with its overdue figures.
  const unpaid = (row: any) => unpaidFeeMonths(row, unpaidMonths);
  return [
    {
      accessorKey: "student.studentCode",
      accessorFn: (row: any) => row.student?.studentCode || '',
      header: t('fees.table.studentCode'),
      cell: ({ row }: any) => {
        const studentCode = row.original.student?.studentCode;
        return <span className="font-medium">{studentCode || '-'}</span>;
      },
      enableSorting: true,
    },
    {
      accessorKey: "student",
      accessorFn: (row: any) => row.student?.name || '',
      header: t('fees.table.student'),
      cell: ({ row }: any) => {
        const student = row.original.student;
        return student ? (
          <NAvatar src={student.image} title={student.name} size='sm' version={avatarVersion(student.image, student?.updatedAt)} />
        ) : (
          <span className="text-gray-400">{t('common.notAvailable')}</span>
        );
      },
      enableSorting: true,
    },
    {
      accessorKey: "netAmount",
      header: t('fees.table.netAmount'),
      enableSorting: true,
      cell: ({ row }: any) => {
        const amount = row.original.netAmount || '0';
        return majorMoney(amount);
      },
    },
    {
      accessorKey: "totalPaid",
      header: t('fees.table.paidAmount'),
      enableSorting: true,
      cell: ({ row }: any) => {
        const amount = row.original.totalPaid || '0';
        return (
          <span className={Number(row.original.totalFees ?? 0) > 0 ? 'text-green-600 font-medium' : 'text-muted-foreground'}>
            {majorMoney(amount)}
          </span>
        );
      },
    },
    {
      accessorKey: "totalDue",
      header: t('fees.table.dueAmount'),
      enableSorting: true,
      cell: ({ row }: any) => {
        const amount = row.original.totalDue || '0';
        const numAmount = Number(amount);
        return (
          <span className={Number(row.original.overdueAmount ?? 0) > 0 ? 'text-red-600 font-medium' : 'text-foreground'}>
            {majorMoney(numAmount)}
          </span>
        );
      },
    },
    {
      id: "unpaidMonths",
      header: t('fees.months.column'),
      accessorFn: (row: any) => unpaid(row).map(balance => monthLabel(balance.month)).join(', '),
      enableSorting: false,
      cell: ({ row }: any) => {
        const balances = unpaid(row.original);
        if (!balances.length) return <span className="text-muted-foreground">—</span>;
        return (
          <div className="flex flex-wrap gap-1">
            {balances.map(balance => (
              <span
                key={balance.month}
                title={`${monthLabel(balance.month)}: ${majorMoney(balance.owed)}`}
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${balance.overdue
                  ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-400'
                  : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400'}`}
              >
                {monthLabel(balance.month)}
              </span>
            ))}
          </div>
        );
      },
    },
    ...(unpaidMonths.length ? [{
      id: "owedForMonths",
      header: t('fees.months.owedColumn'),
      accessorFn: (row: any) => owedForFeeMonths(row, unpaidMonths),
      enableSorting: true,
      cell: ({ getValue }: any) => <span className="font-medium tabular-nums text-red-600 dark:text-red-400">{majorMoney(getValue())}</span>,
    }] : []),
    {
      id: "status",
      meta: { exportValue: exportLabel(code => code === 'noFees' ? t('fees.studentView.noFees') : t(`fees.status.${code}`)) },
      accessorFn: (row: any) => {
        if (Number(row.totalFees ?? 0) === 0) return 'noFees';
        if (Number(row.overdueAmount ?? 0) > 0) return 'overdue';
        if (Number(row.totalDue ?? 0) <= 0) return 'paid';
        return 'paying';
      },
      header: t('fees.table.status'),
      enableSorting: true,
      enableColumnFilter: true,
      cell: ({ row }: any) => {
        if (Number(row.original.totalFees ?? 0) === 0) {
          return <span className="text-muted-foreground">{t('fees.studentView.noFees')}</span>;
        }
        const overdue = Number(row.original.overdueAmount ?? 0);
        const totalDue = Number(row.original.totalDue ?? 0);

        if (overdue > 0) {
          return <NBadge status="overdue" look="solid" showIcon>{t('fees.status.overdue')}</NBadge>;
        }

        if (totalDue <= 0) {
          return <NBadge status="paid" look="solid" showIcon>{t('fees.status.paid')}</NBadge>;
        }

        return <NBadge status="processing" look="solid" showIcon>{t('fees.status.paying') || 'Paying'}</NBadge>;
      },
      size: 160,
    },
  ];
  }, [t, majorMoney, monthLabel, unpaidMonths]);
};
