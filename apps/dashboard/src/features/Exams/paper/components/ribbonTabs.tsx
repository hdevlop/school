'use client';

import {
  AArrowDown, AArrowUp, ALargeSmall, ArrowDown, ArrowRight, ArrowUp, Baseline, BookmarkPlus, BookOpenText, ChevronDown, ChevronsUpDown, ClipboardPaste, ClipboardType, Copy, FileCheck2, FileQuestion, FileText,
  FoldVertical, Frame, Hash, Highlighter, ImageIcon, ImagePlus, IndentIncrease, Keyboard, List, ListChecks, ListOrdered, ListTree, Maximize2, Minimize2, NotebookPen, PanelBottom, PanelTop, PenLine, Pilcrow, PilcrowLeft, PilcrowRight,
  Plus, RemoveFormatting, Replace, Rows3, Search, SeparatorHorizontal, Shapes, SpellCheck2, Table2, Trash2, Type, UnfoldVertical, X, type LucideIcon, Sparkles, Square,
} from 'lucide-react';
import { cn } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { EXAM_PAPER_ORIENTATION_VALUES, type ExamPaper, type ExamPaperQuestion, type WritingLayout } from '@sms/contracts';
import { findQuestion } from '../config/examPaperModel';
import { paperSpacingStep, paperTextSize, paperTextSizeStep } from '../config/paperLayout';
import { pageSetup } from '../config/paperPage';
import { HIGHLIGHT_CSS } from '../config/writingColors';
import { WRITING_PRESETS, writingPreset, type WritingPreset } from '../config/writingFormat';
import { MarginChoices, ORIENTATION_ICONS, PageFrameChoices, PageNumberChoices, pagePatch, RunningLines } from './PageSetup';
import type { PaperFindBar } from './PaperFind';
import type { PaperLayout } from './PaperFormat';
import type { PaperEditBar } from './PreviewPanel';
import { PointsBadge } from './QuestionRow';
import { MenuTool, PopoverItem, swatch, Tool } from './paperTools';
import { RibbonGroup, RibbonTool } from './ribbonLayout';
import { useStyleTarget } from './styleTarget';
import {
  ALIGN_ICONS, ColorChoices, FontTool, HighlightChoices, IndentTools, LineSpacingChoices, MathTools, PainterTool, ParagraphChoices, PointsTools, SizeField, sizeSteps, StyleTools,
} from './WritingTools';

const PRESETS = Object.keys(WRITING_PRESETS) as WritingPreset[];
const ICON = 'size-4';

/**
 * Accueil: the clipboard, the font, the paragraph, the styles, then what makes
 * an instruction count. Always there, each tool greyed while what is typed in
 * cannot take it, so nothing moves; B, I and U serve a question's text too.
 */
