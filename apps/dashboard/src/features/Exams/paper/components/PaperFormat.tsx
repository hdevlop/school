'use client';

import { useId, type ReactNode } from 'react';
import { AArrowDown, AArrowUp, ALargeSmall, FoldVertical, UnfoldVertical } from 'lucide-react';
import { cn, Popover, PopoverContent, PopoverTrigger, SegmentedControl, SimpleTooltip, Switch } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import {
  EXAM_PAPER_SPACING_VALUES, EXAM_PAPER_TEXT_SIZE_VALUES,
  type ExamPaperHeader, type ExamPaperQuestion, type ExamPaperSpacing, type ExamPaperTextSize,
} from '@sms/contracts';
import {
  paperTextSize, PER_LINE_CHOICES, perLineChange, perLineChoice, questionTextSize, spaceAfterStep, takesPerLine, textSizeStep,
} from '../config/paperLayout';
import { usePartTranslation } from './partLanguage';

/** What the paper's format sets: the size of its words and the room between its questions. */
export type PaperLayout = Pick<ExamPaperHeader, 'textSize' | 'spacing'>;
/**
 * What a question's own format sets: its words' size, its items to a line,
 * the writing lines left after it, and whether it starts a new page.
 */
export type QuestionLayout = Pick<ExamPaperQuestion, 'textSize' | 'spaceAfter' | 'perLine' | 'pageBreak'>;

/** Whether a question was given any format of its own, so its tools show it. */
export function hasOwnFormat(question: ExamPaperQuestion) {
  return question.textSize !== undefined || (question.spaceAfter ?? 0) > 0 || question.perLine !== undefined || question.pageBreak === true;
}

const TITLE = 'text-xs font-medium text-muted-foreground';
// Each choice a full share of the row, tall enough for a thumb.
const SEGMENTS = 'flex w-full p-0.5 [&_button]:h-9 [&_button]:flex-1 [&_button]:px-1';

/**
 * The whole paper's text size and spacing, from the bar. Every question
 * follows them, except one given a size of its own from its tools.
 */
export function PaperLayoutChoices({ header, onLayout }: { header: ExamPaperHeader; onLayout: (patch: PaperLayout) => void }) {
  const { t } = useTranslation();
  const size = paperTextSize(header);
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <p className={TITLE}>{t('examPaper.format.textSize')} · <span className="text-foreground">{t(`examPaper.format.sizes.${size}`)}</span></p>
        <SegmentedControl<ExamPaperTextSize>
          className={SEGMENTS}
          value={size}
          ariaLabel={t('examPaper.format.textSize')}
          options={EXAM_PAPER_TEXT_SIZE_VALUES.map((value, index) => ({
            value,
            ariaLabel: t(`examPaper.format.sizes.${value}`),
            // The letter grows with the size it stands for.
            label: <span className="font-serif leading-none" style={{ fontSize: 11 + index * 2.5 }}>A</span>,
          }))}
          onChange={(textSize) => onLayout({ textSize })}
        />
      </div>
      <div className="space-y-1.5">
        <p className={TITLE}>{t('examPaper.format.spacing')}</p>
        <SegmentedControl<ExamPaperSpacing>
          className={cn(SEGMENTS, '[&_button]:text-xs')}
          value={header.spacing ?? 'normal'}
          ariaLabel={t('examPaper.format.spacing')}
          options={EXAM_PAPER_SPACING_VALUES.map((value) => ({ value, label: t(`examPaper.format.spacings.${value}`) }))}
          onChange={(spacing) => onLayout({ spacing })}
        />
      </div>
    </div>
  );
}

function StepButton({ label, onClick, children }: { label: string; onClick: (() => void) | null; children: ReactNode }) {
  return (
    <SimpleTooltip content={label}>
      <button type="button" aria-label={label} disabled={!onClick} onClick={onClick ?? undefined}
        className="flex size-9 shrink-0 items-center justify-center rounded-md border hover:bg-muted disabled:pointer-events-none disabled:opacity-40">
        {children}
      </button>
    </SimpleTooltip>
  );
}

