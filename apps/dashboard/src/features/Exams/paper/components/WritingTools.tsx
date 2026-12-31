'use client';

import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent } from 'react';
import {
  AArrowDown, AArrowUp, AlignCenter, AlignJustify, AlignLeft, AlignRight, ChevronDown, ClipboardPaste, ClipboardType, Copy, CornerDownLeft, Languages, List, ListChecks, ListIndentDecrease, ListIndentIncrease,
  ListOrdered, Maximize2, Minus, MoreHorizontal, MoveDown, MoveUp, NotebookPen, Paintbrush, PilcrowLeft, PilcrowRight, Plus, RemoveFormatting, Scissors, SeparatorHorizontal, Sigma, Trash2, X, type LucideIcon, BookmarkPlus, LibraryBig,
} from 'lucide-react';
import { cn, toast } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { EXAM_PAPER_POINT_STEP, roundPoints, EXAM_PAPER_LIMITS, EXAM_PAPER_TEXT_STYLES, WRITING_FONT_VALUES, WRITING_LIMITS, type WritingFont, type WritingHighlight, type WritingLayout, type WritingStyle } from '@sms/contracts';
import { WRITING_PT_STEPS } from '../config/writingFormat';
import { WRITING_FONTS, localFontMissing } from '../config/writingFonts';
import { HIGHLIGHT_CSS, WRITING_HIGHLIGHTS, WRITING_TEXT_COLORS } from '../config/writingColors';
import { STYLE_ICONS } from './BoldTextArea';
import { NumberField } from './paperFields';
import { EQUATION_STRUCTURES, MATH_SIGNS } from './EquationDialog';
import { MenuTool, PopoverItem, Separator, Tool } from './paperTools';
import { openWritingMenu, releaseStyleTarget, startPainter, stopPainter, usePainter, useStyleTarget, useWritingMenu, type SpanTools } from './styleTarget';

/** The bar's keys for each style, as a word processor's. */
const STYLE_SHORTCUTS = { bold: 'Ctrl B', italic: 'Ctrl I', underline: 'Ctrl U' } as const;

/**
 * Bold, italic, underline, for the words selected where the teacher types: a
 * question's words or the reading text, on the paper or in their form. Pressed
 * when every word selected has it; greyed with no such text typed in.
 */
export function StyleTools() {
  const { t } = useTranslation();
  const { target, active } = useStyleTarget();
  return (
    <div role="group" aria-label={t('examPaper.toolbar.styles')} className="flex items-center gap-0.5">
      {EXAM_PAPER_TEXT_STYLES.map((style) => {
        const Icon = STYLE_ICONS[style];
        return (
          <Tool key={style} label={t(`examPaper.toolbar.${style}`)} shortcut={STYLE_SHORTCUTS[style]} keepFocus disabled={!target} pressed={Boolean(target) && active[style]}
            onClick={() => target?.toggle(style)}>
            <Icon className="size-4" aria-hidden />
          </Tool>
        );
      })}
    </div>
  );
}

export type Writing = NonNullable<ReturnType<typeof useStyleTarget>['writing']>;
export type Target = NonNullable<ReturnType<typeof useStyleTarget>['target']>;

/**
 * The instruction's own points, without making it a guided question: + Points,
 * then − value + and remove. `compact`, in the ribbon: no name before the
 * value, so it takes the room « + Points » had.
 */
