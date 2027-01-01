'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, Check, Clock, ListOrdered, LoaderCircle, Scale } from 'lucide-react';
import { cn, NBadge, SimpleTooltip } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { ExamPaperStatus } from '@sms/contracts';
import type { SaveStatus } from '../hooks/useExamPaperEditor';
import { EXAM_PAPER_STATUS_COLORS } from '../../examBadgeColors';
import { PAPER_OWNERS, type PaperOwner } from '../config/paperOwner';
import { HINT_DELAY, TOOL } from './paperTools';

/** What the strip over the paper says of it, and the file's actions its reader or writer has. */
export type PaperFile = {
  /** What the paper is written for: the list its back arrow returns to. */
  owner?: PaperOwner;
  /** The exam the paper is for (paperExamLabel): its subject, title, class and sections. */
  examLabel: string;
  /** Opens the exam's details; absent for a reader, to whom the name is only said. */
  onDetails?: () => void;
  status: ExamPaperStatus;
  /** `retry`: saves again, or on a conflict shows the two copies. */
  save: { status: SaveStatus; at: Date | null; retry: () => void };
  /** Opens the templates a paper starts from; a writer's. */
  onTemplates?: () => void;
  /** Opens the paper's earlier versions; a writer's. */
  onVersions?: () => void;
  /** A new exam or assessment, or a template to start this paper from; a writer's. */
  onNew?: () => void;
  /** A Word file chosen, then opened as Word opens it; a writer's. */
  onOpenWord?: () => void;
  /** One dropped on the paper. */
  onDropFile?: (file: File) => void;
  /** The paper under another name; `asTemplate`: kept as a template, this account making no exam of its own. */
  onSaveAs?: () => void;
  asTemplate?: boolean;
  onOptions?: () => void;
  /** What was done with the Word file just opened, over the paper. */
  notice?: ReactNode;
  /** Absent for whoever may not publish. */
  onPublish?: () => void;
};

/** Back to the list the paper was opened from: the exams', or the assessments'. */
export function BackLink({ owner = 'exams' }: Pick<PaperFile, 'owner'>) {
  const { t } = useTranslation();
  const { list, navigation } = PAPER_OWNERS[owner];
  return (
    <SimpleTooltip delayDuration={HINT_DELAY} content={t(navigation)}>
      <Link href={list} aria-label={t(navigation)} className={TOOL}><ArrowLeft className="size-4 rtl:rotate-180" aria-hidden /></Link>
    </SimpleTooltip>
  );
}

/** The exam the paper is for, so a teacher with several open knows which this is: cut short where there is no room, whole on hover or keyboard focus. */
export function PaperTitle({ examLabel, onDetails, className }: Pick<PaperFile, 'examLabel' | 'onDetails'> & { className?: string }) {
  const { t } = useTranslation();
  const look = cn('min-w-0 truncate rounded text-start text-sm font-semibold focus-visible:outline-2 focus-visible:outline-primary', className);
  if (!examLabel) return null;
  return (
    <SimpleTooltip delayDuration={HINT_DELAY} content={<span dir="auto">{examLabel}{onDetails && <span className="block font-normal opacity-80">{t('examPaper.meta.openDetails')}</span>}</span>}>
      {onDetails
        ? <button type="button" onClick={onDetails} dir="auto" className={cn(look, 'hover:text-primary hover:underline')}>{examLabel}</button>
        : <span tabIndex={0} dir="auto" className={look}>{examLabel}</span>}
    </SimpleTooltip>
  );
}

/** The paper's state, not the exam's: named as such, « Copie non publiée », so it never seems to contradict an exam « Terminé ». */
export function PaperStatusBadge({ status }: Pick<PaperFile, 'status'>) {
  const { t } = useTranslation();
  const label = t(`examPaper.status.paper.${status === 'none' ? 'draft' : status}`);
  return (
    <SimpleTooltip delayDuration={HINT_DELAY} content={t('examPaper.status.hint')}>
      <span className="inline-flex shrink-0 whitespace-nowrap">
        <NBadge color={EXAM_PAPER_STATUS_COLORS[status]} look="soft" label={status === 'published' ? `${label} ✓` : label} />
      </span>
    </SimpleTooltip>
  );
}

/**
 * "Saving…", "Saved just now", "Saved at 21:32", re-read every 20 seconds. `short`: a sign alone, its words on hover; a failed save always says so.
 * A writer's keeps the room of its longest words from the start (`keepRoom`), so what stands beside it never moves.
 */
