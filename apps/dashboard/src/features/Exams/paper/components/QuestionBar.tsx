'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, BookmarkPlus, Braces, Copy, Highlighter, Minus, Plus, Rows3, Settings2, Trash2, X } from 'lucide-react';
import { Checkbox, cn, Popover, PopoverContent, PopoverTrigger, SegmentedControl, SimpleTooltip } from 'najm-kit';
import {
  EXAM_PAPER_CHART_VALUES, EXAM_PAPER_LIMITS, EXAM_PAPER_MARK_VALUES, EXAM_PAPER_MATCH_VALUES, EXAM_PAPER_RULING_VALUES, EXAM_PAPER_TEXT_STYLES, EXAM_QUESTION_TYPE_VALUES,
  type ExamPaperChart, type ExamPaperMark, type ExamPaperMatch, type ExamPaperQuestion, type ExamPaperRuling, type ExamQuestionType,
} from '@sms/contracts';
import { changeQuestionType } from '../config/examPaperModel';
import { STYLE_ICONS } from './BoldTextArea';
import { Divider, ToolButton } from './PaperEditing';
import { Field, SelectField } from './paperFields';
import { PerLineChoice } from './PaperFormat';
import { usePartTranslation } from './partLanguage';
import { CHART_LABELS, MARK_LABELS, MATCH_LABELS, PointsBadge, ReviewNotice, type OnQuestionChange } from './QuestionRow';
import { useStyleTarget } from './styleTarget';

/** The types answered on lines whose number is set here; a problem's are its boxes' height, an operation's the room to set it out. */
const LINED: readonly ExamQuestionType[] = ['short_answer', 'writing', 'operations', 'chart', 'problem', 'label'];
const POINTS_STEP = 0.5;
/** A press outlives its release by this much: a finger's click comes after it. */
const PRESS_MS = 300;

type Props = {
  question: ExamPaperQuestion;
  number: number | string | undefined;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onPoints: (points: number) => void;
  onMove: (delta: -1 | 1) => void;
  onDuplicate: () => void;
  onSaveToBank: () => void;
  onDelete: () => void;
  onClose: () => void;
  onChange: OnQuestionChange;
  /** Its words opened to type in, for a blank or a word to mark while they are not. */
  onWords: () => void;
  /** Everything it can be set to, in its form: asked for by name, never opened by a click on the paper. */
  onEdit: () => void;
};

/**
 * The chosen question's tools over it on najm-editor's sheet, as over a
 * picture in Word: its points, its answer lines, a blank or a word to mark,
 * a few settings behind one button, then moving, copying, keeping and
 * deleting it. Its words, its rows and its right answer are typed on the
 * paper: no form opens beside it. On a phone, moving and copying are among
 * the editor's tools at the foot.
 */
