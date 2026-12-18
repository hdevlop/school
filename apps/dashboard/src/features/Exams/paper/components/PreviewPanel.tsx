'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type FocusEvent, type ReactNode, type RefObject } from 'react';
import {
  Table2, Trash2, ArrowDown, ImageIcon, MoveUp, MoveDown, NotebookPen, Minus, X, AlignLeft, AlignCenter, AlignRight, AlignJustify, List, ListOrdered, PilcrowLeft, PilcrowRight, Languages,
  AArrowDown, AArrowUp, ALargeSmall, AlertTriangle, ArrowRight, BookOpenText, ChevronDown, ClipboardList, ClipboardPaste, FileCheck2, FileDown, FileText, FileUp, FoldVertical, ImagePlus, Info, Keyboard, Link2, ListChecks, ListTree,
  MoreHorizontal, MousePointerClick, Pilcrow, Plus, Pointer, Printer, Redo2, Rows3, SeparatorHorizontal, Shapes, Sigma, SlidersHorizontal, Sparkles, SpellCheck2, Undo2, UnfoldVertical, ZoomIn, ZoomOut,
  type LucideIcon,
} from 'lucide-react';
import {
  cn, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, NajmScroll, NButton,
  Popover, PopoverContent, PopoverTrigger, SimpleTooltip, toast, useMediaQuery,
} from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { EXAM_PAPER_LIMITS, EXAM_PAPER_TEXT_STYLES, FREE_LINES, FREE_LINES_RULING_VALUES, freeImageMaxWidth, type WritingLayout, type ExamPaper } from '@sms/contracts';
import { moveFreeImage } from '../config/freeImage';
import { moveFreeLines } from '../config/freeLines';
import { BLOCK } from '../config/paperPages';
import { NumberField } from './paperFields';
import { checkGroups, findQuestion, paperKeyCount, type CheckRow, type PaperIssue, type QuestionIssue } from '../config/examPaperModel';
import { paperSpacingStep, paperTextSize, paperTextSizeStep } from '../config/paperLayout';
import { PaperPreview } from './PaperPreview';
import { FloatingTools, type PaperEdit } from './PaperEditing';
import type { PaperLayout, QuestionLayout } from './PaperFormat';
import type { BuilderPanelKind } from './BuilderPanel';
import { STYLE_ICONS } from './BoldTextArea';
import { useIssueLine } from './BuilderDialogs';
import { releaseStyleTarget, useStyleTarget } from './styleTarget';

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
  canUndo: boolean; canRedo: boolean; onUndo: () => void; onRedo: () => void;
  onSpellcheck?: () => void;
  /** The texts typed on the paper itself. */
  onPaper: PaperEdit;
  /** The whole paper's text size or spacing, from the bar with no question chosen. */
  onLayout: (patch: PaperLayout) => void;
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
  /** Given while the paper has no reading text. */
  onAddText?: () => void;
  /** A Word file read on this device, placed at the caret or elsewhere after a preview. */
  onWord?: () => void;
  /** The import's name: every kind of file, or a Word file alone when the AI cannot read. */
  wordLabel?: string;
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
  /** Absent when reading only. */
  edit?: PaperEditBar;
  /**
   * The builder's panel, a sheet over the paper's edge on a wide screen; `wide` for the exam's details.
   * A click on the paper area outside it closes it (`onClose`), as a sheet's does.
   */
  aside?: { wide: boolean; node: ReactNode; onClose: () => void } | null;
};

/** The panel's width: a tenth wider than the panel beside the paper was (23rem, 25rem from 1280 px, 34rem for the details). */
const ASIDE_PX = { normal: 408, large: 440, wide: 600 } as const;

const TOOL = 'flex h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-md px-1.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40 aria-pressed:bg-primary/10 aria-pressed:text-primary data-[state=open]:bg-muted data-[state=open]:text-foreground';
/**
 * A tool of the bar: an icon, its name (and its keys) said on hover. The bar
 * is icons only, the words in their tooltips and popovers, so it keeps to
 * one row; Save and Spelling, which the ⋯ menu also has, leave it where a
 * panel beside it leaves too little room (53rem).
 */
function Tool({ label, shortcut, disabled, pressed, onClick, keepFocus, className, children }: {
  label: string; shortcut?: string; disabled?: boolean; pressed?: boolean; onClick?: () => void;
  /** A click leaves the focus, and the selection, in the text typed in. */
  keepFocus?: boolean;
  className?: string; children: ReactNode;
}) {
  return (
    <SimpleTooltip content={shortcut ? `${label} (${shortcut})` : label}>
      <button type="button" aria-label={label} aria-pressed={pressed} aria-keyshortcuts={shortcut?.replace(/ /g, '+')}
        disabled={disabled} onClick={onClick} onMouseDown={keepFocus ? (event) => event.preventDefault() : undefined}
        className={cn(TOOL, className)}>
        {children}
      </button>
    </SimpleTooltip>
  );
}

/**
 * A tool whose choices open beside it as the pointer comes over it, and stay
 * while it is over them: the bar's size and spacing, print, the paper at a
 * glance, the zoom. A click opens them too (a touch screen, a keyboard),
 * unless the tool has a click of its own (Print prints the pupils' copy).
 * Opening leaves the focus where it was: a text being typed in keeps it.
 */
function HoverTool({ label, trigger, onClick, align = 'center', className, keepFocus, disabled, children }: {
  label: string; trigger: ReactNode; onClick?: () => void; align?: 'start' | 'center' | 'end'; className?: string;
  /** Opening leaves the caret, and the selection, in the text typed in. */
  keepFocus?: boolean; disabled?: boolean;
  /** Its choices; given `close`, a choice that goes elsewhere puts them away. */
  children: ReactNode | ((close: () => void) => ReactNode);
}) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = () => { clearTimeout(timer.current); setOpen(true); };
  // A moment's grace: the pointer crosses the gap between the tool and its choices.
  const hide = () => { clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(false), 160); };
  const byMouse = (handler: () => void) => (event: { pointerType: string }) => { if (event.pointerType === 'mouse') handler(); };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild
        onClick={(event) => {
          // Not the popover's own toggle: a click after the hover keeps the choices open, or does the tool's own click.
          event.preventDefault();
          if (onClick) { setOpen(false); onClick(); } else setOpen(true);
        }}>
        <button type="button" aria-label={label} disabled={disabled} onPointerEnter={byMouse(show)} onPointerLeave={byMouse(hide)} className={cn(TOOL, className)}
          onMouseDown={keepFocus ? (event) => event.preventDefault() : undefined}>
          {trigger}
        </button>
      </PopoverTrigger>
      <PopoverContent align={align} sideOffset={6} className="w-auto min-w-48 p-2"
        onPointerEnter={byMouse(show)} onPointerLeave={byMouse(hide)}
        onOpenAutoFocus={(event) => event.preventDefault()} onCloseAutoFocus={(event) => event.preventDefault()}>
        <p className="mb-1.5 px-1 text-xs font-semibold text-muted-foreground">{label}</p>
        {typeof children === 'function' ? children(() => setOpen(false)) : children}
      </PopoverContent>
    </Popover>
  );
}

