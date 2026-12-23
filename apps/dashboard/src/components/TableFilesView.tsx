'use client';

import { useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { ChevronRight, CornerLeftUp, FolderOpen, MoreVertical } from 'lucide-react';
import { cn, NButton, NSkeleton, useContextMenu, useTableStore, type ContextMenuItem } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { distinctNames } from '@/shared/fileNames';
import { openFolder, type FolderLevel } from '@/shared/folderTree';
import { FolderFileIcon } from './FileIcons';

/** A file: an icon and its name, nothing more. */
export type FileTile = {
  icon: ReactNode;
  title: string;
  /** What tells it from another file of the same name in its folder, as its day. */
  distinction?: string;
  /** The folder it is in, which tells it from the others a search finds. */
  location?: string;
  /** Read by resting the mouse on it. */
  details?: string;
};

type TableRow<T> = { id: string; original: T };

/**
 * One folder or file. A mouse selects it with a click and opens it with a
 * double-click, as a computer's folders do; a finger, or Enter, opens it at once.
 */
function Tile({ label, details, icon, selected, onSelect, onOpen, onMenu, menuLabel }: {
  label: string;
  details?: string;
  icon: ReactNode;
  selected: boolean;
  onSelect: () => void;
  onOpen: () => void;
  onMenu?: (at: { clientX: number; clientY: number; preventDefault?: () => void }) => void;
  menuLabel: string;
}) {
  const pointer = useRef('mouse');
  return (
    <li
      data-row
      onContextMenu={onMenu ? (event) => {
        event.stopPropagation();
        onSelect();
        onMenu(event);
      } : undefined}
      className={cn(
        'group relative min-w-0 rounded-lg border border-transparent transition-colors hover:bg-card',
        selected && 'border-primary/50 bg-primary/10 hover:bg-primary/10',
      )}
    >
      <button
        type="button"
        title={details ?? label}
        onPointerDown={(event) => { pointer.current = event.pointerType; }}
        // `detail` is 0 for a click made with the keyboard or a screen reader.
        onClick={(event) => { if (event.detail === 0 || pointer.current !== 'mouse') onOpen(); else onSelect(); }}
        onDoubleClick={() => { if (pointer.current === 'mouse') onOpen(); }}
        className="flex size-full cursor-pointer select-none flex-col items-center gap-1.5 rounded-lg px-1.5 pb-2 pt-3 text-center outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {icon}
        <span className={cn('max-w-full break-words text-[0.8125rem] leading-snug', !selected && 'line-clamp-3')}><bdi>{label}</bdi></span>
      </button>
      {onMenu && (
        <button
          type="button"
          aria-label={`${menuLabel} · ${label}`}
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            onSelect();
            onMenu({ clientX: box.left, clientY: box.bottom });
          }}
          className="absolute end-1 top-1 grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
        >
          <MoreVertical className="size-4" aria-hidden />
        </button>
      )}
    </li>
  );
}

/**
 * A list as folders and files: NTable's "files" mode. It shows the rows the
 * table's filters keep, in the table's order, and opens the table's own row
 * menu on a file. A search lists the files it finds directly, wherever they are
 * filed in the open folder.
 *
 * NTable leaves its loading, error and empty states to a custom mode, so the
 * list passes the same ones here.
 */
