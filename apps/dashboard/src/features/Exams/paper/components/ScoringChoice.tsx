'use client';

import { useMemo, useState } from 'react';
import { cn } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { ExamPaper, ExamPaperScoring } from '@sms/contracts';
import { formatPoints, scalePaperPoints, scoredPoints, scoresOf, separateScores } from '../config/examPaperModel';

/**
 * A paper just made of its writing, whose exercises have scores of their own
 * that are not the exam's total together (20 in French, 10 in Arabic): only
 * the teacher knows whether they are one score or several. `result` is the
 * paper as they say; `scores` is null when there is nothing to ask.
 */
export function useScoring(converted: ExamPaper | null) {
  const [scoring, setScoring] = useState<ExamPaperScoring>('part');
  const scores = useMemo(() => {
    const separate = converted && !converted.header.scoring ? separateScores(converted) : null;
    if (!converted || !separate) return null;
    const total = converted.header.totalPoints;
    const together = scalePaperPoints(converted, total);
    return {
      total, separate, together: scoredPoints(together) === total ? scoresOf(together) : null,
      papers: { part: { ...converted, header: { ...converted.header, scoring: 'part' as const } }, paper: together },
    };
  }, [converted]);
  const chosen: ExamPaperScoring = scores?.together ? scoring : 'part';
  return { scores, chosen, setScoring, result: scores ? scores.papers[chosen] : converted };
}

/** « 20 + 10 ». */
export const scoresLine = (values: readonly number[], paper: ExamPaper) => values.map((value) => formatPoints(value, paper.language)).join(' + ');

export function ScoringChoice({ scoring: { scores, chosen, setScoring }, paper }: { scoring: ReturnType<typeof useScoring>; paper: ExamPaper }) {
  const { t } = useTranslation();
  if (!scores) return null;
  const line = (values: readonly number[]) => scoresLine(values, paper);
  const total = formatPoints(scores.total, paper.language);
  return (
    <fieldset className="grid min-w-0 gap-2 rounded-md border border-primary/40 bg-primary/5 p-2.5 text-sm" data-scoring={chosen}>
      <legend className="px-1 font-semibold">{t('examPaper.aiConvert.scoring.title')}</legend>
      <p className="text-xs text-muted-foreground">{t('examPaper.aiConvert.scoring.why', { scores: line(scores.separate), total })}</p>
      {(['part', 'paper'] as const).map((value) => {
        const values = value === 'part' ? scores.separate : scores.together;
        return (
          <label key={value} className={cn('flex min-w-0 items-start gap-2', values ? 'cursor-pointer' : 'opacity-60')}>
            <input type="radio" name="paper-scores" className="mt-0.5 accent-primary" value={value} disabled={!values} checked={chosen === value} onChange={() => setScoring(value)} />
            <span className="grid min-w-0 gap-0.5">
              <span>{t(`examPaper.aiConvert.scoring.${value}`, { scores: line(values ?? []), total })}</span>
              <span className="text-xs text-muted-foreground">{values ? t(`examPaper.aiConvert.scoring.${value}Hint`, { scores: line(values), total }) : t('examPaper.aiConvert.scoring.cannot')}</span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
