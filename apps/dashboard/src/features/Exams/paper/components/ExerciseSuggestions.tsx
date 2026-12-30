'use client';

import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { ChevronLeft, ChevronRight, ListChecks, X } from 'lucide-react';
import { cn, NButton } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { EXAM_PAPER_LIMITS, type ExamPaper } from '@sms/contracts';
import { toast } from 'sonner';
import { formatPoints } from '../config/examPaperModel';
import { isInPlace, readSuggestions, withSuggestion, type SuggestionResult, type WritingSuggestion } from '../config/writingSuggestions';
import type { WrittenRefusal } from '../config/writtenExercises';
import type { useWritingSuggestions } from '../hooks/useWritingSuggestions';
import { clearSuggested, paintSuggested, showFound, SUGGESTED_CSS } from './findHighlight';
import { Tool } from './paperTools';

/** A click on these leaves the caret where the teacher was writing. */
const keepCaret = (event: { preventDefault: () => void }) => event.preventDefault();

/** How many exercises were found in the writing, beside the title: all that shows of them until it is asked for. */
export function SuggestionChip({ count, open, onOpen }: { count: number; open: boolean; onOpen: (byKeyboard: boolean) => void }) {
  const { t } = useTranslation();
  if (!count) return null;
  const label = t('examPaper.suggestions.found', { count });
  return (
    // Over the look najm-editor gives every button of its strip.
    <button type="button" aria-label={label} title={label} aria-expanded={open} data-suggestions={count} onMouseDown={keepCaret} onClick={(event) => onOpen(event.detail === 0)}
      className="flex! h-7! shrink-0 items-center gap-1 rounded-full! bg-sky-100! px-2.5! text-xs font-semibold text-sky-900! hover:bg-sky-200! focus-visible:outline-2 focus-visible:outline-primary dark:bg-sky-950! dark:text-sky-200!">
      <ListChecks className="size-3.5" aria-hidden /><span aria-hidden className="tabular-nums">{count}</span>
    </button>
  );
}

type Props = {
  paper: ExamPaper;
  latest: () => ExamPaper;
  /** The sheets, to show the words on. */
  pages: RefObject<HTMLElement | null>;
  found: ReturnType<typeof useWritingSuggestions>;
  /** Opened with the keyboard: it goes to the first choice. */
  byKeyboard: boolean;
  onTake: (result: SuggestionResult) => void;
  onChange: (suggestion: WritingSuggestion) => void;
  /** `focused`: the keyboard was in it, and goes back to the paper. */
  onClose: (focused: boolean) => void;
};

/**
 * The exercises found, one at a time, their words coloured on the paper: taken
 * as they are, opened to change, or left as written. Nothing changes until one
 * is taken; then it is one change to undo.
 */
