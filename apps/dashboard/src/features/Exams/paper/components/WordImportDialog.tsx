'use client';

import dynamic from 'next/dynamic';
import { Fragment, useCallback, useMemo, useState } from 'react';
import { AlertTriangle, FileText, ShieldCheck } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NButton, cn } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { ExamPaper } from '@sms/contracts';
import { opensInEditor } from '../adapter/opensInEditor';
import { underCorrectionLabel, wordCorrection } from '../config/correctionSheet';
import { DOCX_GAPS, groupDocxNotes, type DocxGap, type DocxPage } from '../config/docxWriting';
import type { FreeSelection } from '../config/paperFreeText';
import { sheetWidthPx } from '../config/paperPage';
import { changesPage, fillDocxGaps, hasDocxGaps, hasWordContent, placeWordItems, withoutWordPictures, withWordPage, wordCaret, type WordItem, type WordPlacement } from '../config/paperWordImport';
import { linesIn } from '../config/headerTable';
import { askedOf, headingParts, wordHeaderOf, wordScale } from '../config/wordHeader';

const DOCX_GAP_KINDS = Object.keys(DOCX_GAPS) as DocxGap[];
import { framedExercises, readWrittenExercises } from '../config/writtenExercises';
import type { WordFile } from '../config/wordOpen';
import { inCm } from './PageSetup';
import { RUNNING, WordNotes } from './WordNotes';

// Loaded with the first file read: najm-editor's pages, the ones that print.
const PaperPages = dynamic(() => import('./PaperDocument').then((module) => module.PaperPages), { ssr: false });

/** A Word file read on this device, its pictures prepared, waiting for the teacher to place it. */
export type WordRead = WordFile & { caret: FreeSelection | null };

type Props = {
  word: WordRead | null;
  /** The paper as it is now, so the preview follows a change made meanwhile. */
  paper: ExamPaper;
  /** Nothing on the paper yet: the writing is simply imported. */
  blank: boolean;
  logo?: string | null;
  ministry?: string | null;
  onClose: () => void;
  /** `items`: the file as the teacher chose to take it (without its pictures, what cannot be drawn marked or not); `page`: Word's page, taken too; `review`: its exercises are proposed next. */
  onImport: (placement: WordPlacement, items: WordItem[], page: DocxPage | null, review: boolean, showLetterhead?: boolean) => void;
};

let previewIds = 0;
const previewId = () => `word-preview-${++previewIds}`;
const MARGIN_ORDER = ['top', 'bottom', 'left', 'right'] as const;
/** The preview's largest zoom, and the box's padding around the page. */
const PREVIEW_ZOOM = 0.55;
const PREVIEW_PADDING_PX = 26;

/**
 * A Word file put into the paper being written (Insertion): where it goes, what
 * changes or is left out and where, and the paper as it would be. Cancelling
 * changes nothing. A file opened as a paper of its own asks nothing (wordOpen).
 */
export function WordImportDialog({ word, ...props }: Props) {
  return (
    <Dialog open={Boolean(word)} onOpenChange={(open) => { if (!open) props.onClose(); }}>
      {word && <WordImportContent key={`${word.name}:${word.items.length}`} word={word} {...props} />}
    </Dialog>
  );
}

/** The lines of a header, whole: they are what is lost. */
function HeaderLines({ lines, faded = false }: { lines: readonly string[]; faded?: boolean }) {
  return (
    <ul className="space-y-1 text-xs text-muted-foreground" data-word-header-lines>
      {lines.map((line, index) => (
        <li key={index} dir="auto" className={cn('break-words rounded bg-muted/60 px-2 py-1', faded && 'opacity-60')}>{line}</li>
      ))}
    </ul>
  );
}

