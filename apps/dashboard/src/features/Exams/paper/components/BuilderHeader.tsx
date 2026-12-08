'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle, Check, ClipboardPaste, Clock, Eye, FileCheck2, Keyboard, LayoutTemplate, Menu, MoreHorizontal, PenLine, Printer, Save, Scale, Send, SpellCheck2, Undo2,
} from 'lucide-react';
import {
  cn, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
  NBadge, NButton, SimpleTooltip, useNSidebar,
} from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { ExamPaperStatus } from '@sms/contracts';
import { FEATURE_ICONS } from '@/shared/featureIcons';
import type { SaveStatus } from '../hooks/useExamPaperEditor';

export type BuilderView = 'edit' | 'preview';

type Props = {
  status: ExamPaperStatus;
  save: { status: SaveStatus; at: Date | null; retry: () => void };
  view: BuilderView;
  onView: (view: BuilderView) => void;
  canEdit: boolean;
  canPublish: boolean;
  canUndo: boolean;
  /** The server checks spelling and grammar (LanguageTool is set up). */
  canSpellcheck: boolean;
  /** Opens the templates a paper starts from. */
  onTemplates: () => void;
  onPaste: () => void;
  onSpellcheck: () => void;
  onUndo: () => void;
  onPrint: () => void;
  onPrintKey: () => void;
  onShortcuts: () => void;
  onSave: () => void;
  onPublish: () => void;
};

const STATUS_COLOR = { none: 'neutral', draft: 'neutral', published: 'success', modified: 'neutral' } as const;

/** "Saving…", "Saved just now", "Saved at 21:32", re-read every 20 seconds. */
function SaveState({ status, at, retry }: Props['save']) {
  const { t, language } = useTranslation();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (status !== 'saved') return;
    const timer = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(timer);
  }, [status]);
  if (status === 'saving') return <span className="text-muted-foreground">{t('examPaper.save.saving')}</span>;
  if (status === 'failed') {
    return (
      <button type="button" onClick={retry} className="flex items-center gap-1 font-medium text-destructive hover:underline">
        <AlertTriangle className="size-3" aria-hidden />{t('examPaper.save.failed')}
      </button>
    );
  }
  if (status !== 'saved' || !at) return null;
  const recent = now - at.getTime() < 60_000;
  const time = new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit' }).format(at);
  return (
    <span className="flex items-center gap-1 text-green-700 dark:text-green-400">
      <Check className="size-3" aria-hidden />{recent ? t('examPaper.save.savedNow') : t('examPaper.save.savedAt', { time })}
    </span>
  );
}

/**
 * The paper at a glance, at the end of the editor's tab bar: its duration and
 * its questions, with their points against the total when it prints them.
 */
export function PaperSummary({ duration, count, points, total, showPoints, onFit }: {
  duration: string;
  count: number;
  points: number;
  total: number;
  /** A class test without points shows its question count alone. */
  showPoints: boolean;
  /** Brings the questions' points to the total, by their weight: offered while they miss it. */
  onFit?: () => void;
}) {
  const { t } = useTranslation();
  const wrongTotal = showPoints && count > 0 && points !== total;
  return (
    <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
      {duration && <span className="flex items-center gap-1"><Clock className="size-3" aria-hidden />{duration}</span>}
      <span className={cn('flex items-center gap-1 tabular-nums', wrongTotal && 'font-semibold text-amber-700 dark:text-amber-300')}>
        {wrongTotal && <AlertTriangle className="size-3" aria-hidden />}
        {showPoints ? t('examPaper.meta.summary', { count, points, total }) : t('examPaper.meta.count', { count })}
      </span>
      {wrongTotal && onFit && points > 0 && (
        <SimpleTooltip content={t('examPaper.meta.fitHint', { points, total })}>
          <button type="button" onClick={onFit}
            className="flex h-6 items-center gap-1 rounded-md border border-input bg-background px-1.5 font-medium text-foreground hover:border-primary hover:text-primary">
            <Scale className="size-3" aria-hidden />{t('examPaper.meta.fit', { total })}
          </button>
        </SimpleTooltip>
      )}
    </div>
  );
}