export function HomeTools({ edit, find, showKey, onShowKey }: { edit: PaperEditBar; find?: PaperFindBar; showKey: boolean; onShowKey: (show: boolean) => void }) {
  const { t } = useTranslation();
  const { target, writing } = useStyleTarget();
  const on = Boolean(target?.format && writing);
  // A table's cell takes formatting, not a question or a page of its own.
  const outside = on && !writing?.cell;
  const paragraph = writing?.paragraph ?? {};
  const style = writing?.style ?? {};
  const steps = sizeSteps(style);
  const apply = (patch: WritingLayout) => target?.format?.({ paragraph: patch });
  const preset = on ? writingPreset(paragraph) : null;
  const presetButton = (name: WritingPreset) => (
    <Tool key={name} keepFocus label={t(`examPaper.ribbon.presets.${name}`)} disabled={!on} pressed={preset === name} onClick={() => apply(WRITING_PRESETS[name])} className="min-w-[4.5rem] px-2 text-xs">
      <span className={cn('truncate', name === 'title' && 'text-sm font-bold', name === 'subtitle' && 'font-semibold', name === 'instruction' && 'italic')}>{t(`examPaper.ribbon.presets.${name}`)}</span>
    </Tool>
  );
  return (
    <>
      <RibbonGroup label={t('examPaper.ribbon.clipboard')} icon={ClipboardPaste} order={2}
        upper={<>
          <RibbonTool icon={ClipboardPaste} label={t('examPaper.writing.paste')} disabled={!on} onClick={() => target?.paste?.()} />
          <MenuTool keepFocus align="start" disabled={!on} label={t('examPaper.ribbon.pasteChoices')} className="min-w-5 px-0.5" trigger={<ChevronDown className="size-3.5" aria-hidden />}>
            {(close) => (
              <>
                <PopoverItem keepFocus icon={ClipboardPaste} label={t('examPaper.writing.paste')} keys="Ctrl V" onClick={() => { close(); target?.paste?.(); }} />
                <PopoverItem keepFocus icon={ClipboardType} label={t('examPaper.shortcuts.pastePlain')} keys="Ctrl Shift V" onClick={() => { close(); target?.pastePlain?.(); }} />
              </>
            )}
          </MenuTool>
        </>}
        lower={<PainterTool named target={target} writing={writing} disabled={!on} />} />
      <RibbonGroup label={t('examPaper.writing.font')}
        upper={<>
          <FontTool target={target} font={style.font} disabled={!on} />
          <SizeField target={target} writing={writing} disabled={!on} />
          <Tool keepFocus label={t('examPaper.format.smaller')} shortcut="Ctrl [" disabled={!on || !steps.less} onClick={() => target?.format?.({ size: -1 })}><AArrowDown className={ICON} aria-hidden /></Tool>
          <Tool keepFocus label={t('examPaper.format.larger')} shortcut="Ctrl ]" disabled={!on || !steps.more} onClick={() => target?.format?.({ size: 1 })}><AArrowUp className={ICON} aria-hidden /></Tool>
        </>}
        lower={<>
          <StyleTools />
          <MenuTool keepFocus disabled={!on} label={t('examPaper.writing.color')} trigger={swatch(Baseline, style.color ? `#${style.color}` : '#000')}><ColorChoices target={target} color={style.color} /></MenuTool>
          <MenuTool keepFocus disabled={!on} label={t('examPaper.writing.highlight')} trigger={swatch(Highlighter, style.highlight ? HIGHLIGHT_CSS[style.highlight] : undefined)}>
            <HighlightChoices target={target} highlight={style.highlight} />
          </MenuTool>
          <Tool keepFocus label={t('examPaper.writing.clear')} shortcut="Ctrl Space" disabled={!on} onClick={() => target?.format?.({ clear: true })}><RemoveFormatting className={ICON} aria-hidden /></Tool>
        </>} />
      <RibbonGroup label={t('examPaper.writing.paragraph')} icon={Pilcrow} order={4}
        upper={<>
          {([['bullet', List], ['number', ListOrdered]] as const).map(([list, Icon]) => (
            <Tool key={list} keepFocus disabled={!on} label={t(`examPaper.writing.${list}`)} pressed={on && paragraph.list === list} onClick={() => apply({ list: paragraph.list === list ? undefined : list })}><Icon className={ICON} aria-hidden /></Tool>
          ))}
          <IndentTools target={target} paragraph={paragraph} disabled={!on} />
          {([['ltr', PilcrowLeft], ['rtl', PilcrowRight]] as const).map(([direction, Icon]) => (
            <Tool key={direction} keepFocus disabled={!on} label={t(`examPaper.writing.${direction}`)} pressed={on && paragraph.direction === direction}
              onClick={() => apply({ direction: paragraph.direction === direction ? undefined : direction })}><Icon className={ICON} aria-hidden /></Tool>
          ))}
        </>}
        lower={<>
          {(['left', 'center', 'right', 'justify'] as const).map((align) => {
            const Icon = ALIGN_ICONS[align];
            return <Tool key={align} keepFocus disabled={!on} label={t(`examPaper.writing.${align}`)} pressed={on && paragraph.align === align} onClick={() => apply({ align: paragraph.align === align ? undefined : align })}><Icon className={ICON} aria-hidden /></Tool>;
          })}
          <MenuTool keepFocus disabled={!on} label={t('examPaper.writing.spacing')} trigger={<ChevronsUpDown className={ICON} aria-hidden />}><LineSpacingChoices target={target} paragraph={paragraph} /></MenuTool>
          <MenuTool keepFocus disabled={!on} label={t('examPaper.ribbon.paragraphSettings')} trigger={<Pilcrow className={ICON} aria-hidden />}><ParagraphChoices target={target} paragraph={paragraph} withSpacing={false} /></MenuTool>
        </>} />
      <RibbonGroup label={t('examPaper.ribbon.styles')} icon={Type} order={1} upper={PRESETS.slice(0, 2).map(presetButton)} lower={PRESETS.slice(2).map(presetButton)} />
      <RibbonGroup label={t('examPaper.ribbon.assessment')} icon={FileQuestion} order={3}
        upper={<>
          <RibbonTool icon={Plus} label={t('examPaper.part.addQuestion')} text={t('examPaper.toolbar.question')} keepFocus={false} onClick={edit.onInsert} />
          {/* The room of its value's field: the group does not move from one instruction to the next. */}
          <div className="flex min-w-[8.5rem] items-center gap-0.5 [&_button]:h-7"><PointsTools compact target={target} writing={writing} /></div>
        </>}
        lower={<>
          <RibbonTool icon={ListChecks} label={t('examPaper.convert.action')} text={t('examPaper.ribbon.convert')} disabled={!outside} onClick={() => target?.toQuestion?.()} />
          <RibbonTool icon={BookmarkPlus} label={t('examPaper.reuse.action')} text={t('examPaper.reuse.short')} disabled={!outside && !(on && writing?.span)} onClick={() => target?.toBank?.()} />
          <RibbonTool icon={FileCheck2} label={t('examPaper.preview.answerKey')} pressed={showKey} onClick={() => onShowKey(!showKey)} />
          <RibbonTool icon={ListTree} label={t('examPaper.panel.plan')} pressed={edit.panel === 'plan'} onClick={edit.onPlan} />
        </>} />
      <FindGroup find={find} text={null} className="border-e-0" />
    </>
  );
}