export function PointsTools({ target, writing, compact }: { target?: Target | null; writing?: Writing; compact?: boolean }) {
  const { t } = useTranslation();
  const label = 'px-1.5 text-xs font-medium text-muted-foreground';
  if (!target?.format || writing?.points === undefined) return (
    <>
      <Tool keepFocus disabled={!target?.format || !writing || writing.cell} label={t('examPaper.marks.addHint')} className={cn('gap-1 px-2 font-medium', compact ? 'gap-1.5 px-1.5 text-xs' : 'text-foreground')} onClick={() => target?.format?.({ points: 1 })}>
        <Plus className="size-4" aria-hidden />{!(compact && writing?.typed && !writing.cell) && t('examPaper.marks.add')}
      </Tool>
      {/* Points the author typed, « (2 pts) », stay text until they choose to make them the instruction's points. */}
      {writing?.typed && !writing.cell && (
        <Tool keepFocus label={t('examPaper.marks.convertHint', { text: writing.typed.text })} className={cn('gap-1 px-2 font-medium text-foreground', compact && 'px-1.5 text-xs')}
          onClick={() => target?.format?.({ typedPoints: true })}>
          {t('examPaper.marks.convert', { text: writing.typed.text })}
        </Tool>
      )}
    </>
  );
  const points = writing.points;
  return (
    <div role="group" aria-label={t('examPaper.marks.label')} className="flex items-center gap-0.5">
      {!compact && <span className={label}>{t('examPaper.marks.label')}</span>}
      <Tool keepFocus label={t('examPaper.marks.fewer')} disabled={points <= EXAM_PAPER_POINT_STEP} onClick={() => target.format?.({ points: Math.max(EXAM_PAPER_POINT_STEP, points - 0.5) })}>
        <Minus className="size-4" aria-hidden />
      </Tool>
      <NumberField className={cn('px-1 text-center tabular-nums', compact ? 'h-7 w-12' : 'h-8 w-14')} aria-label={t('examPaper.marks.value')} value={points} step={0.5}
        min={EXAM_PAPER_POINT_STEP} max={EXAM_PAPER_LIMITS.points} onValue={(value) => { const marks = roundPoints(value); if (marks > 0) target.format?.({ points: marks }); }} />
      <Tool keepFocus label={t('examPaper.marks.more')} disabled={points >= EXAM_PAPER_LIMITS.points} onClick={() => target.format?.({ points: Math.min(EXAM_PAPER_LIMITS.points, points + 0.5) })}>
        <Plus className="size-4" aria-hidden />
      </Tool>
      <Tool keepFocus label={t('examPaper.marks.remove')} onClick={() => target.format?.({ points: null })}>
        <X className="size-4" aria-hidden />
      </Tool>
    </div>
  );
}

/** Focus leaving the writing tools, and not for the text, lets the text go as the target. */
export const keepWriting = (target?: Target | null) => (event: FocusEvent<HTMLElement>) => {
  const next = event.relatedTarget;
  // Its popovers are drawn elsewhere on the page, and are part of it.
  if (target && !(next instanceof Element && (event.currentTarget.contains(next) || next.closest('[data-writing], [data-writing-tools]')))) releaseStyleTarget(target);
};

export const ALIGN_ICONS = { left: AlignLeft, center: AlignCenter, right: AlignRight, justify: AlignJustify } as const;

/**
 * Free writing's mathematics (writingMath): the equation editor, opened on the
 * equation the caret is in or on a new one, with a structure to start from;
 * and the signs a keyboard lacks, typed at the caret, which each key keeps.
 */
export function MathTools({ target, disabled, named }: {
  target?: Target | null; disabled?: boolean;
  /** Its name beside its sign, as the ribbon's tools. */
  named?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <MenuTool keepFocus disabled={disabled} label={t('examPaper.math.writing')}
      trigger={named ? <><Sigma className="size-4" aria-hidden /><span className="text-xs">{t('examPaper.math.writing')}</span><ChevronDown className="size-3" aria-hidden /></> : <Sigma className="size-4" aria-hidden />}>
      {(close) => (
        <div className="grid gap-1.5">
          <PopoverItem keepFocus icon={Sigma} label={t('examPaper.math.open')} keys="Alt =" onClick={() => { close(); target?.equation?.(); }} />
          <div className="flex items-center gap-0.5">
            {EQUATION_STRUCTURES.map(([name, kind, sign, shown]) => (
              <Tool key={name} keepFocus label={t(`examPaper.math.${name}`)} className="h-9 min-w-9 px-2 font-serif" onClick={() => { close(); target?.equation?.({ kind, sign }); }}>
                <span dir="ltr">{shown}</span>
              </Tool>
            ))}
          </div>
          <div dir="ltr" className="grid grid-cols-9 gap-0.5">
            {MATH_SIGNS.map((sign) => (
              <Tool key={sign} keepFocus label={t('examPaper.math.insert', { symbol: sign })} onClick={() => target?.insert?.(sign)}>{sign}</Tool>
            ))}
          </div>
          <p className="max-w-64 px-1 text-xs text-muted-foreground">{t('examPaper.math.writingHint')}</p>
        </div>
      )}
    </MenuTool>
  );
}

/** Word's sizes in the size field's list. */
const formatPt = (value: number) => String(value);