export function SuggestionCard({ paper, latest, pages, found, byKeyboard, onTake, onChange, onClose }: Props) {
  const { t } = useTranslation();
  const box = useRef<HTMLElement>(null);
  const { reading, suggestions, ignore, read, setOn } = found;
  const [shown, setShown] = useState<{ key: string; at: number }>({ key: '', at: 0 });
  // The one shown stays while there are changes around it; once it is gone, the next one takes its place.
  const same = suggestions.findIndex(({ key }) => key === shown.key);
  const at = same >= 0 ? same : Math.min(shown.at, suggestions.length - 1);
  const current = suggestions[at] as WritingSuggestion | undefined;
  const made = useMemo(() => (reading && current ? withSuggestion(reading, current) : null), [reading, current]);

  const close = () => onClose(Boolean(box.current?.contains(document.activeElement)));
  const go = (next: number) => { const to = (next + suggestions.length) % suggestions.length; setShown({ key: suggestions[to].key, at: to }); };
  const refuse = (refusal: WrittenRefusal) => { toast.error(t(`examPaper.exercises.refused.${refusal}`, { max: refusal === 'parts' ? EXAM_PAPER_LIMITS.parts : EXAM_PAPER_LIMITS.questions })); };
  // Read again at the click: what is taken is what the paper holds now, or nothing is.
  const now = (suggestion: WritingSuggestion) => {
    const result = withSuggestion(readSuggestions(latest()), suggestion);
    if (!result) { toast.info(t('examPaper.suggestions.changed'), { id: 'paper-suggestion-changed' }); read(); }
    return result;
  };
  const take = () => {
    const result = current && now(current);
    if (!result) return;
    if (typeof result === 'string') { refuse(result); return; }
    setShown({ key: '', at });
    onTake(result);
    if (suggestions.length === 1) close();
  };
  const leave = (keys: string[]) => {
    setShown({ key: '', at });
    ignore(keys);
    if (keys.length === suggestions.length) close();
  };

  useEffect(() => { if (byKeyboard) box.current?.querySelector<HTMLElement>('[data-take]')?.focus(); }, [byKeyboard]);

  // Coloured while it is open, and again whenever the sheets change under it; brought into view when another is shown.
  const wanted = useRef('');
  useEffect(() => {
    const root = pages.current;
    if (!root) return;
    const inPlace = suggestions.filter((each) => isInPlace(paper, each));
    const mine = inPlace.find(({ key }) => key === current?.key);
    let frame = 0;
    const paint = () => {
      frame = 0;
      const place = paintSuggested(root, mine?.sources ?? [], inPlace.flatMap((each) => (each === mine ? [] : each.sources)));
      if (place && mine && wanted.current !== mine.key) { wanted.current = mine.key; showFound(root, place, box.current); }
    };
    const soon = () => { frame ||= requestAnimationFrame(paint); };
    soon();
    const observer = new MutationObserver(soon);
    observer.observe(root, { childList: true, characterData: true, subtree: true });
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [pages, paper, suggestions, current]);
  useEffect(() => { const root = pages.current; return () => clearSuggested(root); }, [pages]);

  if (!current) return null;
  const { questions, title } = current;
  const result = made && typeof made !== 'string' ? made : null;
  const footer = 'rounded-sm underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-primary';
  return (
    <section ref={box} aria-label={t('examPaper.suggestions.title')} data-keep-panel="" className="grid gap-2.5 rounded-lg border bg-card p-3 text-sm text-foreground shadow-lg"
      onKeyDown={(event) => { if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); close(); } }}>
      <style>{SUGGESTED_CSS}</style>
      <header className="flex items-center gap-1">
        <ListChecks className="size-4 shrink-0 text-primary" aria-hidden />
        <h2 className="min-w-0 flex-1 truncate font-semibold">{t('examPaper.suggestions.title')}</h2>
        {suggestions.length > 1 && (
          <>
            <span aria-live="polite" className="shrink-0 text-xs tabular-nums text-muted-foreground">{t('examPaper.suggestions.place', { at: at + 1, total: suggestions.length })}</span>
            <Tool keepFocus label={t('examPaper.suggestions.previous')} onClick={() => go(at - 1)}><ChevronLeft className="size-4 rtl:rotate-180" aria-hidden /></Tool>
            <Tool keepFocus label={t('examPaper.suggestions.next')} onClick={() => go(at + 1)}><ChevronRight className="size-4 rtl:rotate-180" aria-hidden /></Tool>
          </>
        )}
        <Tool keepFocus label={t('examPaper.suggestions.close')} onClick={close}><X className="size-4" aria-hidden /></Tool>
      </header>
      <div className="grid gap-1">
        <p dir="auto" className="truncate font-medium" title={title ?? undefined}>{title ?? t('examPaper.suggestions.untitled')}</p>
        <p className="text-xs text-muted-foreground">{t('examPaper.suggestions.summary', { count: questions.length, points: formatPoints(current.points, paper.language) })}</p>
      </div>
      <ul className="grid max-h-24 gap-1 overflow-y-auto sm:max-h-44">
        {questions.map((question) => (
          <li key={question.key} className={cn('flex min-w-0 items-baseline gap-2 text-xs', question.head && 'ps-4')}>
            <span dir="auto" className="min-w-0 flex-1 truncate">{question.label && <span className="font-semibold">{question.label} </span>}{question.words}</span>
            <span className="shrink-0 text-muted-foreground">{t(`examPaper.types.${question.type}`)}</span>
          </li>
        ))}
      </ul>
      {result && (result.renumbered.length > 0 || result.showsPoints) && (
        <ul className="grid gap-1 rounded-md bg-amber-50 p-2 text-xs text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">
          {result.renumbered.length > 0 && <li>{t('examPaper.suggestions.renumbered')} <bdi>{result.renumbered.map(({ from, to }) => `${from} → ${to}`).join(', ')}</bdi></li>}
          {result.showsPoints && <li>{t('examPaper.suggestions.showsPoints')}</li>}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <NButton type="button" size="sm" autoLoading={false} data-take="" onMouseDown={keepCaret} onClick={take}>{t('examPaper.suggestions.accept')}</NButton>
        <NButton type="button" size="sm" variant="outline" autoLoading={false} onMouseDown={keepCaret} onClick={() => { if (now(current)) onChange(current); }}>{t('examPaper.suggestions.change')}</NButton>
        <NButton type="button" size="sm" variant="outline" autoLoading={false} onMouseDown={keepCaret} onClick={() => leave([current.key])}>{t('examPaper.suggestions.ignore')}</NButton>
      </div>
      <footer className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-t pt-2 text-xs text-muted-foreground">
        <button type="button" className={footer} onMouseDown={keepCaret} onClick={() => leave(suggestions.map(({ key }) => key))}>{t('examPaper.suggestions.keepAll')}</button>
        <button type="button" className={footer} onMouseDown={keepCaret} onClick={() => { close(); setOn(false); toast.info(t('examPaper.suggestions.offDone')); }}>{t('examPaper.suggestions.off')}</button>
      </footer>
    </section>
  );
}
