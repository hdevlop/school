'use client';

import dynamic from 'next/dynamic';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, ListChecks, ShieldCheck } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NButton, cn } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { roundPoints, EXAM_PAPER_LIMITS, type ExamPaper } from '@sms/contracts';
import { documentBlockId } from '../adapter/schoolHost';
import { formatPoints, paperPoints, questionNames, scoredPoints } from '../config/examPaperModel';
import { sheetWidthPx } from '../config/paperPage';
import { BLOCK } from '../config/paperPages';
import { CONVERT_TYPES, type ConvertType } from '../config/writingQuestion';
import {
  framedExercises, initialChoices, readWrittenExercises, withWrittenExercises, writtenQuestion, writtenScores,
  type WrittenChoice, type WrittenChoices, type WrittenQuestion, type WrittenResult,
} from '../config/writtenExercises';
import { onlyItems } from '../config/writingSuggestions';
import { useSuggesting } from '../hooks/useWritingSuggestions';
import { NumberField, SelectField } from './paperFields';
import { ScoringChoice, scoresLine, useScoring } from './ScoringChoice';

// Loaded once there is a page to show: najm-editor and the paper's pages.
const PaperPages = dynamic(() => import('./PaperDocument').then((module) => module.PaperPages), { ssr: false });

type Props = {
  open: boolean;
  paper: ExamPaper;
  logo?: string | null;
  ministry?: string | null;
  onClose: () => void;
  onApply: (result: WrittenResult) => void;
  /** Only these ticked to start with, the others to add. */
  only?: ReadonlySet<string>;
};

const PREVIEW_ZOOM = 0.55;
/** The room najm-editor leaves around its pages, both sides together: the box has none of its own. */
const PREVIEW_PADDING_PX = 34;
/** Types whose answers are read in the words under the instruction: without them there is no such question. */
const NEEDS_ITS_WORDS = new Set<ConvertType>(['mcq', 'operations']);

/**
 * The exercises and questions found in the paper's writing, each to keep, to
 * change or to leave as written, beside the paper they would make. Nothing
 * changes until it is confirmed; then it is one change to undo.
 */
export function WrittenExercisesDialog({ open, ...props }: Props) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) props.onClose(); }}>
      {open && <WrittenExercisesContent {...props} />}
    </Dialog>
  );
}

function Option({ checked, onChange, label, hint }: { checked: boolean; onChange: (on: boolean) => void; label: string; hint: string }) {
  return (
    <label className="flex min-w-0 cursor-pointer items-start gap-2 rounded-md border p-2.5 text-sm">
      <input type="checkbox" className="mt-0.5 accent-primary" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span className="grid min-w-0 gap-0.5">
        <span>{label}</span>
        <span className="text-xs text-muted-foreground">{hint}</span>
      </span>
    </label>
  );
}

