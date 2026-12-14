'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle, ArrowLeft, Check, Clock, Eye, LayoutTemplate, ListOrdered, PenLine, Scale, Send, Sparkles,
} from 'lucide-react';
import { cn, NBadge, NButton, SimpleTooltip } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { ExamPaperStatus } from '@sms/contracts';
import { FEATURE_ICONS } from '@/shared/featureIcons';
import type { SaveStatus } from '../hooks/useExamPaperEditor';
import { EXAM_PAPER_STATUS_COLORS } from '../../examBadgeColors';
import { PAPER_OWNERS, type PaperOwner } from '../config/paperOwner';

export type BuilderView = 'edit' | 'preview';

type Props = {
  /** What the paper is written for: the list the breadcrumb returns to. */
  owner?: PaperOwner;
  status: ExamPaperStatus;
  save: { status: SaveStatus; at: Date | null; retry: () => void };
  view: BuilderView;
  onView: (view: BuilderView) => void;
  canEdit: boolean;
  canPublish: boolean;
  /** Opens the templates a paper starts from. */
  onTemplates: () => void;
  /** Opens the AI import; absent when the server reads no papers. */
  onImport?: () => void;
  onPublish: () => void;
};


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
  // Points not printed still add up to the total marks the paper prints, once the questions have some.
  const counted = showPoints || points > 0;
  const wrongTotal = counted && count > 0 && points !== total;
  const full = counted ? t('examPaper.meta.summary', { count, points, total }) : t('examPaper.meta.count', { count });
  return (
    // A phone shares the row with the tabs: the duration is in Details, the count and points shrink to numbers.
    <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
      {duration && <span className="flex items-center gap-1 max-sm:hidden"><Clock className="size-3" aria-hidden />{duration}</span>}
      <span title={full} className={cn('flex items-center gap-1 tabular-nums', wrongTotal && 'font-semibold text-amber-700 dark:text-amber-300')}>
        {wrongTotal && <AlertTriangle className="size-3" aria-hidden />}
        <span className="max-sm:hidden">{full}</span>
        <span className="flex items-center gap-1 sm:hidden" aria-label={full}>
          {!wrongTotal && <ListOrdered className="size-3" aria-hidden />}{counted ? `${points}/${total}` : count}
        </span>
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
  const owner = PAPER_OWNERS[props.owner ?? 'exams'];
  const PageIcon = FEATURE_ICONS[owner.icon];
  // « Copie non publiée », never « Brouillon » alone: beside the exam's « Planifié » it reads as the paper's state, not the exam's.
  const statusLabel = t(`examPaper.status.paper.${props.status === 'none' ? 'draft' : props.status}`);
  const iconLabel = 'hidden min-[1300px]:inline';

  return (
    <header className="flex shrink-0 items-center gap-x-2 rounded-xl border bg-card px-2 py-1.5 sm:gap-x-3 lg:px-3 min-[861px]:flex-wrap min-[861px]:gap-y-1.5">
      {/* On a phone, back to the list the paper was opened from, as every list page's own back arrow. */}
      <NButton variant="ghost" size="icon" asChild autoLoading={false} className="shrink-0 md:hidden">
        <Link href={owner.list} aria-label={t(owner.navigation)} title={t(owner.navigation)}>
          <ArrowLeft className="size-5 rtl:rotate-180" aria-hidden />
        </Link>
      </NButton>
      <div className="hidden size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 sm:flex">
        <PageIcon className="size-4 text-primary" aria-hidden />
      </div>

      <div className="flex min-w-0 flex-1 items-center gap-x-2 gap-y-1 sm:flex-wrap">
        <nav aria-label={t('examPaper.breadcrumb')} className="flex min-w-0 items-center gap-1 truncate text-sm font-semibold sm:shrink-0">
          <Link href={owner.list} className="hover:text-primary hover:underline">{t(owner.navigation)}</Link>
        </nav>
        {/* Hidden on a phone, where the row has no room. The paper's state, not the exam's: named as such, so « Brouillon » never seems to contradict an exam « Terminé ». */}
        <SimpleTooltip content={t('examPaper.status.hint')}>
          <span className="hidden sm:inline-flex">
            <NBadge color={EXAM_PAPER_STATUS_COLORS[props.status]} look="soft"
              label={props.status === 'published' ? `${statusLabel} ✓` : statusLabel} />
          </span>
        </SimpleTooltip>
        {/* On a phone the row keeps only a failed save, which needs the user; the preview bar has Save. */}
        <span className={cn('flex shrink-0 items-center text-xs', props.save.status !== 'failed' && 'max-sm:hidden')}><SaveState {...props.save} /></span>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <div className="flex overflow-hidden rounded-lg border min-[1180px]:hidden" role="group" aria-label={t('examPaper.view.label')}>
          {(['edit', 'preview'] as const).map((view) => (
            <button key={view} type="button" aria-pressed={props.view === view} onClick={() => props.onView(view)}
              className={cn('flex items-center gap-1 px-2 py-1.5 text-xs font-medium sm:px-2.5', props.view === view ? 'bg-primary text-primary-foreground' : 'hover:bg-muted')}>
              {view === 'edit' ? <PenLine className="size-3.5" aria-hidden /> : <Eye className="size-3.5" aria-hidden />}
              {t(`examPaper.view.${view}`)}
            </button>
          ))}
        </div>

        {props.canEdit && props.onImport && (
          <SimpleTooltip content={t('examPaper.paste.open')}>
            <NButton type="button" variant="outline" size="sm" autoLoading={false} onClick={props.onImport} aria-label={t('examPaper.paste.open')}>
              <Sparkles className="size-4 text-primary" aria-hidden /><span className={iconLabel}>{t('examPaper.paste.import')}</span>
            </NButton>
          </SimpleTooltip>
        )}

        {/* A phone has room for one of the two: the AI import takes the templates' place. */}
        {props.canEdit && (
          <SimpleTooltip content={t('examPaper.templates.open')}>
            <NButton type="button" variant="outline" size="sm" autoLoading={false} onClick={props.onTemplates} aria-label={t('examPaper.templates.open')}
              className={props.onImport ? 'max-sm:hidden' : undefined}>
              <LayoutTemplate className="size-4" aria-hidden /><span className={iconLabel}>{t('examPaper.templates.open')}</span>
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
