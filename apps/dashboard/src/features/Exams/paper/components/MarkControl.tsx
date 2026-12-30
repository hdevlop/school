'use client';

import { useId, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { cn, Input, NButton, Popover, PopoverAnchor, PopoverContent } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { ExamPaperLanguage } from '@sms/contracts';
import { formatPoints } from '../config/examPaperModel';
import { readMark, type MarkRefusal, type MarkTarget, type PaperMark } from '../config/paperMarks';

/**
 * A mark of the sheet, changed under it: Enter keeps it, Escape leaves the
 * paper as it was. What is typed stays here until it is a mark; a press
 * elsewhere keeps one that is, and drops one that is not. `onClose` gives the
 * keyboard back to the words, where the caret was, unless it is elsewhere already.
 */
export function MarkControl({ at, kind, mark, language, onValue, onClose }: {
  at: DOMRect; kind: MarkTarget['kind']; mark: PaperMark; language: ExamPaperLanguage; onValue: (value: number | null) => void; onClose: (keys: boolean) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const target = mark.sum !== undefined;
  const written = mark.value === null ? '' : formatPoints(mark.value, language);
  const [text, setText] = useState(written);
  const [refused, setRefused] = useState<MarkRefusal | null>(null);
  // Closed by its keys or its button, the keyboard goes back to the paper.
  const byKeys = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const points = (value: number) => formatPoints(value, language);

  const keep = (keys: boolean) => {
    if (text === written) { byKeys.current = keys; onClose(keys); return; }
    const read = readMark(text, mark);
    if ('refused' in read && keys) { setRefused(read.refused); input.current?.select(); return; }
    byKeys.current = keys;
    if ('value' in read) onValue(read.value);
    onClose(keys);
  };
  const label = t(target ? (kind === 'part' ? 'examPaper.marks.partTarget' : 'examPaper.marks.exerciseTarget') : kind === 'question' ? 'examPaper.question.points' : 'examPaper.marks.value');
  const off = target && mark.value !== null && mark.value !== mark.sum;

  return (
    <Popover open onOpenChange={(open) => { if (!open) keep(byKeys.current); }}>
      <PopoverAnchor virtualRef={{ current: { getBoundingClientRect: () => at } }} />
      <PopoverContent data-keep-panel="" data-mark-control={kind} align="center" collisionPadding={8} className="w-auto max-w-[calc(100vw-16px)] p-2"
        onOpenAutoFocus={(event) => { event.preventDefault(); input.current?.focus(); input.current?.select(); }}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => { event.preventDefault(); onClose(true); }}>
        <form className="grid gap-1.5" onSubmit={(event) => { event.preventDefault(); keep(true); }}>
          <label htmlFor={id} className="text-xs font-medium text-muted-foreground">{label}</label>
          <div className="flex items-center gap-1.5">
            <Input ref={input} id={id} type="text" inputMode="decimal" autoComplete="off" dir="ltr" value={text} placeholder={target ? points(mark.sum!) : undefined}
              aria-invalid={refused ? true : undefined} aria-describedby={`${id}-more`} className="h-9 w-20 text-center tabular-nums"
              onChange={(event) => { setText(event.target.value); setRefused(null); }} />
            <NButton type="submit" size="sm" autoLoading={false} className="h-9 px-2.5" aria-label={t('examPaper.marks.apply')}><Check className="size-4" aria-hidden /></NButton>
          </div>
          <div id={`${id}-more`} className="grid max-w-56 gap-1 text-xs text-muted-foreground">
            {refused && <p role="alert" className="font-medium text-destructive">{t(`examPaper.marks.refused.${refused}`, { max: mark.max })}</p>}
            {target && (
              <p className={cn('tabular-nums', off && 'font-medium text-amber-700 dark:text-amber-300')}>
                {t('examPaper.marks.sum', { points: points(mark.sum!) })}
                {mark.of && mark.of.length > 1 && <bdi> ({mark.of.map((item) => `${item.label ? `${item.label}) ` : ''}${points(item.points)}`).join(' + ')})</bdi>}
              </p>
            )}
            {target && <p>{t('examPaper.marks.targetHint')}</p>}
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}
