'use client';

import { AlertTriangle, BookOpenText, ChevronDown, Trash2 } from 'lucide-react';
import { Checkbox, cn, SimpleTooltip } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { ExamPaper } from '@sms/contracts';
import { ADVISED_WORDS, wordCount } from '../config/examPaperModel';
import { BoldTextArea } from './BoldTextArea';
import { Field } from './paperFields';

/**
 * The paper's reading text (texte support · النص), as a card above the parts
 * in the plan: it prints before the questions. Removed here or from its panel
 * (a click on the text), a paper without one shows nothing for it.
 */
/**
 * The reading text's own fields: its words (bold, italic, underlined where
 * the teacher sets them), their count against what is advised, and its line
 * numbers. In the plan's card, and in the panel a click on the text opens.
 */
export function ReadingTextFields({ paper, onText }: { paper: ExamPaper; onText: (patch: Partial<ExamPaper['text']>) => void }) {
  const { t } = useTranslation();
  const { text, language } = paper;
  const words = wordCount(text.body);
  const advised = words >= ADVISED_WORDS.min && words <= ADVISED_WORDS.max;
  return (
    <div className="grid gap-3">
      <Field
        label={t('examPaper.text.body')}
        hint={language === 'fr' ? (
          <p className={cn('text-xs font-medium tabular-nums', advised ? 'text-green-700 dark:text-green-400' : 'text-amber-700 dark:text-amber-300')}>
            {t('examPaper.text.words', { count: words })} · {t('examPaper.text.advised', { min: ADVISED_WORDS.min, max: ADVISED_WORDS.max })}
          </p>
        ) : <p className="text-xs tabular-nums text-muted-foreground">{t('examPaper.text.words', { count: words })}</p>}
      >
        {(id) => (
          <BoldTextArea id={id} value={text.body} styles={{ bold: text.bold, italic: text.italic, underline: text.underline }}
            className="min-h-56 leading-relaxed" onValue={(body) => onText({ body })} onStyle={(style, runs) => onText({ [style]: runs })} />
        )}
      </Field>
      <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
        <Checkbox checked={text.lineNumbers === true} onCheckedChange={(checked) => onText({ lineNumbers: checked === true })} />
        {t('examPaper.text.lineNumbers')}
      </label>
    </div>
  );
}

export function ReadingTextCard({ paper, folded, onToggle, onText, onRemove }: {
  paper: ExamPaper;
  folded: boolean;
  onToggle: () => void;
  onText: (patch: Partial<ExamPaper['text']>) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const { text } = paper;
  const words = wordCount(text.body);
  const empty = !text.body.trim();
  const firstLine = text.body.trim().split('\n')[0] ?? '';

  return (
    <section className="min-w-0 overflow-hidden rounded-xl border bg-card max-sm:rounded-none max-sm:border-x-0" aria-label={t('examPaper.text.title')}>
      <header className="flex min-h-11 items-center gap-1 bg-muted/70 px-1 py-1 sm:gap-1.5 sm:px-1.5">
        <SimpleTooltip content={folded ? t('examPaper.actions.unfold') : t('examPaper.actions.fold')}>
          <button type="button" aria-expanded={!folded} aria-label={folded ? t('examPaper.actions.unfold') : t('examPaper.actions.fold')} onClick={onToggle}
            className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-background">
            <ChevronDown className={cn('size-4 transition-transform', folded && '-rotate-90 rtl:rotate-90')} aria-hidden />
          </button>
        </SimpleTooltip>
        <BookOpenText className="size-4 shrink-0 text-primary" aria-hidden />
        <button type="button" onClick={onToggle} className="flex min-w-0 flex-1 items-baseline gap-2 px-1 text-start">
          <span className="shrink-0 text-sm font-semibold">{t('examPaper.text.title')}</span>
          {/* Folded, the text's first words say which text it is. */}
          {folded && firstLine && <span dir="auto" className="min-w-0 truncate text-xs text-muted-foreground">{firstLine}</span>}
        </button>
        {empty ? (
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
            <AlertTriangle className="size-3" aria-hidden /><span className="hidden sm:inline">{t('examPaper.text.empty')}</span>
          </span>
        ) : (
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{t('examPaper.text.words', { count: words })}</span>
        )}
        <SimpleTooltip content={t('examPaper.text.remove')}>
          <button type="button" aria-label={t('examPaper.text.remove')} onClick={onRemove}
            className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-background hover:text-destructive">
            <Trash2 className="size-3.5" aria-hidden />
          </button>
        </SimpleTooltip>
      </header>
      {!folded && <div className="p-3 max-sm:px-2"><ReadingTextFields paper={paper} onText={onText} /></div>}
    </section>
  );
}