function Stepper({ title, value, less, more }: {
  title: string; value: string;
  less: { label: string; onClick: (() => void) | null; icon: ReactNode };
  more: { label: string; onClick: (() => void) | null; icon: ReactNode };
}) {
  return (
    <div className="space-y-1.5">
      <p className={TITLE}>{title}</p>
      <div className="flex items-center gap-1">
        <StepButton label={less.label} onClick={less.onClick}>{less.icon}</StepButton>
        <span className="min-w-0 flex-1 truncate text-center text-sm font-medium tabular-nums" aria-live="polite">{value}</span>
        <StepButton label={more.label} onClick={more.onClick}>{more.icon}</StepButton>
      </div>
    </div>
  );
}

/**
 * A question's own format: its text a size larger or smaller than the
 * paper's, its items several to a line (two words to a line, as a Word paper
 * sets them), and writing lines of room after it. In the question's language.
 */
export function QuestionFormatChoices({ question, header, onLayout }: {
  question: ExamPaperQuestion;
  header: ExamPaperHeader;
  onLayout: (patch: QuestionLayout) => void;
}) {
  const { t } = usePartTranslation();
  const step = <T,>(change: T | null) => (change ? () => onLayout(change) : null);
  return (
    <div className="space-y-3">
      <Stepper
        title={t('examPaper.format.textSize')}
        value={t(`examPaper.format.sizes.${questionTextSize(question, header)}`)}
        less={{ label: t('examPaper.format.smaller'), onClick: step(textSizeStep(question, header, -1)), icon: <AArrowDown className="size-4" aria-hidden /> }}
        more={{ label: t('examPaper.format.larger'), onClick: step(textSizeStep(question, header, 1)), icon: <AArrowUp className="size-4" aria-hidden /> }}
      />
      {question.textSize !== undefined && (
        <button type="button" onClick={() => onLayout({ textSize: undefined })}
          className="-mt-1.5 text-xs font-medium text-primary underline-offset-2 hover:underline">
          {t('examPaper.format.sameAsPaper')}
        </button>
      )}
      {takesPerLine(question) && (
        <div className="space-y-1.5">
          <p className={TITLE}>{t('examPaper.format.perLine')}</p>
          <SegmentedControl<string>
            className={cn(SEGMENTS, '[&_button]:text-xs')}
            value={perLineChoice(question)}
            ariaLabel={t('examPaper.format.perLine')}
            options={PER_LINE_CHOICES.map((value) => ({ value, label: value === 'auto' ? t('examPaper.format.auto') : value }))}
            onChange={(choice) => onLayout(perLineChange(choice))}
          />
        </div>
      )}
      <Stepper
        title={t('examPaper.format.spaceAfter')}
        value={t('examPaper.format.lines', { count: question.spaceAfter ?? 0 })}
        less={{ label: t('examPaper.format.lessSpace'), onClick: step(spaceAfterStep(question, -1)), icon: <FoldVertical className="size-4" aria-hidden /> }}
        more={{ label: t('examPaper.format.moreSpace'), onClick: step(spaceAfterStep(question, 1)), icon: <UnfoldVertical className="size-4" aria-hidden /> }}
      />
      <SwitchRow label={t('examPaper.format.pageBreak')} checked={question.pageBreak === true}
        onChange={(on) => onLayout({ pageBreak: on || undefined })} />
    </div>
  );
}

function SwitchRow({ label, checked, onChange }: { label: ReactNode; checked: boolean; onChange: (on: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex min-h-9 items-center justify-between gap-3">
      <label htmlFor={id} className="text-sm">{label}</label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

/** The side a popover or a tooltip opens to. */
type Side = 'top' | 'right' | 'bottom' | 'left';

/** The open question's format, from its tools on the paper: QuestionFormatChoices in a popover. */
export function QuestionFormat({ question, header, side, className, onLayout }: {
  question: ExamPaperQuestion;
  header: ExamPaperHeader;
  side: Side;
  className: string;
  onLayout: (patch: QuestionLayout) => void;
}) {
  const { t, words } = usePartTranslation();
  const label = t('examPaper.format.question');
  const own = hasOwnFormat(question);
  return (
    <Popover>
      <SimpleTooltip content={label} side={side}>
        <PopoverTrigger asChild>
          <button type="button" aria-label={label} className={cn(className, own && 'bg-white/15 text-white')}>
            <ALargeSmall className="size-4" aria-hidden />
          </button>
        </PopoverTrigger>
      </SimpleTooltip>
      <PopoverContent {...words} side={side} align="start" className="w-64 p-3">
        <QuestionFormatChoices question={question} header={header} onLayout={onLayout} />
      </PopoverContent>
    </Popover>
  );
}
