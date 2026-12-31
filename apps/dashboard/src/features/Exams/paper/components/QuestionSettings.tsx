'use client';

import { useRef } from 'react';
import { PenLine, Trash2, X } from 'lucide-react';
import { Checkbox, cn, NButton, Popover, PopoverAnchor, PopoverContent, SegmentedControl, SimpleTooltip } from 'najm-kit';
import {
  roundPoints, EXAM_PAPER_CHART_VALUES, EXAM_PAPER_LIMITS, EXAM_PAPER_MARK_VALUES, EXAM_PAPER_MATCH_VALUES, EXAM_PAPER_RULING_VALUES, EXAM_PAPER_SUB_LABEL_VALUES, EXAM_QUESTION_TYPE_VALUES,
  type ExamPaperChart, type ExamPaperMark, type ExamPaperMatch, type ExamPaperQuestion, type ExamPaperRuling, type ExamPaperSubLabels, type ExamQuestionType,
} from '@sms/contracts';
import { changeQuestionType } from '../config/examPaperModel';
import { takesBeside } from '../config/linesBeside';
import { withSeveralCorrect } from '../config/paperEdits';
import { Field, NumberField, SelectField } from './paperFields';
import { PerLineChoice } from './PaperFormat';
import { usePartTranslation } from './partLanguage';
import { CHART_LABELS, MARK_LABELS, MATCH_LABELS, ReviewNotice, type OnQuestionChange } from './QuestionRow';

/** What the sub-questions of an exercise are labelled with; undefined, the letters of its language. */
export type SubLabelsChoice = { value: ExamPaperSubLabels | undefined; onChange: (value: ExamPaperSubLabels | undefined) => void };
/** What an exercise should carry, beside what its sub-questions add up to; 0, nothing said. */
export type ExerciseTarget = { value: number; sum: number; onChange: (value: number) => void };
type Props = { question: ExamPaperQuestion; onChange: OnQuestionChange; subLabels: SubLabelsChoice | null; target?: ExerciseTarget | null };
/** Each shown as it prints, the same in every language. */
const SUB_LABEL_SAMPLES: Record<ExamPaperSubLabels, string> = { latin: 'a, b, c', arabic: 'أ، ب، ج', digits: '1, 2, 3' };

/**
 * What of the chosen question is picked rather than typed, under its button in
 * the ribbon (`at`, where that button is on the screen): nothing of it floats
 * over the paper until it is asked for. Its points and lines are not here: they
 * are beside that button. `onAll` opens the question's whole form; `onLeave`
 * gives the keyboard back to that button once this is closed.
 */
export function QuestionSettings({ at, isOpener, onAll, onLeave, onClose, ...props }: Props & { at: DOMRect; isOpener: (target: Element) => boolean; onAll: () => void; onLeave: () => void; onClose: () => void }) {
  // Closed by Escape alone: a press elsewhere, or the form opened, has the keyboard already.
  const byKeys = useRef(false);
  const { t, words } = usePartTranslation();
  return (
    <Popover open onOpenChange={(open) => { if (!open) onClose(); }}>
      <PopoverAnchor virtualRef={{ current: { getBoundingClientRect: () => at } }} />
      <PopoverContent {...words} data-keep-panel="" align="start" collisionPadding={8} className="grid w-80 max-w-[calc(100vw-16px)] gap-3 p-3"
        onEscapeKeyDown={() => { byKeys.current = true; }}
        onCloseAutoFocus={(event) => { event.preventDefault(); if (byKeys.current) onLeave(); }}
        // Its own button closes it: not closed by the press, then opened again by the click.
        onInteractOutside={(event) => { if (event.target instanceof Element && isOpener(event.target)) event.preventDefault(); }}>
        <Settings {...props} />
        <NButton type="button" variant="ghost" size="sm" autoLoading={false} className="-mx-1 -mb-1 h-9 justify-start gap-2 px-2 text-xs" onClick={() => { onClose(); onAll(); }}>
          <PenLine className="size-4" aria-hidden />{t('examPaper.questionTab.all')}
        </NButton>
      </PopoverContent>
    </Popover>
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

/** Its type, its lines' look, how its answers are laid out or marked. */
function Settings({ question, onChange, subLabels, target }: Props) {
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
      {takesBeside(question) && (
        <label className="flex w-fit cursor-pointer items-center gap-2 text-xs">
          <Checkbox checked={Boolean(question.linesBeside)} onCheckedChange={(checked) => set({ linesBeside: checked === true ? true : undefined })} />
          {t('examPaper.question.linesBeside')}
        </label>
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
      {target && (
        <Field label={t('examPaper.marks.exerciseTarget')} hint={<span className="text-xs text-muted-foreground">{t('examPaper.marks.sum', { points: target.sum })}</span>}>
          {(id) => <NumberField id={id} value={target.value} step={0.5} max={EXAM_PAPER_LIMITS.points} blankZero placeholder={String(target.sum)} onValue={(value) => target.onChange(roundPoints(value))} />}
        </Field>
      )}
      {question.type === 'mcq' && (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={question.correctChoiceIds !== undefined} onCheckedChange={(checked) => onChange(withSeveralCorrect(checked === true), { undoable: true })} />
          {t('examPaper.question.severalCorrect')}
        </label>
      )}
      {subLabels && (
        <Choice<ExamPaperSubLabels | 'auto'> label={t('examPaper.question.subLabels')} value={subLabels.value ?? 'auto'} onValue={(value) => subLabels.onChange(value === 'auto' ? undefined : value)}
          options={[{ value: 'auto', label: t('examPaper.question.subLabelsAuto') }, ...EXAM_PAPER_SUB_LABEL_VALUES.map((value) => ({ value, label: SUB_LABEL_SAMPLES[value] }))]} />
      )}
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
