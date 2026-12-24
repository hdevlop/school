'use client';

import { useEffect, useState } from 'react';
import { Check, Circle, Loader2, Sparkles } from 'lucide-react';
import { Progress, cn } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { httpStatusOf } from '@/services/apiError';
import { IMPORT_STEPS, ImportFileError, readingProgress, type ImportStep } from '../config/paperImport';

/** Why the import failed, as the teacher reads it. */
export function readProblem(error: unknown) {
  if (error instanceof ImportFileError) return error.problem;
  switch (httpStatusOf(error)) {
    case 400: case 413: return 'tooLarge';
    case 422: return 'nothing';
    case 429: return 'tooOften';
    case 503: return 'off';
    default: return 'failed';
  }
}

/**
 * Where the import is: the model gives no progress of its own, so while it
 * reads the bar moves on an estimate and fills when the answer comes.
 */
export function ImportProgress({ step, startedAt, readAt, steps = 'examPaper.paste.steps' }: {
  step: ImportStep; startedAt: number; readAt: number;
  /** The catalog's names for the steps. */
  steps?: 'examPaper.paste.steps' | 'examPaper.aiConvert.steps';
}) {
  const { t } = useTranslation();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  const current = IMPORT_STEPS.indexOf(step);
  const value = step === 'prepare' ? 4 : step === 'read' ? readingProgress((now - readAt) / 1000) : 100;
  const label = t(`${steps}.${step}`);
  return (
    <div role="status" className="grid gap-3 rounded-lg border border-primary/30 bg-primary/5 p-4">
      <div className="flex items-center justify-between gap-3 text-sm font-medium">
        <span className="flex items-center gap-2"><Sparkles className="size-4 shrink-0 animate-pulse text-primary" aria-hidden />{label}</span>
        <span className="tabular-nums text-muted-foreground">{Math.round(value)}%</span>
      </div>
      <Progress value={value} aria-label={label} className="h-2" />
      <ol className="grid gap-1.5 text-xs">
        {IMPORT_STEPS.map((name, index) => (
          <li key={name} className={cn('flex items-center gap-2', index > current ? 'text-muted-foreground' : 'text-foreground', index === current && 'font-medium')}>
            {index < current || step === 'add'
              ? <Check className="size-3.5 shrink-0 text-green-600" aria-hidden />
              : index === current ? <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" aria-hidden />
                : <Circle className="size-3.5 shrink-0" aria-hidden />}
            {t(`${steps}.${name}`)}
          </li>
        ))}
      </ol>
      <p className="flex justify-between gap-3 text-xs text-muted-foreground">
        <span>{t('examPaper.paste.reading')}</span>
        <span className="shrink-0 tabular-nums">{t('examPaper.paste.elapsed', { seconds: Math.floor((now - startedAt) / 1000) })}</span>
      </p>
    </div>
  );
}
