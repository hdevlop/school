import { useEffect } from 'react';
import { useTableStore } from 'najm-kit';
import { SCOPE_ALL_OPTION } from '@/features/Classes/hooks/useClassSectionTableScope';

type Option = { value: string; label: string };
type TableFilter = {
  name: string;
  type?: string;
  placeholder?: string;
  options?: ReadonlyArray<string | Option>;
  disabled?: boolean;
  value?: string;
  onChange?: (value: string) => void;
};

/** A list's filter as the Files view offers it: a choice in its menu, then a chip while it is set. */
export type FilesFilter = {
  name: string;
  label: string;
  /** The choice made; empty when there is none. */
  value: string;
  /** The choice as it reads; empty when there is none. */
  chosen: string;
  /** What to choose from, without "All". */
  options: Option[];
  disabled: boolean;
  /** A long list, chosen from with a search box, as in the table's bar. */
  searchable: boolean;
  /** Choosing nothing clears it. */
  choose: (value: string) => void;
};

/**
 * The table's filters, for the Files view to show itself: NTable draws none in
 * a custom mode, though its filters still apply there. `names` gives each the
 * short name it has in a menu.
 */
export function useFilesFilters(names: Readonly<Record<string, string>> = {}): FilesFilter[] {
  const filters = useTableStore.use.filters() as TableFilter[] | undefined;
  const table = useTableStore.use.table();

  // A filter set in the table and not offered here would hide files with nothing on screen to say so.
  useEffect(() => {
    table?.setColumnFilters((current: Array<{ id: string }>) => {
      const kept = current.filter(({ id }) => filters?.some(({ name }) => name === id));
      return kept.length === current.length ? current : kept;
    });
  }, [table, filters]);

  return (filters ?? []).flatMap((filter) => {
    if (!filter.options) return [];
    const all = filter.options.map((option) => (typeof option === 'string' ? { value: option, label: option } : option));
    const options = all.filter(({ value }) => value !== SCOPE_ALL_OPTION);
    // A page's own filter with no "All" has a single choice, made for the viewer: nothing to choose or clear.
    if (filter.onChange && options.length === all.length) return [];
    const column = filter.onChange ? null : table?.getColumn(filter.name);
    const value = String((filter.onChange ? filter.value : column?.getFilterValue()) ?? '');
    return [{
      name: filter.name,
      label: names[filter.name] ?? filter.placeholder ?? filter.name,
      value,
      chosen: value && (options.find((option) => option.value === value)?.label ?? value),
      options,
      disabled: Boolean(filter.disabled) || !options.length,
      searchable: filter.type === 'combobox',
      choose: (next: string) => (filter.onChange ? filter.onChange(next) : column?.setFilterValue(next || undefined)),
    }];
  });
}
