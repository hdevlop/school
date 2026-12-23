'use client';

import { useRef, useState } from 'react';
import { Command as CommandPrimitive } from 'cmdk';
import { Check } from 'lucide-react';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { normalizeSearch } from './HeaderSearchButton';

/** The first entry, which clears the filter. */
const ALL = '__all__';

/** Keys the menu around the list still answers to; the rest are the search's own. */
const MENU_KEYS = new Set(['Escape', 'Tab']);
const SIDE_KEYS = new Set(['ArrowLeft', 'ArrowRight']);

/**
 * A long filter's choices inside a menu, as its dropdown shows them in the
 * table's bar: a search box, then a short list that scrolls.
 */
export function FilterSearchList({ options, value, onChoose }: {
  options: ReadonlyArray<{ value: string; label: string }>;
  value: string;
  /** Called with an empty value for "All". */
  onChoose: (value: string) => void;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const items = [{ value: ALL, label: t('common.all') }, ...options];
  const selected = value || ALL;
  return (
    <div ref={box} className="-m-1 w-56"
      // The menu gives the focus to its own entries as the mouse crosses them: coming here takes it back.
      onPointerEnter={() => box.current?.querySelector('input')?.focus({ preventScroll: true })}
      // A menu reads letters as a jump to an entry. With nothing typed, a side arrow still closes the list.
      onKeyDown={(event) => {
        if (!MENU_KEYS.has(event.key) && !(SIDE_KEYS.has(event.key) && !search)) event.stopPropagation();
      }}>
      <Command defaultValue={selected}
        filter={(_, query, keywords) => (normalizeSearch(keywords?.join(' ') ?? '').includes(normalizeSearch(query.trim())) ? 1 : 0)}>
        <CommandInput autoFocus className="h-9" value={search} onValueChange={setSearch} placeholder={t('common.files.search')} />
        {/* cmdk's own list: Kit's CommandList moves the rows out of the element
            cmdk searches, which leaves the arrow keys and Enter without a row. */}
        <CommandPrimitive.List data-slot="command-list" className="max-h-75 overflow-x-hidden overflow-y-auto">
          <CommandEmpty>{t('common.files.noMatch')}</CommandEmpty>
          <CommandGroup>
            {items.map((item) => (
              <CommandItem key={item.value} value={item.value} keywords={[item.label]} onSelect={() => onChoose(item.value === ALL ? '' : item.value)}>
                {item.value === selected && <Check aria-hidden />}
                <span className="truncate"><bdi>{item.label}</bdi></span>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandPrimitive.List>
      </Command>
    </div>
  );
}
