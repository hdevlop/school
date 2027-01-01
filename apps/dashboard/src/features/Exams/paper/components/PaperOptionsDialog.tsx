'use client';

import type { ReactNode } from 'react';
import { AlertTriangle, FileCheck2, FileDown, History, Info, Keyboard, LayoutTemplate, SlidersHorizontal } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, NButton } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { ExamPaper } from '@sms/contracts';
import { groupDocxNotes, type DocxNote, type DocxPage } from '../config/docxWriting';
import { hasOwnHeader, otherPage, wordHeaderLines } from '../config/wordOpen';
import { inCm } from './PageSetup';
import { WordNotes } from './WordNotes';

type Props = {
  paper: ExamPaper;
  /** The Word file opened last on this page: its name, its page and what the paper holds otherwise. */
  word: { name: string; page?: DocxPage; notes: readonly DocxNote[] } | null;
  onClose: () => void;
  /** Absent for who only reads the paper. */
  onOriginalHeader?: () => void;
  onSchoolHeader?: () => void;
  onWordPage: (page: DocxPage) => void;
  /** The commands used now and then; absent, this account has none. */
  onDetails?: () => void;
  onTemplates?: () => void;
  onVersions?: () => void;
  onPrintKey?: () => void;
  onExportKey?: () => void;
  onShortcuts: () => void;
};

const SIDES = ['top', 'bottom', 'left', 'right'] as const;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-2 rounded-md border p-3 text-sm">
      <h3 className="font-semibold">{title}</h3>
      {children}
    </section>
  );
}

/** Fichier › Options: the paper's header and page after a Word file, what changed in it, and the commands used less often. */
export function PaperOptionsDialog({ open, ...props }: Props & { open: boolean }) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) props.onClose(); }}>
      {open && <Options {...props} />}
    </Dialog>
  );
}

function Options({ paper, word, onClose, onOriginalHeader, onSchoolHeader, onWordPage, onDetails, onTemplates, onVersions, onPrintKey, onExportKey, onShortcuts }: Props) {
  const { t, language } = useTranslation();
  const lines = wordHeaderLines(paper);
  const shown = paper.header.showLetterhead !== false;
  const original = Boolean(paper.wordHeader?.length);
  const replaces = shown && hasOwnHeader(paper);
  const page = word?.page && otherPage(paper, word.page) ? word.page : null;
  const notes = groupDocxNotes(word?.notes ?? []);
  const then = (run: () => void) => () => { onClose(); run(); };
  const commands = [
    ['details', onDetails, Info, t('examPaper.tabs.infos')],
    ['templates', onTemplates, LayoutTemplate, t('examPaper.templates.open')],
    ['versions', onVersions, History, t('examPaper.versions.title')],
    ['printKey', onPrintKey, FileCheck2, t('examPaper.menu.printKey')],
    ['exportKey', onExportKey, FileDown, t('examPaper.export.key')],
    ['shortcuts', onShortcuts, Keyboard, t('examPaper.menu.shortcuts')],
  ] as const;
  return (
    <DialogContent className="flex max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-xl flex-col gap-4 overflow-y-auto rounded-xl p-4 sm:p-6">
      <DialogHeader className="flex-row items-start gap-3 text-start">
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><SlidersHorizontal className="size-5" /></span>
        <div className="grid min-w-0 gap-1">
          <DialogTitle>{t('examPaper.file.options')}</DialogTitle>
          <DialogDescription dir="auto" className="truncate" title={word?.name}>{word?.name ?? t('examPaper.file.optionsHint')}</DialogDescription>
        </div>
      </DialogHeader>

      {onOriginalHeader && onSchoolHeader && (original || !shown || replaces) && (
        <Section title={t('examPaper.file.header')}>
          <p className="text-muted-foreground">{t(!shown ? 'examPaper.file.headerOriginal' : replaces && !original ? 'examPaper.file.headerBoth' : 'examPaper.file.headerSchool')}</p>
          {original && (
            <ul className="space-y-1 text-xs text-muted-foreground" data-word-header-lines>
              {lines.map((line, index) => <li key={index} dir="auto" className="break-words rounded bg-muted/60 px-2 py-1">{line}</li>)}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            {original && <NButton type="button" size="sm" variant="outline" autoLoading={false} onClick={then(onOriginalHeader)}>{t('examPaper.word.opened.restore')}</NButton>}
            {(!shown || replaces) && <NButton type="button" size="sm" variant="outline" autoLoading={false} onClick={then(onSchoolHeader)}>{t('examPaper.file.useSchoolHeader')}</NButton>}
          </div>
        </Section>
      )}

      {page && (
        <Section title={t('examPaper.word.page')}>
          <p className="text-muted-foreground">
            {t(`examPaper.page.${page.orientation}`)} · {SIDES.map((side) => `${t(`examPaper.page.sides.${side}`)} ${inCm(page.margins[side], language)}`).join(' · ')} cm
          </p>
          <div><NButton type="button" size="sm" variant="outline" autoLoading={false} onClick={then(() => onWordPage(page))}>{t('examPaper.word.pageTake')}</NButton></div>
        </Section>
      )}

      {notes.length > 0 && (
        <section data-word-notes="" className="grid gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold"><AlertTriangle className="size-4 shrink-0" aria-hidden />{t('examPaper.file.changes')}</h3>
          <WordNotes notes={notes} />
        </section>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        {commands.map(([key, run, Icon, label]) => run && (
          <NButton key={key} type="button" variant="outline" autoLoading={false} className="justify-start gap-2" onClick={then(run)}>
            <Icon className="size-4 shrink-0" aria-hidden /><span className="truncate">{label}</span>
          </NButton>
        ))}
      </div>
    </DialogContent>
  );
}
