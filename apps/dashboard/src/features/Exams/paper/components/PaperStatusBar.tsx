'use client';

import type { ReactNode } from 'react';
import { AlertTriangle, ArrowRight, FileCheck2, Files, Sparkles, ZoomIn, ZoomOut, type LucideIcon } from 'lucide-react';
import { cn } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { ExamPaper } from '@sms/contracts';
import { checkGroups, findQuestion, type CheckRow, type PaperIssue } from '../config/examPaperModel';
import { useIssueLine } from './BuilderDialogs';
import type { PaperEditBar } from './PreviewPanel';
import { MenuTool, PopoverItem, Tool } from './paperTools';

/** The zoom's limits, and its step. */
export const ZOOM = { min: 0.3, max: 2, step: 0.1 } as const;

/**
 * Under the paper on a computer, as a word processor's status bar: its pages,
 * duration, questions and points, what is left to check, and the zoom, whose
 * percentage fits the page to the width again.
 */
export function PaperStatusBar({ paper, pageCount, summary, review, zoom, onZoom }: {
  paper: ExamPaper; pageCount: number; summary: ReactNode; review?: PaperEditBar['review'];
  zoom: number; onZoom: (zoom: number | null) => void;
}) {
  const { t } = useTranslation();
  const percent = `${Math.round(zoom * 100)}%`;
  return (
    <div role="group" aria-label={t('examPaper.ribbon.status')} className="flex h-7 shrink-0 items-center gap-3 border-t bg-card px-3 text-xs text-muted-foreground">
      <span className="flex shrink-0 items-center gap-1 tabular-nums"><Files className="size-3" aria-hidden />{t('examPaper.preview.pages', { count: pageCount })}</span>
      <div className="flex min-w-0 items-center gap-3 overflow-hidden">{summary}</div>
      {review && <ReviewChip review={review} paper={paper} checklist />}
      <div role="group" aria-label={t('examPaper.preview.zoom')} className="ms-auto flex shrink-0 items-center gap-0.5 [&>button]:h-6">
        <Tool keepFocus label={t('examPaper.preview.zoomOut')} disabled={zoom <= ZOOM.min} onClick={() => onZoom(zoom - ZOOM.step)}><ZoomOut className="size-3.5" aria-hidden /></Tool>
        <Tool keepFocus label={`${t('examPaper.preview.fit')} (${percent})`} onClick={() => onZoom(null)} className="min-w-12 text-xs tabular-nums"><span aria-hidden>{percent}</span></Tool>
        <Tool keepFocus label={t('examPaper.preview.zoomIn')} disabled={zoom >= ZOOM.max} onClick={() => onZoom(zoom + ZOOM.step)}><ZoomIn className="size-3.5" aria-hidden /></Tool>
      </div>
    </div>
  );
}

/** « À vérifier : 3 », and a click goes to the next one. */
const CHIP = 'flex h-5 min-w-0 shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2.5 text-xs font-semibold text-amber-900 hover:bg-amber-200 hover:text-amber-900 data-[state=open]:bg-amber-200 data-[state=open]:text-amber-900 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60 dark:data-[state=open]:bg-amber-900/60 dark:data-[state=open]:text-amber-200';

/**
 * What is left to check, as a count: a click goes to the next one. On a
 * computer, the pointer over it shows the checklist in three groups (to
 * correct, read by the AI import, answer key incomplete), each line a click
 * from where it is mended. A phone's taps go to the next one.
 */
export function ReviewChip({ review, paper, checklist = false, short = false, head }: {
  review: NonNullable<PaperEditBar['review']>; paper: ExamPaper; checklist?: boolean;
  /** Its number alone, its words in its tooltip and over its list, with `head`: the paper's questions and points. */
  short?: boolean; head?: ReactNode;
}) {
  const { t } = useTranslation();
  const line = useIssueLine();
  const count = review.checks.length;
  const label = t('examPaper.question.toCheck', { count });
  // Over the look najm-editor gives every button of its strip.
  const chip = cn(CHIP, short && 'flex! h-7! rounded-full! bg-amber-100! px-2.5! text-amber-900! hover:bg-amber-200! dark:bg-amber-950! dark:text-amber-200!');
  const trigger = <><AlertTriangle className="size-3.5" aria-hidden /><span aria-hidden>{count}</span></>;
  if (!checklist) {
    return <button type="button" onClick={review.onNext} aria-label={`${label} · ${t('examPaper.toolbar.nextToCheck')}`} className={cn(chip, 'h-7')}>{trigger}</button>;
  }
  const groups = checkGroups(review.checks);
  // What the import was unsure of, in its words: « the picture may be cut ».
  const reread = (issue: PaperIssue) => {
    const question = issue.kind === 'question' ? findQuestion(paper, issue.questionId)?.question : null;
    const reason = question?.review ? t(`examPaper.review.reasons.${question.review}`) : t('examPaper.issues.review');
    return t('examPaper.check.question', { number: issue.kind === 'question' ? issue.number : '', what: reason });
  };
  const section = (close: () => void, title: string, Icon: LucideIcon, tone: string, rows: CheckRow[], words: (row: CheckRow) => string) => rows.length > 0 && (
    <div className="grid gap-0.5">
      <p className="px-2 pt-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{title} · {rows.length}</p>
      {rows.map((row) => (
        <button key={`${title}:${JSON.stringify(row.issue)}`} type="button" onClick={() => { close(); review.onGo(row.issue, row.codes?.[0]); }}
          className="flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-start text-sm hover:bg-muted">
          <Icon className={cn('mt-0.5 size-3.5 shrink-0', tone)} aria-hidden />
          <span className="min-w-0 flex-1">{words(row)}</span>
        </button>
      ))}
    </div>
  );
  return (
    <MenuTool hover label={label} trigger={short ? trigger : <><AlertTriangle className="size-3.5" aria-hidden />{label}</>} onClick={review.onNext} align={short ? 'end' : 'start'} className={chip}>
      {(close) => (
        <div className="grid w-80 gap-1">
          {head && <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-2 pb-2 pt-1">{head}</div>}
          <div className="grid max-h-[min(60vh,28rem)] gap-1.5 overflow-y-auto">
            {section(close, t('examPaper.check.fix'), AlertTriangle, 'text-amber-600', groups.fix, (row) => line(row.issue, row.codes))}
            {section(close, t('examPaper.check.reread'), Sparkles, 'text-amber-600', groups.reread, (row) => reread(row.issue))}
            {section(close, t('examPaper.check.key'), FileCheck2, 'text-sky-600', groups.key, (row) => line(row.issue))}
          </div>
          <div className="border-t pt-1">
            <PopoverItem icon={ArrowRight} label={t('examPaper.toolbar.nextToCheck')} onClick={() => { close(); review.onNext(); }} />
          </div>
        </div>
      )}
    </MenuTool>
  );
}
