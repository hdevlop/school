import { Code, FolderOpen, LayoutGrid, List } from 'lucide-react';
import { useResolvedToolbarLabels, useTableStore, type NTableProps } from 'najm-kit';

type ViewMode = NonNullable<NTableProps['mode']>;

/** The views a Najm table offers, the one shown, and how to change it: for a menu School draws itself. */
export function useTableViews() {
  const labels = useResolvedToolbarLabels(useTableStore.use.toolbarLabels());
  const showView = useTableStore.use.showViewToggle();
  const available: readonly ViewMode[] | undefined = useTableStore.use.availableModes();
  const view: ViewMode = useTableStore.use.viewMode();
  const setView: (mode: string) => void = useTableStore.use.setViewMode();
  const cards = useTableStore.use.CardComponent();
  const json = useTableStore.use.jsonValue();
  const renderJson = useTableStore.use.renderJson();
  const views = showView ? [
    { value: 'table' as const, label: labels.modeTable ?? 'Table', icon: List, enabled: true },
    { value: 'cards' as const, label: labels.modeCards ?? 'Cards', icon: LayoutGrid, enabled: !!cards },
    { value: 'json' as const, label: labels.modeJson ?? 'JSON', icon: Code, enabled: json !== undefined || !!renderJson },
    { value: 'files' as const, label: labels.modeFiles ?? 'Files', icon: FolderOpen, enabled: true },
  ].filter(mode => mode.enabled && (!available || available.includes(mode.value))) : [];
  return { labels, views, view, setView };
}
