'use client';

import { useMemo } from 'react';
import { AlertTriangle, ArrowRight } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NButton } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { EXAM_PAPER_LIMITS, type ExamPaper } from '@sms/contracts';
import { formatPoints, questionNames, scalePaperPoints, scalingLimit, scoredPoints, sectionScores, withoutScoring } from '../config/examPaperModel';
import { rescaledMarks } from '../config/paperMarks';
import { useSectionLine } from './useSectionLine';

export type Rescale = 'fit' | 'combine';
/** What becomes of the paper's marks: brought to the exam's total, their parts one score, or both. */
export const rescaledPaper = (paper: ExamPaper, mode: Rescale, total: number, keepMarks = false) => {
  const together = mode === 'combine' ? withoutScoring(paper) : paper;
  return keepMarks ? together : scalePaperPoints(together, total);
};

/**
 * Marks brought to the exam's total, shown before it is done: each question's
 * before and after, which ones are rounded to a half point, and what they add
 * up to. `combine`: parts with a score each become one, whose marks may also
 * stay as they are. The total is the exam's own, set in Planning or its details.
 */
export function RescaleDialog({ paper, mode, onApply, onClose }: { paper: ExamPaper; mode: Rescale; onApply: (keepMarks: boolean) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const line = useSectionLine();
  const total = paper.header.totalPoints;
  const score = (value: number) => formatPoints(value, paper.language);
  const { together, after, rows, limit, names } = useMemo(() => {
    const together = rescaledPaper(paper, mode, total, true);
    const after = scalePaperPoints(together, total);
    return { together, after, rows: rescaledMarks(together, after, total), limit: scalingLimit(together, total), names: questionNames(paper) };
  }, [mode, paper, total]);
  const [from, to] = [scoredPoints(together), scoredPoints(after)];
  const rounded = rows.filter((row) => row.rounded).length;
  const sections = mode === 'combine' ? sectionScores(paper) : null;
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="grid-cols-[minmax(0,1fr)] sm:max-w-lg" data-rescale={mode}>
        <DialogHeader>
          <DialogTitle>{t(mode === 'combine' ? 'examPaper.rescale.combine' : 'examPaper.rescale.fit', { total: score(total) })}</DialogTitle>
          <DialogDescription>{t(mode === 'combine' ? 'examPaper.rescale.combineHint' : 'examPaper.rescale.fitHint', { total: score(total) })}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 text-sm">
          {sections && <p className="tabular-nums">{line(sections, paper)}</p>}
          {rows.length > 0 && (
            <ul className="max-h-[40vh] divide-y overflow-y-auto rounded-md border">
              {rows.map((row) => (
                <li key={row.questionId} className="flex items-center gap-2 px-3 py-1.5 tabular-nums">
                  <span className="min-w-0 flex-1 truncate">
                    {paper.parts.length > 1 && <bdi className="text-muted-foreground">{paper.parts[row.partIndex].title.trim() || t('examPaper.part.untitled', { number: row.partIndex + 1 })}</bdi>}
                    {paper.parts.length > 1 && <span className="text-muted-foreground">&lrm; · </span>}
                    <bdi>{t('examPaper.rescale.question', { number: names.get(row.questionId) ?? '' })}</bdi>
                  </span>
                  {row.rounded && <span className="rounded-full bg-muted px-1.5 text-xs text-muted-foreground">{t('examPaper.rescale.rounded')}</span>}
                  <span className="flex items-center gap-1"><span className="text-muted-foreground">{score(row.before)}</span><ArrowRight className="size-3 rtl:rotate-180" aria-hidden /><b>{score(row.after)}</b></span>
                </li>
              ))}
            </ul>
          )}
          <p className="flex items-center justify-between gap-2 font-medium tabular-nums" data-rescale-total="">
            <span>{t('examPaper.rescale.total')}</span>
            <span className="flex items-center gap-1">{score(from)}<ArrowRight className="size-3 rtl:rotate-180" aria-hidden />{score(to)} / {score(total)}</span>
          </p>
          {limit ? (
            <p role="alert" className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-300"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {t(limit === 'part' ? 'examPaper.toast.partPointsKept' : 'examPaper.toast.pointsKept', { total, max: limit === 'part' ? EXAM_PAPER_LIMITS.totalPoints : EXAM_PAPER_LIMITS.points })}</p>
          ) : to !== total ? (
            <p role="alert" className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-300"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />{t('examPaper.rescale.misses', { points: score(to), total: score(total) })}</p>
          ) : rounded > 0 && <p className="text-xs text-muted-foreground">{t('examPaper.rescale.roundedHint')}</p>}
        </div>
        <DialogFooter className="flex-wrap gap-2">
          <NButton type="button" variant="outline" autoLoading={false} onClick={onClose}>{t('examPaper.grid.cancel')}</NButton>
          {mode === 'combine' && <NButton type="button" variant="outline" autoLoading={false} onClick={() => onApply(true)}>{t('examPaper.rescale.keep')}</NButton>}
          <NButton type="button" autoLoading={false} disabled={!rows.length} onClick={() => onApply(false)}>{t('examPaper.meta.fit', { total: score(total) })}</NButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
