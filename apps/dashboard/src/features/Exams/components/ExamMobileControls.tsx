'use client';

import { useState, type ReactNode } from 'react';
import { SelectInput } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { HeaderSearchButton } from '@/components/HeaderSearchButton';
import { FilterSummaryButton, MobileFilterSheet } from '@/components/MobileFilterSheet';
import { withoutScopeAllOption } from '@/features/Classes/hooks/useClassSectionTableScope';

/** A controlled filter of the list, as the wider screen's filter row declares it. */
export type ExamPhoneFilter = {
  name: string;
  placeholder: string;
  value?: string;
  onChange?: (value: string) => void;
  options?: ReadonlyArray<{ value: string; label: string }>;
  disabled?: boolean;
};

/** Each filter's "all" entry names what it covers, so the select needs no title above it. */
const ALL_LABELS: Record<string, string> = {
  cycleScope: 'exams.mobile.allCycles', classScope: 'exams.mobile.allClasses', sectionScope: 'exams.mobile.allSections',
  teacherScope: 'exams.mobile.allTeachers', type: 'exams.mobile.allTypes', status: 'exams.mobile.allStatuses',
};

/** The phone list's search, an icon in the top bar beside the actions menu. */
export function ExamSearchButton({ search, onSearch }: { search: string; onSearch: (value: string) => void }) {
  const { t } = useTranslation();
  return <HeaderSearchButton search={search} onSearch={onSearch} label={t('exams.mobile.search')} placeholder={t('exams.mobile.searchPlaceholder')} />;
}

/**
 * The Exams list's controls on a phone, as Homework's: one button that names what is chosen
 * and opens every filter in a sheet, the add button beside it, then the count of results.
 */
export function ExamMobileControls({ filters, count, action }: {
  filters: ExamPhoneFilter[];
  count?: number;
  action?: ReactNode;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const choices = filters.map((filter) => ({
    ...filter,
    items: [{ value: '', label: t(ALL_LABELS[filter.name] ?? 'common.all') }, ...withoutScopeAllOption(filter.options ?? [])],
  }));
  // Only what was chosen, so the button stays one short line: "Tous" when nothing is.
  const summary = choices.flatMap(({ value, items }) => {
    const label = value ? items.find((item) => item.value === value)?.label : undefined;
    return label ? [label] : [];
  });
  if (!summary.length) summary.push(t('common.all'));

  return (
    <section aria-label={t('common.table.filterRegion')} className="grid min-w-0 shrink-0 gap-1 md:hidden">
      <div className="flex items-center gap-2">
        <FilterSummaryButton parts={summary} onOpen={() => setOpen(true)} />
        {action}
      </div>
      <p role="status" className="min-h-5 ps-0.5 text-xs font-semibold">
        {count !== undefined && t(count === 1 ? 'exams.mobile.resultsOne' : 'exams.mobile.results', { count })}
      </p>
      <MobileFilterSheet open={open} onClose={() => setOpen(false)}>
        <div className="grid grid-cols-2 gap-2">
          {choices.map(({ name, placeholder, value, onChange, items, disabled }) => (
            <SelectInput key={name} value={value ?? ''} onChange={(next: string) => onChange?.(next)} items={items}
              placeholder={placeholder} ariaLabel={placeholder}
              disabled={disabled || items.length === 1} showIcon={false} className="w-full min-w-0" />
          ))}
        </div>
      </MobileFilterSheet>
    </section>
  );
}