/** The format painter, as Word's: a click copies the formatting at the caret, the next words selected take it. */
export function PainterTool({ target, writing, disabled, named }: { target?: Target | null; writing?: Writing; disabled?: boolean; named?: boolean }) {
  const { t } = useTranslation();
  const armed = usePainter();
  return (
    <Tool keepFocus pressed={armed} disabled={disabled && !armed} label={t(armed ? 'examPaper.writing.painterOn' : 'examPaper.writing.painter')}
      onClick={() => {
        if (armed) { stopPainter(); return; }
        if (!target?.format || !writing) return;
        startPainter(writing.style);
        toast(t('examPaper.writing.painterHint'));
      }}>
      <Paintbrush className="size-4" aria-hidden />{named && <span className="text-xs">{t('examPaper.ribbon.painter')}</span>}
    </Tool>
  );
}

/** The paper's own font, then each one written in itself; one this computer lacks says what draws it here instead. */
function FontChoices({ target, font }: { target?: Target | null; font?: WritingFont }) {
  const { t } = useTranslation();
  const [missing] = useState(() => new Set(WRITING_FONT_VALUES.filter(localFontMissing)));
  const row = (value: WritingFont | null, name: string, stack?: string, note?: string) => (
    <Tool key={value ?? 'paper'} keepFocus label={name} pressed={(font ?? null) === value} onClick={() => target?.format?.({ font: value })}
      className="h-auto w-full justify-start px-2 py-1.5">
      <span className="grid min-w-0 text-start">
        <span className="truncate text-sm text-foreground" style={{ fontFamily: stack }}>{name}</span>
        {note && <span className="text-xs font-normal">{note}</span>}
      </span>
    </Tool>
  );
  return (
    <div className="grid w-64 gap-0.5">
      {row(null, t('examPaper.writing.fontPaper'))}
      {WRITING_FONT_VALUES.map((value) => {
        const { word, stack, sent } = WRITING_FONTS[value];
        return row(value, word, stack, missing.has(value)
          ? t('examPaper.writing.fontReplaced', { font: sent ?? t('examPaper.writing.fontSimilar') }) : undefined);
      })}
    </div>
  );
}

export function FontTool({ target, font, disabled }: { target?: Target | null; font?: WritingFont; disabled?: boolean }) {
  const { t } = useTranslation();
  return (
    <MenuTool keepFocus disabled={disabled} label={t('examPaper.writing.font')} className="w-36 justify-between border px-2"
      trigger={<>
        <span className="truncate text-xs text-foreground" style={{ fontFamily: font ? WRITING_FONTS[font].stack : undefined }}>
          {font ? WRITING_FONTS[font].word : t('examPaper.writing.fontPaper')}
        </span>
        <ChevronDown className="size-3.5 shrink-0" aria-hidden />
      </>}>
      <FontChoices target={target} font={font} />
    </MenuTool>
  );
}

/**
 * The size in points, as Word's field: typed then Enter, or one of Word's
 * sizes from its list. Enter gives it once, Escape drops it, and both go back
 * to the words selected. A size typed the teacher then leaves for the text is
 * dropped: the click chose a new place.
 */
export function SizeField({ target, writing, disabled }: { target?: Target | null; writing?: Writing; disabled?: boolean }) {
  const { t } = useTranslation();
  const shown = writing?.mixedSize ? undefined : writing?.style.pt ?? writing?.shownPt;
  const [typed, setTyped] = useState<string | null>(null);
  // Left by Enter or Escape, the field has nothing more to give when it loses the focus.
  const done = useRef(false);
  const commit = (text: string | null = typed) => {
    setTyped(null);
    if (text === null) return false;
    const value = Number(text.trim().replace(',', '.'));
    if (!text.trim() || !Number.isFinite(value) || value <= 0) return false;
    target?.format?.({ pt: value });
    return true;
  };
  return (
    <>
      <input type="text" inputMode="decimal" list="writing-sizes" aria-label={t('examPaper.writing.size')} disabled={disabled}
        value={typed ?? (shown ? formatPt(shown) : '')}
        onFocus={(event) => { done.current = false; event.currentTarget.select(); }}
        onChange={(event) => {
          // A size chosen from the list applies at once.
          if ((event.nativeEvent as InputEvent).inputType === 'insertReplacementText' || !(event.nativeEvent instanceof InputEvent)) commit(event.target.value);
          else setTyped(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== 'Escape') return;
          event.preventDefault();
          // The editor's own Escape would let go of what is chosen on the paper.
          event.stopPropagation();
          done.current = true;
          if (event.key === 'Escape') setTyped(null);
          if (event.key === 'Escape' || !commit()) target?.restore?.();
        }}
        onBlur={(event) => {
          if (done.current || (event.relatedTarget instanceof Element && event.relatedTarget.closest('[data-writing]'))) setTyped(null);
          else commit();
        }}
        className="h-7 w-[4.5rem] shrink-0 rounded-md border bg-background ps-2 text-center text-sm tabular-nums disabled:opacity-40" />
      <datalist id="writing-sizes">{WRITING_PT_STEPS.map((pt) => <option key={pt} value={formatPt(pt)} />)}</datalist>
    </>
  );
}