export function SaveState({ keepRoom, ...save }: PaperFile['save'] & { short?: boolean; keepRoom?: boolean }) {
  const { t, language } = useTranslation();
  if (!keepRoom) return <SaveWords {...save} />;
  const time = new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit' }).format(save.at ?? new Date());
  const longest = save.short ? [] : [t('examPaper.save.saving'), t('examPaper.save.savedNow'), t('examPaper.save.savedAt', { time }), t('examPaper.save.failed'), t('examPaper.save.conflict')];
  return (
    <span className="inline-grid min-w-3 shrink-0 items-center justify-items-start">
      {/* Never read nor found: the words are drawn from an attribute, only to measure. */}
      {longest.map((words) => (
        <span key={words} aria-hidden data-words={words} className="invisible h-0 whitespace-nowrap ps-4 text-xs font-medium before:content-[attr(data-words)] [grid-area:1/1]" />
      ))}
      <span className="flex [grid-area:1/1]"><SaveWords {...save} /></span>
    </span>
  );
}

function SaveWords({ status, at, retry, short }: PaperFile['save'] & { short?: boolean }) {
  const { t, language } = useTranslation();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (status !== 'saved') return;
    const timer = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(timer);
  }, [status]);
  if (status === 'failed' || status === 'conflict') {
    const words = t(`examPaper.save.${status}`);
    return (
      // Where there is little room, that it is not saved; what a press does, on hover and to a reader.
      <button type="button" onClick={retry} aria-label={words} title={short ? words : undefined} className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded text-xs font-medium text-destructive hover:underline focus-visible:outline-2 focus-visible:outline-primary">
        <AlertTriangle className="size-3" aria-hidden />{short ? words.split(' · ')[0] : words}
      </button>
    );
  }
  const saving = status === 'saving';
  if (!saving && (status !== 'saved' || !at)) return null;
  const recent = at && now - at.getTime() < 60_000;
  const words = saving ? t('examPaper.save.saving') : recent ? t('examPaper.save.savedNow')
    : t('examPaper.save.savedAt', { time: new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit' }).format(at!) });
  return (
    <span title={short ? words : undefined} className={cn('flex shrink-0 items-center gap-1 whitespace-nowrap text-xs', saving ? 'text-muted-foreground' : 'text-green-700 dark:text-green-400')}>
      {saving ? <LoaderCircle className="size-3 animate-spin" aria-hidden /> : <Check className="size-3" aria-hidden />}
      <span className={cn(short && 'sr-only')}>{words}</span>
    </span>
  );
}

/**
 * The paper at a glance, in the paper's status bar: its duration and
 * its questions, with their points against the total when it prints them.
 */
export function PaperSummary({ duration, count, points, total, showPoints, onFit, sections }: {
  duration: string;
  count: number;
  points: number;
  total: number;
  /** A class test without points shows its question count alone. */
  showPoints: boolean;
  /** Brings the questions' points to the total, by their weight: offered while they miss it. */
  onFit?: () => void;
  /** Parts with a score each, in words, and whether each has what it should. */
  sections?: { line: string; match: boolean } | null;
}) {
  const { t } = useTranslation();
  // Points not printed still add up to the total marks the paper prints, once the questions or the
  // free-writing instructions have some; a worksheet without either has no total to show.
  const counted = points > 0 || (count > 0 && showPoints);
  const wrongTotal = counted && (points !== total || sections?.match === false);
  const full = counted && sections ? `${t('examPaper.meta.count', { count })} · ${sections.line}` : counted ? t('examPaper.meta.summary', { count, points, total }) : t('examPaper.meta.count', { count });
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
      {/* Only the questions' points are brought to the total: an instruction's stay as the teacher set them. */}
      {counted && points !== total && onFit && points > 0 && count > 0 && (
        <SimpleTooltip delayDuration={HINT_DELAY} content={t('examPaper.meta.fitHint', { points, total })}>
          <button type="button" onClick={onFit} aria-label={t('examPaper.meta.fit', { total })}
            className="flex h-6 items-center gap-1 rounded-md border border-input bg-background px-1.5 font-medium text-foreground hover:border-primary hover:text-primary">
            <Scale className="size-3" aria-hidden /><span className="max-sm:hidden">{t('examPaper.meta.fit', { total })}</span>
          </button>
        </SimpleTooltip>
      )}
    </div>
  );
}