function WordImportContent({ word, paper, blank, logo, ministry, onClose, onImport }: Props & { word: WordRead }) {
  const { t, language } = useTranslation();
  const caretValid = Boolean(wordCaret(paper, word.caret));
  const [placement, setPlacement] = useState<WordPlacement>(!blank && caretValid ? 'caret' : 'end');
  const chosen: WordPlacement = blank ? 'end' : placement;
  const [withoutPictures, setWithoutPictures] = useState(false);
  // The school's header that opens the file: the paper prints its own, so it is left out unless the teacher keeps it.
  const header = useMemo(() => wordHeaderOf(word.items, paper.header.totalPoints, word.headerSignature), [word.items, word.headerSignature, paper.header.totalPoints]);
  const [skipHeader, setSkipHeader] = useState(true);
  const wholePaper = blank || chosen === 'replace';
  const heading = word.heading && hasWordContent(word.heading.items) ? word.heading : undefined;
  const chooseHeader = wholePaper && Boolean(header || heading);
  // All that goes with the file's header, told before it is left out: its own lines, and those of Word's page header.
  const showLetterhead = chooseHeader ? skipHeader : undefined;
  const keepHeading = chooseHeader && !skipHeader && heading;
  // Word's page (its orientation, margins and running lines), taken only when the teacher says so, and seen first in the preview.
  const wordPage = word.page && changesPage(paper, word.page) ? word.page : null;
  const [takePage, setTakePage] = useState(false);
  const page = takePage ? wordPage : null;
  // The preview's page fits its box: smaller on a phone, never above the desktop's size.
  const [zoom, setZoom] = useState(PREVIEW_ZOOM);
  const sheetWidth = sheetWidthPx(page ? withWordPage(paper, page).header : paper.header);
  const previewBox = useCallback((box: HTMLDivElement | null) => {
    if (!box) return;
    const fit = () => setZoom(Math.min(PREVIEW_ZOOM, Math.max(0.2, (box.clientWidth - PREVIEW_PADDING_PX) / sheetWidth)));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    return () => observer.disconnect();
  }, [sheetWidth]);
  const parts = useMemo(() => headingParts(heading?.items ?? [], word.items, paper.header.totalPoints), [heading, word.items, paper.header.totalPoints]);
  // What a header asks the pupils stays, as when the file is opened.
  const asked = useMemo(() => askedOf([...parts.cut, ...(header && !header.printed ? header.cut : [])]), [parts, header]);
  const [headingLines, headerLines] = useMemo(() => {
    const fold = (line: string) => line.replace(/\s+/gu, ' ').trim();
    const stays = new Set(asked.flatMap((item) => (item.kind === 'text' ? item.fragment.paragraphs : [])).flatMap(linesIn).map(fold));
    const gone = (items: readonly WordItem[]) => items.flatMap((item) => (item.kind === 'text' ? item.fragment.paragraphs : item.kind === 'table' ? item.rows.flat() : []))
      .flatMap(linesIn).map(fold).filter((line) => !stays.has(line));
    return [gone(parts.cut), header?.printed ? header.header : gone(header?.cut ?? [])];
  }, [parts, header, asked]);
  const scale = useMemo(() => (header?.printed ? null : wordScale(heading?.items ?? [], word.items, paper.header.totalPoints)), [header, heading, word.items, paper.header.totalPoints]);
  const notes = useMemo(() => {
    // Word's page taken, what it would have lost is not told.
    // A correction is told apart, before anything else.
    const told = word.notes.filter((note) => note.kind !== 'answerKey' && !(page && note.kind === 'pageLayout') && !(note.kind === 'header' && (keepHeading || page?.header === note.near)) && !(note.kind === 'footer' && page?.footer === note.near));
    if (keepHeading) told.push(...keepHeading.notes.filter((note) => note.kind !== 'headerLike'));
    // A page header read line by line: only what goes of it is told.
    const partly = !keepHeading && (parts.items.length > 0 || asked.length > 0);
    const said = partly ? told.flatMap((note) => (note.kind !== 'header' ? [note] : headingLines.length ? [{ ...note, near: headingLines.join(' – ') }] : [])) : told;
    if (!header) return groupDocxNotes(said);
    // What stood in the header left out (its logo, the emblem) is not imported anyway: not told.
    const fold = (text: string) => text.replace(/…$/u, '').replace(/[|\s]+/gu, ' ').trim();
    const lines = header.header.map(fold);
    const inHeader = (near: string) => skipHeader && Boolean(fold(near)) && lines.some((line) => line.includes(fold(near)));
    return groupDocxNotes(said.filter((note) => note.kind !== 'headerLike' && !inHeader(note.near)));
  }, [word.notes, header, skipHeader, page, keepHeading, parts, asked, headingLines]);
  // What the paper cannot draw: a word saying what to redo where it stood, or nothing.
  const gaps = useMemo(() => hasDocxGaps(word.items) || (keepHeading && hasDocxGaps(keepHeading.items)), [word.items, keepHeading]);
  const [markGaps, setMarkGaps] = useState(true);
  // A correction keeps the heading that says so, even without its file's header: printing asks about it.
  const correction = useMemo(() => wordCorrection(word, paper.language), [word, paper.language]);
  const items = useMemo(() => {
    // The page header's own words are never put into a paper being written, but what it has for the pupils is.
    const kept = skipHeader ? [...asked, ...parts.items, ...(header?.items ?? word.items)] : [...(keepHeading ? keepHeading.items : [...askedOf(parts.cut), ...parts.items]), ...word.items];
    const taken = withoutPictures ? withoutWordPictures(kept) : kept;
    return fillDocxGaps(underCorrectionLabel(taken, correction), markGaps ? Object.fromEntries(DOCX_GAP_KINDS.map((kind) => [kind, t(`examPaper.word.gap.${kind}`)])) as Record<DocxGap, string> : null);
  }, [word.items, header, skipHeader, keepHeading, asked, parts, withoutPictures, markGaps, correction, t]);
  const placed = useMemo(() => placeWordItems(paper, items, chosen, word.caret, previewId, page, showLetterhead, word.frame), [paper, items, chosen, word.caret, word.frame, page, showLetterhead]);
  // Nothing left once the teacher's choices are applied: there is nothing to import, and nothing to replace the paper with.
  const empty = !hasWordContent(items);
  // One the editor could not open again is never offered: imported, the teacher would lose the paper.
  const readable = useMemo(() => placed.outcome !== 'placed' || opensInEditor(placed.paper), [placed]);
  const candidate = placed.outcome === 'placed' && readable ? placed.paper : null;
  const [pageCount, setPageCount] = useState<number | null>(null);
  const onPages = useCallback(({ pages }: { pages: readonly unknown[] }) => setPageCount(pages.length), []);

  // Its exercises and questions, to review once it is imported: nothing more than writing is imported here, and what follows is a change of its own to undo.
  const exercises = useMemo(() => (candidate ? readWrittenExercises(candidate).items.length || framedExercises(candidate) : 0), [candidate]);
  const [review, setReview] = useState(false);

  const submit = () => {
    if (empty) return;
    if (chosen === 'replace' && !window.confirm(t('examPaper.word.replaceConfirm'))) return;
    onImport(chosen, items, page, review && exercises > 0, showLetterhead);
  };

  const options: { value: WordPlacement; label: string; hint: string; disabled?: boolean }[] = [
    { value: 'caret', label: t('examPaper.word.caret'), hint: caretValid ? t('examPaper.word.caretHint') : t('examPaper.word.noCaret'), disabled: !caretValid },
    { value: 'end', label: t('examPaper.word.end'), hint: t('examPaper.word.endHint') },
    { value: 'replace', label: t('examPaper.word.replace'), hint: t('examPaper.word.replaceHint') },
  ];

  return (
    <DialogContent className="flex max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-5xl flex-col gap-4 overflow-hidden rounded-xl p-4 sm:p-6">
      <DialogHeader className="flex-row items-start gap-3 text-start">
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
          <FileText className="size-5 text-primary" />
        </span>
        <div className="min-w-0 space-y-1">
          <DialogTitle>{t('examPaper.word.title')}</DialogTitle>
          <DialogDescription className="truncate" dir="auto" title={word.name}>{word.name}</DialogDescription>
        </div>
      </DialogHeader>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)] md:overflow-hidden">
        <div className="space-y-4 md:overflow-y-auto md:pe-1">
          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-green-600" aria-hidden />{t('examPaper.word.local')}
          </p>

          {correction && (
            <p role="alert" className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm font-medium" data-word-correction>
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />{t('examPaper.word.note.answerKey')}
            </p>
          )}

          {scale !== null && scale !== paper.header.totalPoints && (
            <p role="alert" className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100" data-word-scale>
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /><span className="first-letter:uppercase">{t('examPaper.word.opened.scale', { file: scale, exam: paper.header.totalPoints })}</span>
            </p>
          )}

          {!blank && (
            <fieldset className="min-w-0 space-y-2">
              <legend className="mb-2 text-sm font-semibold">{t('examPaper.word.place')}</legend>
              {options.map((option) => (
                <label key={option.value}
                  className={cn('flex cursor-pointer items-start gap-2.5 rounded-md border p-2.5 text-sm transition-colors',
                    chosen === option.value ? 'border-primary bg-primary/5' : 'hover:bg-muted/60',
                    option.disabled && 'cursor-not-allowed opacity-60',
                    option.value === 'replace' && chosen === 'replace' && 'border-destructive bg-destructive/5')}>
                  <input type="radio" name="word-placement" className="mt-0.5 accent-primary" value={option.value}
                    checked={chosen === option.value} disabled={option.disabled} onChange={() => setPlacement(option.value)} />
                  <span className="grid min-w-0 gap-0.5">
                    <span className="font-medium">{option.label}</span>
                    <span className="text-xs text-muted-foreground">{option.hint}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}

          {placed.outcome === 'pictures' && (
            <section className="space-y-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm" role="alert">
              <p>{t('examPaper.word.tooManyPictures', { count: placed.count, room: placed.room })}</p>
              <NButton type="button" size="sm" variant="outline" autoLoading={false} onClick={() => setWithoutPictures(true)}>
                {t('examPaper.word.withoutPictures')}
              </NButton>
            </section>
          )}
          {withoutPictures && <p className="text-xs text-muted-foreground">{t('examPaper.word.picturesLeft')}</p>}
          {empty && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">{t('examPaper.word.nothingLeft')}</p>}

          {chooseHeader && (
            <fieldset className="min-w-0 space-y-2 rounded-md border p-3 text-sm">
              <legend className="px-1 text-sm font-semibold">{t('examPaper.word.headerChoice')}</legend>
              {(['schoolHeader', 'wordHeader'] as const).map((label) => (
                <label key={label} className="flex cursor-pointer items-start gap-2">
                  <input type="radio" name="word-header" value={label} className="mt-0.5 accent-primary"
                    checked={skipHeader === (label === 'schoolHeader')} onChange={() => setSkipHeader(label === 'schoolHeader')} />
                  <span>{t(`examPaper.word.${label}`)}</span>
                </label>
              ))}
              {skipHeader
                ? <><p className="text-xs text-muted-foreground">{t('examPaper.word.headerSkipHint')}</p><HeaderLines lines={[...headingLines, ...headerLines]} /></>
                : <p className="text-xs text-muted-foreground">{t('examPaper.word.headerChoiceHint')}</p>}
            </fieldset>
          )}
          {!wholePaper && header && (
            <fieldset className="min-w-0 space-y-2 rounded-md border p-3 text-sm">
              <legend className="px-1 text-sm font-semibold">{t('examPaper.word.header')}</legend>
              <label className="flex cursor-pointer items-start gap-2">
                <input type="checkbox" className="mt-0.5 accent-primary" checked={skipHeader} onChange={(event) => setSkipHeader(event.target.checked)} />
                <span className="grid min-w-0 gap-0.5">
                  <span>{t('examPaper.word.headerSkip')}</span>
                  <span className="text-xs text-muted-foreground">{t('examPaper.word.headerSkipHint')}</span>
                </span>
              </label>
              <HeaderLines lines={headerLines} faded={!skipHeader} />
            </fieldset>
          )}

          {wordPage && (
            <fieldset className="min-w-0 space-y-2 rounded-md border p-3 text-sm">
              <legend className="px-1 text-sm font-semibold">{t('examPaper.word.page')}</legend>
              <label className="flex cursor-pointer items-start gap-2">
                <input type="checkbox" className="mt-0.5 accent-primary" checked={takePage} onChange={(event) => setTakePage(event.target.checked)} />
                <span className="grid min-w-0 gap-0.5">
                  <span>{t('examPaper.word.pageTake')}</span>
                  <span className="text-xs text-muted-foreground">{t('examPaper.word.pageTakeHint')}</span>
                </span>
              </label>
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs text-muted-foreground">
                {([
                  ['orientation', t(`examPaper.page.${wordPage.orientation}`)],
                  ['margins', `${MARGIN_ORDER.map((side) => `${t(`examPaper.page.sides.${side}`)}\u00a0${inCm(wordPage.margins[side], language)}`).join(' · ')} cm${wordPage.clamped ? ` (${t('examPaper.word.pageClamped')})` : ''}`],
                  ['header', wordPage.header],
                  ['footer', wordPage.footer],
                  ['numbers', wordPage.numbers && t(`examPaper.page.numberChoices.${wordPage.numbers}`)],
                ] as const).map(([name, value]) => value && (
                  <Fragment key={name}>
                    <dt className="font-medium">{t(`examPaper.page.${name}`)}</dt>
                    <dd className="min-w-0 break-words" dir="auto">{value}</dd>
                  </Fragment>
                ))}
              </dl>
            </fieldset>
          )}

          {gaps && (
            <fieldset className="min-w-0 space-y-2 rounded-md border p-3 text-sm">
              <legend className="px-1 text-sm font-semibold">{t('examPaper.word.gaps')}</legend>
              <p className="text-xs text-muted-foreground">{t('examPaper.word.gapsHint')}</p>
              {([[true, 'gapsMark'], [false, 'gapsRemove']] as const).map(([value, label]) => (
                <label key={label} className="flex cursor-pointer items-start gap-2">
                  <input type="radio" name="word-gaps" className="mt-0.5 accent-primary" checked={markGaps === value} onChange={() => setMarkGaps(value)} />
                  <span>{t(`examPaper.word.${label}`)}</span>
                </label>
              ))}
            </fieldset>
          )}

          {exercises > 0 && (
            <fieldset className="min-w-0 space-y-2 rounded-md border p-3 text-sm">
              <legend className="px-1 text-sm font-semibold">{t('examPaper.exercises.afterImport')}</legend>
              {([[false, 'keepDocument', 'keepDocumentHint'], [true, 'findExercises', 'afterImportHint']] as const).map(([value, label, hint]) => (
                <label key={label} className="flex cursor-pointer items-start gap-2">
                  <input type="radio" name="word-after" value={label} className="mt-0.5 accent-primary" checked={review === value} onChange={() => setReview(value)} />
                  <span className="grid min-w-0 gap-0.5">
                    <span>{t(`examPaper.exercises.${label}`)}</span>
                    <span className="text-xs text-muted-foreground">{t(`examPaper.exercises.${hint}`)}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}

          {notes.length > 0 && (
            <section className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100" aria-live="polite">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                <AlertTriangle className="size-4 shrink-0" aria-hidden />{t('examPaper.word.changes')}
              </h3>
              <WordNotes notes={notes} />
            </section>
          )}
        </div>

        <section className="flex min-h-[18rem] flex-col overflow-hidden rounded-lg border bg-muted/70" aria-label={t('examPaper.word.preview')}>
          <h3 className="flex shrink-0 items-center justify-between gap-2 border-b bg-card px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t('examPaper.word.preview')}
            {candidate && pageCount !== null && <span className="normal-case tracking-normal tabular-nums" data-word-pages={pageCount}>{t('examPaper.preview.pages', { count: pageCount })}</span>}
          </h3>
          <div ref={previewBox} className="min-h-0 flex-1 overflow-auto p-3">
            {candidate ? (
              <div className="relative mx-auto w-fit">
                <PaperPages paper={candidate} logo={logo ?? null} ministry={ministry ?? null} zoom={zoom} onPages={onPages} />
              </div>
            ) : (
              <p className="p-4 text-sm text-muted-foreground">
                {t(!readable ? 'examPaper.word.refused.unreadable' : placed.outcome === 'limit' ? 'examPaper.word.refused.tooLong' : placed.outcome === 'pictures' ? 'examPaper.word.picturesFirst' : 'examPaper.word.noPreview')}
              </p>
            )}
          </div>
        </section>
      </div>

      <DialogFooter className="gap-2">
        <NButton type="button" variant="outline" autoLoading={false} onClick={onClose}>{t('examPaper.word.cancel')}</NButton>
        <NButton type="button" autoLoading={false} disabled={!candidate || empty} onClick={submit}
          variant={chosen === 'replace' ? 'destructive' : 'default'}>
          {withoutPictures ? t('examPaper.word.withoutPictures') : notes.some((note) => !RUNNING.has(note.kind)) ? t('examPaper.word.submitSimplified') : t('examPaper.word.submit')}
        </NButton>
      </DialogFooter>
    </DialogContent>
  );
}