export function ColorChoices({ target, color }: { target?: Target | null; color?: string }) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-1">
      <Tool keepFocus label={t('examPaper.writing.colorAuto')} pressed={!color} onClick={() => target?.format?.({ color: null })} className="justify-start gap-2 px-2">
        <span className="size-4 rounded-sm bg-black" aria-hidden />{t('examPaper.writing.colorAuto')}
      </Tool>
      <div className="grid grid-cols-8 gap-0.5">
        {WRITING_TEXT_COLORS.map((value) => (
          <Tool key={value} keepFocus label={t(`examPaper.writing.colors.${value}`)} pressed={color === value} onClick={() => target?.format?.({ color: value })}>
            <span className="size-5 rounded-sm" style={{ background: `#${value}` }} aria-hidden />
          </Tool>
        ))}
      </div>
    </div>
  );
}

export function HighlightChoices({ target, highlight }: { target?: Target | null; highlight?: WritingHighlight }) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-1">
      <Tool keepFocus label={t('examPaper.writing.highlightNone')} pressed={!highlight} onClick={() => target?.format?.({ highlight: null })} className="justify-start gap-2 px-2">
        <X className="size-4" aria-hidden />{t('examPaper.writing.highlightNone')}
      </Tool>
      <div className="flex gap-0.5">
        {WRITING_HIGHLIGHTS.map((value) => (
          <Tool key={value} keepFocus label={t(`examPaper.writing.highlights.${value}`)} pressed={highlight === value} onClick={() => target?.format?.({ highlight: value })}>
            <span className="size-5 rounded-sm border border-black/10" style={{ background: HIGHLIGHT_CSS[value] }} aria-hidden />
          </Tool>
        ))}
      </div>
    </div>
  );
}

/** Room before and after the paragraph, in points: none is its lines' own. */
const PARAGRAPH_SPACES = [0, 6, 12, 18, 24] as const;

/** The room between the paragraph's lines. */
export function LineSpacingChoices({ target, paragraph }: { target?: Target | null; paragraph: WritingLayout }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-0.5">
      {([['compact', '1.2'], ['normal', '1.5'], ['airy', '2']] as const).map(([spacing, lines]) =>
        <Tool key={spacing} keepFocus label={t('examPaper.writing.spacing') + ' ' + lines} pressed={paragraph.spacing === spacing}
          onClick={() => target?.format?.({ paragraph: { spacing: paragraph.spacing === spacing ? undefined : spacing } })} className="px-1 text-xs tabular-nums">{lines}</Tool>)}
    </div>
  );
}

/** The paragraph's line spacing, room before and after, direction and place: a word processor's paragraph settings. */
export function ParagraphChoices({ target, paragraph, withSpacing = true }: {
  target?: Target | null; paragraph: WritingLayout;
  /** Its line spacing too: the ribbon has a tool of its own for it. */
  withSpacing?: boolean;
}) {
  const { t } = useTranslation();
  const small = 'px-1.5 text-xs font-medium text-muted-foreground';
  const apply = (patch: WritingLayout) => target?.format?.({ paragraph: patch });
  const space = (key: 'before' | 'after') => (
    <div className="flex items-center gap-0.5">
      <span className={cn(small, 'w-24')}>{t(`examPaper.writing.${key}`)}</span>
      {PARAGRAPH_SPACES.map((value) => (
        <Tool key={value} keepFocus label={`${t(`examPaper.writing.${key}`)} ${value} pt`} pressed={(paragraph[key] ?? 0) === value}
          onClick={() => apply({ [key]: value || undefined })} className="px-1 text-xs tabular-nums">{value}</Tool>
      ))}
    </div>
  );
  return (
    <div className="grid gap-1.5">
      {withSpacing && (
        <div className="flex items-center gap-0.5">
          <span className={cn(small, 'w-24')}>{t('examPaper.writing.spacing')}</span>
          <LineSpacingChoices target={target} paragraph={paragraph} />
        </div>
      )}
      {space('before')}
      {space('after')}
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
    </div>
  );
}