/** Édition: the words looked for in the whole paper, and what replaces them. */
function FindGroup({ find, text, className }: { find?: PaperFindBar; text?: null; className?: string }) {
  const { t } = useTranslation();
  if (!find) return null;
  return (
    <RibbonGroup label={t('examPaper.menu.editing')} className={className}
      upper={<RibbonTool icon={Search} label={t('examPaper.find.title')} hint="Ctrl F" text={text} onClick={() => find.open(false)} />}
      lower={find.replace && <RibbonTool icon={Replace} label={t('examPaper.find.replace')} hint="Ctrl H" text={text} onClick={() => find.open(true)} />} />
  );
}

type OnQuestion = { paper: ExamPaper; questionId: string | null; questionName?: string; edit: PaperEditBar };

/** The chosen question, and what a tool's tooltip says of where it acts. */
function useChosenQuestion({ paper, questionId, questionName }: OnQuestion) {
  const { t } = useTranslation();
  const place = questionId ? findQuestion(paper, questionId) : null;
  return {
    question: place?.question ?? null,
    // A part's first question heads its group: it cannot be a sub-question.
    canSub: Boolean(place && place.index > 0),
    where: place ? t('examPaper.insert.inQuestion', { number: questionName ?? '' }) : t('examPaper.insert.chooseQuestion'),
  };
}

/** What goes in the chosen question: a picture, a shape, a sub-question, or itself under the one before. */
export function QuestionContent(props: OnQuestion) {
  const { t } = useTranslation();
  const { edit } = props;
  const { question, canSub, where } = useChosenQuestion(props);
  const sub = Boolean(question?.sub && canSub);
  return (
    <RibbonGroup label={t('examPaper.ribbon.questionContent')} icon={FileQuestion} order={1}
      upper={<>
        <RibbonTool icon={ImagePlus} label={t('examPaper.insert.picture')} hint={where} disabled={!question} onClick={edit.onInsertPicture} keepFocus={false} />
        <RibbonTool icon={Shapes} label={t('examPaper.insert.shape')} hint={where} disabled={!question || question.type === 'label'} onClick={edit.onInsertShape} keepFocus={false} />
      </>}
      lower={<>
        <RibbonTool icon={ListTree} label={t('examPaper.insert.addSub')} text={t('examPaper.ribbon.addSub')} hint={where} disabled={!question} onClick={edit.onAddSub} keepFocus={false} />
        <RibbonTool icon={IndentIncrease} flip label={t(sub ? 'examPaper.insert.subOff' : 'examPaper.insert.sub')} text={null} pressed={sub} hint={where} disabled={!canSub}
          onClick={() => question && edit.onQuestionLayout({ sub: question.sub ? undefined : true })} keepFocus={false} />
      </>} />
  );
}