export function QuestionBar({ question, number, canMoveUp, canMoveDown, onPoints, onMove, onDuplicate, onSaveToBank, onDelete, onClose, onChange, onWords, onEdit }: Props) {
  const { t, words } = usePartTranslation();
  const { target, active } = useStyleTarget();
  const name = t('examPaper.onPaper.toolbar', { number: number ?? '' });
  const fewest = question.type === 'problem' || question.type === 'operations' ? 1 : 0;
  const setLines = (lines: number) => onChange({ lines: Math.min(EXAM_PAPER_LIMITS.lines, Math.max(fewest, lines)) }, { undoable: true });
  const setPoints = (points: number) => onPoints(Math.min(EXAM_PAPER_LIMITS.points, Math.max(0, points)));
  const PieceIcon = question.type === 'mark' ? Highlighter : Braces;
  const written = target?.writing?.();
  const styled = target?.toggle && (!written || written.question) ? target : null;
  // Pressing a tool closes the words being typed: their styles stay until the click, or the tool would slide from under the pointer.
  const [pressed, setPressed] = useState(false);
  const release = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(release.current), []);
  const press = () => {
    if (!styled) return;
    clearTimeout(release.current);
    setPressed(true);
    const end = () => {
      window.removeEventListener('pointerup', end, true);
      window.removeEventListener('pointercancel', end, true);
      clearTimeout(release.current);
      release.current = setTimeout(() => setPressed(false), PRESS_MS);
    };
    window.addEventListener('pointerup', end, true);
    window.addEventListener('pointercancel', end, true);
  };
  return (
    <div role="toolbar" aria-label={name} {...words} onPointerDownCapture={press}
      className="flex w-max items-center gap-0.5 rounded-lg bg-neutral-900 p-1 text-white shadow-lg ring-1 ring-black/10 dark:bg-neutral-800">
      <SimpleTooltip content={`${name} · ${t(`examPaper.typeShort.${question.type}`)}`} side="top">
        <span className="mx-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold tabular-nums text-primary-foreground">{number}</span>
      </SimpleTooltip>
      <ToolButton keepFocus label={t('examPaper.onPaper.fewerPoints')} disabled={question.points <= 0} onClick={() => setPoints(question.points - POINTS_STEP)}><Minus className="size-3.5" aria-hidden /></ToolButton>
      <PointsBadge points={question.points} onPoints={onPoints} compact className="h-8 px-1 text-xs text-white/90 hover:border-transparent hover:bg-white/15 hover:text-white" />
      <ToolButton keepFocus label={t('examPaper.onPaper.morePoints')} onClick={() => setPoints(question.points + POINTS_STEP)}><Plus className="size-3.5" aria-hidden /></ToolButton>
      {LINED.includes(question.type) && (
        <>
          <Divider />
          <ToolButton keepFocus label={t('examPaper.answer.fewer')} disabled={question.lines <= fewest} onClick={() => setLines(question.lines - 1)}><Minus className="size-3.5" aria-hidden /></ToolButton>
          <SimpleTooltip content={t('examPaper.question.lines')} side="top">
            <span className="flex shrink-0 items-center gap-1 px-0.5 text-xs font-medium tabular-nums text-white/90"><Rows3 className="size-3.5" aria-hidden />{question.lines}</span>
          </SimpleTooltip>
          <ToolButton keepFocus label={t('examPaper.answer.more')} disabled={question.lines >= EXAM_PAPER_LIMITS.lines} onClick={() => setLines(question.lines + 1)}><Plus className="size-3.5" aria-hidden /></ToolButton>
        </>
      )}
      <Divider />
      {(question.type === 'fill_blank' || question.type === 'mark') && (
        <SimpleTooltip content={t(question.type === 'mark' ? 'examPaper.question.markWordHint' : 'examPaper.onPaper.blankHint')} side="top">
          <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => (styled ? styled.piece?.() : onWords())}
            className="flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-white/10 px-2 text-xs font-semibold hover:bg-white/20">
            <PieceIcon className="size-3.5" aria-hidden />{t(question.type === 'mark' ? 'examPaper.question.markWord' : 'examPaper.question.blank')}
          </button>
        </SimpleTooltip>
      )}
      {(styled || pressed) && EXAM_PAPER_TEXT_STYLES.map((style) => {
        const Icon = STYLE_ICONS[style];
        return <ToolButton key={style} label={t(`examPaper.toolbar.${style}`)} keepFocus pressed={active[style]} onClick={() => styled?.toggle(style)}><Icon className="size-4" aria-hidden /></ToolButton>;
      })}
      <Popover>
        <SimpleTooltip content={t('examPaper.onPaper.settings')} side="top">
          <PopoverTrigger asChild>
            <button type="button" aria-label={t('examPaper.onPaper.settings')} className="flex size-8 shrink-0 items-center justify-center rounded-md text-white/80 hover:bg-white/15 hover:text-white data-[state=open]:bg-white/15">
              <Settings2 className="size-4" aria-hidden />
              {question.review !== undefined && <span className="absolute mb-4 ms-4 size-2 rounded-full bg-amber-400" aria-hidden />}
            </button>
          </PopoverTrigger>
        </SimpleTooltip>
        <PopoverContent {...words} data-keep-panel="" align="end" className="grid w-80 max-w-[calc(100vw-16px)] gap-3 p-3">
          <Settings question={question} onChange={onChange} onEdit={onEdit} />
        </PopoverContent>
      </Popover>
      <span className="contents max-sm:hidden">
        <ToolButton label={t('examPaper.onPaper.moveUp')} disabled={!canMoveUp} onClick={() => onMove(-1)}><ArrowUp className="size-4" aria-hidden /></ToolButton>
        <ToolButton label={t('examPaper.onPaper.moveDown')} disabled={!canMoveDown} onClick={() => onMove(1)}><ArrowDown className="size-4" aria-hidden /></ToolButton>
        <ToolButton label={t('examPaper.actions.duplicate')} onClick={onDuplicate}><Copy className="size-4" aria-hidden /></ToolButton>
        <ToolButton label={t('examPaper.bank.save')} onClick={onSaveToBank}><BookmarkPlus className="size-4" aria-hidden /></ToolButton>
      </span>
      <ToolButton label={t('examPaper.actions.deleteQuestion')} onClick={onDelete} className="hover:text-red-300"><Trash2 className="size-4" aria-hidden /></ToolButton>
      <ToolButton label={t('examPaper.onPaper.close')} onClick={onClose} className="max-sm:hidden"><X className="size-4" aria-hidden /></ToolButton>
    </div>
  );
}

