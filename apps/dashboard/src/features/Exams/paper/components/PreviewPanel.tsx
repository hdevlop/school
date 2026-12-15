'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode, type RefObject } from 'react';
import {
  AArrowDown, AArrowUp, AlertTriangle, BookOpenText, ChevronDown, FileCheck2, FileText, FoldVertical, Info, Keyboard, ListTree, Minus,
  MoreHorizontal, MousePointerClick, Plus, Pointer, Printer, Redo2, Rows3, Save, SeparatorHorizontal, SlidersHorizontal, SpellCheck2, Undo2, UnfoldVertical, ZoomIn, ZoomOut,
} from 'lucide-react';
import {
  cn, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, NajmScroll, NButton,
  SimpleTooltip, toast, useMediaQuery,
} from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { EXAM_PAPER_TEXT_STYLES, type ExamPaper } from '@sms/contracts';
import { findQuestion, paperKeyCount } from '../config/examPaperModel';
import { paperSpacingStep, paperTextSize, paperTextSizeStep, questionTextSize, spaceAfterStep, textSizeStep } from '../config/paperLayout';
import { PaperPreview } from './PaperPreview';
import { FloatingTools, type PaperEdit } from './PaperEditing';
import type { PaperLayout, QuestionLayout } from './PaperFormat';
import type { BuilderPanelKind } from './BuilderPanel';
import { STYLE_ICONS } from './BoldTextArea';
import { useStyleTarget } from './styleTarget';

const ZOOM = { min: 0.3, max: 2, step: 0.1 } as const;
/** The paper's width at 100 %: an A4 page, 210 mm. */
const PAPER_WIDTH_PX = 794;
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
  canUndo: boolean; canRedo: boolean; onUndo: () => void; onRedo: () => void; onSave: () => void;
  onSpellcheck?: () => void;
  /** The texts typed on the paper itself. */
  onPaper: PaperEdit;
  /** The whole paper's text size or spacing, from the bar with no question chosen. */
  onLayout: (patch: PaperLayout) => void;
  /** The open question's size or room after it, from the bar. */
  onQuestionLayout: (patch: QuestionLayout) => void;
  /** A new question: its types, to go after the open question or at the paper's end. */
  onInsert: () => void;
  onAddPart: () => void;
  /** Given while the paper has no reading text. */
  onAddText?: () => void;
  /** The exam's details the paper prints; `detailsToFix` of them need the teacher. */
  onDetails: () => void;
  detailsToFix: number;
  /** The paper's plan: its parts and questions, to reorder, with their planned points. */
  onPlan: () => void;
  /** A phone's Format sheet: the open question's, then the whole paper's. */
  onFormat: () => void;
  /** What is left to check, and the way to the next one. */
  review: { count: number; onNext: () => void } | null;
  /** The panel open beside the paper (or in a sheet): its button shows pressed. */
  panel: BuilderPanelKind | null;
  /** The open question's tools, over it on the paper; null with none open. */
  tools: ReactNode;
  /** Under the open question: a new one right after it. */
  insertHere: ReactNode;
};

type Props = {
  paper: ExamPaper;
  numbers: Map<string, number>;
  activeQuestionId: string | null;
  showKey: boolean;
  onShowKeyChange: (show: boolean) => void;
  onSelectQuestion: (questionId: string) => void;
  onPrint: (kind: PrintKind) => void;
  /** The pages the paper takes, each time they change. */
  onPageCount?: (count: number) => void;
  paperRef: RefObject<HTMLDivElement | null>;
  logo?: string | null;
  ministry?: string | null;
  onShortcuts: () => void;
  /** The paper at a glance: its duration, questions and points against the total. */
  summary: ReactNode;
  /** Absent when reading only. */
  edit?: PaperEditBar;
};

const TOOL = 'flex h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-md px-1.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40 aria-pressed:bg-primary/10 aria-pressed:text-primary data-[state=open]:bg-muted data-[state=open]:text-foreground';
/**
 * A tool's words show where the paper's bar has room for them (a panel beside
 * it takes some); its tooltip says them everywhere. As the bar narrows, what
 * helps least goes first, so it keeps to one row down to 1280 px, panel open
 * or not: these words (96rem), the scope (80rem), Print's words (74rem), the
 * size and spacing read out (66rem), then Save and Spelling (53rem), which the
 * ⋯ menu has too. Measured in French, the longest of its languages here.
 */