export function TableFilesView<T>({ rootLabel, levels, path, onPathChange, include, file, onOpenFile, folderMenu, searching = false, renderError, renderEmpty, renderFilteredEmpty, renderNoFiles }: {
  rootLabel: string;
  levels: readonly FolderLevel<T>[];
  path: readonly string[];
  onPathChange: (path: readonly string[]) => void;
  /** Which rows are files; every row when left out. */
  include?: (row: T) => boolean;
  file: (row: T) => FileTile;
  onOpenFile: (row: T) => void;
  /** The actions on a folder, and on the empty space of the open one. */
  folderMenu?: (path: readonly string[]) => ContextMenuItem[];
  /** A search made outside the table, as a phone's top bar does. */
  searching?: boolean;
  renderError: (error: unknown) => ReactNode;
  renderEmpty: () => ReactNode;
  renderFilteredEmpty: () => ReactNode;
  /** Shown when the list has rows and none is a file. */
  renderNoFiles?: () => ReactNode;
}) {
  const { t } = useTranslation();
  const table = useTableStore.use.table();
  const isLoading = useTableStore.use.isLoading();
  const error = useTableStore.use.error();
  const hasNoData = useTableStore.use.hasNoData();
  const noFilterMatches = useTableStore.use.noFilterMatches();
  const onRowContextMenu = useTableStore.use.onRowContextMenu();
  const menu = useContextMenu();
  const [selected, setSelected] = useState('');

  if (error) return <>{renderError(error)}</>;
  if (isLoading && hasNoData) {
    return (
      <div role="status" aria-label={t('common.loading')} className="grid grid-cols-3 sm:grid-cols-[repeat(auto-fill,7.5rem)] gap-1 pt-12">
        {Array.from({ length: 12 }, (_, index) => <NSkeleton key={index} className="h-24 rounded-lg" />)}
      </div>
    );
  }
  if (noFilterMatches) return <>{renderFilteredEmpty()}</>;
  if (hasNoData || !table) return <>{renderEmpty()}</>;

  const rows = (table.getPrePaginationRowModel().rows as TableRow<T>[]).filter((row) => !include || include(row.original));
  if (!rows.length) return <>{(renderNoFiles ?? renderEmpty)()}</>;
  const { trail, folders, files, inside } = openFolder(
    rows,
    levels.map((level) => ({ ...level, of: (row: TableRow<T>) => level.of(row.original) })),
    path,
    t('common.notAssigned'),
  );
  const shownFolders = searching ? [] : folders;
  const shownFiles = searching ? inside : files;
  const tiles = shownFiles.map(({ original }) => file(original));
  const names = distinctNames(tiles.map(({ title, distinction, location }) => ({ title: searching && location ? `${title} - ${location}` : title, distinction })));
  const here = trail.map(({ key }) => key);
  const menuLabel = t('common.table.rowActions');
  const go = (next: readonly string[]) => { setSelected(''); onPathChange(next); };
  const count = (value: number) => t(value === 1 ? 'common.files.countOne' : 'common.files.count', { count: value });
  const openFolderMenu = (event: { clientX: number; clientY: number; preventDefault?: () => void }, target: readonly string[], isTile: boolean) => {
    const actions = folderMenu?.(target) ?? [];
    menu.open(event, [
      ...(isTile ? [{ label: t('common.files.open'), icon: FolderOpen, onSelect: () => go(target) }] : []),
      ...actions,
    ]);
  };

  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-2"
      onContextMenu={(event: MouseEvent) => openFolderMenu(event, here, false)}
    >
      <div className="flex min-h-10 shrink-0 items-center gap-1 border-b pb-1.5">
        <NButton type="button" size="icon" variant="ghost" className="size-8 shrink-0 p-0" disabled={!here.length}
          aria-label={t('common.files.up')} title={t('common.files.up')} onClick={() => go(here.slice(0, -1))}>
          <CornerLeftUp className="size-4 rtl:-scale-x-100" aria-hidden />
        </NButton>
        <nav aria-label={t('common.files.path')} className="min-w-0 flex-1 overflow-x-auto">
          <ol className="flex w-max items-center gap-0.5 text-sm">
            {[{ key: '', label: rootLabel }, ...trail].map(({ key, label }, depth, all) => (
              <li key={`${depth}:${key}`} className="flex items-center gap-0.5">
                {depth > 0 && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden />}
                {depth === all.length - 1
                  ? <span aria-current="location" className="px-1.5 py-1 font-semibold"><bdi>{label}</bdi></span>
                  : (
                    <button type="button" onClick={() => go(here.slice(0, depth))}
                      className="cursor-pointer rounded-md px-1.5 py-1 text-muted-foreground hover:bg-muted hover:text-foreground">
                      <bdi>{label}</bdi>
                    </button>
                  )}
              </li>
            ))}
          </ol>
        </nav>
        <span className="shrink-0 px-1.5 text-xs text-muted-foreground">{count(inside.length)}</span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <ul className="grid grid-cols-3 sm:grid-cols-[repeat(auto-fill,7.5rem)] gap-1 pb-4">
          {shownFolders.map((folder) => {
            const target = [...here, folder.key];
            return (
              <Tile key={folder.key} label={folder.label} menuLabel={menuLabel} selected={selected === `folder:${folder.key}`}
                onSelect={() => setSelected(`folder:${folder.key}`)} onOpen={() => go(target)}
                icon={<FolderFileIcon />} onMenu={(event) => openFolderMenu(event, target, true)} />
            );
          })}
          {shownFiles.map(({ id, original }, index) => {
            const { icon, details } = tiles[index];
            return (
              <Tile key={id} label={names[index]} details={details} icon={icon} menuLabel={menuLabel} selected={selected === `file:${id}`}
                onSelect={() => setSelected(`file:${id}`)} onOpen={() => onOpenFile(original)}
                onMenu={onRowContextMenu ? (event) => onRowContextMenu(event as MouseEvent, original) : undefined} />
            );
          })}
        </ul>
      </div>
      {menu.menu}
    </div>
  );
}