/** Insertion: what goes on the paper at the caret, its parts and reading text, then what goes in the chosen question. */
export function InsertTools(props: OnQuestion) {
  const { t } = useTranslation();
  const { target, writing } = useStyleTarget();
  const { edit } = props;
  return (
    <>
      <RibbonGroup label={t('examPaper.ribbon.atCaret')}
        upper={<>
          <RibbonTool icon={FileText} label={t('examPaper.writing.label')} onClick={edit.onWriting} />
          <RibbonTool icon={Table2} label={t('examPaper.grid.label')} onClick={edit.onTable} />
          <RibbonTool icon={ImageIcon} label={t('examPaper.picture.label')} hint={t('examPaper.picture.where')} onClick={edit.onImage} />
        </>}
        lower={<>
          <RibbonTool icon={NotebookPen} label={t('examPaper.answer.label')} hint={t('examPaper.answer.where')} onClick={edit.onLines} />
          <MathTools named target={target} disabled={!writing || Boolean(writing.span)} />
          {edit.onWritingPageBreak && <RibbonTool icon={SeparatorHorizontal} label={t('examPaper.writing.pageBreak')} hint={t('examPaper.writing.pageBreakWhere')} onClick={edit.onWritingPageBreak} />}
        </>} />
      <RibbonGroup label={t('examPaper.ribbon.structure')} icon={Rows3} order={2}
        upper={<>
          <RibbonTool icon={Rows3} label={t('examPaper.part.addPart')} onClick={edit.onAddPart} keepFocus={false} />
          <RibbonTool icon={ListChecks} label={t('examPaper.exercises.action')} text={t('examPaper.exercises.short')} hint={t('examPaper.exercises.hint')} onClick={edit.onRecognise} keepFocus={false} />
        </>}
        lower={<>
          {edit.onAiConvert && <RibbonTool icon={Sparkles} label={t('examPaper.aiConvert.action')} hint={t('examPaper.aiConvert.hint')} onClick={edit.onAiConvert} keepFocus={false} />}
          <RibbonTool icon={BookOpenText} label={t('examPaper.toolbar.addText')} disabled={!edit.onAddText} onClick={edit.onAddText} keepFocus={false} />
        </>} />
      <QuestionContent {...props} />
    </>
  );
}

