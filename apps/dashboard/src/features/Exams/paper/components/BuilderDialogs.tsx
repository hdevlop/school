'use client';

import { useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardPaste, FileText, Keyboard, Send } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NButton, Textarea } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { ExamPaper } from '@sms/contracts';
import type { PaperIssue } from '../config/examPaperModel';
import { docxText } from '../config/docxText';
import { parsePastedPaper, type PastedPaper } from '../config/pasteQuestions';
import { wordCount } from '../config/examPaperModel';
import { Field, fieldDirection, SelectField } from './paperFields';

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
  publishing: boolean;
  onFix: (issue: PaperIssue) => void;
  onPublish: () => void;
};

/** Publishing always asks first: what is left to check, or that everything is ready. */
export function PublishDialog({ open, onClose, issues, points, total, targets, publishing, onFix, onPublish }: PublishProps) {
  const { t } = useTranslation();
  const line = (issue: PaperIssue) => {
    switch (issue.kind) {
      case 'text': return t('examPaper.publish.issues.text');
      case 'empty': return t('examPaper.publish.issues.empty');
      case 'total': return t('examPaper.publish.issues.total', { points: issue.points, expected: issue.expected });
      case 'part': return t('examPaper.publish.issues.part', { name: issue.title.trim() || t('examPaper.part.untitled', { number: issue.index + 1 }), points: issue.points, planned: issue.planned });
      case 'question': return t('examPaper.publish.issues.question', { number: issue.number, missing: issue.issues.map((code) => t(`examPaper.issues.${code}`)).join(', ') });
    }
  };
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
        {ready ? (
          <p className="rounded-lg border border-green-200 bg-green-50 px-3 py-2.5 text-sm text-green-800 dark:border-green-900 dark:bg-green-950/40 dark:text-green-200">
            {t('examPaper.publish.ready', { points, total })}
          </p>
        ) : (
          <ul className="grid gap-1.5">
            {issues.map((issue, index) => (
              <li key={index} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                <AlertTriangle className="size-4 shrink-0 text-amber-600" aria-hidden />
                <span className="min-w-0 flex-1">{line(issue)}</span>
                <button type="button" onClick={() => onFix(issue)} className="shrink-0 text-xs font-semibold text-primary hover:underline">
                  {t('examPaper.publish.fix')} <span className="rtl:hidden">→</span><span className="hidden rtl:inline">←</span>
                </button>
              </li>
            ))}
          </ul>
        )}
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

// ---------------------------------------------------------------------------

type PasteProps = {
  open: boolean;
  onClose: () => void;
  paper: ExamPaper;
  defaultPartId: string | null;
  onImport: (partId: string | null, pasted: PastedPaper) => void;
};

/** Questions pasted from Word, or read from a Word file (.docx), by the rules it lists. */
export function PasteDialog({ open, onClose, paper, defaultPartId, onImport }: PasteProps) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [partChoice, setPartChoice] = useState<string | null>(null);
  const pasted = useMemo(() => parsePastedPaper(text), [text]);
  const { questions } = pasted;
  const NEW_PART = '__new__';
  const partId = partChoice ?? defaultPartId ?? paper.parts[0]?.id ?? NEW_PART;
  const options = [
    ...paper.parts.map((part, index) => ({ value: part.id, label: part.title.trim() || t('examPaper.part.untitled', { number: index + 1 }) })),
    { value: NEW_PART, label: t('examPaper.paste.newPart') },
  ];
  const [wordFailed, setWordFailed] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const close = () => { setText(''); setPartChoice(null); setWordFailed(false); onClose(); };
  // The file's words land in the box, to check and correct before importing, as if pasted.
  const openWord = async (file: File | undefined) => {
    if (!file) return;
    try {
      setText(docxText(new Uint8Array(await file.arrayBuffer())));
      setWordFailed(false);
    } catch {
      setWordFailed(true);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) close(); }}>
      <DialogContent className="max-h-[90dvh] max-w-2xl gap-4 overflow-y-auto">
        <DialogHeader className="flex-row items-start gap-3 text-start">
          <DialogIcon tone="primary"><ClipboardPaste className="size-5" /></DialogIcon>
          <div className="grid gap-1">
            <DialogTitle>{t('examPaper.paste.title')}</DialogTitle>
            <DialogDescription>{t('examPaper.paste.description')}</DialogDescription>
          </div>
        </DialogHeader>
        <ul className="grid list-disc gap-0.5 ps-5 text-xs text-muted-foreground">
          {(['number', 'points', 'choices', 'trueFalse', 'matching', 'table', 'blank', 'text', 'continue'] as const).map((rule) => <li key={rule}>{t(`examPaper.paste.rules.${rule}`)}</li>)}
        </ul>
        <Textarea dir={fieldDirection(text)} value={text} onChange={(event) => setText(event.target.value)} rows={12} autoFocus
          placeholder={t('examPaper.paste.placeholder')}
          aria-label={t('examPaper.paste.title')}
          className="min-h-56 w-full resize-y bg-background p-3 font-mono text-sm" />
        <div className="flex flex-wrap items-center gap-2">
          <input ref={picker} type="file" hidden accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(event) => { void openWord(event.target.files?.[0]); event.target.value = ''; }} />
          <NButton type="button" variant="outline" size="sm" autoLoading={false} onClick={() => picker.current?.click()}>
            <FileText className="size-4" aria-hidden />{t('examPaper.paste.openWord')}
          </NButton>
          <span className={wordFailed ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'} role={wordFailed ? 'alert' : undefined}>
            {t(wordFailed ? 'examPaper.paste.wordFailed' : 'examPaper.paste.wordHint')}
          </span>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Field label={t('examPaper.paste.into')} className="w-full sm:w-72">
            {(id) => <SelectField id={id} value={partId} options={options} onValue={setPartChoice} />}
          </Field>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {t('examPaper.paste.found', { count: questions.length })}
            {pasted.text && <> · {t('examPaper.paste.textFound', { count: wordCount(pasted.text.body) })}</>}
          </p>
        </div>
        <DialogFooter className="gap-2">
          <NButton type="button" variant="outline" autoLoading={false} onClick={close}>{t('examPaper.paste.cancel')}</NButton>
          <NButton type="button" autoLoading={false} disabled={!questions.length && !pasted.text}
            onClick={() => { onImport(partId === NEW_PART ? null : partId, pasted); close(); }}>
            {t('examPaper.paste.import')}
          </NButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------

const SHORTCUTS = [
  ['Ctrl S', 'save'],
  ['Ctrl Enter', 'newQuestion'],
  ['Alt ↑ / Alt ↓', 'move'],
  ['Ctrl Z', 'undo'],
  ['Ctrl Y', 'redo'],
  ['Ctrl B', 'bold'],
  ['Ctrl U', 'underline'],
  ['Ctrl P', 'print'],
  ['Esc', 'close'],
  ['?', 'help'],
] as const;

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="max-w-md gap-4">
        <DialogHeader className="flex-row items-center gap-3 text-start">
          <DialogIcon tone="primary"><Keyboard className="size-5" /></DialogIcon>
          <DialogTitle>{t('examPaper.shortcuts.title')}</DialogTitle>
        </DialogHeader>
        <dl className="grid gap-1.5">
          {SHORTCUTS.map(([keys, action]) => (
            <div key={action} className="flex items-center justify-between gap-4 border-b py-1.5 text-sm last:border-0">
              <dt className="text-muted-foreground">{t(`examPaper.shortcuts.${action}`)}</dt>
              <dd><kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-xs">{action === 'newQuestion' ? `Ctrl ${t('examPaper.shortcuts.enterKey')}` : action === 'close' ? t('examPaper.shortcuts.escapeKey') : keys}</kbd></dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