/** One step less or more of indent, as Word's buttons. */
export function IndentTools({ target, paragraph, disabled }: { target?: Target | null; paragraph: WritingLayout; disabled?: boolean }) {
  const { t } = useTranslation();
  return (
    <>
      <Tool keepFocus label={t('examPaper.writing.indentLess')} shortcut="Ctrl Shift M" disabled={disabled || !paragraph.indent} onClick={() => target?.format?.({ indent: -1 })}>
        <ListIndentDecrease className="size-4 rtl:-scale-x-100" aria-hidden />
      </Tool>
      <Tool keepFocus label={t('examPaper.writing.indentMore')} shortcut="Ctrl M" disabled={disabled || (paragraph.indent ?? 0) >= WRITING_LIMITS.indent} onClick={() => target?.format?.({ indent: 1 })}>
        <ListIndentIncrease className="size-4 rtl:-scale-x-100" aria-hidden />
      </Tool>
    </>
  );
}

/** Whether A− and A+ have a step left: through Word's sizes for an exact size, else the paper's five. */
export function sizeSteps(style: WritingStyle) {
  if (style.pt) return { less: style.pt > WRITING_PT_STEPS[0], more: style.pt < WRITING_PT_STEPS[WRITING_PT_STEPS.length - 1] };
  const size = style.size ?? 'normal';
  return { less: size !== 'small', more: size !== 'xxlarge' };
}

/** A phone's selection over several things: what is taken, further or less, then what is done with it. A touch on the paper takes it there too. */
function SpanToolsRow({ tools, said, onBank }: { tools: SpanTools; said: string; onBank: () => void }) {
  const { t } = useTranslation();
  return (
    <>
      <Tool keepFocus label={t('examPaper.span.close')} onClick={tools.close}><X className="size-4" aria-hidden /></Tool>
      <Tool keepFocus label={t('examPaper.span.up')} onClick={() => tools.grow(-1)}><MoveUp className="size-4" aria-hidden /></Tool>
      <Tool keepFocus label={t('examPaper.span.down')} onClick={() => tools.grow(1)}><MoveDown className="size-4" aria-hidden /></Tool>
      <Tool keepFocus label={t('examPaper.writing.copy')} onClick={tools.copy}><Copy className="size-4" aria-hidden /></Tool>
      <Tool keepFocus label={t('examPaper.writing.cut')} onClick={tools.cut}><Scissors className="size-4" aria-hidden /></Tool>
      <Tool keepFocus label={t('examPaper.span.delete')} onClick={tools.remove}><Trash2 className="size-4" aria-hidden /></Tool>
      <Tool keepFocus label={t('examPaper.reuse.action')} onClick={onBank}><BookmarkPlus className="size-4" aria-hidden /></Tool>
      <span className="px-1.5 text-xs font-medium">{said}</span>
      <Separator />
    </>
  );
}

/**
 * On a phone: the writing tools a thumb uses most in a row of their own while
 * a text is typed in, scrolled with a finger without losing the insertion
 * point; the rest in the row's « Plus » menu.
 */