/** Mise en page: the page, the whole paper's text size and room, page breaks, then its header's details and running lines. */
export function LayoutTools(props: OnQuestion) {
  const { t } = useTranslation();
  const { edit, paper: { header } } = props;
  const { question, where } = useChosenQuestion(props);
  const step = (change: PaperLayout | null) => (change ? () => edit.onLayout(change) : undefined);
  const name = (text: string) => <span className="min-w-24 px-1.5 text-xs text-muted-foreground">{text}</span>;
  const value = (text: string) => <span className="min-w-16 text-center text-xs" aria-live="polite">{text}</span>;
  const { orientation } = pageSetup(header);
  const choices = (Icon: LucideIcon, text: string) => <><Icon className={ICON} aria-hidden /><span className="text-xs">{text}</span><ChevronDown className="size-3.5" aria-hidden /></>;
  return (
    <>
      <RibbonGroup label={t('examPaper.page.label')}
        upper={EXAM_PAPER_ORIENTATION_VALUES.map((value) => (
          <RibbonTool key={value} icon={ORIENTATION_ICONS[value]} label={t(`examPaper.page.${value}`)} pressed={orientation === value}
            onClick={() => { if (orientation !== value) edit.onLayout(pagePatch(header, { orientation: value })); }} />
        ))}
        lower={<>
          <MenuTool keepFocus align="start" label={t('examPaper.page.margins')} trigger={choices(Frame, t('examPaper.page.margins'))}>
            <MarginChoices header={header} onLayout={edit.onLayout} />
          </MenuTool>
          <MenuTool keepFocus align="start" label={t('examPaper.page.frame')} trigger={choices(Square, t('examPaper.page.frameShort'))}>
            <PageFrameChoices header={header} onLayout={edit.onLayout} />
          </MenuTool>
        </>} />
      <RibbonGroup label={t('examPaper.panel.wholePaper')} icon={ALargeSmall} order={1}
        upper={<>
          {name(t('examPaper.format.textSize'))}
          <Tool keepFocus label={t('examPaper.format.smaller')} disabled={!paperTextSizeStep(header, -1)} onClick={step(paperTextSizeStep(header, -1))}><AArrowDown className={ICON} aria-hidden /></Tool>
          {value(t(`examPaper.format.sizes.${paperTextSize(header)}`))}
          <Tool keepFocus label={t('examPaper.format.larger')} disabled={!paperTextSizeStep(header, 1)} onClick={step(paperTextSizeStep(header, 1))}><AArrowUp className={ICON} aria-hidden /></Tool>
        </>}
        lower={<>
          {name(t('examPaper.format.spacing'))}
          <Tool keepFocus label={t('examPaper.toolbar.tighter')} disabled={!paperSpacingStep(header, -1)} onClick={step(paperSpacingStep(header, -1))}><FoldVertical className={ICON} aria-hidden /></Tool>
          {value(t(`examPaper.format.spacings.${header.spacing ?? 'normal'}`))}
          <Tool keepFocus label={t('examPaper.toolbar.airier')} disabled={!paperSpacingStep(header, 1)} onClick={step(paperSpacingStep(header, 1))}><UnfoldVertical className={ICON} aria-hidden /></Tool>
        </>} />
      <RibbonGroup label={t('examPaper.ribbon.pageBreaks')} icon={SeparatorHorizontal} order={2}
        upper={edit.onWritingPageBreak && <RibbonTool icon={SeparatorHorizontal} label={t('examPaper.writing.pageBreak')} hint={t('examPaper.writing.pageBreakWhere')} onClick={edit.onWritingPageBreak} />}
        lower={<RibbonTool icon={FileQuestion} label={t(question?.pageBreak ? 'examPaper.insert.pageBreakOff' : 'examPaper.insert.pageBreak')} text={t('examPaper.ribbon.questionBreak')} hint={where} disabled={!question}
          pressed={Boolean(question?.pageBreak)} onClick={() => question && edit.onQuestionLayout({ pageBreak: question.pageBreak ? undefined : true })} keepFocus={false} />} />
      <RibbonGroup label={t('examPaper.page.running')}
        upper={<>
          <RibbonTool icon={PanelTop} label={t('examPaper.ribbon.details')} onClick={edit.onDetails} keepFocus={false} />
          <MenuTool keepFocus align="end" label={t('examPaper.page.numbers')} trigger={choices(Hash, t('examPaper.page.numbersShort'))}>
            <PageNumberChoices header={header} onLayout={edit.onLayout} />
          </MenuTool>
        </>}
        lower={(
          <MenuTool keepFocus align="end" label={t('examPaper.page.lines')} trigger={choices(PanelBottom, t('examPaper.page.lines'))}>
            <div className="w-72"><RunningLines header={header} onLayout={edit.onLayout} /></div>
          </MenuTool>
        )} />
    </>
  );
}