/** A row of a popover: an action, its icon and words, and its keys. */
function PopoverItem({ icon: Icon, label, keys, onClick }: { icon: LucideIcon; label: string; keys?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm hover:bg-muted">
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1">{label}</span>
      {keys && <span className="ps-4 text-xs tracking-wide text-muted-foreground">{keys}</span>}
    </button>
  );
}

const Separator = () => <span className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden />;

/** A chosen picture's, table's or answer area's tools: floating just under it, never a bar of their own that moves the page. */
const FLYOUT = 'flex items-center gap-0.5 whitespace-nowrap rounded-lg border bg-card p-1 shadow-lg [&>*]:shrink-0';

/** A size or a room between its two buttons, its name above them. */
function Stepper({ title, value, less, more }: {
  title: string; value: string;
  less: { label: string; onClick?: () => void; icon: ReactNode };
  more: { label: string; onClick?: () => void; icon: ReactNode };
}) {
  return (
    <div className="grid gap-1 px-1 py-1">
      <span className="text-xs text-muted-foreground">{title}</span>
      <div className="flex items-center gap-1">
        <Tool label={less.label} disabled={!less.onClick} onClick={less.onClick} className="border">{less.icon}</Tool>
        <span className="min-w-24 flex-1 text-center text-sm font-medium tabular-nums" aria-live="polite">{value}</span>
        <Tool label={more.label} disabled={!more.onClick} onClick={more.onClick} className="border">{more.icon}</Tool>
      </div>
    </div>
  );
}

/**
 * Size and room, as a word processor's: one icon on the bar, its steppers on
 * hover. Always the whole paper's: a format is the paper's, never one question's.
 */
