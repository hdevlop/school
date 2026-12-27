'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NButton, cn } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { EXAM_PAPER_IMPORT_LIMITS, EXAM_PAPER_LIMITS, type ExamPaper, type ExamPaperImport, type ExamPaperImportRequest, type ExamPaperScoring } from '@sms/contracts';
import { documentBlockId } from '../adapter/schoolHost';
import { formatPoints, paperPoints, partScore, scalePaperPoints, scoredPoints, separateScores } from '../config/examPaperModel';
import { certainItems, convertWriting, readConversion, withConversion, type Conversion, type ConvertItem } from '../config/paperConvert';
import type { ImportStep } from '../config/paperImport';
import { withWordPictures, writingPaper } from '../config/paperImportWord';
import { sheetWidthPx } from '../config/paperPage';
import { BLOCK } from '../config/paperPages';
import { ImportProgress, readProblem } from './ImportProgress';

// Loaded once there is a page to show: najm-editor and the paper's pages.
const PaperPages = dynamic(() => import('./PaperDocument').then((module) => module.PaperPages), { ssr: false });

type Props = {
  open: boolean;
  paper: ExamPaper;
  logo?: string | null;
  ministry?: string | null;
  read: (body: ExamPaperImportRequest) => Promise<ExamPaperImport>;
  onClose: () => void;
  onApply: (paper: ExamPaper, questions: number) => void;
};

const PREVIEW_ZOOM = 0.55;
/** The room najm-editor leaves around its pages, both sides together: the box has none of its own. */
const PREVIEW_PADDING_PX = 34;
/** The problems the import words in its own terms (« 8 Mo au plus »), said here of the writing. */
const OWN_PROBLEMS = new Set(['tooLarge', 'nothing']);

/**
 * The paper's writing read by the AI and proposed as the editor's own
 * questions, one by one, beside the pages they would print. Those it is sure of
 * are ticked; the others say why and stay as written unless the teacher ticks
 * them. Nothing changes until it is confirmed; then it is one change to undo.
 */
export function AiConvertDialog({ open, ...props }: Props) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) props.onClose(); }}>
      {open && <AiConvertContent {...props} />}
    </Dialog>
  );
}

