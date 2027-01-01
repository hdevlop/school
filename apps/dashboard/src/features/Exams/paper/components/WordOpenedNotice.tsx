'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { cn } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { WordOpened } from '../config/wordOpen';

/** How long the notice stays when there is nothing in it to act on, and when earlier work was put away. */
const STAYS_MS = { usual: 12_000, replaced: 30_000 };

type Props = {
  /** The file is a correction: its answers would reach the pupils. */
  correction: boolean;
  /** The school's header is on the paper, the top of the file was kept under it as it may be one, or the file's own stands alone. */
  header: WordOpened['header'];
  /** Some of the file is otherwise on the paper. */
  changed: boolean;
  /** The file's own header put back; absent when none is kept aside. */
  onRestore?: () => void;
  /** The top of the file replaced by the school's header. */
  onReplaceTop?: () => void;
  /** The work the file took the place of, put back. */
  onBack?: () => void;
  onOptions: () => void;
  onClose: () => void;
};

const LINK = 'shrink-0 whitespace-nowrap rounded font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-primary';

/**
 * What was done with a Word file just opened: one line over the paper, never
 * on it, which the teacher need not answer. It says the one thing that
 * matters most, and the rest is in Options. It leaves by itself, unless it
 * is being read, or warns of something.
 */
export function WordOpenedNotice({ correction, header, changed, onRestore, onReplaceTop, onBack, onOptions, onClose }: Props) {
  const { t } = useTranslation();
  const [held, setHeld] = useState(false);
  const warns = correction || changed || header === 'unsure';
  const stays = warns || held ? null : onBack ? STAYS_MS.replaced : STAYS_MS.usual;
  useEffect(() => {
    if (stays === null) return;
    const timer = setTimeout(onClose, stays);
    return () => clearTimeout(timer);
  }, [stays, onClose]);
  const Icon = warns ? AlertTriangle : CheckCircle2;
  const said = header === 'unsure' ? 'unsure' : changed ? 'changed' : onBack ? 'kept' : header;
  return (
    <div data-word-opened="" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setHeld(false); }}
      className={cn('flex min-h-9 items-center gap-2 border-b px-3 py-1 text-xs sm:text-sm',
        correction ? 'border-destructive/40 bg-red-50 dark:bg-red-950/40' : warns ? 'border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40' : 'bg-card')}>
      <Icon className={cn('size-4 shrink-0', correction ? 'text-destructive' : warns ? 'text-amber-600 dark:text-amber-400' : 'text-green-600')} aria-hidden />
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4">
        {correction ? <p role="alert" className="font-semibold text-destructive">{t('examPaper.word.opened.correction')}</p>
          : <p role="status">{t('examPaper.word.opened.done')} · {t(`examPaper.word.opened.${said}`)}</p>}
        {onBack && <button type="button" className={LINK} onClick={onBack}>{t('examPaper.word.opened.back')}</button>}
        {onReplaceTop ? <button type="button" className={LINK} onClick={onReplaceTop}>{t('examPaper.word.opened.replaceTop')}</button>
          : onRestore && <button type="button" className={cn(LINK, onBack && 'max-lg:hidden')} onClick={onRestore}>{t('examPaper.word.opened.restore')}</button>}
        <button type="button" className={LINK} onClick={onOptions}>{t(changed ? 'examPaper.word.opened.details' : 'examPaper.file.options')}</button>
      </div>
      <button type="button" onClick={onClose} aria-label={t('examPaper.export.close')} title={t('examPaper.export.close')}
        className="flex size-7 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary">
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