const LABEL = 'hidden @min-[96rem]:inline';

function Tool({ label, shortcut, disabled, pressed, onClick, words, keepFocus, className, children }: {
  label: string; shortcut?: string; disabled?: boolean; pressed?: boolean; onClick?: () => void;
  /** The label shown beside the icon, where there is room. */
  words?: boolean;
  /** A click leaves the focus, and the selection, in the text typed in. */
  keepFocus?: boolean;
  className?: string; children: ReactNode;
}) {
  return (
    <SimpleTooltip content={shortcut ? `${label} (${shortcut})` : label}>
      <button type="button" aria-label={label} aria-pressed={pressed} aria-keyshortcuts={shortcut?.replace(/ /g, '+')}
        disabled={disabled} onClick={onClick} onMouseDown={keepFocus ? (event) => event.preventDefault() : undefined}
        className={cn(TOOL, className)}>
        {children}{words && <span className={LABEL}>{label}</span>}
      </button>
    </SimpleTooltip>
  );
}

const Separator = () => <span className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden />;

/**
 * A size or a room, read out between its two buttons where the bar has room;
 * narrower (a panel beside it), the panel's Format says it, and the buttons'
 * tooltips.
 */
const READOUT = 'hidden min-w-14 text-center text-xs font-medium tabular-nums @min-[66rem]:block';

/**
 * Size and room, as a word processor's bar: they change what is chosen, the
 * open question, or with none the whole paper, which the bar names first.
 */