function AiConvertContent({ paper, logo, ministry, read, onClose, onApply }: Omit<Props, 'open'>) {
  const { t } = useTranslation();
  const [step, setStep] = useState<ImportStep | null>('prepare');
  const [times, setTimes] = useState(() => ({ startedAt: Date.now(), readAt: Date.now() }));
  const [problem, setProblem] = useState<string | null>(null);
  const [conversion, setConversion] = useState<Conversion | null>(null);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [showPoints, setShowPoints] = useState(true);
  const [scoring, setScoring] = useState<ExamPaperScoring>('part');
  const [shown, setShown] = useState<string | null>(null);

  const start = async (fresh: boolean) => {
    setStep('prepare');
    setTimes({ startedAt: Date.now(), readAt: Date.now() });
    setProblem(null);
    setConversion(null);
    setShown(null);
    try {
      const writing = convertWriting(paper);
      if (!writing) { setStep(null); setProblem('nothing'); return; }
      if (writing.text.length > EXAM_PAPER_IMPORT_LIMITS.text) { setStep(null); setProblem('tooLarge'); return; }
      const sent = await writingPaper(writing);
      setStep('read');
      setTimes((current) => ({ ...current, readAt: Date.now() }));
      const answer = await read({ language: paper.language, text: sent.text, ...(sent.seen.length ? { pictures: sent.seen } : {}), ...(fresh ? { fresh: true } : {}) });
      setStep('add');
      const next = readConversion(writing, sent.pictures.length ? await withWordPictures(answer, sent) : answer);
      if (!next.items.some((item) => item.questions.length)) { setStep(null); setProblem('nothing'); return; }
      setConversion(next);
      setChosen(certainItems(next));
      setStep(null);
    } catch (error) {
      setStep(null);
      setProblem(readProblem(error));
    }
  };
  const started = useRef(false);
  const begin = useEffectEvent(() => { void start(false); });
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    begin();
  }, []);

  const outcome = useMemo(() => (conversion ? withConversion(conversion, chosen, { showPoints: conversion.hiddenPoints && showPoints }) : null), [conversion, chosen, showPoints]);
  const converted = outcome && typeof outcome !== 'string' ? outcome : null;
  // Groups with scores of their own that are not the exam's total together: the teacher says which it is.
  const scores = useMemo(() => {
    const separate = converted && !converted.header.scoring ? separateScores(converted) : null;
    if (!converted || !separate) return null;
    const total = converted.header.totalPoints;
    const together = scalePaperPoints(converted, total);
    return {
      total, separate, together: scoredPoints(together) === total ? together.parts.map((part) => partScore(together, part)) : null,
      papers: { part: { ...converted, header: { ...converted.header, scoring: 'part' as const } }, paper: together },
    };
  }, [converted]);
  const chosenScoring = scores?.together ? scoring : 'part';
  const result = scores ? scores.papers[chosenScoring] : converted;
  const pointsOf = useMemo(() => new Map(result?.parts.flatMap((part) => part.questions.map((question) => [question.id, question.points] as const))), [result]);
  const items = conversion?.items.filter((item) => item.questions.length) ?? [];
  const taken = items.filter((item) => chosen.has(item.key));
  const questions = taken.reduce((sum, item) => sum + item.questions.length, 0);
  const left = items.reduce((sum, item) => sum + item.questions.length, 0) - questions;
  const score = (value: number) => formatPoints(value, paper.language);
  const scoresOf = (values: readonly number[]) => values.map(score).join(' + ');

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
  /** Where the pages draw an item's first question. */
  const placeOn = (item: ConvertItem) => `.ne-page [data-block="${documentBlockId(BLOCK.question(item.questions[0].id))}"]`;
  const show = (item: ConvertItem) => {
    setShown(item.key);
    box.current?.querySelector(placeOn(item))?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  const marked = taken.find((item) => item.key === shown);
  const tick = (key: string, on: boolean) => setChosen((current) => {
    const next = new Set(current);
    if (on) next.add(key); else next.delete(key);
    return next;
  });

  const row = (item: ConvertItem) => {
    const on = chosen.has(item.key);
    const words = item.questions[0].prompt.split('\n')[0];
    return (
      <li key={item.key} data-converted={item.key} className={cn('rounded-md border p-2', shown === item.key && 'border-primary bg-primary/5')}>
        <div className="flex min-w-0 items-start gap-2">
          <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" checked={on} aria-label={words} onChange={(event) => tick(item.key, event.target.checked)} />
          <button type="button" onClick={() => show(item)} disabled={!on} title={on ? t('examPaper.exercises.show') : undefined}
            className={cn('grid min-w-0 flex-1 gap-1 rounded-sm text-start text-sm focus-visible:outline-2 focus-visible:outline-primary', !on && 'text-muted-foreground')}>
            {item.questions.map((question) => (
              <span key={question.id} className={cn('grid min-w-0', question.sub && 'ps-4')}>
                <span dir="auto" className="line-clamp-2 break-words">{question.prompt.split('\n')[0] || t(`examPaper.types.${question.type}`)}</span>
                {on && <span className="text-xs text-muted-foreground">{t(`examPaper.types.${question.type}`)}{(pointsOf.get(question.id) ?? question.points) > 0 && ` · ${t('examPaper.exercises.planned', { points: score(pointsOf.get(question.id) ?? question.points) })}`}</span>}
              </span>
            ))}
          </button>
          {!on && <span className="shrink-0 rounded bg-muted px-1.5 text-xs font-medium text-muted-foreground">{t('examPaper.aiConvert.asWritten')}</span>}
        </div>
        {item.doubt && (
          <p className="mt-1.5 flex items-start gap-1.5 ps-6 text-xs text-amber-800 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />{t(`examPaper.aiConvert.doubt.${item.doubt}`)}
          </p>
        )}
      </li>
    );
  };

  return (
    <DialogContent className={cn('flex max-h-[92dvh] w-[calc(100%-1.5rem)] flex-col gap-4 overflow-hidden rounded-xl p-4 sm:p-6', conversion ? 'max-w-5xl' : 'max-w-xl')}>
      <DialogHeader className="flex-row items-start gap-3 text-start">
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Sparkles className="size-5" /></span>
        <div className="grid min-w-0 gap-1">
          <DialogTitle>{t('examPaper.aiConvert.title')}</DialogTitle>
          <DialogDescription>{t('examPaper.aiConvert.description')}</DialogDescription>
        </div>
      </DialogHeader>

      {step && <ImportProgress step={step} startedAt={times.startedAt} readAt={times.readAt} steps="examPaper.aiConvert.steps" />}
      {problem && (
        <p role="alert" className="flex gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />{t(OWN_PROBLEMS.has(problem) ? `examPaper.aiConvert.problems.${problem}` : `examPaper.paste.problems.${problem}`)}
        </p>
      )}
      {!conversion && (
        <p className="flex gap-2 text-xs text-muted-foreground"><ShieldCheck className="size-4 shrink-0" aria-hidden />{t('examPaper.aiConvert.privacy')}</p>
      )}

      {conversion && (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto md:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] md:overflow-hidden">
          <div className="min-w-0 space-y-3 md:overflow-y-auto md:pe-1">
            <p aria-live="polite" className="text-sm tabular-nums">
              <span className="font-semibold">{t('examPaper.aiConvert.found', { questions, left })}</span>
              {result && <span className="text-muted-foreground"> · {t('examPaper.convert.score', { before: score(paperPoints(paper)), after: scores && chosenScoring === 'part' ? scoresOf(scores.separate) : score(scoredPoints(result)) })}</span>}
            </p>
            {conversion.hiddenPoints && (
              <label className="flex min-w-0 cursor-pointer items-start gap-2 rounded-md border p-2.5 text-sm">
                <input type="checkbox" className="mt-0.5 accent-primary" checked={showPoints} onChange={(event) => setShowPoints(event.target.checked)} />
                <span className="grid min-w-0 gap-0.5">
                  <span>{t('examPaper.exercises.showPoints')}</span>
                  <span className="text-xs text-muted-foreground">{t('examPaper.exercises.showPointsHint')}</span>
                </span>
              </label>
            )}
            {scores && (
              <fieldset className="grid min-w-0 gap-2 rounded-md border border-primary/40 bg-primary/5 p-2.5 text-sm" data-scoring={chosenScoring}>
                <legend className="px-1 font-semibold">{t('examPaper.aiConvert.scoring.title')}</legend>
                <p className="text-xs text-muted-foreground">{t('examPaper.aiConvert.scoring.why', { scores: scoresOf(scores.separate), total: score(scores.total) })}</p>
                {(['part', 'paper'] as const).map((value) => {
                  const values = value === 'part' ? scores.separate : scores.together;
                  return (
                    <label key={value} className={cn('flex min-w-0 items-start gap-2', values ? 'cursor-pointer' : 'opacity-60')}>
                      <input type="radio" name="ai-convert-scoring" className="mt-0.5 accent-primary" value={value} disabled={!values} checked={chosenScoring === value} onChange={() => setScoring(value)} />
                      <span className="grid min-w-0 gap-0.5">
                        <span>{t(`examPaper.aiConvert.scoring.${value}`, { scores: scoresOf(values ?? []), total: score(scores.total) })}</span>
                        <span className="text-xs text-muted-foreground">{values ? t(`examPaper.aiConvert.scoring.${value}Hint`, { scores: scoresOf(values), total: score(scores.total) }) : t('examPaper.aiConvert.scoring.cannot')}</span>
                      </span>
                    </label>
                  );
                })}
              </fieldset>
            )}
            <ul className="space-y-1.5">
              {conversion.items.flatMap((item) => [
                item.title === null ? null : <li key={`${item.key}:title`} dir="auto" className="truncate rounded-md bg-muted/70 px-2 py-1.5 text-sm font-semibold" title={item.title}>{item.title}</li>,
                item.questions.length ? row(item) : null,
              ])}
            </ul>
            {conversion.unplaced > 0 && <p className="text-xs text-muted-foreground">{t('examPaper.aiConvert.unplaced', { count: conversion.unplaced })}</p>}
            {typeof outcome === 'string' && (
              <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
                {t(`examPaper.exercises.refused.${outcome}`, { max: outcome === 'parts' ? EXAM_PAPER_LIMITS.parts : EXAM_PAPER_LIMITS.questions })}
              </p>
            )}
            <section className="space-y-1.5 rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold"><AlertTriangle className="size-4 shrink-0" aria-hidden />{t('examPaper.convert.changes')}</h3>
              <ul className="list-disc space-y-1 ps-5 text-sm">
                <li>{t('examPaper.aiConvert.look')}</li>
                <li>{t('examPaper.aiConvert.check')}</li>
              </ul>
            </section>
          </div>

          <section className="flex min-h-[18rem] flex-col overflow-hidden rounded-lg border bg-muted/70" aria-label={t('examPaper.word.preview')}>
            <h3 className="flex shrink-0 items-center justify-between gap-2 border-b bg-card px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t('examPaper.word.preview')}
              {result && pageCount !== null && <span className="normal-case tracking-normal tabular-nums" data-convert-pages={pageCount}>{t('examPaper.preview.pages', { count: pageCount })}</span>}
            </h3>
            <div ref={previewBox} data-convert-preview className="min-h-0 flex-1 overflow-auto">
              {result && (
                <div className="relative mx-auto w-fit">
                  {/* An outline takes no room: the pages stay those that print. */}
                  {marked && <style>{`[data-convert-preview] ${placeOn(marked)}{outline:2px solid var(--primary);outline-offset:4px;border-radius:4px}`}</style>}
                  <PaperPages paper={result} logo={logo ?? null} ministry={ministry ?? null} zoom={zoom} onPages={onPages} />
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      <DialogFooter className="gap-2">
        <NButton type="button" variant="outline" autoLoading={false} onClick={onClose}>{t('examPaper.convert.cancel')}</NButton>
        {!step && (
          <NButton type="button" variant="outline" autoLoading={false} onClick={() => void start(!problem)}>
            <RefreshCw className="size-4" aria-hidden />{t('examPaper.aiConvert.again')}
          </NButton>
        )}
        {conversion && (
          <NButton type="button" autoLoading={false} disabled={!result || !questions} onClick={() => { if (result) onApply(result, questions); }}>{t('examPaper.aiConvert.confirm')}</NButton>
        )}
      </DialogFooter>
    </DialogContent>
  );
}
