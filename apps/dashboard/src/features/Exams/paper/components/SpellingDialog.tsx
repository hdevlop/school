'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, RotateCw, SpellCheck2 } from 'lucide-react';
import { cn, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NButton, NLoadingState } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { ExamPaper, SpellcheckIssue, SpellcheckMatch, SpellcheckText } from '@sms/contracts';
import {
  afterCorrection, afterIgnoringWord, findingContext, spellFields, spellFindings, spellRequest, type SpellFinding, type SpellPlace,
} from '../config/paperSpelling';

type Props = {
  open: boolean;
  onClose: () => void;
  /** The paper as written now, read when the check starts. */
  paper: () => ExamPaper;
  check: (texts: SpellcheckText[]) => Promise<SpellcheckMatch[]>;
  /** Applies a correction; false when the text changed since the check. */
  onCorrect: (finding: SpellFinding, replacement: string) => boolean;
  /** Shows where a finding is in the editor. */
  onShow: (place: SpellPlace) => void;
};

type State =
  | { step: 'checking' }
  | { step: 'failed' }
  | { step: 'done'; findings: SpellFinding[]; total: number };

const ISSUE_TONE: Record<SpellcheckIssue, string> = {
  spelling: 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200',
  grammar: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200',
  typography: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-200',
};

const UNDERLINE: Record<SpellcheckIssue, string> = {
  spelling: 'decoration-red-500',
  grammar: 'decoration-amber-500',
  typography: 'decoration-sky-500',
};

function usePlaceLabel() {
  const { t } = useTranslation();
  return (place: SpellPlace) => {
    switch (place.kind) {
      case 'text': return t(`examPaper.spelling.place.text.${place.field}`);
      case 'part': return t('examPaper.spelling.place.part', { number: place.index + 1 });
      case 'question': return t('examPaper.spelling.place.question', { number: place.number, field: t(`examPaper.spelling.place.field.${place.field}`) });
    }
  };
}

function FindingRow({ finding, onCorrect, onIgnore, onShow }: {
  finding: SpellFinding;
  onCorrect: (replacement: string) => void;
  onIgnore: () => void;
  onShow: () => void;
}) {
  const { t } = useTranslation();
  const placeLabel = usePlaceLabel();
  const context = findingContext(finding);
  return (
    <li className="grid gap-2 rounded-lg border p-3">
      <div className="flex items-center gap-2 text-xs">
        <span className={cn('rounded px-1.5 py-0.5 font-semibold', ISSUE_TONE[finding.issue])}>{t(`examPaper.spelling.issue.${finding.issue}`)}</span>
        <span className="min-w-0 flex-1 truncate text-muted-foreground">{placeLabel(finding.field.place)}</span>
        <button type="button" onClick={onShow} className="shrink-0 font-semibold text-primary hover:underline">
          {t('examPaper.spelling.show')} <span className="rtl:hidden">→</span><span className="hidden rtl:inline">←</span>
        </button>
      </div>
      <p dir="auto" className="text-sm leading-relaxed">
        {context.before}
        <mark className={cn('rounded-sm bg-transparent font-semibold text-foreground underline decoration-wavy decoration-2 underline-offset-4', UNDERLINE[finding.issue])}>
          {context.word || ' '}
        </mark>
        {context.after}
      </p>
      <p dir="auto" className="text-xs text-muted-foreground">{finding.message}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {finding.replacements.map((replacement, index) => (
          <button key={`${index}:${replacement}`} type="button" dir="auto" onClick={() => onCorrect(replacement)}
            className="rounded-md border border-green-300 bg-green-50 px-2 py-1 text-sm font-medium text-green-800 hover:bg-green-100 dark:border-green-900 dark:bg-green-950/40 dark:text-green-200 dark:hover:bg-green-950">
            {replacement || <span className="italic">{t('examPaper.spelling.remove')}</span>}
          </button>
        ))}
        {!finding.replacements.length && <span className="text-xs text-muted-foreground">{t('examPaper.spelling.noSuggestion')}</span>}
        <button type="button" onClick={onIgnore} className="ms-auto rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground">
          {t('examPaper.spelling.ignore')}
        </button>
      </div>
    </li>
  );
}

/**
 * The paper's spelling and grammar, checked when the dialog opens: each
 * finding where it is, with the corrections offered. Nothing changes until
 * the teacher picks one; a correction can be undone like any edit.
 */
