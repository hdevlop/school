'use client';

import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger, NButton, useResolvedToolbarLabels, useTableStore, type ContextMenuItem,
} from 'najm-kit';
import { Printer } from 'lucide-react';
import { useEffect, type RefObject } from 'react';
import type { Table } from '@tanstack/react-table';
import { useTranslation } from 'najm-i18n/react';
import {
  availableFeePrintColumns, FEE_PRINT_COLUMN_LABEL_KEYS, REQUIRED_FEE_PRINT_COLUMN, type FeePrintColumn,
} from '../config/feePrint';

type Props = {
  loading: boolean;
  tableRef?: RefObject<Table<any> | null>;
  /** Months are ticked: the columns offered follow the month print. */
  hasMonths: boolean;
  hiddenColumns: readonly FeePrintColumn[];
  onToggleColumn: (column: FeePrintColumn) => void;
};

/** The fee list's print button: pick the columns, then print. */
export function FeesPrintButton({ loading, tableRef, hasMonths, hiddenColumns, onToggleColumn }: Props) {
  const { t } = useTranslation();
  const table = useTableStore.use.table();
  useEffect(() => {
    if (!tableRef) return;
    tableRef.current = table;
    return () => { tableRef.current = null; };
  }, [table, tableRef]);
  const actions: ContextMenuItem[] = useTableStore.use.toolbarActions();
  const labels = useResolvedToolbarLabels(useTableStore.use.toolbarLabels());
  const action = actions.find(item => item.label === (labels.print ?? 'Print'));
  if (!action) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <NButton
          type="button"
          variant="outline"
          size="icon-lg"
          aria-label={action.label}
          title={action.label}
          disabled={loading}
          leftIcon={<Printer className="size-4" />}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="text-xs text-muted-foreground">{t('fees.print.columns')}</DropdownMenuLabel>
        {availableFeePrintColumns(hasMonths).map(column => (
          <DropdownMenuCheckboxItem
            key={column}
            checked={column === REQUIRED_FEE_PRINT_COLUMN || !hiddenColumns.includes(column)}
            disabled={column === REQUIRED_FEE_PRINT_COLUMN}
            // Stay open so several columns can be changed before printing.
            onSelect={event => event.preventDefault()}
            onCheckedChange={() => onToggleColumn(column)}
          >
            {t(FEE_PRINT_COLUMN_LABEL_KEYS[column])}
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="cursor-pointer gap-2 font-medium" onSelect={() => action.onSelect?.()}>
          <Printer className="size-4" />
          {action.label}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
