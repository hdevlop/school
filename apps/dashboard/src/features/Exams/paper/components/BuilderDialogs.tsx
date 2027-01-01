'use client';

import { Fragment } from 'react';
import { AlertTriangle, CheckCircle2, FileCheck2, Files, Keyboard, ListOrdered, Printer, Scale, Send, Users } from 'lucide-react';
import { cn, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NButton } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { EXAM_PAPER_LIMITS } from '@sms/contracts';
import type { PaperIssue, QuestionIssue } from '../config/examPaperModel';

function DialogIcon({ tone, children }: { tone: 'primary' | 'warning' | 'success'; children: React.ReactNode }) {
  const tones = { primary: 'bg-primary/10 text-primary', warning: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300', success: 'bg-green-100 text-green-700 dark:bg-green-950/60 dark:text-green-300' };
  return <span aria-hidden className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${tones[tone]}`}>{children}</span>;
}

// ---------------------------------------------------------------------------

type PublishProps = {
  open: boolean;
  onClose: () => void;
  issues: PaperIssue[];
  points: number;
  total: number;
  /** "CE6 - A, B". */
  targets: string;
  questions: number;
  pages: number;
  /** The questions the answer key answers whole, and in part. */
  keyed: number;
  partialKey: number;
  publishing: boolean;
  onFix: (issue: PaperIssue) => void;
  onPublish: () => void;
};

/** A warning in words; a question's with `codes` only, when given (the checklist's groups part them). */
export function useIssueLine() {
  const { t } = useTranslation();
  return (issue: PaperIssue, codes?: readonly QuestionIssue[]) => {
    switch (issue.kind) {
      case 'correction': return t('examPaper.publish.issues.correction', { text: `\u2068${issue.text}\u2069` });
      case 'text': return t('examPaper.publish.issues.text');
      case 'empty': return t('examPaper.publish.issues.empty');
      case 'total': return t('examPaper.publish.issues.total', { points: issue.points, expected: issue.expected });
      case 'part': return t('examPaper.publish.issues.part', { name: issue.title.trim() || t('examPaper.part.untitled', { number: issue.index + 1 }), points: issue.points, planned: issue.planned });
      case 'group': return t('examPaper.publish.issues.group', { number: issue.number, points: issue.points, planned: issue.planned });
      case 'mark': return t('examPaper.publish.issues.mark', { text: issue.text.length > 40 ? `${issue.text.slice(0, 40)}…` : issue.text });
      case 'scale': return t(issue.added ? 'examPaper.publish.issues.scaleAdded' : 'examPaper.publish.issues.scale', { text: `\u2068${issue.text.length > 40 ? `${issue.text.slice(0, 40)}…` : issue.text}\u2069`, written: issue.written, expected: issue.expected });
      case 'question': return t('examPaper.publish.issues.question', { number: issue.number, missing: (codes ?? issue.issues).map((code) => t(`examPaper.issues.${code}`)).join(', ') });
      case 'key': return t('examPaper.publish.issues.key', { number: issue.number, answered: issue.answered, rows: issue.rows });
    }
  };
}

/** What is left to check, a line each, with the way to it. */
function IssueList({ issues, onFix }: { issues: PaperIssue[]; onFix?: (issue: PaperIssue) => void }) {
  const { t } = useTranslation();
  const line = useIssueLine();
  return (
    <ul className="grid gap-1.5">
      {issues.map((issue, index) => (
        <li key={index} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
          <AlertTriangle className={cn('size-4 shrink-0', issue.kind === 'correction' ? 'text-destructive' : 'text-amber-600')} aria-hidden />
          <span className={cn('min-w-0 flex-1', issue.kind === 'correction' && 'font-semibold text-destructive')}>{line(issue)}</span>
          {onFix && <button type="button" onClick={() => onFix(issue)} className="shrink-0 text-xs font-semibold text-primary hover:underline">
            {t('examPaper.publish.fix')} <span className="rtl:hidden">→</span><span className="hidden rtl:inline">←</span>
          </button>}
        </li>
      ))}
    </ul>
  );
}

/**
 * What is published, at a glance: the classes it goes to, its marks against
 * the exam's total, its questions and pages (the team prints them for each
 * pupil), and how much of it the answer key answers.
 */
function PublishSummary({ issues, points, total, targets, questions, pages, keyed, partialKey }:
  Pick<PublishProps, 'issues' | 'points' | 'total' | 'targets' | 'questions' | 'pages' | 'keyed' | 'partialKey'>) {
  const { t } = useTranslation();
  const rows = [
    { Icon: Users, label: t('examPaper.publish.summary.classes'), value: targets.trim() || '—' },
    ...(questions ? [{ Icon: Scale, label: t('examPaper.publish.summary.marks'), value: t('examPaper.publish.summary.marksValue', { points, total }),
      warn: issues.some((issue) => issue.kind === 'total') }] : []),
    { Icon: ListOrdered, label: t('examPaper.publish.summary.questions'), value: String(questions) },
    { Icon: Files, label: t('examPaper.publish.summary.pages'), value: String(pages) },
    ...(questions ? [{ Icon: FileCheck2, label: t('examPaper.preview.answerKey'), warn: partialKey > 0,
      value: partialKey > 0
        ? t('examPaper.publish.summary.keyValuePartial', { keyed, partial: partialKey, total: questions })
        : t('examPaper.publish.summary.keyValue', { keyed, total: questions }) }] : []),
  ];
  return (
    <dl aria-label={t('examPaper.publish.summary.label')} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 rounded-lg border bg-muted/40 px-3 py-2.5 text-sm">
      {rows.map(({ Icon, label, value, warn }) => (
        <Fragment key={label}>
          <dt className="flex items-center gap-2 text-muted-foreground"><Icon className="size-4 shrink-0" aria-hidden />{label}</dt>
          <dd dir="auto" className={cn('min-w-0 break-words text-start font-medium', warn && 'text-amber-700 dark:text-amber-300')}>{value}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

/** Publishing always asks first: what goes out and to whom, then what is left to check, or that everything is ready. */
export function PublishDialog({ open, onClose, issues, points, total, targets, questions, pages, keyed, partialKey, publishing, onFix, onPublish }: PublishProps) {
  const { t } = useTranslation();
  const ready = issues.length === 0;

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !publishing) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-lg gap-4 overflow-y-auto">
        <DialogHeader className="flex-row items-center gap-3 text-start">
          <DialogIcon tone={ready ? 'success' : 'warning'}>{ready ? <CheckCircle2 className="size-5" /> : <AlertTriangle className="size-5" />}</DialogIcon>
          <div className="grid gap-1">
            <DialogTitle className={ready ? undefined : 'text-amber-700 dark:text-amber-300'}>
              {ready ? t('examPaper.publish.readyTitle') : t('examPaper.publish.issuesTitle', { count: issues.length })}
            </DialogTitle>
            <DialogDescription>{t('examPaper.publish.description')}</DialogDescription>
          </div>
        </DialogHeader>
        <PublishSummary issues={issues} points={points} total={total} targets={targets} questions={questions} pages={pages} keyed={keyed} partialKey={partialKey} />
        {ready ? (
          <p className="rounded-lg border border-green-200 bg-green-50 px-3 py-2.5 text-sm text-green-800 dark:border-green-900 dark:bg-green-950/40 dark:text-green-200">
            {t('examPaper.publish.allGood')}
          </p>
        ) : <IssueList issues={issues} onFix={onFix} />}
        <DialogFooter className="gap-2">
          <NButton type="button" variant="outline" autoLoading={false} onClick={onClose} disabled={publishing}>{t('examPaper.publish.back')}</NButton>
          <NButton type="button" variant={ready ? 'default' : 'secondary'} loading={publishing} onClick={onPublish}>
            {!ready ? t('examPaper.publish.anyway') : <><Send className="size-4" aria-hidden />{t('examPaper.publish.confirm', { targets })}</>}
          </NButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Printing a paper with something left to check asks first, as publishing
 * does: an empty question or a total that does not add up is printed on
 * paper for the whole class. A complete paper prints without asking.
 */
export function PrintCheckDialog({ open, onClose, issues, answerKey, onFix, onPrint }: {
  open: boolean;
  onClose: () => void;
  issues: PaperIssue[];
  /** The answer key is being printed, not the pupils' paper. */
  answerKey: boolean;
  /** Absent for a reader, who has nothing to correct. */
  onFix?: (issue: PaperIssue) => void;
  onPrint: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-lg gap-4 overflow-y-auto">
        <DialogHeader className="flex-row items-center gap-3 text-start">
          <DialogIcon tone="warning"><AlertTriangle className="size-5" /></DialogIcon>
          <div className="grid gap-1">
            <DialogTitle className="text-amber-700 dark:text-amber-300">{t('examPaper.printCheck.title', { count: issues.length })}</DialogTitle>
            <DialogDescription>{t(onFix ? 'examPaper.printCheck.description' : 'examPaper.printCheck.readerDescription')}</DialogDescription>
          </div>
        </DialogHeader>
        <IssueList issues={issues} onFix={onFix} />
        <DialogFooter className="gap-2">
          <NButton type="button" variant="outline" autoLoading={false} onClick={onClose}>{t('examPaper.publish.back')}</NButton>
          <NButton type="button" variant="secondary" autoLoading={false} onClick={onPrint}>
            <Printer className="size-4" aria-hidden />{t(answerKey ? 'examPaper.printCheck.anywayKey' : 'examPaper.printCheck.anyway')}
          </NButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------

type Shortcut = { action: string; keys: string; /** What a paper opened to read has too. */ read?: true };

/** Every shortcut of the paper, by what it is for; each has a way without a keyboard, said under it. */
const SHORTCUTS: { group: string; items: Shortcut[] }[] = [
  { group: 'paper', items: [
    { action: 'openWord', keys: 'Ctrl O' }, { action: 'save', keys: 'Ctrl S' }, { action: 'print', keys: 'Ctrl P', read: true }, { action: 'undo', keys: 'Ctrl Z' }, { action: 'redo', keys: 'Ctrl Y' },
    { action: 'find', keys: 'Ctrl F', read: true }, { action: 'replace', keys: 'Ctrl H' }, { action: 'nextFound', keys: 'F3 / Shift F3', read: true }, { action: 'spelling', keys: 'F7' },
  ] },
  { group: 'writing', items: [
    { action: 'bold', keys: 'Ctrl B' }, { action: 'italic', keys: 'Ctrl I' }, { action: 'underline', keys: 'Ctrl U' }, { action: 'size', keys: 'Ctrl < / Ctrl >' },
    { action: 'indent', keys: 'Ctrl M / Ctrl Shift M' }, { action: 'clear', keys: 'Ctrl Space' }, { action: 'pastePlain', keys: 'Ctrl Shift V' }, { action: 'selectAll', keys: 'Ctrl A' }, { action: 'selectMore', keys: 'Shift ← ↑ → ↓' },
    { action: 'equation', keys: 'Alt =' }, { action: 'softBreak', keys: 'Shift Enter' }, { action: 'pageBreak', keys: 'Ctrl Enter' }, { action: 'paragraph', keys: 'Alt Shift ↑ / Alt Shift ↓' }, { action: 'cell', keys: 'Tab / Shift Tab' },
  ] },
  { group: 'question', items: [{ action: 'newQuestion', keys: 'Ctrl Enter' }, { action: 'move', keys: 'Alt ↑ / Alt ↓' }] },
  { group: 'window', items: [{ action: 'ribbon', keys: 'Ctrl F1' }, { action: 'close', keys: 'Esc', read: true }, { action: 'help', keys: '?', read: true }] },
];

export function TableDialog({ onInsert, onClose }: {
  onInsert: (rows: number, columns: number, header: boolean) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-sm" onCloseAutoFocus={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{t('examPaper.grid.insert')}</DialogTitle>
          <DialogDescription>{t('examPaper.grid.hint')}</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          onInsert(Number(data.get('rows')), Number(data.get('columns')), data.has('header'));
        }}>
          <div className="grid grid-cols-2 gap-3">
            {([['rows', EXAM_PAPER_LIMITS.freeTableRows], ['columns', EXAM_PAPER_LIMITS.freeTableColumns]] as const).map(([key, max]) => (
              <label key={key} className="grid gap-1.5 text-sm">
                {t(`examPaper.grid.${key}`)}
                <input name={key} type="number" required min={1} max={max} defaultValue={3}
                  className="h-9 w-full rounded-md border bg-background px-3 text-base tabular-nums" />
              </label>
            ))}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="header" defaultChecked className="size-4 accent-primary" />
            {t('examPaper.grid.header')}
          </label>
          <DialogFooter>
            <NButton type="button" variant="outline" onClick={onClose}>{t('examPaper.grid.cancel')}</NButton>
            <NButton type="submit" autoLoading={false}>{t('examPaper.grid.insert')}</NButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ShortcutsDialog({ open, readOnly = false, spelling = true, onClose }: {
  open: boolean;
  /** Reading only: the shortcuts that work there. */
  readOnly?: boolean;
  /** Whether the school checks spelling: F7 does nothing otherwise. */
  spelling?: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const keyName = (key: string) => (key === 'Enter' ? t('examPaper.shortcuts.enterKey') : key === 'Esc' ? t('examPaper.shortcuts.escapeKey') : key === 'Space' ? t('examPaper.shortcuts.spaceKey') : key);
  const groups = SHORTCUTS.map(({ group, items }) => ({ group, items: items.filter((item) => (item.read || !readOnly) && (item.action !== 'spelling' || spelling)) })).filter(({ items }) => items.length);
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="flex max-h-[85dvh] max-w-xl flex-col gap-4">
        <DialogHeader className="flex-row items-center gap-3 text-start">
          <DialogIcon tone="primary"><Keyboard className="size-5" /></DialogIcon>
          <div className="min-w-0">
            <DialogTitle>{t('examPaper.shortcuts.title')}</DialogTitle>
            <DialogDescription>{t('examPaper.shortcuts.description')}</DialogDescription>
          </div>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto rounded-md px-1 focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-border" tabIndex={0} role="region" aria-label={t('examPaper.shortcuts.title')}>
          {groups.map(({ group, items }) => (
            <section key={group} className="pb-4 last:pb-0">
              <h3 className="pb-1 text-xs font-semibold text-muted-foreground">{t(`examPaper.shortcuts.groups.${group}`)}</h3>
              <dl>
                {items.map(({ action, keys }) => (
                  <div key={action} className="flex items-start justify-between gap-4 border-b py-2 text-sm last:border-0">
                    <dt className="min-w-0">
                      {t(`examPaper.shortcuts.${action}`)}
                      <span className="block text-xs leading-snug text-muted-foreground">{t(`examPaper.shortcuts.touch.${action}`)}</span>
                    </dt>
                    <dd className="flex shrink-0 flex-wrap justify-end gap-1" dir="ltr">
                      {keys.split(' / ').map((combination) => (
                        <kbd key={combination} className="whitespace-nowrap rounded border bg-muted px-1.5 py-0.5 font-mono text-xs">{combination.split(' ').map(keyName).join(' ')}</kbd>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
