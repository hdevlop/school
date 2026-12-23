'use client';

import { Fragment, useRef } from 'react';
import { FilterX } from 'lucide-react';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuPortal, DropdownMenuRadioGroup,
  DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger,
  DropdownMenuTrigger, type ContextMenuItem,
} from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { FilesFilter } from '@/hooks/useFilesFilters';
import { useTableViews } from '@/hooks/useTableViews';
import { FilterSearchList } from './FilterSearchList';

export type MenuPoint = { x: number; y: number };

const ALL = '__all__';

/**
 * The Files view's one menu, where the mouse was right-clicked: the open
 * folder's actions, then the list's filters and views, which the other views
 * keep in a bar above the list. Exporting is a file's own, in its menu.
 */
export function FilesMenu({ at, onClose, actions, filters, showViews }: {
  /** Where it opens; closed when null. */
  at: MenuPoint | null;
  onClose: () => void;
  actions: ContextMenuItem[];
  filters: FilesFilter[];
  /** Off on a phone, whose page has its own button for them. */
  showViews: boolean;
}) {
  const { t } = useTranslation();
  const { labels, views, view, setView } = useTableViews();
  const opener = useRef<Element | null>(null);
  if (!at) return null;

  const shownViews = showViews && views.length > 1 ? views : [];
  const groups = [
    actions.length > 0 && actions.map(({ label, icon: Icon, disabled, onSelect }) => (
      <DropdownMenuItem key={label} disabled={disabled} onSelect={() => onSelect?.()}>
        {Icon && <Icon aria-hidden />}{label}
      </DropdownMenuItem>
    )),
    filters.length > 0 && <>
      <DropdownMenuLabel className="text-xs text-muted-foreground">{t('common.filters')}</DropdownMenuLabel>
      {filters.map(({ name, label, value, chosen, options, disabled, searchable, choose }) => (
        <DropdownMenuSub key={name}>
          <DropdownMenuSubTrigger disabled={disabled} className="data-[disabled]:pointer-events-none data-[disabled]:opacity-50">
            <span className="flex-1">{label}</span>
            {chosen && <span className="max-w-28 truncate text-xs font-medium text-primary"><bdi>{chosen}</bdi></span>}
          </DropdownMenuSubTrigger>
          <DropdownMenuPortal>
            <DropdownMenuSubContent className="max-w-72">
              {searchable ? (
                <FilterSearchList options={options} value={value} onChoose={(next) => { choose(next); onClose(); }} />
              ) : (
                <DropdownMenuRadioGroup value={value || ALL} onValueChange={(next) => choose(next === ALL ? '' : next)}>
                  <DropdownMenuRadioItem value={ALL}>{t('common.all')}</DropdownMenuRadioItem>
                  {options.map((option) => <DropdownMenuRadioItem key={option.value} value={option.value}><bdi>{option.label}</bdi></DropdownMenuRadioItem>)}
                </DropdownMenuRadioGroup>
              )}
            </DropdownMenuSubContent>
          </DropdownMenuPortal>
        </DropdownMenuSub>
      ))}
      {filters.some(({ value }) => value) && (
        <DropdownMenuItem onSelect={() => filters.forEach(({ value, choose }) => { if (value) choose(''); })}>
          <FilterX aria-hidden />{t('common.files.clearFilters')}
        </DropdownMenuItem>
      )}
    </>,
    shownViews.length > 0 && <>
      <DropdownMenuLabel className="text-xs text-muted-foreground">{labels.view ?? t('common.table.view')}</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={view} onValueChange={setView}>
        {shownViews.map(({ value, label, icon: Icon }) => (
          <DropdownMenuRadioItem key={value} value={value}><Icon aria-hidden />{label}</DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </>,
  ].filter(Boolean);
  if (!groups.length) return null;

  return (
    // Keyed by its place, so a right-click elsewhere moves it. Not modal: that right-click must reach the page.
    <DropdownMenu key={`${at.x}:${at.y}`} open modal={false} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DropdownMenuTrigger asChild>
        <span aria-hidden tabIndex={-1} className="pointer-events-none fixed size-0" style={{ left: at.x, top: at.y }}
          ref={(node) => { if (node) opener.current = document.activeElement; }} />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="start" sideOffset={2} collisionPadding={8} className="w-60"
        aria-label={t('common.files.menu')} data-files-menu
        onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (opener.current instanceof HTMLElement && opener.current.isConnected) opener.current.focus({ preventScroll: true });
        }}>
        {groups.map((group, index) => <Fragment key={index}>{index > 0 && <DropdownMenuSeparator />}{group}</Fragment>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