/** Révision: spelling and what is left to check, the answer key and the plan, then the view. */
export function ReviewTools({ edit, find, showKey, onShowKey, onShortcuts, focusView, onFocusView }: {
  edit: PaperEditBar; find?: PaperFindBar; showKey: boolean; onShowKey: (show: boolean) => void; onShortcuts: () => void; focusView: boolean; onFocusView: (on: boolean) => void;
}) {
  const { t } = useTranslation();
  const count = edit.review?.checks.length ?? 0;
  return (
    <>
      <RibbonGroup label={t('examPaper.ribbon.checks')}
        upper={edit.onSpellcheck && <RibbonTool icon={SpellCheck2} label={t('examPaper.spelling.open')} hint="F7" onClick={edit.onSpellcheck} keepFocus={false} />}
        lower={<RibbonTool icon={ArrowRight} flip label={t('examPaper.toolbar.nextToCheck')} text={t('examPaper.question.toCheck', { count })} disabled={!edit.review} onClick={edit.review?.onNext} keepFocus={false} />} />
      <FindGroup find={find} />
      <RibbonGroup label={t('examPaper.ribbon.paperView')}
        upper={<RibbonTool icon={FileCheck2} label={t('examPaper.preview.answerKey')} pressed={showKey} onClick={() => onShowKey(!showKey)} />}
        lower={<RibbonTool icon={ListTree} label={t('examPaper.panel.plan')} pressed={edit.panel === 'plan'} onClick={edit.onPlan} />} />
      <RibbonGroup label={t('examPaper.ribbon.view')} icon={Maximize2} order={1}
        upper={<RibbonTool icon={focusView ? Minimize2 : Maximize2} label={t('examPaper.ribbon.focus')} pressed={focusView} onClick={() => onFocusView(!focusView)} />}
        lower={<RibbonTool icon={Keyboard} label={t('examPaper.menu.shortcuts')} hint="?" onClick={onShortcuts} keepFocus={false} />} />
    </>
  );
}

/** The open question's own actions in its tab: its points, its place, a copy, the bank, removing it, its form. */
export function QuestionRibbonTools({ question, name, onPaper, canMoveUp, canMoveDown, onPoints, onMove, onDuplicate, onSaveToBank, onDelete, onEdit, onClose }: {
  question: ExamPaperQuestion; name?: string;
  /** Set on the paper with tools of its own there (a figure, a table), its points among them: it has no form. */
  onPaper: boolean;
  canMoveUp: boolean; canMoveDown: boolean; onPoints: (mark: Pick<ExamPaperQuestion, 'points' | 'ungraded'>) => void; onMove: (delta: -1 | 1) => void;
  onDuplicate: () => void; onSaveToBank: () => void; onDelete: () => void; onEdit: () => void; onClose: () => void;
}) {
  const { t } = useTranslation();
  const close = <RibbonTool icon={X} label={t('examPaper.onPaper.close')} onClick={onClose} keepFocus={false} />;
  return (
    <>
      <RibbonGroup label={`${t('examPaper.toolbar.scopeQuestion', { number: name ?? '' })} · ${t(`examPaper.typeShort.${question.type}`)}`}
        upper={onPaper ? close : <>
          <RibbonTool icon={PenLine} label={t('examPaper.onPaper.edit')} onClick={onEdit} keepFocus={false} />
          <PointsBadge points={question.points} ungraded={question.ungraded} onPoints={onPoints} className="px-2" />
        </>}
        lower={!onPaper && close} />
      <RibbonGroup label={t('examPaper.writing.move')}
        upper={<RibbonTool icon={ArrowUp} label={t('examPaper.onPaper.moveUp')} hint="Alt ↑" disabled={!canMoveUp} onClick={() => onMove(-1)} keepFocus={false} />}
        lower={<RibbonTool icon={ArrowDown} label={t('examPaper.onPaper.moveDown')} hint="Alt ↓" disabled={!canMoveDown} onClick={() => onMove(1)} keepFocus={false} />} />
      <RibbonGroup label={t('examPaper.ribbon.copyDelete')}
        upper={<RibbonTool icon={Copy} label={t('examPaper.actions.duplicate')} onClick={onDuplicate} keepFocus={false} />}
        lower={<>
          <RibbonTool icon={BookmarkPlus} label={t('examPaper.bank.save')} text={t('examPaper.ribbon.bank')} onClick={onSaveToBank} keepFocus={false} />
          <RibbonTool icon={Trash2} danger label={t('examPaper.actions.deleteQuestion')} text={t('examPaper.ribbon.remove')} onClick={onDelete} keepFocus={false} />
        </>} />
    </>
  );
}