function FormatTools({ paper, questionId, number, onLayout, onQuestionLayout }: {
  paper: ExamPaper; questionId: string | null; number: number | undefined;
  onLayout: (patch: PaperLayout) => void; onQuestionLayout: (patch: QuestionLayout) => void;
}) {
  const { t } = useTranslation();
  const { header } = paper;
  const question = questionId ? findQuestion(paper, questionId)?.question ?? null : null;
  const scope = question ? t('examPaper.toolbar.scopeQuestion', { number: number ?? '' }) : t('examPaper.toolbar.scopePaper');
  const step = <T,>(change: T | null, apply: (patch: T) => void) => (change ? () => apply(change) : undefined);
  const size = question ? questionTextSize(question, header) : paperTextSize(header);
  const smaller = question ? step(textSizeStep(question, header, -1), onQuestionLayout) : step(paperTextSizeStep(header, -1), onLayout);
  const larger = question ? step(textSizeStep(question, header, 1), onQuestionLayout) : step(paperTextSizeStep(header, 1), onLayout);
  const less = question ? step(spaceAfterStep(question, -1), onQuestionLayout) : step(paperSpacingStep(header, -1), onLayout);
  const more = question ? step(spaceAfterStep(question, 1), onQuestionLayout) : step(paperSpacingStep(header, 1), onLayout);
  // Each readout says what it measures: the paper's size and spacing are both « Normal » by default.
  const room = question
    ? t('examPaper.toolbar.spaceAfter', { count: question.spaceAfter ?? 0 })
    : t('examPaper.toolbar.spacingValue', { value: t(`examPaper.format.spacings.${header.spacing ?? 'normal'}`) });
  const of = (label: string) => `${label} · ${scope}`;
  return (
    <div role="group" aria-label={of(t('examPaper.format.open'))} className="flex items-center gap-0.5">
      <span className={cn('me-1 hidden max-w-32 truncate rounded px-1.5 py-0.5 text-[11px] font-semibold @min-[80rem]:inline',
        question ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground')}>{scope}</span>
      <Tool label={of(t('examPaper.format.smaller'))} disabled={!smaller} onClick={smaller}><AArrowDown className="size-4" aria-hidden /></Tool>
      <span className={READOUT} aria-live="polite">{t('examPaper.toolbar.sizeValue', { value: t(`examPaper.format.sizes.${size}`) })}</span>
      <Tool label={of(t('examPaper.format.larger'))} disabled={!larger} onClick={larger}><AArrowUp className="size-4" aria-hidden /></Tool>
      <Tool label={of(question ? t('examPaper.format.lessSpace') : t('examPaper.toolbar.tighter'))} disabled={!less} onClick={less}><FoldVertical className="size-4" aria-hidden /></Tool>
      <span className={cn(READOUT, 'min-w-16')} aria-live="polite">{room}</span>
      <Tool label={of(question ? t('examPaper.format.moreSpace') : t('examPaper.toolbar.airier'))} disabled={!more} onClick={more}><UnfoldVertical className="size-4" aria-hidden /></Tool>
    </div>
  );
}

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

/** The bar's keys for each style, as a word processor's. */
const STYLE_SHORTCUTS = { bold: 'Ctrl B', italic: 'Ctrl I', underline: 'Ctrl U' } as const;

/**
 * Bold, italic, underline, for the words selected where the teacher types: a
 * question's words or the reading text, on the paper or in their form. Pressed
 * when every word selected has it; with no such text typed in, a click says
 * where to type.
 */
function StyleTools() {
  const { t } = useTranslation();
  const { target, active } = useStyleTarget();
  return (
    <div role="group" aria-label={t('examPaper.toolbar.styles')} className="flex items-center gap-0.5">
      {EXAM_PAPER_TEXT_STYLES.map((style) => {
        const Icon = STYLE_ICONS[style];
        return (
          <Tool key={style} label={t(`examPaper.toolbar.${style}`)} shortcut={STYLE_SHORTCUTS[style]} keepFocus pressed={Boolean(target) && active[style]}
            onClick={() => (target ? target.toggle(style) : toast(t('examPaper.toolbar.styleHint')))}>
            <Icon className="size-4" aria-hidden />
          </Tool>
        );
      })}
    </div>
  );
}

/** The open question on a new page: pressed while it starts one; with none open, a click says to choose one. */
function PageBreakTool({ paper, questionId, onQuestionLayout }: {
  paper: ExamPaper; questionId: string | null; onQuestionLayout: (patch: QuestionLayout) => void;
}) {
  const { t } = useTranslation();
  const question = questionId ? findQuestion(paper, questionId)?.question ?? null : null;
  return (
    <Tool label={t('examPaper.toolbar.pageBreak')} pressed={question?.pageBreak === true}
      onClick={() => (question ? onQuestionLayout({ pageBreak: question.pageBreak ? undefined : true }) : toast(t('examPaper.toolbar.pageBreakHint')))}>
      <SeparatorHorizontal className="size-4" aria-hidden />
    </Tool>
  );
}

/** « À vérifier : 3 », and a click goes to the next one. */
function ReviewChip({ review, compact = false }: { review: NonNullable<PaperEditBar['review']>; compact?: boolean }) {
  const { t } = useTranslation();
  return (
    <SimpleTooltip content={t('examPaper.toolbar.nextToCheck')}>
      <button type="button" onClick={review.onNext}
        className="flex h-7 shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2.5 text-xs font-semibold text-amber-900 hover:bg-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60">
        <AlertTriangle className="size-3.5" aria-hidden />
        {compact ? <span aria-label={t('examPaper.question.toCheck', { count: review.count })}>{review.count}</span> : t('examPaper.question.toCheck', { count: review.count })}
      </button>
    </SimpleTooltip>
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
 * The paper, as a word processor shows a document: its bar of tools above,
 * the A4 sheets in the middle (clicked to choose a question, typed on where
 * they stand), and under them the pages, the points and the zoom. On a phone
 * the tools a thumb needs most go to a bar at the bottom: insert, format,
 * undo, redo, print.
 */
export function PreviewPanel({
  paper, numbers, activeQuestionId, showKey, onShowKeyChange, onSelectQuestion, onPrint, onPageCount, paperRef, logo, ministry, onShortcuts, summary, edit,
}: Props) {
  const { t } = useTranslation();
  const scroller = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const dock = !useMediaQuery('(min-width: 640px)');
  // The page fits the width until zoomed by hand; the percentage brings it back to fit.
  const [fit, setFit] = useState(0.7);
  const [chosen, setChosen] = useState<number | null>(null);
  const zoom = chosen ?? fit;
  const setZoom = (next: number | null) => setChosen(next === null ? null : clampZoom(next));
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const update = () => {
      const width = element.clientWidth;
      if (width > 0) setFit(clampZoom(Math.min(MAX_FIT, (width - 2 * GUTTER_PX) / PAPER_WIDTH_PX)));
    };
    update();
    // A panel opened beside the paper, a phone turned: the page fits again.
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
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
  // Whatever moves the open question on screen: what floats by it follows.
  const layout = useMemo(() => ({ paper, zoom, showKey, pageCount }), [paper, zoom, showKey, pageCount]);
  const keyCount = useMemo(() => paperKeyCount(paper), [paper]);
  const hint = useTypeHint(Boolean(edit) && keyCount.total > 0);
  const side = paper.language === 'ar' ? 'left' : 'right';
  const shortcut = (keys: string) => <span className="ms-auto ps-4 text-xs tracking-wide text-muted-foreground">{keys}</span>;

  const zoomTools = (
    <div className="flex items-center gap-0.5" role="group" aria-label={t('examPaper.preview.zoom')}>
      <Tool label={t('examPaper.preview.zoomOut')} disabled={zoom <= ZOOM.min} onClick={() => setZoom(zoom - ZOOM.step)}><Minus className="size-3.5" aria-hidden /></Tool>
      <SimpleTooltip content={t('examPaper.preview.fit')}>
        <button type="button" onClick={() => setZoom(null)} aria-label={`${t('examPaper.preview.fit')} (${zoomLabel})`} aria-pressed={chosen === null}
          className="h-7 min-w-12 rounded-md px-1.5 text-xs font-medium tabular-nums text-muted-foreground hover:bg-muted hover:text-foreground aria-pressed:text-foreground">
          <span aria-live="polite">{zoomLabel}</span>
        </button>
      </SimpleTooltip>
      <Tool label={t('examPaper.preview.zoomIn')} disabled={zoom >= ZOOM.max} onClick={() => setZoom(zoom + ZOOM.step)}><Plus className="size-3.5" aria-hidden /></Tool>
    </div>
  );

  // The button prints the pupils' paper, whatever is shown; the answer key is its own entry, beside it.
  const printChoices = (
    <DropdownMenuContent align="end" className="w-60">
      <DropdownMenuItem onSelect={() => onPrint('pupil')}><FileText className="size-4" aria-hidden />{t('examPaper.menu.print')}</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => onPrint('key')}><FileCheck2 className="size-4" aria-hidden />{t('examPaper.menu.printKey')}</DropdownMenuItem>
    </DropdownMenuContent>
  );
  const printTool = (
    <div className="flex shrink-0 items-center" role="group">
      <SimpleTooltip content={`${t('examPaper.menu.print')} (Ctrl P)`}>
        <NButton type="button" size="sm" variant="outline" autoLoading={false} className="h-8 rounded-e-none px-2.5" onClick={() => onPrint('pupil')} aria-label={t('examPaper.menu.print')}>
          <Printer className="size-4" aria-hidden /><span className="hidden @min-[74rem]:inline">{t('examPaper.menu.print')}</span>
        </NButton>
      </SimpleTooltip>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label={t('examPaper.preview.printChoices')}
            className="flex h-8 items-center rounded-e-md border border-s-0 border-input px-1 hover:bg-muted data-[state=open]:bg-muted">
            <ChevronDown className="size-3.5" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        {printChoices}
      </DropdownMenu>
    </div>
  );

  // The answer key shown on the paper, in green: pressed while it is.
  const keyToggle = (
    <Tool label={t('examPaper.preview.answerKey')} words={!dock} pressed={showKey} onClick={() => onShowKeyChange(!showKey)}>
      <FileCheck2 className="size-4" aria-hidden />
    </Tool>
  );

  const detailsTool = edit && (
    <Tool label={t('examPaper.tabs.infos')} words pressed={edit.panel === 'details'} onClick={edit.onDetails} className="relative">
      <Info className="size-4" aria-hidden />
      {edit.detailsToFix > 0 && <span className="absolute end-1 top-1 size-2 rounded-full bg-amber-500" aria-label={t('examPaper.tabs.toFix', { count: edit.detailsToFix })} />}
    </Tool>
  );
  const planTool = edit && (
    <Tool label={t('examPaper.panel.plan')} words pressed={edit.panel === 'plan'} onClick={edit.onPlan}>
      <ListTree className="size-4" aria-hidden />
    </Tool>
  );

  const moreMenu = (
    <DropdownMenu modal={false}>
      <SimpleTooltip content={t('examPaper.menu.settings')}>
        <DropdownMenuTrigger asChild>
          <button type="button" className={TOOL} aria-label={t('examPaper.menu.settings')}><MoreHorizontal className="size-4" aria-hidden /></button>
        </DropdownMenuTrigger>
      </SimpleTooltip>
      <DropdownMenuContent align="end" className="w-64">
        {/* Saving and spelling here too: a narrow bar (a panel beside it) leaves them out. */}
        {edit && (
          <>
            <DropdownMenuItem onSelect={edit.onSave}><Save className="size-4" aria-hidden />{t('examPaper.actions.save')}{!dock && shortcut('Ctrl S')}</DropdownMenuItem>
            {edit.onSpellcheck && <DropdownMenuItem onSelect={edit.onSpellcheck}><SpellCheck2 className="size-4" aria-hidden />{t('examPaper.spelling.open')}{!dock && shortcut('F7')}</DropdownMenuItem>}
            {dock && <DropdownMenuItem onSelect={edit.onAddPart}><Rows3 className="size-4" aria-hidden />{t('examPaper.part.addPart')}</DropdownMenuItem>}
            {dock && edit.onAddText && <DropdownMenuItem onSelect={edit.onAddText}><BookOpenText className="size-4" aria-hidden />{t('examPaper.toolbar.addText')}</DropdownMenuItem>}
            <DropdownMenuSeparator />
          </>
        )}
        {dock && (
          <>
            <DropdownMenuItem onSelect={(event) => { event.preventDefault(); setZoom(zoom + ZOOM.step); }} disabled={zoom >= ZOOM.max}>
              <ZoomIn className="size-4" aria-hidden />{t('examPaper.preview.zoomIn')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={(event) => { event.preventDefault(); setZoom(zoom - ZOOM.step); }} disabled={zoom <= ZOOM.min}>
              <ZoomOut className="size-4" aria-hidden />{t('examPaper.preview.zoomOut')}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem onSelect={onShortcuts}><Keyboard className="size-4" aria-hidden />{t('examPaper.menu.shortcuts')}{shortcut('?')}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const pages = <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{t('examPaper.preview.pages', { count: pageCount })}</span>;

  const toolbar = dock ? (
    // A phone: what the paper is about at the top; the tools a thumb uses at the bottom.
    <div className="flex min-h-11 shrink-0 items-center gap-1 border-b bg-card px-1.5 py-1">
      {detailsTool}
      {planTool}
      {edit?.review && <ReviewChip review={edit.review} compact />}
      <div className="ms-auto flex min-w-0 items-center gap-0.5">
        {summary}
        {keyToggle}
        <button type="button" onClick={() => setZoom(null)} aria-label={`${t('examPaper.preview.fit')} (${zoomLabel})`}
          className="h-8 min-w-11 rounded-md px-1 text-xs font-medium tabular-nums text-muted-foreground hover:bg-muted">{zoomLabel}</button>
        {!edit && (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <button type="button" className={TOOL} aria-label={t('examPaper.preview.print')}><Printer className="size-4" aria-hidden /></button>
            </DropdownMenuTrigger>
            {printChoices}
          </DropdownMenu>
        )}
        {moreMenu}
      </div>
    </div>
  ) : (
    <div className="flex shrink-0 flex-wrap items-center gap-x-0.5 gap-y-1 border-b bg-card px-2 py-1.5" role="toolbar" aria-label={t('examPaper.toolbar.label')}>
      {edit && (
        <>
          <SimpleTooltip content={t('examPaper.part.addQuestion')}>
            <NButton type="button" size="sm" autoLoading={false} className="h-8 gap-1.5 px-2.5" onClick={edit.onInsert} aria-label={t('examPaper.part.addQuestion')}>
              <Plus className="size-4" aria-hidden />{t('examPaper.toolbar.question')}
            </NButton>
          </SimpleTooltip>
          <Tool label={t('examPaper.part.addPart')} onClick={edit.onAddPart}><Rows3 className="size-4" aria-hidden /><span className={LABEL}>{t('examPaper.toolbar.part')}</span></Tool>
          {edit.onAddText && (
            <Tool label={t('examPaper.toolbar.addText')} onClick={edit.onAddText}><BookOpenText className="size-4" aria-hidden /><span className={LABEL}>{t('examPaper.text.title')}</span></Tool>
          )}
          <Separator />
          <Tool label={t('examPaper.menu.undo')} shortcut="Ctrl Z" disabled={!edit.canUndo} onClick={edit.onUndo}><Undo2 className="size-4 rtl:-scale-x-100" aria-hidden /></Tool>
          <Tool label={t('examPaper.menu.redo')} shortcut="Ctrl Y" disabled={!edit.canRedo} onClick={edit.onRedo}><Redo2 className="size-4 rtl:-scale-x-100" aria-hidden /></Tool>
          <Separator />
          <StyleTools />
          <Separator />
          <FormatTools paper={paper} questionId={activeQuestionId} number={activeQuestionId ? numbers.get(activeQuestionId) : undefined}
            onLayout={edit.onLayout} onQuestionLayout={edit.onQuestionLayout} />
          <PageBreakTool paper={paper} questionId={activeQuestionId} onQuestionLayout={edit.onQuestionLayout} />
          {/* Where the bar has room: the ⋯ menu has them everywhere. */}
          <div className="hidden items-center gap-0.5 @min-[53rem]:flex">
            <Separator />
            {edit.onSpellcheck && (
              <Tool label={t('examPaper.spelling.open')} shortcut="F7" onClick={edit.onSpellcheck}><SpellCheck2 className="size-4" aria-hidden /></Tool>
            )}
            <Tool label={t('examPaper.actions.save')} shortcut="Ctrl S" onClick={edit.onSave}><Save className="size-4" aria-hidden /></Tool>
          </div>
        </>
      )}
      <div className="ms-auto flex items-center gap-0.5">
        {detailsTool}
        {planTool}
        {edit && <Separator />}
        {keyToggle}
        {printTool}
        {moreMenu}
      </div>
    </div>
  );

  return (
    <section className="@container flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-card" aria-label={t('examPaper.preview.title')}>
      {toolbar}
      {/* With the key shown, the questions it has no answer for: an empty key is not a broken one. */}
      {showKey && keyCount.total > 0 && keyCount.keyed < keyCount.total && (
        <p role="status" className="flex shrink-0 items-center gap-2 border-b bg-amber-50 px-3 py-1.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <Info className="size-3.5 shrink-0" aria-hidden />
          {t('examPaper.preview.keyMissing', { keyed: keyCount.keyed, total: keyCount.total })}
        </p>
      )}
      {/* The frame is measured for the zoom that fits; the scroll inside it has an overlay bar that takes no width. */}
      <div ref={scroller} className="relative min-h-0 flex-1 bg-muted/70">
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
          <div className="py-4" style={{ paddingInline: GUTTER_PX }}>
            {/* Room above the first page for the tools of a question at its top. */}
            {/* Typing on the paper once is knowing it: the hint goes. */}
            <div ref={frame} className={cn('relative mx-auto w-fit', edit && 'pt-10')}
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
                edit={edit?.onPaper}
                onPageCount={reportPages}
                style={{ zoom }}
              />
              {edit?.tools && (
                <FloatingTools frame={frame} questionId={activeQuestionId} side={side} place="above" layout={layout}>{edit.tools}</FloatingTools>
              )}
              {edit?.insertHere && (
                <FloatingTools frame={frame} questionId={activeQuestionId} side={side} place="below" layout={layout}>{edit.insertHere}</FloatingTools>
              )}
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
            {printChoices}
          </DropdownMenu>
        </nav>
      ) : (
        // A word processor's status bar: the pages, the points against the total, what is left to check, the zoom.
        <div className="flex min-h-9 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-t bg-card px-3 py-1">
          {pages}
          {summary}
          {edit?.review && <ReviewChip review={edit.review} />}
          <div className="ms-auto">{zoomTools}</div>
        </div>
      )}
    </section>
  );
}