export function WritingTools() {
  const { t } = useTranslation();
  const { target, writing } = useStyleTarget();
  if (!target?.format || !writing) return null;
  const { paragraph, style } = writing;
  const steps = sizeSteps(style);
  const apply = (patch: WritingLayout) => target.format?.({ paragraph: patch });
  const title = 'px-1 pb-1 pt-2 text-xs font-semibold text-muted-foreground first:pt-0';
  return (
    <div data-writing-tools="" role="toolbar" aria-label={t('examPaper.writing.label')}
      className="flex shrink-0 items-center gap-0.5 overflow-x-auto whitespace-nowrap border-b bg-card px-2 py-1 [&>*]:shrink-0"
      onBlur={keepWriting(target)}>
      {target.span && writing.span ? <SpanToolsRow tools={target.span} said={writing.span} onBank={() => target.toBank?.()} /> : (
        <Tool keepFocus label={t('examPaper.span.more')} className="gap-1 px-2 font-medium text-foreground" onClick={() => target.selectMore?.()}>
          <Maximize2 className="size-4" aria-hidden />{t('examPaper.span.short')}
        </Tool>
      )}
      {!writing.cell && (
        <>
          <Tool keepFocus label={t('examPaper.answer.add')} className="gap-1 px-2 font-medium text-foreground" onClick={() => target.answerLines?.()}>
            <NotebookPen className="size-4" aria-hidden />{t('examPaper.answer.label')}
          </Tool>
          <PointsTools target={target} writing={writing} />
          <Tool keepFocus label={t('examPaper.convert.action')} className="gap-1 px-2 font-medium text-foreground" onClick={() => target.toQuestion?.()}>
            <ListChecks className="size-4" aria-hidden />{t('examPaper.convert.short')}
          </Tool>
          <Tool keepFocus label={t('examPaper.reuse.action')} className="gap-1 px-2 font-medium text-foreground" onClick={() => target.toBank?.()}>
            <BookmarkPlus className="size-4" aria-hidden />{t('examPaper.reuse.short')}
          </Tool>
          <Separator />
        </>
      )}
      <StyleTools />
      <Tool keepFocus label={t('examPaper.format.smaller')} disabled={!steps.less} onClick={() => target.format?.({ size: -1 })}>
        <AArrowDown className="size-4" aria-hidden />
      </Tool>
      <span className="min-w-8 text-center text-xs tabular-nums" aria-label={t('examPaper.writing.size')}>{writing.mixedSize ? '' : style.pt ?? writing.shownPt ?? ''}</span>
      <Tool keepFocus label={t('examPaper.format.larger')} disabled={!steps.more} onClick={() => target.format?.({ size: 1 })}>
        <AArrowUp className="size-4" aria-hidden />
      </Tool>
      <Tool keepFocus label={t('examPaper.writing.title')} pressed={!!paragraph.title} onClick={() => apply({ title: paragraph.title ? undefined : true })} className="px-2 font-bold">
        {t('examPaper.writing.title')}
      </Tool>
      {([['bullet', List], ['number', ListOrdered]] as const).map(([list, Icon]) =>
        <Tool key={list} keepFocus label={t(`examPaper.writing.${list}`)} pressed={paragraph.list === list}
          onClick={() => apply({ list: paragraph.list === list ? undefined : list })}><Icon className="size-4" aria-hidden /></Tool>)}
      {!writing.span && <MathTools target={target} />}
      <MenuTool keepFocus align="end" label={t('examPaper.writing.more')}
        trigger={<><MoreHorizontal className="size-4" aria-hidden /><span className="text-xs">{t('examPaper.writing.moreShort')}</span></>}>
        <div className="max-h-[60vh] w-[min(20rem,calc(100vw-2rem))] overflow-y-auto">
          <p className={title}>{t('examPaper.writing.selection')}</p>
          <div className="flex flex-wrap items-center gap-0.5">
            <Tool keepFocus label={t('examPaper.shortcuts.pastePlain')} onClick={() => target.pastePlain?.()}><ClipboardPaste className="size-4" aria-hidden /></Tool>
            <PainterTool target={target} writing={writing} />
            {/* Shift+Enter, which a phone's keyboard has not. */}
            {!writing.span && <Tool keepFocus label={t('examPaper.writing.softBreak')} onClick={() => target.insert?.('\u2028')}><CornerDownLeft className="size-4 rtl:-scale-x-100" aria-hidden /></Tool>}
            <Tool keepFocus label={t('examPaper.writing.clear')} onClick={() => target.format?.({ clear: true })}><RemoveFormatting className="size-4" aria-hidden /></Tool>
          </div>
          <p className={title}>{t('examPaper.writing.font')}</p>
          <FontChoices target={target} font={style.font} />
          <p className={title}>{t('examPaper.writing.color')}</p>
          <ColorChoices target={target} color={style.color} />
          <p className={title}>{t('examPaper.writing.highlight')}</p>
          <HighlightChoices target={target} highlight={style.highlight} />
          <p className={title}>{t('examPaper.writing.paragraph')}</p>
          <div className="flex flex-wrap items-center gap-0.5 pb-1.5">
            {([['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight], ['justify', AlignJustify]] as const).map(([align, Icon]) =>
              <Tool key={align} keepFocus label={t(`examPaper.writing.${align}`)} pressed={paragraph.align === align}
                onClick={() => apply({ align: paragraph.align === align ? undefined : align })}><Icon className="size-4" aria-hidden /></Tool>)}
            <IndentTools target={target} paragraph={paragraph} />
          </div>
          <ParagraphChoices target={target} paragraph={paragraph} />
        </div>
      </MenuTool>
    </div>
  );
}

/**
 * A right click in a writing: Word's menu of what is done to the words there.
 * Ctrl with the right click still gives the browser's own, with its spelling.
 */
export function WritingContextMenu({ onPageBreak }: { onPageBreak?: () => void }) {
  const { t } = useTranslation();
  const place = useWritingMenu();
  const { target, writing, active } = useStyleTarget();
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    if (!place || !box.current) { setAt(null); return; }
    const { width, height } = box.current.getBoundingClientRect();
    setAt({ left: Math.max(8, Math.min(place.x, window.innerWidth - width - 8)), top: Math.max(8, Math.min(place.y, window.innerHeight - height - 8)) });
  }, [place]);
  useEffect(() => {
    if (!place) return;
    const close = (event: Event) => {
      if (event instanceof PointerEvent && event.target instanceof Node && box.current?.contains(event.target)) return;
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      openWritingMenu(null);
    };
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', close, true);
    window.addEventListener('scroll', close, true);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('keydown', close, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('blur', close);
    };
  }, [place]);
  if (!place || !target?.format) return null;
  const selected = typeof window !== 'undefined' && !window.getSelection()?.isCollapsed;
  const item = (Icon: LucideIcon, label: string, run: () => void, keys?: string, disabled?: boolean, pressed?: boolean) => (
    <button key={label} type="button" role={pressed === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={pressed} disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => { openWritingMenu(null); run(); }}
      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm hover:bg-muted disabled:pointer-events-none disabled:opacity-40 aria-checked:text-primary">
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1">{label}</span>
      {keys && <span className="ps-4 text-xs tracking-wide text-muted-foreground">{keys}</span>}
    </button>
  );
  const rule = <div className="my-1 h-px bg-border" aria-hidden />;
  return (
    <div ref={box} role="menu" aria-label={t('examPaper.writing.menuLabel')} data-writing-tools=""
      className="fixed z-50 w-64 rounded-lg border bg-popover p-1 text-popover-foreground shadow-lg"
      style={at ? { left: at.left, top: at.top } : { left: place.x, top: place.y, visibility: 'hidden' }}>
      {item(Scissors, t('examPaper.writing.cut'), () => document.execCommand('cut'), 'Ctrl X', !selected)}
      {item(Copy, t('examPaper.writing.copy'), () => document.execCommand('copy'), 'Ctrl C', !selected)}
      {item(ClipboardPaste, t('examPaper.writing.paste'), () => target.paste?.(), 'Ctrl V')}
      {item(ClipboardType, t('examPaper.shortcuts.pastePlain'), () => target.pastePlain?.(), 'Ctrl Shift V')}
      {rule}
      {EXAM_PAPER_TEXT_STYLES.map((style) => item(STYLE_ICONS[style], t(`examPaper.toolbar.${style}`), () => target.toggle(style), STYLE_SHORTCUTS[style], false, active[style]))}
      {item(Paintbrush, t('examPaper.writing.painter'), () => { if (writing) { startPainter(writing.style); toast(t('examPaper.writing.painterHint')); } })}
      {item(RemoveFormatting, t('examPaper.writing.clear'), () => target.format?.({ clear: true }), 'Ctrl Space')}
      {rule}
      {!writing?.cell && item(NotebookPen, t('examPaper.answer.add'), () => target.answerLines?.())}
      {writing?.span && item(Trash2, t('examPaper.span.delete'), () => target.span?.remove(), 'Del')}
      {!writing?.span && item(Sigma, t('examPaper.math.open'), () => target.equation?.(), 'Alt =')}
      {!writing?.cell && item(ListChecks, t('examPaper.convert.action'), () => target.toQuestion?.())}
      {(!writing?.cell || writing.span) && item(BookmarkPlus, t('examPaper.reuse.action'), () => target.toBank?.())}
      {!writing?.cell && item(LibraryBig, t('examPaper.reuse.insert'), () => target.fromBank?.())}
      {onPageBreak && !writing?.cell && item(SeparatorHorizontal, t('examPaper.writing.pageBreak'), onPageBreak, 'Ctrl Enter')}
      <p className="px-2 pb-1 pt-1.5 text-xs text-muted-foreground">{t('examPaper.writing.menuBrowser')}</p>
    </div>
  );
}