function WrittenExercisesContent({ paper, logo, ministry, onClose, onApply, only }: Omit<Props, 'open'>) {
  const { t } = useTranslation();
  const frames = useMemo(() => framedExercises(paper), [paper]);
  // Exercises in frames keep them unless they are all there is: without its frame, an exercise no longer looks the same.
  const [framed, setFramed] = useState(() => frames > 0 && !readWrittenExercises(paper).items.length);
  const reading = useMemo(() => readWrittenExercises(paper, { framed }), [paper, framed]);
  const proposed = useMemo(() => { const all = initialChoices(reading); return only ? onlyItems(all, only) : all; }, [only, reading]);
  const [suggesting, setSuggesting] = useSuggesting();
  const [changed, setChanged] = useState<WrittenChoices>({});
  const choices = useMemo<WrittenChoices>(() => ({ ...proposed, ...changed }), [proposed, changed]);
  // Its points as they follow what is ticked, or as the teacher gave them.
  const scores = useMemo(() => writtenScores(reading, choices), [reading, choices]);
  const restarts = reading.restarts && paper.header.numbering !== 'part';
  const [restart, setRestart] = useState(true);
  const [showPoints, setShowPoints] = useState(true);
  const outcome = useMemo(() => withWrittenExercises(reading, choices, { restart: restarts && restart, showPoints: reading.hiddenPoints && showPoints }),
    [reading, choices, restarts, restart, showPoints]);
  const made = typeof outcome === 'string' ? null : outcome;
  // A French paper and an Arabic one in the same file, with a score each: the teacher says whether they are one.
  const scoring = useScoring(made?.paper ?? null);
  const scored = scoring.result;
  const result = useMemo(() => (made && scored ? { ...made, paper: scored } : null), [made, scored]);
  const names = useMemo(() => (result ? questionNames(result.paper) : new Map<string, string>()), [result]);
  const notes = useMemo(() => {
    const linear = new Set<string>();
    let breaks = 0;
    for (const item of reading.items) {
      if (item.kind !== 'question' || !choices[item.key].on) continue;
      for (const note of writtenQuestion(reading.paper, item, choices[item.key])?.notes ?? []) {
        if (note.kind === 'linearMath') linear.add(note.text);
        else breaks += 1;
      }
    }
    return { linear: [...linear], breaks };
  }, [reading, choices]);

  const [shown, setShown] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const onPages = useCallback((layout: { pages: readonly unknown[] }) => setPageCount(layout.pages.length), []);
  const [zoom, setZoom] = useState(PREVIEW_ZOOM);
  const box = useRef<HTMLDivElement | null>(null);
  const sheetWidth = sheetWidthPx(paper.header);
  const previewBox = useCallback((element: HTMLDivElement | null) => {
    box.current = element;
    if (!element) return;
    const fit = () => setZoom(Math.min(PREVIEW_ZOOM, Math.max(0.2, (element.clientWidth - PREVIEW_PADDING_PX) / sheetWidth)));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, [sheetWidth]);

  const change = (key: string, patch: Partial<WrittenChoice>) => setChanged((current) => ({ ...current, [key]: { ...(current[key] ?? proposed[key]), ...patch } }));
  const tickAll = (on: boolean) => setChanged(Object.fromEntries(reading.items.map((item) => [item.key, { ...choices[item.key], on: on && (proposed[item.key].on || item.kind === 'exercise' || !writtenQuestion(reading.paper, item, choices[item.key])?.refused) }])));
  /** Where the pages draw a question. */
  const placeOf = (key: string | null) => { const id = key && result?.questions.get(key)?.id; return id ? `.ne-page [data-block="${documentBlockId(BLOCK.question(id))}"]` : null; };
  const marked = placeOf(shown);
  const show = (key: string) => {
    const place = placeOf(key);
    setShown(key);
    if (place) box.current?.querySelector(place)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };

  const score = (value: number) => formatPoints(value, paper.language);
  const count = { exercises: result?.exercises ?? 0, questions: result?.questions.size ?? 0 };
  const nothing = !count.exercises && !count.questions;
  const types = CONVERT_TYPES.map((value) => ({ value, label: t(`examPaper.types.${value}`) }));

  const question = (item: WrittenQuestion): ReactNode => {
    const choice = choices[item.key];
    const refused = writtenQuestion(reading.paper, item, choice)?.refused;
    const { points: given, pointsFrom } = scores.get(item.key)!;
    // Without points of its own, its sub-questions carry them; or its exercise had none left for it.
    const hint = pointsFrom === 'written' ? !given && 'subs' : pointsFrom;
    const placed = result?.questions.get(item.key);
    const name = placed && names.get(placed.id);
    const under = item.end > item.firstEnd && !NEEDS_ITS_WORDS.has(choice.type);
    return (
      <li key={item.key} data-written={item.key} className={cn('rounded-md border p-2', item.head && 'ms-5', shown === item.key && 'border-primary bg-primary/5')}>
        <div className="flex min-w-0 items-start gap-2">
          <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" checked={choice.on} aria-label={`${item.label} ${item.words}`.trim()}
            onChange={(event) => change(item.key, { on: event.target.checked })} />
          <button type="button" onClick={() => show(item.key)} title={t('examPaper.exercises.show')}
            className={cn('min-w-0 flex-1 rounded-sm text-start text-sm focus-visible:outline-2 focus-visible:outline-primary', !choice.on && 'text-muted-foreground')}>
            {/* As written: its own number, then its instruction. */}
            <span dir="auto" className="line-clamp-2 break-words">{item.label && <span className="font-semibold">{item.label} </span>}{item.words}</span>
          </button>
          {name && <span className="shrink-0 rounded bg-muted px-1.5 text-xs font-medium tabular-nums" title={t('examPaper.exercises.newNumber')}>{name}</span>}
        </div>
        {choice.on && (
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 ps-6">
            <SelectField className="h-8 w-40 text-xs" aria-label={t('examPaper.convert.type')} value={choice.type} options={types}
              onValue={(type) => change(item.key, { type, ...(NEEDS_ITS_WORDS.has(type) ? { whole: true } : {}) })} />
            <label className="flex items-center gap-1.5 text-xs">
              <span>{t('examPaper.convert.points')}</span>
              <NumberField className="h-8 w-14 px-1 text-center" value={given} step={0.5} min={0} max={EXAM_PAPER_LIMITS.points}
                onValue={(value) => { const points = roundPoints(value); if (points !== given) change(item.key, { points, typed: true }); }} />
              {hint && <span className={hint === 'uneven' ? 'font-medium text-amber-700 dark:text-amber-400' : 'text-muted-foreground'}>{t(`examPaper.exercises.points.${hint}`)}</span>}
            </label>
            {under && (
              <label className="flex cursor-pointer items-center gap-1.5 text-xs" title={t('examPaper.exercises.instructionHint')}>
                <input type="checkbox" className="accent-primary" checked={!choice.whole} onChange={(event) => change(item.key, { whole: !event.target.checked })} />
                {t('examPaper.exercises.instruction')}
              </label>
            )}
            {refused && <p role="alert" className="w-full text-xs text-destructive">{t(`examPaper.convert.refused.${refused.reason}`, 'max' in refused ? { max: refused.max } : {})}</p>}
          </div>
        )}
      </li>
    );
  };

  return (
    <DialogContent className="flex max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-5xl flex-col gap-4 overflow-hidden rounded-xl p-4 sm:p-6">
      <DialogHeader className="flex-row items-start gap-3 text-start">
        <ListChecks className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 space-y-1">
          <DialogTitle>{t('examPaper.exercises.title')}</DialogTitle>
          <DialogDescription className="flex items-start gap-1.5">
            <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />{t('examPaper.exercises.local')}
          </DialogDescription>
        </div>
      </DialogHeader>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto md:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] md:overflow-hidden">
        <div className="min-w-0 space-y-3 md:overflow-y-auto md:pe-1">
          {frames > 0 && (
            <Option checked={framed} onChange={(on) => { setFramed(on); setChanged({}); setShown(null); }}
              label={t('examPaper.exercises.framed', { count: frames })} hint={t('examPaper.exercises.framedHint')} />
          )}
          {restarts && <Option checked={restart} onChange={setRestart} label={t('examPaper.exercises.restart')} hint={t('examPaper.exercises.restartHint')} />}
          {reading.hiddenPoints && <Option checked={showPoints} onChange={setShowPoints} label={t('examPaper.exercises.showPoints')} hint={t('examPaper.exercises.showPointsHint')} />}

          <ScoringChoice scoring={scoring} paper={paper} />

          {reading.items.length > 0 ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <p aria-live="polite" className="tabular-nums">
                  <span className="font-semibold">{t('examPaper.exercises.found', count)}</span>
                  {result && <span className="text-muted-foreground"> · {t('examPaper.convert.score', { before: score(paperPoints(paper)), after: scoring.scores && scoring.chosen === 'part' ? scoresLine(scoring.scores.separate, paper) : score(scoredPoints(result.paper)) })}</span>}
                </p>
                <span className="flex gap-1">
                  <NButton type="button" size="sm" variant="outline" autoLoading={false} onClick={() => tickAll(true)}>{t('examPaper.exercises.all')}</NButton>
                  <NButton type="button" size="sm" variant="outline" autoLoading={false} onClick={() => tickAll(false)}>{t('examPaper.exercises.nothing')}</NButton>
                </span>
              </div>
              <ul className="space-y-1.5">
                {reading.items.map((item) => (item.kind === 'question' ? question(item) : (
                  <li key={item.key} data-written={item.key} className="pt-1.5">
                    <label className="flex min-w-0 cursor-pointer items-center gap-2 rounded-md bg-muted/70 px-2 py-1.5 text-sm">
                      <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={choices[item.key].on} onChange={(event) => change(item.key, { on: event.target.checked })} />
                      <span dir="auto" className={cn('min-w-0 flex-1 truncate font-semibold', !choices[item.key].on && 'text-muted-foreground')} title={item.title}>{item.title}</span>
                      {item.planned !== undefined && <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{t('examPaper.exercises.planned', { points: score(item.planned) })}</span>}
                    </label>
                  </li>
                )))}
              </ul>
            </>
          ) : <p className="rounded-md border p-3 text-sm text-muted-foreground">{t('examPaper.exercises.none')}</p>}

          <Option checked={suggesting} onChange={setSuggesting} label={t('examPaper.suggestions.on')} hint={t('examPaper.suggestions.onHint')} />

          {typeof outcome === 'string' && (
            <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
              {t(`examPaper.exercises.refused.${outcome}`, { max: outcome === 'parts' ? EXAM_PAPER_LIMITS.parts : EXAM_PAPER_LIMITS.questions })}
            </p>
          )}
          {count.questions > 0 && (
            <section className="space-y-1.5 rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold"><AlertTriangle className="size-4 shrink-0" aria-hidden />{t('examPaper.convert.changes')}</h3>
              <ul className="list-disc space-y-1 ps-5 text-sm">
                {reading.items.some((item) => item.kind === 'question' && choices[item.key].on && scores.get(item.key)?.pointsFrom === 'uneven') && <li data-uneven-points>{t('examPaper.exercises.uneven')}</li>}
                <li>{t('examPaper.exercises.look')}</li>
                {notes.breaks > 0 && <li>{t('examPaper.convert.note.laterBreak')}</li>}
                {notes.linear.map((text) => <li key={text} dir="auto">{t('examPaper.convert.note.linearMath', { text })}</li>)}
              </ul>
            </section>
          )}
        </div>

        <section className="flex min-h-[18rem] flex-col overflow-hidden rounded-lg border bg-muted/70" aria-label={t('examPaper.word.preview')}>
          <h3 className="flex shrink-0 items-center justify-between gap-2 border-b bg-card px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t('examPaper.word.preview')}
            {result && pageCount !== null && <span className="normal-case tracking-normal tabular-nums" data-written-pages={pageCount}>{t('examPaper.preview.pages', { count: pageCount })}</span>}
          </h3>
          <div ref={previewBox} data-written-preview className="min-h-0 flex-1 overflow-auto">
            {result && (
              <div className="relative mx-auto w-fit">
                {/* An outline takes no room: the pages stay those that print. */}
                {marked && <style>{`[data-written-preview] ${marked}{outline:2px solid var(--primary);outline-offset:4px;border-radius:4px}`}</style>}
                <PaperPages paper={result.paper} logo={logo ?? null} ministry={ministry ?? null} zoom={zoom} onPages={onPages} />
              </div>
            )}
          </div>
        </section>
      </div>

      <DialogFooter className="gap-2">
        <NButton type="button" variant="outline" autoLoading={false} onClick={onClose}>{t('examPaper.convert.cancel')}</NButton>
        <NButton type="button" autoLoading={false} disabled={!result || nothing} onClick={() => { if (result) onApply(result); }}>{t('examPaper.exercises.confirm')}</NButton>
      </DialogFooter>
    </DialogContent>
  );
}