function Choice<Value extends string>({ label, value, options, onValue }: { label: string; value: Value; options: { value: Value; label: string }[]; onValue: (value: Value) => void }) {
  return (
    <div className="grid gap-1.5">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <SegmentedControl<Value> className={cn('flex w-full p-0.5 [&_button]:h-9 [&_button]:flex-1 [&_button]:px-1 [&_button]:text-xs')} value={value} ariaLabel={label} options={options} onChange={onValue} />
    </div>
  );
}

/** What is chosen rather than typed: its type, its lines' look, how its answers are laid out or marked. */
function Settings({ question, onChange, onEdit }: Pick<Props, 'question' | 'onChange' | 'onEdit'>) {
  const { t } = usePartTranslation();
  const set = (patch: Partial<ExamPaperQuestion>) => onChange(patch, { undoable: true });
  return (
    <>
      <ReviewNotice question={question} onChange={onChange} />
      <Field label={t('examPaper.question.type')}>
        {(id) => <SelectField id={id} value={question.type} options={EXAM_QUESTION_TYPE_VALUES.map((type) => ({ value: type, label: t(`examPaper.types.${type}`) }))}
          onValue={(type: ExamQuestionType) => onChange((current) => changeQuestionType(current, type), { undoable: true })} />}
      </Field>
      {(question.type === 'short_answer' || question.type === 'writing' || question.type === 'label') && question.lines > 0 && (
        <Choice<ExamPaperRuling> label={t('examPaper.question.ruling')} value={question.ruling ?? 'dotted'} onValue={(ruling) => set({ ruling: ruling === 'dotted' ? undefined : ruling })}
          options={EXAM_PAPER_RULING_VALUES.map((value) => ({ value, label: t(`examPaper.question.rulings.${value}`) }))} />
      )}
      {question.type === 'mark' && (
        <Choice<ExamPaperMark> label={t('examPaper.question.markMode')} value={question.mark ?? 'underline'} onValue={(mark) => set({ mark })}
          options={EXAM_PAPER_MARK_VALUES.map((value) => ({ value, label: t(MARK_LABELS[value]) }))} />
      )}
      {question.type === 'matching' && (
        <Choice<ExamPaperMatch> label={t('examPaper.question.markMode')} value={question.match ?? 'line'} onValue={(match) => set({ match })}
          options={EXAM_PAPER_MATCH_VALUES.map((value) => ({ value, label: t(MATCH_LABELS[value]) }))} />
      )}
      {question.type === 'chart' && (
        <Choice<ExamPaperChart> label={t('examPaper.question.chartMode')} value={question.chart ?? 'read'} onValue={(chart) => set({ chart })}
          options={EXAM_PAPER_CHART_VALUES.map((value) => ({ value, label: t(CHART_LABELS[value]) }))} />
      )}
      {question.type === 'transform' && (
        <label className="flex w-fit cursor-pointer items-center gap-2 text-xs">
          <Checkbox checked={question.example} onCheckedChange={(checked) => set({ example: checked === true })} />
          {t('examPaper.question.exampleFirst')}
        </label>
      )}
      <PerLineChoice question={question} onChange={set} />
      <button type="button" onClick={onEdit} className="w-fit text-xs font-medium text-primary hover:underline">{t('examPaper.onPaper.allSettings')}</button>
    </>
  );
}

/** The reading text's settings over it on najm-editor's sheet, where its words are typed: its line numbers, and its removal. */
export function TextBar({ lineNumbers, onLineNumbers, onRemove, onClose }: { lineNumbers: boolean; onLineNumbers: (on: boolean) => void; onRemove: () => void; onClose: () => void }) {
  const { t } = usePartTranslation();
  return (
    <div className="flex items-center gap-1 text-xs">
      <label className="flex h-7 cursor-pointer items-center gap-2 px-1.5"><Checkbox checked={lineNumbers} onCheckedChange={(checked) => onLineNumbers(checked === true)} />{t('examPaper.text.lineNumbers')}</label>
      <SimpleTooltip content={t('examPaper.text.remove')}>
        <button type="button" aria-label={t('examPaper.text.remove')} onClick={onRemove} className="flex size-7 items-center justify-center rounded-md text-destructive hover:bg-destructive/10"><Trash2 className="size-4" aria-hidden /></button>
      </SimpleTooltip>
      <SimpleTooltip content={t('examPaper.onPaper.close')}>
        <button type="button" aria-label={t('examPaper.onPaper.close')} onClick={onClose} className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"><X className="size-4" aria-hidden /></button>
      </SimpleTooltip>
    </div>
  );
}
