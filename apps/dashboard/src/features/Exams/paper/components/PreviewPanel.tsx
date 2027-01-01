'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type CSSProperties, type ReactNode, type RefObject } from 'react';
import {
  BookOpenText, FileCheck2, FileText, ImageIcon, ImagePlus, IndentIncrease, Info, Keyboard, ListChecks, ListTree, MoreHorizontal, MousePointerClick, NotebookPen, Plus, Pointer, Printer, Redo2, Rows3, Search, Send,
  SeparatorHorizontal, Shapes, SlidersHorizontal, SpellCheck2, Table2, Undo2, ZoomIn, ZoomOut, Sparkles,
} from 'lucide-react';
import { cn, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, NajmScroll, NButton, useMediaQuery } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { ExamPaper } from '@sms/contracts';
import { findQuestion, paperKeyCount, questionNames, type PaperIssue, type QuestionIssue } from '../config/examPaperModel';
import { sheetWidthPx } from '../config/paperPage';
import { BLOCK } from '../config/paperPages';
import { BackLink, PaperTitle, SaveState, type PaperFile } from './BuilderHeader';
import type { BuilderPanelKind } from './BuilderPanel';
import { ImageTools, LinesTools, TableTools } from './ObjectTools';
import { FloatingTools, type PaperEdit } from './PaperEditing';
import type { OnPage } from './PageSetup';
import type { PaperFindBar } from './PaperFind';
import type { QuestionLayout } from './PaperFormat';
import { PaperPreview } from './PaperPreview';
import { FileMenu, PaperRibbon, PrintItems } from './PaperRibbon';
import { PaperSpan } from './PaperSpan';
import { PaperStatusBar, ReviewChip, ZOOM } from './PaperStatusBar';
import { Tool, TOOL } from './paperTools';
import { stopPainter } from './styleTarget';
import { WritingContextMenu, WritingTools } from './WritingTools';

/** Fitting the width never makes the page larger than it prints. */
const MAX_FIT = 1;
const clampZoom = (value: number) => Math.min(ZOOM.max, Math.max(ZOOM.min, Math.round(value * 100) / 100));
/** Room beside the sheets, each side. */
const GUTTER_PX = 16;

/**
 * What a print gives: the pupils' paper or its answer key. Never « what is
 * shown »: a key left shown would be printed for the whole class.
 */
export type PrintKind = 'pupil' | 'key';

/** What only a writer has on the bars. */
export type PaperEditBar = {
  canUndo: boolean; canRedo: boolean; onUndo: () => void; onRedo: () => void;
  onSpellcheck?: () => void;
  /** The texts typed on the paper itself. */
  onPaper: PaperEdit;
  /** The whole paper's text size, spacing or page, from the bar with no question chosen. */
  onLayout: OnPage;
  /** The open question's size or room after it, from the bar. */
  onQuestionLayout: (patch: QuestionLayout) => void;
  /** A new question: its types, to go after the open question or at the paper's end. */
  onInsert: () => void;
  onWriting: () => void;
  onTable: () => void;
  /** An ordinary picture at the caret. */
  onImage: () => void;
  /** Lignes de réponse under the instruction at the caret. */
  onLines: () => void;
  /** Free writing: a page break at the caret, or taken away at a paragraph's start. */
  onWritingPageBreak?: () => void;
  onAddPart: () => void;
  /** The exercises and questions written on the paper, found and proposed. */
  onRecognise: () => void;
  /** The writing read by the AI and proposed as questions; absent where the AI cannot read. */
  onAiConvert?: () => void;
  /** A PDF or photos read by the AI; absent where it cannot read. */
  onAiRead?: () => void;
  /** A Word file's writing put into this paper, where the teacher chooses. */
  onInsertWord?: () => void;
  /** Goes to the next thing to check, or says there is none. */
  onCheck?: () => void;
  /** Given while the paper has no reading text. */
  onAddText?: () => void;
  /** A sub-question a), b)… after the chosen question's last one: its types to choose. */
  onAddSub: () => void;
  /** A picture to name the parts of, as a question where the caret is. */
  onDiagram: () => void;
  /** A question or an exercise of the bank's, to put where the caret is. */
  onBank: () => void;
  /** This question's answer to write, or the next one that has none. */
  onExpected: (questionId: string | null) => void;
  /** Whether the paper prints its points; absent where it always does. */
  onShowPoints?: () => void;
  /** A picture, then a shape, under the chosen question's instruction (the Insert menu). */
  onInsertPicture: () => void;
  onInsertShape: () => void;
  /** The exam's details the paper prints: a click on the paper's header opens them. */
  onDetails: () => void;
  /** The reading text's panel, opened by a click on the text (where the screen has room for it). */
  onText?: () => void;
  /** A question's picture or shape, clicked on the paper: its own panel. */
  onMedia: (questionId: string, kind: 'image' | 'shape') => void;
  /** The paper's plan: its parts and questions, to reorder, with their planned points. */
  onPlan: () => void;
  /** A phone's Format sheet: the open question's, then the whole paper's. */
  onFormat: () => void;
  /** What is left to check (the warnings, then the answer key's questions answered in part), the way to each, and to the next one. */
  review: { checks: PaperIssue[]; onNext: () => void; onGo: (issue: PaperIssue, code?: QuestionIssue) => void } | null;
  /** The panel open beside the paper (or in a sheet): its button shows pressed. */
  panel: BuilderPanelKind | null;
  /** The open question's tools, over it on a phone's paper; null with none open. */
  tools: ReactNode;
  /** The same in the ribbon's Question tab, on a computer. */
  ribbonTools: ReactNode;
};

