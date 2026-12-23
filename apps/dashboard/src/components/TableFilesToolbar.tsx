'use client';

import { useEffect, useState } from 'react';
import { ComboboxInput, SelectInput, TextInput, useTableStore } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';

type Option = { value: string; label: string };
type TableFilter = {
  name: string;
  type?: string;
  placeholder?: string;
  className?: string;
  options?: ReadonlyArray<string | Option>;
  disabled?: boolean;
  value?: string;
  onChange?: (value: string) => void;
};

const ALL = '__clear__';

function FilterControl({ filter, value, onChange, items }: { filter: TableFilter; value: string; onChange: (value: string) => void; items?: Option[] }) {
  if (!items) return <TextInput value={value} onChange={onChange} placeholder={filter.placeholder} />;
  const Input = filter.type === 'combobox' ? ComboboxInput : SelectInput;
  return <Input value={value} onChange={onChange} items={items} placeholder={filter.placeholder} ariaLabel={filter.placeholder}
    disabled={filter.disabled} showIcon={false} className="w-full" />;
}

/**
 * A filter on one of the table's own columns. The table does not redraw its
 * header slot when a filter changes, so the control keeps what it shows; it
 * starts from the column's value, as the Files view opens.
 */
function ColumnFilter({ filter }: { filter: TableFilter }) {
  const { t } = useTranslation();
  const column = useTableStore.use.table()?.getColumn(filter.name);
  const [value, setValue] = useState<string>(() => column?.getFilterValue() ?? '');
  const items = filter.options && [
    { value: ALL, label: t('common.table.allOption') },
    ...filter.options.map((option) => (typeof option === 'string' ? { value: option, label: option } : option)),
  ];
  return <FilterControl filter={filter} items={items} value={value} onChange={(next) => {
    const chosen = next === ALL ? '' : next;
    setValue(chosen);
    column?.setFilterValue(chosen || undefined);
  }} />;
}

/**
 * The table's filters and the page's own buttons above the Files view. NTable
 * draws neither in a custom mode, though its filters still apply there.
 */
export function TableFilesToolbar() {
  const { t } = useTranslation();
  const filters = useTableStore.use.filters() as TableFilter[];
  const table = useTableStore.use.table();
  const renderToolbar = useTableStore.use.renderToolbar();
  // A filter set in the table and not offered here would hide files with nothing on screen to say so.
  useEffect(() => {
    table?.setColumnFilters((current: Array<{ id: string }>) => {
      const kept = current.filter(({ id }) => filters.some(({ name }) => name === id));
      return kept.length === current.length ? current : kept;
    });
  }, [table, filters]);
  return (
    <>
      {filters.length > 0 && (
        <div role="group" aria-label={t('common.table.filterRegion')} className="hidden min-h-10 min-w-0 flex-1 flex-wrap items-center gap-2 md:flex">
          {filters.map((filter) => (
            <div key={filter.name} className={filter.className ?? 'w-full shrink-0 sm:w-40 xl:w-56'}>
              {filter.onChange
                ? <FilterControl filter={filter} value={filter.value ?? ''} onChange={filter.onChange} items={filter.options as Option[] | undefined} />
                : <ColumnFilter filter={filter} />}
            </div>
          ))}
        </div>
      )}
      {table && renderToolbar?.(table.getState())}
    </>
  );
}