export function SpellingDialog({ open, onClose, paper, check, onCorrect, onShow }: Props) {
  const { t } = useTranslation();
  const [state, setState] = useState<State>({ step: 'checking' });
  // Typography (spaces, punctuation) misfires on punctuation exercises: shown on request only.
  const [showTypography, setShowTypography] = useState(false);
  const run = useRef(0);
  // Read when a check starts: the builder hands new functions on every render.
  const source = useRef({ paper, check });
  useEffect(() => { source.current = { paper, check }; });

  const start = useCallback(async () => {
    const current = ++run.current;
    setState({ step: 'checking' });
    const written = source.current.paper();
    const fields = spellFields(written);
    try {
      const matches = fields.length ? await source.current.check(spellRequest(written, fields)) : [];
      if (current !== run.current) return;
      const findings = spellFindings(fields, matches);
      setState({ step: 'done', findings, total: findings.length });
    } catch {
      if (current === run.current) setState({ step: 'failed' });
    }
  }, []);

  useEffect(() => {
    if (open) void start();
    else run.current++;
  }, [open, start]);

  const findings = state.step === 'done' ? state.findings : [];
  const typography = findings.filter((finding) => finding.issue === 'typography').length;
  const shown = showTypography ? findings : findings.filter((finding) => finding.issue !== 'typography');
  const update = (next: SpellFinding[]) => setState((current) => (current.step === 'done' ? { ...current, findings: next } : current));
  const correct = (finding: SpellFinding, replacement: string) => {
    if (onCorrect(finding, replacement)) update(afterCorrection(findings, finding, replacement));
    else update(findings.filter((item) => item.field.key !== finding.field.key));
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="flex max-h-[90dvh] max-w-2xl flex-col gap-4">
        <DialogHeader className="flex-row items-center gap-3 text-start">
          <span aria-hidden className={cn(
            'flex size-10 shrink-0 items-center justify-center rounded-lg',
            state.step === 'done' && !shown.length ? 'bg-green-100 text-green-700 dark:bg-green-950/60 dark:text-green-300' : 'bg-primary/10 text-primary',
          )}>
            {state.step === 'done' && !shown.length ? <CheckCircle2 className="size-5" /> : <SpellCheck2 className="size-5" />}
          </span>
          <div className="grid gap-1">
            <DialogTitle>
              {state.step === 'done' && shown.length ? t('examPaper.spelling.found', { count: shown.length }) : t('examPaper.spelling.title')}
            </DialogTitle>
            <DialogDescription>{t('examPaper.spelling.description')}</DialogDescription>
          </div>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {state.step === 'checking' && <NLoadingState surface="panel" className="min-h-40" label={t('examPaper.spelling.checking')} />}
          {state.step === 'failed' && (
            <p className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
              <AlertTriangle className="size-4 shrink-0" aria-hidden />{t('examPaper.spelling.failed')}
            </p>
          )}
          {state.step === 'done' && typography > 0 && (
            <button type="button" aria-pressed={showTypography} onClick={() => setShowTypography((current) => !current)}
              className="mb-2 rounded-md border px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground">
              {showTypography ? t('examPaper.spelling.hideTypography') : t('examPaper.spelling.showTypography', { count: typography })}
            </button>
          )}
          {state.step === 'done' && !shown.length && (
            <p className="rounded-lg border border-green-200 bg-green-50 px-3 py-2.5 text-sm text-green-800 dark:border-green-900 dark:bg-green-950/40 dark:text-green-200">
              {state.total ? t('examPaper.spelling.allDone') : t('examPaper.spelling.clean')}
            </p>
          )}
          {shown.length > 0 && (
            <ul className="grid gap-2">
              {shown.map((finding) => (
                <FindingRow key={finding.id} finding={finding}
                  onCorrect={(replacement) => correct(finding, replacement)}
                  onIgnore={() => update(afterIgnoringWord(findings, finding))}
                  onShow={() => onShow(finding.field.place)} />
              ))}
            </ul>
          )}
        </div>

        <DialogFooter className="gap-2">
          <NButton type="button" variant="outline" autoLoading={false} onClick={() => void start()} disabled={state.step === 'checking'}>
            <RotateCw className="size-4" aria-hidden />{t('examPaper.spelling.again')}
          </NButton>
          <NButton type="button" autoLoading={false} onClick={onClose}>{t('examPaper.spelling.close')}</NButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
