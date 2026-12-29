'use client';

import dynamic from 'next/dynamic';
import { useCallback, useRef, useState } from 'react';
import { AlertTriangle, BookmarkPlus, Check, Eye, EyeOff } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NButton, SegmentedControl } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { EXAM_BANK_LIMITS, examBankTitle, type ExamPaper } from '@sms/contracts';
import { isPaperBlank } from '../config/examPaperModel';
import { savedTime, type NewerCopy, type PaperConflict } from '../config/paperConflict';
import { sheetWidthPx } from '../config/paperPage';
import { paperTemplate } from '../config/paperReuse';
import { useBankSave, type BankContext } from './QuestionBank';

// Loaded once there is a page to show: najm-editor and the paper's pages.
const PaperPages = dynamic(() => import('./PaperDocument').then((module) => module.PaperPages), { ssr: false });

const PREVIEW_ZOOM = 0.7;
/** The room najm-editor leaves around its pages, both sides together. */
const PREVIEW_PADDING_PX = 34;

type Props = {
  /** The writer's own paper, as it is on this page. */
  paper: ExamPaper;
  suggestedTitle: string;
  context: BankContext;
  /** A paper as this exam shows and prints it. */
  describe: (paper: ExamPaper) => ExamPaper;
  logo?: string | null;
  ministry?: string | null;
  onTake: (copy: NewerCopy) => void;
  onReplace: () => void;
  onClose: () => void;
};

/**
 * The paper was saved elsewhere while this page held an older one (F10a):
 * another tab, another teacher, another section's exam. Nothing was written
 * over and nothing is chosen for the writer: they see the newer copy, keep
 * theirs among their templates, take the newer one or replace it. Closed, it
 * opens again from the save status; the draft stays on the page meanwhile.
 */
export function PaperConflictDialog({ open, conflict, ...props }: Props & { open: boolean; conflict: PaperConflict | null }) {
  return (
    <Dialog open={open && conflict !== null} onOpenChange={(next) => { if (!next) props.onClose(); }}>
      {open && conflict && <ConflictContent key={conflict.copies[0]?.updatedAt ?? 'gone'} conflict={conflict} {...props} />}
    </Dialog>
  );
}

function ConflictContent({ conflict, paper, suggestedTitle, context, describe, logo, ministry, onTake, onReplace }: Props & { conflict: PaperConflict }) {
  const { t, language } = useTranslation();
  const [at, setAt] = useState(0);
  const [seen, setSeen] = useState(false);
  const [kept, setKept] = useState(false);
  const { submit, saving } = useBankSave(context, { remember: false });
  const content = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(PREVIEW_ZOOM);
  const { copies } = conflict;
  const copy = copies[at];
  const time = (updatedAt: string) => new Intl.DateTimeFormat(language, { dateStyle: 'short', timeStyle: 'short' }).format(savedTime(updatedAt));
  const name = (each: NewerCopy) => each.sections.join(', ') || time(each.updatedAt);
  const shown = copy && describe(copy.paper);
  const width = shown ? sheetWidthPx(shown.header) : 1;
  const box = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const fit = () => setZoom(Math.min(PREVIEW_ZOOM, Math.max(0.2, (element.clientWidth - PREVIEW_PADDING_PX) / width)));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, [width]);
  const keep = async () => {
    const title = examBankTitle(paper.title || suggestedTitle);
    const mine = t('examPaper.conflict.keptTitle', { title });
    if (await submit({ template: paperTemplate(paper, true) }, mine.length <= EXAM_BANK_LIMITS.title ? mine : title, t('examPaper.conflict.keptToast'))) setKept(true);
  };

  return (
    // It opens while the writer types: no button takes the keys meant for the paper.
    <DialogContent ref={content} tabIndex={-1} onOpenAutoFocus={(event) => { event.preventDefault(); content.current?.focus(); }}
      className="flex max-h-[90dvh] max-w-3xl flex-col gap-4 overflow-y-auto outline-none">
      <DialogHeader className="flex-row items-start gap-3 text-start">
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"><AlertTriangle className="size-5" /></span>
        <div className="grid gap-1">
          <DialogTitle>{t(copy ? 'examPaper.conflict.title' : 'examPaper.conflict.goneTitle')}</DialogTitle>
          <DialogDescription>{copy ? t('examPaper.conflict.description', { time: time(copy.updatedAt) }) : t('examPaper.conflict.gone')}</DialogDescription>
        </div>
      </DialogHeader>
      {copies.length > 1 && (
        <SegmentedControl<string> className="flex w-full p-0.5 [&_button]:h-9 [&_button]:flex-1 [&_button]:px-2 [&_button]:text-xs"
          value={String(at)} ariaLabel={t('examPaper.conflict.copies')} onChange={(next) => setAt(Number(next))}
          options={copies.map((each, index) => ({ value: String(index), label: name(each) }))} />
      )}
      {copy && copies.length === 1 && conflict.state.saves.length > 1 && copy.sections.length > 0 && (
        <p className="text-sm">{t('examPaper.conflict.sections', { sections: copy.sections.join(', ') })}</p>
      )}
      {copy && (
        <div className="grid gap-2">
          <NButton type="button" variant="outline" autoLoading={false} aria-expanded={seen} className="justify-self-start" onClick={() => setSeen(!seen)}>
            {seen ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
            {t(seen ? 'examPaper.conflict.hide' : 'examPaper.conflict.see')}
          </NButton>
          {seen && shown && (
            <div ref={box} data-newer-copy className="h-[45dvh] overflow-auto rounded-lg border bg-muted/40">
              <div className="mx-auto w-fit"><PaperPages paper={shown} logo={logo ?? null} ministry={ministry ?? null} zoom={zoom} /></div>
            </div>
          )}
        </div>
      )}
      {copy && <p className="text-xs text-muted-foreground">{t('examPaper.conflict.hint')}</p>}
      <DialogFooter className="gap-2 sm:flex-wrap">
        {!isPaperBlank(paper) && (
          <NButton type="button" variant="outline" loading={saving} disabled={kept} onClick={() => void keep()}>
            {kept ? <Check className="size-4" aria-hidden /> : <BookmarkPlus className="size-4" aria-hidden />}
            {t(kept ? 'examPaper.conflict.kept' : 'examPaper.conflict.keep')}
          </NButton>
        )}
        <NButton type="button" variant={copy ? 'outline' : 'default'} autoLoading={false} onClick={onReplace}>{t(copy ? 'examPaper.conflict.replace' : 'examPaper.conflict.restore')}</NButton>
        {copy && <NButton type="button" autoLoading={false} onClick={() => onTake(copy)}>{t('examPaper.conflict.take')}</NButton>}
      </DialogFooter>
    </DialogContent>
  );
}