export type PreviewPanelProps = {
  paper: ExamPaper;
  numbers: Map<string, number>;
  activeQuestionId: string | null;
  showKey: boolean;
  onShowKeyChange: (show: boolean) => void;
  onSelectQuestion: (questionId: string) => void;
  /** `pdf`: to be saved as a file from the browser's print window. */
  onPrint: (kind: PrintKind, pdf?: boolean) => void;
  /** The paper as a Word file to edit: the pupils' copy, and the answer key where `exportKey`. */
  onExport?: (kind: PrintKind) => void;
  exportKey?: boolean;
  /** The pages the paper takes, each time they change. */
  onPageCount?: (count: number) => void;
  onPages?: (pages: string[][]) => void;
  paperRef: RefObject<HTMLDivElement | null>;
  logo?: string | null;
  ministry?: string | null;
  onShortcuts: () => void;
  /** The paper at a glance: its duration, questions and points against the total. */
  summary: ReactNode;
  /** The strip's: the way back, the exam's name, the paper's state, its import, templates and publishing. */
  file: PaperFile;
  /** Rechercher et remplacer: what opens it, and its bar over the sheets. */
  find?: PaperFindBar;
  /** Absent when reading only. */
  edit?: PaperEditBar;
  /**
   * The builder's panel, a sheet over the paper's edge on a wide screen; `wide` for the exam's details.
   * A click on the paper area outside it closes it (`onClose`), as a sheet's does.
   */
  aside?: { wide: boolean; node: ReactNode; onClose: () => void } | null;
};

/** The panel's width: a tenth wider than the panel beside the paper was (23rem, 25rem from 1280 px, 34rem for the details). */
export const ASIDE_PX = { normal: 408, large: 440, wide: 600 } as const;

/** Kept on this device once read: the paper is typed on where it stands. */
const TYPE_HINT_KEY = 'sms.examPaper.typeOnPaperHint';

/**
 * The first time a writer opens a paper with questions, a word that its texts
 * are typed on where they stand: a teacher used to forms would look for a
 * field. Gone for good on this device once read (« Compris »), or once the
 * teacher types on the paper, having found it alone. Storage refused, it is
 * never shown, rather than at every visit.
 */
function useTypeHint(enabled: boolean) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    try { if (window.localStorage.getItem(TYPE_HINT_KEY) !== '1') setShown(true); } catch { /* Not shown: it could not be put away. */ }
  }, [enabled]);
  const dismiss = useCallback(() => {
    setShown(false);
    try { window.localStorage.setItem(TYPE_HINT_KEY, '1'); } catch { /* Gone for this visit. */ }
  }, []);
  return { shown: enabled && shown, dismiss };
}

/**
 * A phone's Insert entries, in its ⋯ menu, as a word processor's: on the paper, a part or the
 * reading text; in the chosen question, where the cursor is, a picture or a
 * shape under its instruction, and a page break before it. With no question
 * chosen, those say to choose one first.
 */