function FormatTool({ paper, onLayout }: { paper: ExamPaper; onLayout: (patch: PaperLayout) => void }) {
  const { t } = useTranslation();
  const { header } = paper;
  const step = (change: PaperLayout | null) => (change ? () => onLayout(change) : undefined);
  return (
    <HoverTool label={t('examPaper.panel.wholePaper')} trigger={<ALargeSmall className="size-4" aria-hidden />}>
      <div className="grid w-60 gap-1">
        <span className="text-xs font-semibold text-muted-foreground">{t('examPaper.panel.wholePaper')}</span>
        <Stepper title={t('examPaper.format.textSize')} value={t(`examPaper.format.sizes.${paperTextSize(header)}`)}
          less={{ label: t('examPaper.format.smaller'), onClick: step(paperTextSizeStep(header, -1)), icon: <AArrowDown className="size-4" aria-hidden /> }}
          more={{ label: t('examPaper.format.larger'), onClick: step(paperTextSizeStep(header, 1)), icon: <AArrowUp className="size-4" aria-hidden /> }} />
        <Stepper title={t('examPaper.format.spacing')} value={t(`examPaper.format.spacings.${header.spacing ?? 'normal'}`)}
          less={{ label: t('examPaper.toolbar.tighter'), onClick: step(paperSpacingStep(header, -1)), icon: <FoldVertical className="size-4" aria-hidden /> }}
          more={{ label: t('examPaper.toolbar.airier'), onClick: step(paperSpacingStep(header, 1)), icon: <UnfoldVertical className="size-4" aria-hidden /> }} />
      </div>
    </HoverTool>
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

type Writing = NonNullable<ReturnType<typeof useStyleTarget>['writing']>;
type Target = NonNullable<ReturnType<typeof useStyleTarget>['target']>;

/** The instruction's own points, without making it a guided question: + Points, then − value + and remove. */
function PointsTools({ target, writing }: { target?: Target | null; writing?: Writing }) {
  const { t } = useTranslation();
  const label = 'px-1.5 text-xs font-medium text-muted-foreground';
  if (!target?.format || writing?.points === undefined) return (
    <>
      <Tool keepFocus disabled={!target?.format || !writing} label={t('examPaper.marks.addHint')} className="gap-1 px-2 font-medium text-foreground" onClick={() => target?.format?.({ points: 1 })}>
        <Plus className="size-4" aria-hidden />{t('examPaper.marks.add')}
      </Tool>
      {/* Points the author typed, « (2 pts) », stay text until they choose to make them the instruction's points. */}
      {writing?.typed && (
        <Tool keepFocus label={t('examPaper.marks.convertHint', { text: writing.typed.text })} className="gap-1 px-2 font-medium text-foreground"
          onClick={() => target?.format?.({ typedPoints: true })}>
          {t('examPaper.marks.convert', { text: writing.typed.text })}
        </Tool>
      )}
    </>
  );
  const points = writing.points;
  return (
    <div role="group" aria-label={t('examPaper.marks.label')} className="flex items-center gap-0.5">
      <span className={label}>{t('examPaper.marks.label')}</span>
      <Tool keepFocus label={t('examPaper.marks.fewer')} disabled={points <= 0.5} onClick={() => target.format?.({ points: points - 0.5 })}>
        <Minus className="size-4" aria-hidden />
      </Tool>
      <NumberField className="h-8 w-14 px-1 text-center tabular-nums" aria-label={t('examPaper.marks.value')} value={points} step={0.5}
        min={0.5} max={EXAM_PAPER_LIMITS.points} onValue={(value) => { const half = Math.round(value * 2) / 2; if (half > 0) target.format?.({ points: half }); }} />
      <Tool keepFocus label={t('examPaper.marks.more')} disabled={points >= EXAM_PAPER_LIMITS.points} onClick={() => target.format?.({ points: points + 0.5 })}>
        <Plus className="size-4" aria-hidden />
      </Tool>
      <Tool keepFocus label={t('examPaper.marks.remove')} onClick={() => target.format?.({ points: null })}>
        <X className="size-4" aria-hidden />
      </Tool>
    </div>
  );
}

/** Focus leaving the writing tools, and not for the text, lets the text go as the target. */
const keepWriting = (target?: Target | null) => (event: FocusEvent<HTMLElement>) => {
  const next = event.relatedTarget;
  if (target && !(next instanceof Element && (event.currentTarget.contains(next) || next.matches('[data-writing]')))) releaseStyleTarget(target);
};

const ALIGN_ICONS = { left: AlignLeft, center: AlignCenter, right: AlignRight, justify: AlignJustify } as const;

/** What the maths tool writes: a template, its caret inside the first box; then signs a keyboard lacks. */
const MATH_TEMPLATES = [
  ['fraction', '()/()', 1, 'a/b'],
  ['power', '^()', 2, 'xⁿ'],
  ['root', '√()', 2, '√x'],
] as const;
const MATH_SIGNS = ['×', '÷', '−', '±', '=', '≠', '≈', '<', '>', '≤', '≥', '%', '°', 'π', '²', '³', '∠', '⊥', '∥', '∈'] as const;

/**
 * Free writing's mathematics, written as text the paper prints stacked or
 * raised (writingMath): « (3)/(4) », « x^(2) », « √(16) ». Each key keeps the
 * caret in the text, so several can be typed in a row.
 */
function MathTools({ target, disabled }: { target?: Target | null; disabled?: boolean }) {
  const { t } = useTranslation();
  return (
    <HoverTool keepFocus disabled={disabled} label={t('examPaper.math.writing')} trigger={<Sigma className="size-4" aria-hidden />}>
      <div className="grid gap-1.5">
        <div className="flex items-center gap-0.5">
          {MATH_TEMPLATES.map(([name, text, caret, shown]) => (
            <Tool key={name} keepFocus label={t(`examPaper.math.${name}`)} className="px-2 font-serif" onClick={() => target?.insert?.(text, caret)}>{shown}</Tool>
          ))}
        </div>
        <div dir="ltr" className="grid grid-cols-10 gap-0.5">
          {MATH_SIGNS.map((sign) => (
            <Tool key={sign} keepFocus label={t('examPaper.math.insert', { symbol: sign })} onClick={() => target?.insert?.(sign)}>{sign}</Tool>
          ))}
        </div>
        <p className="max-w-64 px-1 text-xs text-muted-foreground">{t('examPaper.math.writingHint')}</p>
      </div>
    </HoverTool>
  );
}

/**
 * The writing tools in the editor's one bar, as Word's: always there, greyed
 * while the caret is not in a text, so the bar never moves. B, I and U serve
 * a question's text too. Alignment and the paragraph's spacing, direction and
 * place open from two tools on hover.
 */
function WritingBar() {
  const { t } = useTranslation();
  const { target, writing } = useStyleTarget();
  const on = Boolean(target?.format && writing);
  const paragraph = writing?.paragraph ?? {};
  const size = writing?.style.size ?? 'normal';
  const apply = (patch: WritingLayout) => target?.format?.({ paragraph: patch });
  const Align = ALIGN_ICONS[paragraph.align ?? 'left'];
  const small = 'px-1.5 text-xs font-medium text-muted-foreground';
  return (
    <div data-writing-tools="" role="group" aria-label={t('examPaper.writing.label')} className="flex shrink-0 items-center gap-0.5" onBlur={keepWriting(target)}>
      <StyleTools />
      <Tool keepFocus label={t('examPaper.format.smaller')} disabled={!on || size === 'small'} onClick={() => target?.format?.({ size: -1 })}>
        <AArrowDown className="size-4" aria-hidden />
      </Tool>
      <span className={cn('hidden min-w-12 text-center text-xs @min-[80rem]:inline', !on && 'text-muted-foreground')} aria-label={t('examPaper.format.textSize')}>{t(`examPaper.format.sizes.${size}`)}</span>
      <Tool keepFocus label={t('examPaper.format.larger')} disabled={!on || size === 'xxlarge'} onClick={() => target?.format?.({ size: 1 })}>
        <AArrowUp className="size-4" aria-hidden />
      </Tool>
      <Tool keepFocus label={t('examPaper.shortcuts.pastePlain')} shortcut="Ctrl Shift V" disabled={!on} onClick={() => target?.pastePlain?.()} className="hidden @min-[80rem]:flex">
        <ClipboardPaste className="size-4" aria-hidden />
      </Tool>
      <Separator />
      <Tool keepFocus label={t('examPaper.writing.title')} disabled={!on} pressed={on && !!paragraph.title} onClick={() => apply({ title: paragraph.title ? undefined : true })} className="px-2 font-bold">
        {t('examPaper.writing.title')}
      </Tool>
      <HoverTool keepFocus disabled={!on} label={t('examPaper.writing.align')} trigger={<Align className="size-4" aria-hidden />}>
        <div className="flex items-center gap-0.5">
          {(['left', 'center', 'right', 'justify'] as const).map((align) => {
            const Icon = ALIGN_ICONS[align];
            return <Tool key={align} keepFocus label={t(`examPaper.writing.${align}`)} pressed={paragraph.align === align}
              onClick={() => apply({ align: paragraph.align === align ? undefined : align })}><Icon className="size-4" aria-hidden /></Tool>;
          })}
        </div>
      </HoverTool>
      {([['bullet', List], ['number', ListOrdered]] as const).map(([list, Icon]) =>
        <Tool key={list} keepFocus disabled={!on} label={t(`examPaper.writing.${list}`)} pressed={on && paragraph.list === list}
          onClick={() => apply({ list: paragraph.list === list ? undefined : list })}><Icon className="size-4" aria-hidden /></Tool>)}
      <MathTools target={target} disabled={!on} />
      <HoverTool keepFocus disabled={!on} label={t('examPaper.writing.paragraph')} trigger={<Pilcrow className="size-4" aria-hidden />}>
        <div className="grid gap-1.5">
          <div className="flex items-center gap-0.5">
            <span className={cn(small, 'w-24')}>{t('examPaper.writing.spacing')}</span>
            {([['compact', '1.2'], ['normal', '1.5'], ['airy', '2']] as const).map(([spacing, lines]) =>
              <Tool key={spacing} keepFocus label={t('examPaper.writing.spacing') + ' ' + lines} pressed={paragraph.spacing === spacing}
                onClick={() => apply({ spacing: paragraph.spacing === spacing ? undefined : spacing })} className="px-1 text-xs tabular-nums">{lines}</Tool>)}
          </div>
          <div className="flex items-center gap-0.5">
            <span className={cn(small, 'w-24')}>{t('examPaper.writing.direction')}</span>
            {([['ltr', PilcrowLeft], ['rtl', PilcrowRight]] as const).map(([direction, Icon]) =>
              <Tool key={direction} keepFocus label={t(`examPaper.writing.${direction}`)} pressed={paragraph.direction === direction}
                onClick={() => apply({ direction })}><Icon className="size-4" aria-hidden /></Tool>)}
            <Tool keepFocus label={t('examPaper.writing.auto')} pressed={!paragraph.direction} onClick={() => apply({ direction: undefined })}>
              <Languages className="size-4" aria-hidden />
            </Tool>
          </div>
          <div className="flex items-center gap-0.5">
            <span className={cn(small, 'w-24')}>{t('examPaper.writing.move')}</span>
            <Tool keepFocus label={t('examPaper.answer.paragraphUp')} shortcut="Alt Shift ↑" onClick={() => target?.move?.('up')}>
              <MoveUp className="size-4" aria-hidden />
            </Tool>
            <Tool keepFocus label={t('examPaper.answer.paragraphDown')} shortcut="Alt Shift ↓" onClick={() => target?.move?.('down')}>
              <MoveDown className="size-4" aria-hidden />
            </Tool>
          </div>
          {/* Also beside the sizes where the bar is wide. */}
          <div className="flex items-center gap-0.5">
            <span className={cn(small, 'w-24')}>{t('examPaper.writing.paste')}</span>
            <Tool keepFocus label={t('examPaper.shortcuts.pastePlain')} shortcut="Ctrl Shift V" onClick={() => target?.pastePlain?.()}>
              <ClipboardPaste className="size-4" aria-hidden />
            </Tool>
          </div>
        </div>
      </HoverTool>
      <Separator />
      <PointsTools target={target} writing={writing} />
      <Tool keepFocus label={t('examPaper.convert.action')} disabled={!on} onClick={() => target?.toQuestion?.()}>
        <ListChecks className="size-4" aria-hidden />
      </Tool>
    </div>
  );
}

/** On a phone: the writing tools in a row of their own while a text is typed in, scrolled
 * with a finger without losing the insertion point. */
function WritingTools() {
  const { t } = useTranslation();
  const { target, writing } = useStyleTarget();
  if (!target?.format || !writing) return null;
  const { paragraph, style } = writing;
  const size = style.size ?? 'normal';
  const apply = (patch: WritingLayout) => target.format?.({ paragraph: patch });
  const label = 'px-1.5 text-xs font-medium text-muted-foreground';
  return (
    <div data-writing-tools="" role="toolbar" aria-label={t('examPaper.writing.label')}
      className="flex shrink-0 items-center gap-0.5 overflow-x-auto whitespace-nowrap border-b bg-card px-2 py-1 [&>*]:shrink-0"
      onBlur={keepWriting(target)}>
      <Tool keepFocus label={t('examPaper.answer.add')} className="gap-1 px-2 font-medium text-foreground" onClick={() => target.answerLines?.()}>
        <NotebookPen className="size-4" aria-hidden />{t('examPaper.answer.label')}
      </Tool>
      <PointsTools target={target} writing={writing} />
      <Tool keepFocus label={t('examPaper.convert.action')} className="gap-1 px-2 font-medium text-foreground" onClick={() => target.toQuestion?.()}>
        <ListChecks className="size-4" aria-hidden />{t('examPaper.convert.short')}
      </Tool>
      <Separator />
      <span className={label}>{t('examPaper.writing.selection')}</span>
      <StyleTools />
      <Tool keepFocus label={t('examPaper.shortcuts.pastePlain')} shortcut="Ctrl Shift V" onClick={() => target.pastePlain?.()}>
        <ClipboardPaste className="size-4" aria-hidden />
      </Tool>
      <Tool keepFocus label={t('examPaper.format.smaller')} disabled={size === 'small'} onClick={() => target.format?.({ size: -1 })}>
        <AArrowDown className="size-4" aria-hidden />
      </Tool>
      <span className="min-w-14 text-center text-xs" aria-label={t('examPaper.format.textSize')}>{t(`examPaper.format.sizes.${size}`)}</span>
      <Tool keepFocus label={t('examPaper.format.larger')} disabled={size === 'xxlarge'} onClick={() => target.format?.({ size: 1 })}>
        <AArrowUp className="size-4" aria-hidden />
      </Tool>
      <Separator />
      <span className={label}>{t('examPaper.writing.paragraph')}</span>
      <Tool keepFocus label={t('examPaper.answer.paragraphUp')} shortcut="Alt Shift ↑" onClick={() => target.move?.('up')}>
        <MoveUp className="size-4" aria-hidden />
      </Tool>
      <Tool keepFocus label={t('examPaper.answer.paragraphDown')} shortcut="Alt Shift ↓" onClick={() => target.move?.('down')}>
        <MoveDown className="size-4" aria-hidden />
      </Tool>
      <Tool keepFocus label={t('examPaper.writing.title')} pressed={!!paragraph.title} onClick={() => apply({ title: paragraph.title ? undefined : true })} className="px-2 font-bold">
        {t('examPaper.writing.title')}
      </Tool>
      {([['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight], ['justify', AlignJustify]] as const).map(([align, Icon]) =>
        <Tool key={align} keepFocus label={t(`examPaper.writing.${align}`)} pressed={paragraph.align === align}
          onClick={() => apply({ align: paragraph.align === align ? undefined : align })}><Icon className="size-4" aria-hidden /></Tool>)}
      <Separator />
      {([['bullet', List], ['number', ListOrdered]] as const).map(([list, Icon]) =>
        <Tool key={list} keepFocus label={t(`examPaper.writing.${list}`)} pressed={paragraph.list === list}
          onClick={() => apply({ list: paragraph.list === list ? undefined : list })}><Icon className="size-4" aria-hidden /></Tool>)}
      <MathTools target={target} />
      <Separator />
      <span className={label}>{t('examPaper.writing.spacing')}</span>
      {([['compact', '1.2'], ['normal', '1.5'], ['airy', '2']] as const).map(([spacing, lines]) =>
        <Tool key={spacing} keepFocus label={t('examPaper.writing.spacing') + ' ' + lines} pressed={paragraph.spacing === spacing}
          onClick={() => apply({ spacing: paragraph.spacing === spacing ? undefined : spacing })} className="px-1 text-xs tabular-nums">{lines}</Tool>)}
      <Separator />
      {([['ltr', PilcrowLeft], ['rtl', PilcrowRight]] as const).map(([direction, Icon]) =>
        <Tool key={direction} keepFocus label={t(`examPaper.writing.${direction}`)} pressed={paragraph.direction === direction}
          onClick={() => apply({ direction })}><Icon className="size-4" aria-hidden /></Tool>)}
      <Tool keepFocus label={t('examPaper.writing.auto')} pressed={!paragraph.direction} onClick={() => apply({ direction: undefined })}>
        <Languages className="size-4" aria-hidden />
      </Tool>
    </div>
  );
}

function TableTools({ paper, edit }: { paper: ExamPaper; edit: PaperEdit }) {
  const { t } = useTranslation();
  const editor = edit.writing?.table;
  const cell = editor?.active;
  const table = paper.freeBlocks?.find((block) => block.id === cell?.id);
  if (!editor || !cell || table?.kind !== 'table' || !table.rows[cell.row] || !table.align[cell.column]) return null;
  const { rows, align } = table;
  return (
    <div role="toolbar" aria-label={t('examPaper.grid.label')} className={FLYOUT}>
      <span className="px-1.5 text-xs font-medium text-muted-foreground">{t('examPaper.grid.label')} {rows.length} × {align.length}</span>
      {([['row', rows.length >= EXAM_PAPER_LIMITS.freeTableRows], ['column', align.length >= EXAM_PAPER_LIMITS.freeTableColumns],
        ['deleteRow', rows.length === 1], ['deleteColumn', align.length === 1]] as const).map(([action, disabled]) => (
        <Tool key={action} keepFocus label={t(`examPaper.grid.${action}`)} disabled={disabled}
          className="gap-1 px-2 text-xs" onClick={() => editor.action(cell, action)}>
          {action.startsWith('delete') ? <Trash2 className="size-3.5" aria-hidden /> : <Plus className="size-3.5" aria-hidden />}
          {t(`examPaper.grid.${action}`)}
        </Tool>
      ))}
      <Separator />
      {([['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]] as const).map(([action, Icon]) => (
        <Tool key={action} keepFocus label={t(`examPaper.writing.${action}`)} pressed={align[cell.column] === action}
          onClick={() => editor.action(cell, action)}><Icon className="size-4" aria-hidden /></Tool>
      ))}
      <Separator />
      <Tool keepFocus label={t('examPaper.grid.header')} pressed={table.header} onClick={() => editor.action(cell, 'header')}>
        {t('examPaper.grid.header')}
      </Tool>
      <Tool keepFocus label={t('examPaper.grid.exit')} shortcut="Escape" className="gap-1 px-2" onClick={() => editor.action(cell, 'exit')}>
        <ArrowDown className="size-4" aria-hidden />{t('examPaper.grid.exit')}
      </Tool>
      <Tool keepFocus label={t('examPaper.grid.remove')} className="text-destructive" onClick={() => editor.action(cell, 'remove')}>
        <Trash2 className="size-4" aria-hidden />
      </Tool>
    </div>
  );
}

/** The chosen picture's tools: its width, its side, a paragraph up or down, writing after it, removing it. */
function ImageTools({ paper, edit }: { paper: ExamPaper; edit: PaperEdit }) {
  const { t } = useTranslation();
  const editor = edit.writing?.image;
  const id = editor?.active;
  const image = paper.freeBlocks?.find((block) => block.id === id);
  if (!editor || !id || image?.kind !== 'image') return null;
  const act = (action: Parameters<typeof editor.action>[1]) => () => editor.action(id, action);
  return (
    <div role="toolbar" aria-label={t('examPaper.picture.label')} className={FLYOUT}>
      <span className="px-1.5 text-xs font-medium text-muted-foreground">{t('examPaper.picture.label')}</span>
      <Tool keepFocus label={t('examPaper.picture.smaller')} shortcut="-" disabled={image.width <= EXAM_PAPER_LIMITS.imageWidthMin} onClick={act('smaller')}>
        <ZoomOut className="size-4" aria-hidden />
      </Tool>
      <span className="min-w-12 text-center text-xs tabular-nums" aria-label={t('examPaper.picture.width')}>{image.width} %</span>
      <Tool keepFocus label={t('examPaper.picture.larger')} shortcut="+" disabled={image.width >= freeImageMaxWidth(image.ratio)} onClick={act('larger')}>
        <ZoomIn className="size-4" aria-hidden />
      </Tool>
      <Separator />
      {([['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]] as const).map(([align, Icon]) => (
        <Tool key={align} keepFocus label={t(`examPaper.writing.${align}`)} pressed={image.align === align} onClick={act(align)}>
          <Icon className="size-4" aria-hidden />
        </Tool>
      ))}
      <Separator />
      <Tool keepFocus label={t('examPaper.picture.up')} shortcut="Alt ↑" disabled={!moveFreeImage(paper, id, 'up')} onClick={act('up')}>
        <MoveUp className="size-4" aria-hidden />
      </Tool>
      <Tool keepFocus label={t('examPaper.picture.down')} shortcut="Alt ↓" disabled={!moveFreeImage(paper, id, 'down')} onClick={act('down')}>
        <MoveDown className="size-4" aria-hidden />
      </Tool>
      <Separator />
      <Tool keepFocus label={t('examPaper.picture.exit')} shortcut="Escape" className="gap-1 px-2" onClick={act('exit')}>
        <ArrowDown className="size-4" aria-hidden />{t('examPaper.picture.exit')}
      </Tool>
      <Tool keepFocus label={t('examPaper.picture.remove')} shortcut="Delete" className="text-destructive" onClick={act('remove')}>
        <Trash2 className="size-4" aria-hidden />
      </Tool>
    </div>
  );
}

/** The chosen answer area's tools: its number of lines, its ruling, up or down with its instruction, writing after it, removing it. */
function LinesTools({ paper, edit }: { paper: ExamPaper; edit: PaperEdit }) {
  const { t } = useTranslation();
  const editor = edit.writing?.lines;
  const id = editor?.active;
  const area = paper.freeBlocks?.find((block) => block.id === id);
  if (!editor || !id || area?.kind !== 'lines') return null;
  const act = (action: Parameters<typeof editor.action>[1]) => () => editor.action(id, action);
  return (
    <div role="toolbar" aria-label={t('examPaper.answer.label')} className={FLYOUT}>
      <span className="px-1.5 text-xs font-medium text-muted-foreground">{t('examPaper.answer.label')}</span>
      <Tool keepFocus label={t('examPaper.answer.fewer')} shortcut="-" disabled={area.count <= FREE_LINES.min} onClick={act('fewer')}>
        <Minus className="size-4" aria-hidden />
      </Tool>
      <NumberField className="h-8 w-12 px-1 text-center tabular-nums" aria-label={t('examPaper.answer.count')} value={area.count}
        min={FREE_LINES.min} max={FREE_LINES.max} onValue={(count) => editor.count(id, Math.round(count))} />
      <Tool keepFocus label={t('examPaper.answer.more')} shortcut="+" disabled={area.count >= FREE_LINES.max} onClick={act('more')}>
        <Plus className="size-4" aria-hidden />
      </Tool>
      <Separator />
      <div role="radiogroup" aria-label={t('examPaper.question.ruling')} className="flex items-center gap-0.5">
        {FREE_LINES_RULING_VALUES.map((ruling) => (
          <button key={ruling} type="button" role="radio" aria-checked={area.ruling === ruling} onMouseDown={(event) => event.preventDefault()}
            onClick={act(ruling)} className={cn(TOOL, 'px-2 text-xs', area.ruling === ruling && 'bg-primary text-primary-foreground hover:bg-primary')}>
            {t(ruling === 'box' ? 'examPaper.answer.box' : `examPaper.question.rulings.${ruling}`)}
          </button>
        ))}
      </div>
      <Separator />
      <Tool keepFocus label={t('examPaper.answer.keepHint')} pressed={area.keep === true} className="gap-1 px-2 text-xs" onClick={act('keep')}>
        <Link2 className="size-4" aria-hidden />{t('examPaper.answer.keep')}
      </Tool>
      <Separator />
      <Tool keepFocus label={t('examPaper.answer.up')} shortcut="Alt ↑" disabled={!moveFreeLines(paper, id, 'up')} onClick={act('up')}>
        <MoveUp className="size-4" aria-hidden />
      </Tool>
      <Tool keepFocus label={t('examPaper.answer.down')} shortcut="Alt ↓" disabled={!moveFreeLines(paper, id, 'down')} onClick={act('down')}>
        <MoveDown className="size-4" aria-hidden />
      </Tool>
      <Separator />
      <Tool keepFocus label={t('examPaper.answer.exit')} shortcut="Escape" className="gap-1 px-2" onClick={act('exit')}>
        <ArrowDown className="size-4" aria-hidden />{t('examPaper.answer.exit')}
      </Tool>
      <Tool keepFocus label={t('examPaper.answer.remove')} shortcut="Delete" className="text-destructive" onClick={act('remove')}>
        <Trash2 className="size-4" aria-hidden />
      </Tool>
    </div>
  );
}

/** The open question on a new page: pressed while it starts one; with none open, a click says to choose one. */
/**
 * What a word processor's Insert menu puts in: on the paper, a part or the
 * reading text; in the chosen question, where the cursor is, a picture or a
 * shape under its instruction, and a page break before it. With no question
 * chosen, those say to choose one first.
 */
function InsertMenu({ paper, questionId, number, edit, items }: {
  paper: ExamPaper; questionId: string | null; number: number | undefined; edit: PaperEditBar;
  /** In a menu of its own (a computer's bar), or the items alone (a phone's ⋯ menu). */
  items?: boolean;
}) {
  const { t } = useTranslation();
  const question = questionId ? findQuestion(paper, questionId)?.question ?? null : null;
  const where = question ? t('examPaper.insert.inQuestion', { number: number ?? '' }) : t('examPaper.insert.chooseQuestion');
  const inQuestion = (label: string) => (
    <span className="grid min-w-0 flex-1">
      <span>{label}</span>
      <span className="truncate text-xs text-muted-foreground">{where}</span>
    </span>
  );
  const list = (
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
      {edit.onAddText && <DropdownMenuItem onSelect={edit.onAddText}><BookOpenText className="size-4" aria-hidden />{t('examPaper.toolbar.addText')}</DropdownMenuItem>}
      {edit.onWord && <DropdownMenuItem onSelect={edit.onWord}><FileUp className="size-4" aria-hidden />{edit.wordLabel ?? t('examPaper.word.menu')}</DropdownMenuItem>}
      <DropdownMenuSeparator />
      <DropdownMenuItem disabled={!question} onSelect={edit.onInsertPicture}><ImagePlus className="size-4" aria-hidden />{inQuestion(t('examPaper.insert.picture'))}</DropdownMenuItem>
      <DropdownMenuItem disabled={!question || question.type === 'label'} onSelect={edit.onInsertShape}><Shapes className="size-4" aria-hidden />{inQuestion(t('examPaper.insert.shape'))}</DropdownMenuItem>
      <DropdownMenuItem disabled={!question} onSelect={() => question && edit.onQuestionLayout({ pageBreak: question.pageBreak ? undefined : true })}>
        <SeparatorHorizontal className="size-4" aria-hidden />
        {inQuestion(t(question?.pageBreak ? 'examPaper.insert.pageBreakOff' : 'examPaper.insert.pageBreak'))}
      </DropdownMenuItem>
    </>
  );
  if (items) return list;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button type="button" className={cn(TOOL, 'gap-1 px-2 text-foreground')}>
          {t('examPaper.insert.menu')}<ChevronDown className="size-3.5 text-muted-foreground" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">{list}</DropdownMenuContent>
    </DropdownMenu>
  );
}

/** « À vérifier : 3 », and a click goes to the next one. */
const CHIP = 'flex h-7 shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2.5 text-xs font-semibold text-amber-900 hover:bg-amber-200 hover:text-amber-900 data-[state=open]:bg-amber-200 data-[state=open]:text-amber-900 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60 dark:data-[state=open]:bg-amber-900/60 dark:data-[state=open]:text-amber-200';

/**
 * What is left to check, as a count: a click goes to the next one. On a
 * computer, the pointer over it shows the checklist in three groups (to
 * correct, read by the AI import, answer key incomplete), each line a click
 * from where it is mended. A phone's taps go to the next one.
 */
function ReviewChip({ review, paper, checklist = false }: { review: NonNullable<PaperEditBar['review']>; paper: ExamPaper; checklist?: boolean }) {
  const { t } = useTranslation();
  const line = useIssueLine();
  const count = review.checks.length;
  const label = t('examPaper.question.toCheck', { count });
  const trigger = <><AlertTriangle className="size-3.5" aria-hidden /><span aria-hidden>{count}</span></>;
  if (!checklist) {
    return <button type="button" onClick={review.onNext} aria-label={`${label} · ${t('examPaper.toolbar.nextToCheck')}`} className={CHIP}>{trigger}</button>;
  }
  const groups = checkGroups(review.checks);
  // What the import was unsure of, in its words: « the picture may be cut ».
  const reread = (issue: PaperIssue) => {
    const question = issue.kind === 'question' ? findQuestion(paper, issue.questionId)?.question : null;
    const reason = question?.review ? t(`examPaper.review.reasons.${question.review}`) : t('examPaper.issues.review');
    return t('examPaper.check.question', { number: issue.kind === 'question' ? issue.number : '', what: reason });
  };
  const section = (close: () => void, title: string, Icon: LucideIcon, tone: string, rows: CheckRow[], words: (row: CheckRow) => string) => rows.length > 0 && (
    <div className="grid gap-0.5">
      <p className="px-2 pt-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{title} · {rows.length}</p>
      {rows.map((row) => (
        <button key={`${title}:${JSON.stringify(row.issue)}`} type="button" onClick={() => { close(); review.onGo(row.issue, row.codes?.[0]); }}
          className="flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-start text-sm hover:bg-muted">
          <Icon className={cn('mt-0.5 size-3.5 shrink-0', tone)} aria-hidden />
          <span className="min-w-0 flex-1">{words(row)}</span>
        </button>
      ))}
    </div>
  );
  return (
    <HoverTool label={label} trigger={trigger} onClick={review.onNext} align="end" className={CHIP}>
      {(close) => (
        <div className="grid w-80 gap-1">
          <div className="grid max-h-[min(60vh,28rem)] gap-1.5 overflow-y-auto">
            {section(close, t('examPaper.check.fix'), AlertTriangle, 'text-amber-600', groups.fix, (row) => line(row.issue, row.codes))}
            {section(close, t('examPaper.check.reread'), Sparkles, 'text-amber-600', groups.reread, (row) => reread(row.issue))}
            {section(close, t('examPaper.check.key'), FileCheck2, 'text-sky-600', groups.key, (row) => line(row.issue))}
          </div>
          <div className="border-t pt-1">
            <PopoverItem icon={ArrowRight} label={t('examPaper.toolbar.nextToCheck')} onClick={() => { close(); review.onNext(); }} />
          </div>
        </div>
      )}
    </HoverTool>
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
 * The paper, as a word processor shows a document: one bar of icons above
 * (its words, size and spacing, print choices and the paper at a glance on
 * hover, the zoom in its middle), and the A4 sheets under it, from close to its top, clicked
 * to choose a question and typed on where they stand. On a phone the tools a
 * thumb needs most go to a bar at the bottom: insert, format, undo, redo,
 * print.
 */
export function PreviewPanel({
  paper, numbers, activeQuestionId, showKey, onShowKeyChange, onSelectQuestion, onPrint, onExport, exportKey, onPageCount, onPages, paperRef, logo, ministry, onShortcuts, summary, edit, aside,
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
  const large = useMediaQuery('(min-width: 1280px)');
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
  const shortcut = (keys: string) => <span className="ms-auto ps-4 text-xs tracking-wide text-muted-foreground">{keys}</span>;

  // The zoom as a percentage on the bar; out, fit and in on hover.
  // The zoom in the middle of the bar, its buttons always there: out, the percentage (a click fits the page to the width), in.
  const zoomTool = (
    // Where the bar is narrow, the zoom is in the ⋯ menu alone, so the bar stays one line.
    <div role="group" aria-label={t('examPaper.preview.zoom')} className="hidden shrink-0 items-center gap-0.5 @min-[74rem]:flex">
      <Tool label={t('examPaper.preview.zoomOut')} disabled={zoom <= ZOOM.min} onClick={() => setZoom(zoom - ZOOM.step)}><ZoomOut className="size-4" aria-hidden /></Tool>
      <Tool label={`${t('examPaper.preview.fit')} (${zoomLabel})`} onClick={() => setZoom(null)} className="min-w-12 text-xs tabular-nums">
        <span aria-hidden>{zoomLabel}</span>
      </Tool>
      <Tool label={t('examPaper.preview.zoomIn')} disabled={zoom >= ZOOM.max} onClick={() => setZoom(zoom + ZOOM.step)}><ZoomIn className="size-4" aria-hidden /></Tool>
    </div>
  );

  // The paper at a glance on hover: its pages, duration, questions and points against the total.
  const summaryTool = (
    <HoverTool label={t('examPaper.toolbar.summary')} align="end" trigger={<ClipboardList className="size-4" aria-hidden />}>
      <div className="grid gap-2 px-1 pb-1">
        <span className="text-sm">{t('examPaper.preview.pages', { count: pageCount })}</span>
        <div className="[&>div]:flex-wrap [&>div]:text-sm">{summary}</div>
      </div>
    </HoverTool>
  );

  // The button prints the pupils' paper, whatever is shown; the answer key is its own entry, beside it.
  const printChoices = (
    <DropdownMenuContent align="end" className="w-60">
      <DropdownMenuItem onSelect={() => onPrint('pupil')}><FileText className="size-4" aria-hidden />{t('examPaper.menu.print')}</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => onPrint('key')}><FileCheck2 className="size-4" aria-hidden />{t('examPaper.menu.printKey')}</DropdownMenuItem>
      {onExport && <DropdownMenuItem onSelect={() => onExport('pupil')}><FileDown className="size-4" aria-hidden />{t('examPaper.export.word')}</DropdownMenuItem>}
      {onExport && exportKey && <DropdownMenuItem onSelect={() => onExport('key')}><FileDown className="size-4" aria-hidden />{t('examPaper.export.key')}</DropdownMenuItem>}
    </DropdownMenuContent>
  );
  // A click prints the pupils' copy; on hover, it and the answer key.
  const printTool = (
    <HoverTool label={t('examPaper.preview.print')} align="end" onClick={() => onPrint('pupil')} trigger={<Printer className="size-4" aria-hidden />}>
      <div className="grid w-60">
        <PopoverItem icon={FileText} label={t('examPaper.menu.print')} keys="Ctrl P" onClick={() => onPrint('pupil')} />
        <PopoverItem icon={FileCheck2} label={t('examPaper.menu.printKey')} onClick={() => onPrint('key')} />
        {onExport && <PopoverItem icon={FileDown} label={t('examPaper.export.word')} onClick={() => onExport('pupil')} />}
        {onExport && exportKey && <PopoverItem icon={FileDown} label={t('examPaper.export.key')} onClick={() => onExport('key')} />}
      </div>
    </HoverTool>
  );

  // The answer key shown on the paper, in green: pressed while it is.
  const keyToggle = (
    <Tool label={t('examPaper.preview.answerKey')} pressed={showKey} onClick={() => onShowKeyChange(!showKey)}>
      <FileCheck2 className="size-4" aria-hidden />
    </Tool>
  );

  const planTool = edit && (
    <Tool label={t('examPaper.panel.plan')} pressed={edit.panel === 'plan'} onClick={edit.onPlan}>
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
        {/* Spelling here too: a narrow bar (a panel beside it) leaves it out. No Save: every change saves itself. */}
        {edit && (
          <>
            {edit.onSpellcheck && <DropdownMenuItem onSelect={edit.onSpellcheck}><SpellCheck2 className="size-4" aria-hidden />{t('examPaper.spelling.open')}{!dock && shortcut('F7')}</DropdownMenuItem>}
            {dock && <InsertMenu items paper={paper} questionId={activeQuestionId} number={activeQuestionId ? numbers.get(activeQuestionId) : undefined} edit={edit} />}
            <DropdownMenuSeparator />
          </>
        )}
        {/* Always here: a narrow bar leaves its zoom out. */}
        {(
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

  const toolbar = dock ? (
    // A phone: what the paper is about at the top; the tools a thumb uses at the bottom.
    <div className="flex min-h-11 shrink-0 items-center gap-1 border-b bg-card px-1.5 py-1">
      {planTool}
      {edit?.review && <ReviewChip review={edit.review} paper={paper} />}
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
    // One bar, as Word's: writing on the left, the zoom in the middle, the paper's views and print on the right. The two sides
    // share what room is left equally, so the zoom stands at the centre while they fit; never a second line: a narrower bar
    // puts its zoom in ⋯, then scrolls its writing tools sideways.
    <div className="flex shrink-0 items-center gap-x-2 border-b bg-card px-2 py-1.5" role="toolbar" aria-label={t('examPaper.toolbar.label')}>
      <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&>*]:shrink-0">
      {edit && (
        <>
          <SimpleTooltip content={t('examPaper.part.addQuestion')}>
            <NButton type="button" size="sm" autoLoading={false} className="h-8 gap-1.5 px-2.5" onClick={edit.onInsert} aria-label={t('examPaper.part.addQuestion')}>
              <Plus className="size-4" aria-hidden />{t('examPaper.toolbar.question')}
            </NButton>
          </SimpleTooltip>
          <InsertMenu paper={paper} questionId={activeQuestionId} number={activeQuestionId ? numbers.get(activeQuestionId) : undefined} edit={edit} />
          <Separator />
          <Tool label={t('examPaper.menu.undo')} shortcut="Ctrl Z" disabled={!edit.canUndo} onClick={edit.onUndo}><Undo2 className="size-4 rtl:-scale-x-100" aria-hidden /></Tool>
          <Tool label={t('examPaper.menu.redo')} shortcut="Ctrl Y" disabled={!edit.canRedo} onClick={edit.onRedo}><Redo2 className="size-4 rtl:-scale-x-100" aria-hidden /></Tool>
          <Separator />
          <WritingBar />
          <Separator />
          <FormatTool paper={paper} onLayout={edit.onLayout} />
          {/* Where the bar has room: the ⋯ menu has it everywhere. */}
          {edit.onSpellcheck && (
            <div className="hidden items-center gap-0.5 @min-[53rem]:flex">
              <Separator />
              <Tool label={t('examPaper.spelling.open')} shortcut="F7" onClick={edit.onSpellcheck}><SpellCheck2 className="size-4" aria-hidden /></Tool>
            </div>
          )}
        </>
      )}
      </div>
      <div className="mx-auto flex shrink-0">{zoomTool}</div>
      <div className="flex shrink-0 items-center justify-end gap-0.5">
        {edit?.review && <ReviewChip review={edit.review} paper={paper} checklist />}
        {summaryTool}
        <Separator />
        {planTool}
        {keyToggle}
        {printTool}
        {moreMenu}
      </div>
    </div>
  );

  return (
    <section className="@container flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-card" aria-label={t('examPaper.preview.title')}>
      {toolbar}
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
          if (event.target instanceof Element && event.target.closest('[data-builder-panel], [data-question], [data-reading-text], [data-keep-panel]')) return;
          aside.onClose();
        } : undefined}>
        {aside && (
          <div data-builder-panel="" className="absolute inset-y-0 end-0 z-30 flex max-w-full" style={{ width: asideWidth }}>
            {aside.node}
          </div>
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
                style={{ zoom }}
              />
              {edit?.tools && (
                <FloatingTools frame={frame} questionId={activeQuestionId} side={side} place="above" layout={layout}>{edit.tools}</FloatingTools>
              )}
              {/* A chosen table, picture or answer area: its tools by it. */}
              {edit && ([
                [chosenTable && BLOCK.table(chosenTable), <TableTools key="table" paper={paper} edit={edit.onPaper} />],
                [chosenImage && BLOCK.image(chosenImage), <ImageTools key="image" paper={paper} edit={edit.onPaper} />],
                [chosenLines && BLOCK.lines(chosenLines), <LinesTools key="lines" paper={paper} edit={edit.onPaper} />],
              ] as const).map(([anchor, tools], index) => anchor && (
                // Under it: the instruction above it stays to read.
                <FloatingTools key={index} frame={frame} questionId={null} anchor={anchor} side={side} place="below" layout={layout}>{tools}</FloatingTools>
              ))}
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
      ) : null}
    </section>
  );
}
