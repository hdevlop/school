'use client';

import { useState } from 'react';
import { BaseInput, Checkbox, NButton, Popover, PopoverContent, PopoverTrigger } from 'najm-kit';
import { ChevronDown, X } from 'lucide-react';
import { useTranslation } from 'najm-i18n/react';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';
import { sortFeeMonths, type FeeMonthState, type FeeMonthSummary } from '../config/feeMonths';
import { useFeeMonthLabel } from '../hooks/useFeeMonthLabel';

const STATE_CLASS: Record<FeeMonthState, string> = {
  paid: 'text-green-600 dark:text-green-400',
  overdue: 'text-red-600 dark:text-red-400',
  upcoming: 'text-muted-foreground',
};

/**
 * "Unpaid months": a dropdown with one checkbox per installment month and how
 * many listed students still owe it. Ticking months narrows the list to the
 * students who owe any of them; the collection cards are not affected.
 */
export function FeesMonthFilter({ months, value, onChange, selected, className = 'w-56' }: {
  months: readonly FeeMonthSummary[];
  value: readonly string[];
  onChange: (months: string[]) => void;
  /** The filtered list's size and what it owes for the ticked months. */
  selected: { students: number; owed: number };
  className?: string;
}) {
  const { t } = useTranslation();
  const { majorMoney } = useSchoolFormat();
  const label = useFeeMonthLabel('short');
  const [open, setOpen] = useState(false);
  const summary = value.map(label).join(', ');
  const toggle = (month: string) => onChange(value.includes(month)
    ? value.filter(ticked => ticked !== month)
    : sortFeeMonths([...value, month]));

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild disabled={!months.length}>
        <BaseInput
          role="combobox"
          aria-expanded={open}
          aria-label={t('fees.months.column')}
          tabIndex={0}
          title={summary || undefined}
          className={`cursor-pointer gap-2 outline-none data-[state=open]:border-ring ${className}`}
          onKeyDown={event => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            setOpen(current => !current);
          }}
        >
          <span className={`min-w-0 flex-1 truncate text-sm capitalize ${summary ? 'text-foreground' : 'text-muted-foreground'}`}>
            {summary || t('fees.months.column')}
          </span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </BaseInput>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-1">
        <ul className="max-h-80 overflow-y-auto">
          {months.map(({ month, students, state }) => (
            <li key={month}>
              <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent">
                <Checkbox checked={value.includes(month)} onCheckedChange={() => toggle(month)} />
                <span className="flex-1 capitalize">{label(month)}</span>
                <span className={`text-xs tabular-nums ${STATE_CLASS[state]}`}>
                  {state === 'paid' ? t('fees.months.paid') : t('fees.months.students', { count: students })}
                </span>
              </label>
            </li>
          ))}
        </ul>
        {value.length > 0 && (
          <div className="mt-1 flex items-center justify-between gap-2 border-t px-2 pt-2 pb-1 text-xs">
            <span className="text-muted-foreground">
              {t('fees.months.totalOwed')}: <b className="tabular-nums text-red-600 dark:text-red-400">{majorMoney(selected.owed)}</b>
              <span className="ms-2">({t('fees.months.students', { count: selected.students })})</span>
            </span>
            <NButton
              type="button"
              size="sm"
              variant="ghost"
              className="h-6 px-2 text-xs"
              onClick={() => onChange([])}
              leftIcon={<X className="size-3.5" aria-hidden="true" />}
            >
              {t('fees.months.clear')}
            </NButton>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