function InsertItems({ paper, questionId, number, edit }: {
  paper: ExamPaper; questionId: string | null; number: number | string | undefined; edit: PaperEditBar;
}) {
  const { t } = useTranslation();
  const place = questionId ? findQuestion(paper, questionId) : null;
  const question = place?.question ?? null;
  // A part's first question heads its group: it cannot be a sub-question.
  const canSub = Boolean(place && place.index > 0);
  const where = question ? t('examPaper.insert.inQuestion', { number: number ?? '' }) : t('examPaper.insert.chooseQuestion');
  const inQuestion = (label: string) => (
    <span className="grid min-w-0 flex-1">
      <span>{label}</span>
      <span className="truncate text-xs text-muted-foreground">{where}</span>
    </span>
  );
  return (
    <>
      <DropdownMenuItem onSelect={edit.onWriting}><FileText className="size-4" aria-hidden />{t('examPaper.writing.label')}</DropdownMenuItem>
      <DropdownMenuItem onSelect={edit.onTable}><Table2 className="size-4" aria-hidden />{t('examPaper.grid.label')}</DropdownMenuItem>
      <DropdownMenuItem onSelect={edit.onImage}>
        <ImageIcon className="size-4" aria-hidden />
        <span className="grid min-w-0 flex-1">
          <span>{t('examPaper.picture.label')}</span>
          <span className="truncate text-xs text-muted-foreground">{t('examPaper.picture.where')}</span>
        </span>
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={edit.onLines}>
        <NotebookPen className="size-4" aria-hidden />
        <span className="grid min-w-0 flex-1">
          <span>{t('examPaper.answer.label')}</span>
          <span className="truncate text-xs text-muted-foreground">{t('examPaper.answer.where')}</span>
        </span>
      </DropdownMenuItem>
      {edit.onWritingPageBreak && (
        <DropdownMenuItem onSelect={edit.onWritingPageBreak}>
          <SeparatorHorizontal className="size-4" aria-hidden />
          <span className="grid min-w-0 flex-1">
            <span>{t('examPaper.writing.pageBreak')}</span>
            <span className="truncate text-xs text-muted-foreground">{t('examPaper.writing.pageBreakWhere')}</span>
          </span>
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onSelect={edit.onAddPart}><Rows3 className="size-4" aria-hidden />{t('examPaper.part.addPart')}</DropdownMenuItem>
      {edit.onAiConvert && (
        <DropdownMenuItem onSelect={edit.onAiConvert}>
          <Sparkles className="size-4" aria-hidden />
          <span className="grid min-w-0 flex-1">
            <span>{t('examPaper.aiConvert.action')}</span>
            <span className="truncate text-xs text-muted-foreground">{t('examPaper.aiConvert.hint')}</span>
          </span>
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onSelect={edit.onRecognise}>
        <ListChecks className="size-4" aria-hidden />
        <span className="grid min-w-0 flex-1">
          <span>{t('examPaper.exercises.action')}</span>
          <span className="truncate text-xs text-muted-foreground">{t('examPaper.exercises.hint')}</span>
        </span>
      </DropdownMenuItem>
      {edit.onAddText && <DropdownMenuItem onSelect={edit.onAddText}><BookOpenText className="size-4" aria-hidden />{t('examPaper.toolbar.addText')}</DropdownMenuItem>}
      <DropdownMenuSeparator />
      <DropdownMenuItem disabled={!question} onSelect={edit.onInsertPicture}><ImagePlus className="size-4" aria-hidden />{inQuestion(t('examPaper.insert.picture'))}</DropdownMenuItem>
      <DropdownMenuItem disabled={!question || question.type === 'label'} onSelect={edit.onInsertShape}><Shapes className="size-4" aria-hidden />{inQuestion(t('examPaper.insert.shape'))}</DropdownMenuItem>
      <DropdownMenuItem disabled={!question} onSelect={edit.onAddSub}><ListTree className="size-4" aria-hidden />{inQuestion(t('examPaper.insert.addSub'))}</DropdownMenuItem>
      <DropdownMenuItem disabled={!canSub} onSelect={() => question && edit.onQuestionLayout({ sub: question.sub ? undefined : true })}>
        <IndentIncrease className="size-4" aria-hidden />
        {inQuestion(t(question?.sub && canSub ? 'examPaper.insert.subOff' : 'examPaper.insert.sub'))}
      </DropdownMenuItem>
      <DropdownMenuItem disabled={!question} onSelect={() => question && edit.onQuestionLayout({ pageBreak: question.pageBreak ? undefined : true })}>
        <SeparatorHorizontal className="size-4" aria-hidden />
        {inQuestion(t(question?.pageBreak ? 'examPaper.insert.pageBreakOff' : 'examPaper.insert.pageBreak'))}
      </DropdownMenuItem>
    </>
  );
}

/** A button of a phone's bottom bar: its icon over its name, a full thumb's width. Also a menu's trigger, which gives it its props. */
function DockButton({ label, accent, className, children, ...props }: ComponentProps<'button'> & { label: string; accent?: boolean }) {
  return (
    <button type="button" {...props}
      className={cn('flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg py-1 text-[11px] font-medium active:bg-muted disabled:opacity-40 data-[state=open]:bg-muted',
        accent ? 'text-primary' : 'text-muted-foreground', className)}>
      {children}<span className="max-w-full truncate">{label}</span>
    </button>
  );
}

/**
 * The paper, as a word processor shows a document: the ribbon above
 * (PaperRibbon), the A4 sheets scrolling under it, clicked to choose a
 * question and typed on where they stand, and the status bar below. On a
 * phone, a strip and a row of tools at the top, and what a thumb needs most in
 * a bar at the bottom: insert, format, undo, redo, print.
 */
export function PreviewPanel({
  paper, numbers, activeQuestionId, showKey, onShowKeyChange, onSelectQuestion, onPrint, onExport, exportKey, onPageCount, onPages, paperRef, logo, ministry, onShortcuts, summary, file, find, edit, aside,
}: PreviewPanelProps) {
  const { t } = useTranslation();
  // « 2 », or « 2b » for a sub-question.
  const names = useMemo(() => questionNames(paper), [paper]);
  const scroller = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const dock = !useMediaQuery('(min-width: 640px)');
  // The focused writing view: the paper and its ribbon over the whole window, its tool or Escape back.
  const [focusView, setFocusView] = useState(false);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // An open dialog, menu or popover takes the Escape first (still there as it closes); a tooltip does not count.
      // The editor's own Escape (leaving a question) marks the event handled, and the brush and the view go all the same.
      if (event.key !== 'Escape' || document.querySelector('[role="dialog"], [role="menu"]')) return;
      stopPainter();
      if (focusView) setFocusView(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focusView]);
  // The page fits the width until zoomed by hand; the percentage brings it back to fit.
  const [fit, setFit] = useState(0.7);
  const [chosen, setChosen] = useState<number | null>(null);
  const zoom = chosen ?? fit;
  const setZoom = (next: number | null) => setChosen(next === null ? null : clampZoom(next));
  const large = useMediaQuery('(min-width: 1280px)');
  // A page on its side is wider: it fits again.
  const sheetWidth = sheetWidthPx(paper.header);
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const update = () => {
      const width = element.clientWidth;
      if (width > 0) setFit(clampZoom(Math.min(MAX_FIT, (width - 2 * GUTTER_PX) / sheetWidth)));
    };
    update();
    // A panel opened beside the paper, a phone turned: the page fits again.
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [sheetWidth]);
  const [pageCount, setPageCount] = useState(1);
  // Stable, as the paper's effect that reports its pages runs again with a new one.
  const reportPages = useCallback((next: number) => { setPageCount(next); onPageCount?.(next); }, [onPageCount]);

  // The question chosen elsewhere (the plan, the next to check) is brought into view on the paper.
  useEffect(() => {
    if (!activeQuestionId || !scroller.current) return;
    const target = scroller.current.querySelector(`.exam-pages [data-question="${CSS.escape(activeQuestionId)}"]`);
    if (!target) return;
    const box = target.getBoundingClientRect(), view = scroller.current.getBoundingClientRect();
    if (box.top < view.top || box.bottom > view.bottom) target.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [activeQuestionId]);

  const zoomLabel = `${Math.round(zoom * 100)}%`;
  // The panel is a sheet over the paper's edge, as a sheet slides over a page: the paper keeps its size and place.
  const asideWidth = aside ? (aside.wide ? ASIDE_PX.wide : large ? ASIDE_PX.large : ASIDE_PX.normal) : 0;
  // Whatever moves the open question on screen: what floats by it follows.
  const layout = useMemo(() => ({ paper, zoom, showKey, pageCount }), [paper, zoom, showKey, pageCount]);
  const keyCount = useMemo(() => paperKeyCount(paper), [paper]);
  const hint = useTypeHint(Boolean(edit) && keyCount.total > 0);
  // A mark in the margin of each question left to check, as a word processor marks a comment; the answer key's apart.
  const checks = edit?.review?.checks;
  const flags = useMemo(() => {
    const marks = new Map<string, 'fix' | 'key'>();
    for (const issue of checks ?? []) {
      if (issue.kind === 'question') marks.set(issue.questionId, 'fix');
      else if (issue.kind === 'key' && !marks.has(issue.questionId)) marks.set(issue.questionId, 'key');
    }
    return marks;
  }, [checks]);
  const side = paper.language === 'ar' ? 'left' : 'right';
  const chosenTable = edit?.onPaper.writing?.table?.active?.id;
  const chosenImage = edit?.onPaper.writing?.image?.active;
  const chosenLines = edit?.onPaper.writing?.lines?.active;

  const actions = { onPrint, onExport, exportKey };
  const openName = activeQuestionId ? names.get(activeQuestionId) : undefined;

  // The search opened from a phone's menu keeps the focus, which the menu closing would take back.
  const searching = useRef(false);
  const moreMenu = (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button type="button" className={TOOL} aria-label={t('examPaper.menu.settings')}><MoreHorizontal className="size-4" aria-hidden /></button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64" onCloseAutoFocus={(event) => { if (searching.current) event.preventDefault(); searching.current = false; }}>
        {find && (
          <DropdownMenuItem onSelect={() => { searching.current = true; find.open(find.replace); }}>
            <Search className="size-4" aria-hidden />{t(find.replace ? 'examPaper.find.replaceTitle' : 'examPaper.find.title')}
          </DropdownMenuItem>
        )}
        {edit && (
          <>
            {edit.onSpellcheck && <DropdownMenuItem onSelect={edit.onSpellcheck}><SpellCheck2 className="size-4" aria-hidden />{t('examPaper.spelling.open')}</DropdownMenuItem>}
            <InsertItems paper={paper} questionId={activeQuestionId} number={openName} edit={edit} />
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem onSelect={(event) => { event.preventDefault(); setZoom(zoom + ZOOM.step); }} disabled={zoom >= ZOOM.max}>
          <ZoomIn className="size-4" aria-hidden />{t('examPaper.preview.zoomIn')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={(event) => { event.preventDefault(); setZoom(zoom - ZOOM.step); }} disabled={zoom <= ZOOM.min}>
          <ZoomOut className="size-4" aria-hidden />{t('examPaper.preview.zoomOut')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onShortcuts}><Keyboard className="size-4" aria-hidden />{t('examPaper.menu.shortcuts')}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  // A phone: the way back, the exam and the file at the top, then what the paper is about; the tools a thumb uses are at the bottom.
  const phoneBars = dock && (
    <>
      <div className="flex min-h-11 shrink-0 items-center gap-1 border-b bg-card px-1.5">
        <BackLink owner={file.owner} />
        <div className="flex min-w-0 flex-1"><PaperTitle examLabel={file.examLabel} onDetails={file.onDetails} /></div>
        <SaveState {...file.save} short keepRoom={Boolean(edit)} />
        <FileMenu compact file={file} actions={actions} />
        {file.onPublish && (
          <NButton type="button" size="sm" autoLoading={false} className="h-8 shrink-0 px-2.5" onClick={file.onPublish} aria-label={t('examPaper.actions.publish')}>
            <Send className="size-4" aria-hidden />
          </NButton>
        )}
      </div>
      <div className="flex min-h-11 shrink-0 items-center gap-1 border-b bg-card px-1.5 py-1">
        {edit && <Tool label={t('examPaper.panel.plan')} pressed={edit.panel === 'plan'} onClick={edit.onPlan}><ListTree className="size-4" aria-hidden /></Tool>}
        {edit?.review && <ReviewChip review={edit.review} paper={paper} />}
        <div className="ms-auto flex min-w-0 items-center gap-0.5">
          {summary}
          {/* The answer key shown on the paper, in green: pressed while it is. */}
          <Tool label={t('examPaper.preview.answerKey')} pressed={showKey} onClick={() => onShowKeyChange(!showKey)}><FileCheck2 className="size-4" aria-hidden /></Tool>
          <button type="button" onClick={() => setZoom(null)} aria-label={`${t('examPaper.preview.fit')} (${zoomLabel})`}
            className="h-8 min-w-11 rounded-md px-1 text-xs font-medium tabular-nums text-muted-foreground hover:bg-muted">{zoomLabel}</button>
          {moreMenu}
        </div>
      </div>
    </>
  );

  return (
    <section className={cn('@container flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-card', focusView && 'fixed inset-0 z-50 h-dvh rounded-none border-0')}
      aria-label={t('examPaper.preview.title')} data-focus-view={focusView ? '' : undefined}>
      {phoneBars}
      {!dock && (
        <PaperRibbon paper={paper} file={file} actions={actions} questionId={activeQuestionId} questionName={openName === undefined ? undefined : String(openName)} showKey={showKey} onShowKey={onShowKeyChange}
          focusView={focusView} onFocusView={setFocusView} onShortcuts={onShortcuts} find={find} edit={edit} />
      )}
      {edit && <WritingContextMenu onPageBreak={edit.onWritingPageBreak} />}
      {edit && dock && <WritingTools />}
      {/* With the key shown, the questions it has no answer for: an empty key is not a broken one. */}
      {showKey && keyCount.total > 0 && keyCount.keyed < keyCount.total && (
        <p role="status" className="flex shrink-0 items-center gap-2 border-b bg-amber-50 px-3 py-1.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <Info className="size-3.5 shrink-0" aria-hidden />
          {keyCount.partial > 0
            ? t('examPaper.preview.keyMissingPartial', { keyed: keyCount.keyed, partial: keyCount.partial, total: keyCount.total })
            : t('examPaper.preview.keyMissing', { keyed: keyCount.keyed, total: keyCount.total })}
        </p>
      )}
      {/* The frame is measured for the zoom that fits; the scroll inside it has an overlay bar that takes no width. */}
      {/* A click outside the panel closes it, as outside a sheet; one on a question (or the reading text) shows it in it instead,
          and the open question's own tools leave it open. Menus and popovers are portals: their clicks are not here. */}
      <div ref={scroller} className="relative min-h-0 flex-1 bg-muted/70"
        onPointerDownCapture={aside ? (event) => {
          // Shift+click selects from what is open to there (PaperSpan), which then lets it go.
          if (event.shiftKey && edit) return;
          if (event.target instanceof Element && event.target.closest('[data-builder-panel], [data-question], [data-reading-text], [data-keep-panel]')) return;
          aside.onClose();
        } : undefined}>
        {aside && (
          <div data-builder-panel="" className="absolute inset-y-0 end-0 z-30 flex max-w-full" style={{ width: asideWidth }}>
            {aside.node}
          </div>
        )}
        {/* Beside the panel when it is open: neither hides the other, nor moves the paper. */}
        {find?.node && (
          <div className="absolute inset-x-2 top-2 z-20 sm:inset-x-auto sm:w-96" style={dock ? undefined : { insetInlineEnd: asideWidth + 14, maxWidth: `calc(100% - ${asideWidth + 22}px)` }}>{find.node}</div>
        )}
        {hint.shown && (
          <div role="status" className="absolute inset-x-3 bottom-3 z-20 mx-auto flex w-fit max-w-md items-center gap-2.5 rounded-xl border border-primary/30 bg-background/95 py-2 pe-2 ps-3 text-sm shadow-lg backdrop-blur">
            {dock ? <Pointer className="size-4 shrink-0 text-primary" aria-hidden /> : <MousePointerClick className="size-4 shrink-0 text-primary" aria-hidden />}
            <p className="min-w-0 flex-1 leading-snug">{t(dock ? 'examPaper.onPaper.typeHintTouch' : 'examPaper.onPaper.typeHint')}</p>
            <NButton type="button" size="sm" variant="ghost" autoLoading={false} className="h-8 shrink-0 px-2.5 font-semibold text-primary" onClick={hint.dismiss}>
              {t('examPaper.onPaper.gotIt')}
            </NButton>
          </div>
        )}
        <NajmScroll axis="both" autoHide="leave" className="h-full">
          <div className="pb-4 pt-3" style={{ paddingInline: GUTTER_PX }}>
            {/* Typing on the paper once is knowing it: the hint goes. */}
            <div ref={frame} className="relative mx-auto w-fit"
              onFocusCapture={hint.shown ? (event) => { if (event.target instanceof HTMLElement && event.target.classList.contains('is-editing')) hint.dismiss(); } : undefined}>
              <PaperPreview
                ref={paperRef}
                paper={paper}
                numbers={numbers}
                activeQuestionId={activeQuestionId}
                showKey={showKey}
                logo={logo}
                ministry={ministry}
                emptyText={t(edit ? 'examPaper.preview.empty' : 'examPaper.preview.emptyRead')}
                onSelectQuestion={onSelectQuestion}
                onSelectHeader={edit?.onDetails}
                onSelectText={edit?.onText}
                onSelectMedia={edit?.onMedia}
                edit={edit?.onPaper}
                flags={edit ? flags : undefined}
                placeholders={edit ? { text: t('examPaper.preview.textPlaceholder'), part: t('examPaper.preview.partPlaceholder') } : undefined}
                onPageCount={reportPages}
                onPages={onPages}
                style={{ zoom, '--zoom': zoom } as CSSProperties}
              />
              {edit?.onPaper.writing?.span && (
                <PaperSpan paper={paper} pages={paperRef} editor={edit.onPaper.writing.span} showKey={showKey}
                  chosen={activeQuestionId ? BLOCK.question(activeQuestionId) : chosenTable ? BLOCK.table(chosenTable) : chosenImage ? BLOCK.image(chosenImage) : chosenLines ? BLOCK.lines(chosenLines) : null} />
              )}
              {/* On a computer, these are in the ribbon: the question's, the table's and the picture's tabs. */}
              {dock && edit?.tools && (
                <FloatingTools frame={frame} questionId={activeQuestionId} side={side} place="above" layout={layout}>{edit.tools}</FloatingTools>
              )}
              {/* A chosen answer area, or on a phone a table or a picture: its tools by it. */}
              {edit && ([
                [dock && chosenTable && BLOCK.table(chosenTable), <TableTools key="table" paper={paper} edit={edit.onPaper} />],
                [dock && chosenImage && BLOCK.image(chosenImage), <ImageTools key="image" paper={paper} edit={edit.onPaper} />],
                [chosenLines && BLOCK.lines(chosenLines), <LinesTools key="lines" paper={paper} edit={edit.onPaper} />],
              ] as const).map(([anchor, tools], index) => anchor && (
                // Under it: the instruction above it stays to read.
                <FloatingTools key={index} frame={frame} questionId={null} anchor={anchor} side={side} place="below" layout={layout}>{tools}</FloatingTools>
              ))}
            </div>
          </div>
        </NajmScroll>
      </div>
      {dock ? edit && (
        <nav className="flex shrink-0 items-stretch gap-1 border-t bg-card px-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] pt-1" aria-label={t('examPaper.toolbar.label')}>
          <DockButton label={t('examPaper.toolbar.insert')} onClick={edit.onInsert} accent>
            <span className="flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground"><Plus className="size-4" aria-hidden /></span>
          </DockButton>
          <DockButton label={t('examPaper.panel.format')} onClick={edit.onFormat}><SlidersHorizontal className="size-5" aria-hidden /></DockButton>
          <DockButton label={t('examPaper.undo')} disabled={!edit.canUndo} onClick={edit.onUndo}><Undo2 className="size-5 rtl:-scale-x-100" aria-hidden /></DockButton>
          <DockButton label={t('examPaper.menu.redo')} disabled={!edit.canRedo} onClick={edit.onRedo}><Redo2 className="size-5 rtl:-scale-x-100" aria-hidden /></DockButton>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <DockButton label={t('examPaper.preview.print')}><Printer className="size-5" aria-hidden /></DockButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60"><PrintItems {...actions} /></DropdownMenuContent>
          </DropdownMenu>
        </nav>
      ) : <PaperStatusBar paper={paper} pageCount={pageCount} summary={summary} review={edit?.review} zoom={zoom} onZoom={setZoom} />}
    </section>
  );
}
