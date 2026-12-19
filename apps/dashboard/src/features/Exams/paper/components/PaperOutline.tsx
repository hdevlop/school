'use client';

import { ListChecks } from 'lucide-react';
import { cn } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { OutlineEntry } from '../config/paperOutline';

/**
 * The top of the Plan: a button for each page, then the paper's parts and the
 * headings of its writing, each with its page. A tap goes there; on a phone
 * the sheet closes to show it. Buttons are a finger high.
 */
export function PaperOutline({ entries, pages, onPage, onEntry, onRecognise }: {
  entries: readonly OutlineEntry[];
  pages: number;
  onPage: (page: number) => void;
  onEntry: (entry: OutlineEntry) => void;
  /** The exercises written on the paper, found and proposed; absent where the paper is only read. */
  onRecognise?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('examPaper.outline.label')} className="mb-3 space-y-2 border-b pb-3">
      <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
        <span className="me-1 shrink-0 text-xs font-medium text-muted-foreground">{t('examPaper.outline.pages')}</span>
        {Array.from({ length: Math.max(1, pages) }, (_, index) => (
          <button key={index} type="button" onClick={() => onPage(index + 1)} aria-label={t('examPaper.outline.goTo', { page: index + 1 })}
            className="h-9 min-w-9 shrink-0 rounded-md border px-2 text-sm tabular-nums hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary">
            {index + 1}
          </button>
        ))}
      </div>
      {entries.length > 0 ? (
        <ol className="space-y-0.5">
          {entries.map((entry) => (
            <li key={entry.kind === 'heading' ? `${entry.key}:${entry.offset}` : entry.key}>
              <button type="button" onClick={() => onEntry(entry)}
                className="flex min-h-9 w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary">
                <span dir="auto" className={cn('min-w-0 flex-1 truncate', entry.kind === 'part' ? 'font-semibold' : 'ps-3')}>{entry.title}</span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{t('examPaper.outline.page', { page: entry.page })}</span>
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-xs text-muted-foreground">{t('examPaper.outline.none')}</p>
      )}
      {onRecognise && (
        <button type="button" onClick={onRecognise}
          className="flex min-h-9 w-full items-center gap-2 rounded-md border px-2 py-1.5 text-start text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary">
          <ListChecks className="size-4 shrink-0 text-primary" aria-hidden />{t('examPaper.exercises.action')}
        </button>
      )}
    </nav>
  );
}