/** The builder's header: the exam's name, the paper's status and save state, and its actions. */
export function BuilderHeader(props: Props) {
  const { t } = useTranslation();
  const sidebar = useNSidebar();
  const PageIcon = FEATURE_ICONS.exams;
  const statusLabel = props.status === 'none' ? t('examPaper.status.draft') : t(`examPaper.status.${props.status}`);
  const shortcut = (keys: string) => <span className="ms-auto ps-4 text-xs tracking-wide text-muted-foreground">{keys}</span>;
  const iconLabel = 'hidden min-[1300px]:inline';

  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border bg-card px-2 py-1.5 lg:px-3">
      {sidebar?.openMobile && (
        <NButton type="button" variant="ghost" size="icon" autoLoading={false} className="shrink-0 md:hidden" onClick={sidebar.openMobile}
          aria-label={t('examPaper.openMenu')}>
          <Menu className="size-5" aria-hidden />
        </NButton>
      )}
      <div className="hidden size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 sm:flex">
        <PageIcon className="size-4 text-primary" aria-hidden />
      </div>

      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
        <nav aria-label={t('examPaper.breadcrumb')} className="flex shrink-0 items-center gap-1 text-sm font-semibold">
          <Link href="/exams" className="hover:text-primary hover:underline">{t('navigation.exams')}</Link>
        </nav>
        {/* The paper's state, not the exam's: named as such, so « Brouillon » never seems to contradict an exam « Terminé ». */}
        <SimpleTooltip content={t('examPaper.status.hint')}>
          <span className="inline-flex">
            <NBadge color={STATUS_COLOR[props.status]} look="soft"
              label={t('examPaper.status.badge', { status: props.status === 'published' ? `${statusLabel} ✓` : statusLabel })} />
          </span>
        </SimpleTooltip>
        <span className="flex items-center text-xs"><SaveState {...props.save} /></span>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 max-[860px]:w-full max-[860px]:justify-end">
        <div className="flex overflow-hidden rounded-lg border min-[1180px]:hidden" role="group" aria-label={t('examPaper.view.label')}>
          {(['edit', 'preview'] as const).map((view) => (
            <button key={view} type="button" aria-pressed={props.view === view} onClick={() => props.onView(view)}
              className={cn('flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium', props.view === view ? 'bg-primary text-primary-foreground' : 'hover:bg-muted')}>
              {view === 'edit' ? <PenLine className="size-3.5" aria-hidden /> : <Eye className="size-3.5" aria-hidden />}
              {t(`examPaper.view.${view}`)}
            </button>
          ))}
        </div>

        {props.canEdit && (
          <SimpleTooltip content={t('examPaper.templates.open')}>
            <NButton type="button" variant="outline" size="sm" autoLoading={false} onClick={props.onTemplates} aria-label={t('examPaper.templates.open')}>
              <LayoutTemplate className="size-4" aria-hidden /><span className={iconLabel}>{t('examPaper.templates.open')}</span>
            </NButton>
          </SimpleTooltip>
        )}

        {props.canEdit && props.canSpellcheck && (
          <SimpleTooltip content={t('examPaper.spelling.open')}>
            <NButton type="button" variant="outline" size="sm" autoLoading={false} onClick={props.onSpellcheck} aria-label={t('examPaper.spelling.open')}>
              <SpellCheck2 className="size-4" aria-hidden /><span className={iconLabel}>{t('examPaper.spelling.open')}</span>
            </NButton>
          </SimpleTooltip>
        )}

        <DropdownMenu modal={false}>
          <SimpleTooltip content={t('examPaper.menu.more')}>
            <DropdownMenuTrigger asChild>
              <NButton type="button" variant="outline" size="sm" autoLoading={false} aria-label={t('examPaper.menu.more')}>
                <MoreHorizontal className="size-4" aria-hidden /><span className={iconLabel}>{t('examPaper.menu.more')}</span>
              </NButton>
            </DropdownMenuTrigger>
          </SimpleTooltip>
          <DropdownMenuContent align="end" className="max-h-[80dvh] w-72 overflow-y-auto">
            {props.canEdit && (
              <>
                <DropdownMenuItem onSelect={props.onTemplates}><LayoutTemplate className="size-4" aria-hidden />{t('examPaper.templates.open')}</DropdownMenuItem>
                <DropdownMenuItem onSelect={props.onPaste}><ClipboardPaste className="size-4" aria-hidden />{t('examPaper.paste.open')}</DropdownMenuItem>
                {props.canSpellcheck && (
                  <DropdownMenuItem onSelect={props.onSpellcheck}><SpellCheck2 className="size-4" aria-hidden />{t('examPaper.spelling.open')}{shortcut('F7')}</DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled={!props.canUndo} onSelect={props.onUndo}><Undo2 className="size-4" aria-hidden />{t('examPaper.menu.undo')}{shortcut('Ctrl Z')}</DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuItem onSelect={props.onPrint}><Printer className="size-4" aria-hidden />{t('examPaper.menu.print')}{shortcut('Ctrl P')}</DropdownMenuItem>
            <DropdownMenuItem onSelect={props.onPrintKey}><FileCheck2 className="size-4" aria-hidden />{t('examPaper.menu.printKey')}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={props.onShortcuts}><Keyboard className="size-4" aria-hidden />{t('examPaper.menu.shortcuts')}{shortcut('?')}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {props.canEdit && (
          <SimpleTooltip content={t('examPaper.actions.save')}>
            <NButton type="button" variant="outline" size="sm" autoLoading={false} onClick={props.onSave} aria-label={t('examPaper.actions.save')}>
              <Save className="size-4" aria-hidden /><span className={iconLabel}>{t('examPaper.actions.save')}</span>
            </NButton>
          </SimpleTooltip>
        )}
        {props.canPublish && (
          <SimpleTooltip content={t('examPaper.actions.publish')}>
            <NButton type="button" size="sm" autoLoading={false} onClick={props.onPublish} aria-label={t('examPaper.actions.publish')}>
              <Send className="size-4" aria-hidden /><span className={iconLabel}>{t('examPaper.actions.publish')}</span>
            </NButton>
          </SimpleTooltip>
        )}
      </div>
    </header>
  );
}
