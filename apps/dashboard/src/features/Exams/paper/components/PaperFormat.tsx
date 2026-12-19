'use client';

import { cn, SegmentedControl } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import {
  EXAM_PAPER_SPACING_VALUES, EXAM_PAPER_TEXT_SIZE_VALUES,
  type ExamPaperHeader, type ExamPaperQuestion, type ExamPaperSpacing, type ExamPaperTextSize,
} from '@sms/contracts';
import { paperTextSize, PER_LINE_CHOICES, perLineChange, perLineChoice, takesPerLine } from '../config/paperLayout';
import { usePartTranslation } from './partLanguage';

/** What the paper's format sets: the size of its words, the room between its questions, its page. */
export type PaperLayout = Pick<ExamPaperHeader, 'textSize' | 'spacing' | 'page'>;
/** What the bar sets on the chosen question: whether it starts a new page, or is a sub-question. Its format is the paper's. */
export type QuestionLayout = Pick<ExamPaperQuestion, 'pageBreak' | 'sub'>;

const TITLE = 'text-xs font-medium text-muted-foreground';
// Each choice a full share of the row, tall enough for a thumb.
const SEGMENTS = 'flex w-full p-0.5 [&_button]:h-9 [&_button]:flex-1 [&_button]:px-1';

/**
 * The whole paper's text size and spacing: every question follows them, the
 * format is the paper's, never one question's.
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

/**
 * How many of a question's answers (choices, statements, pictures) go on one
 * line: in its form under them, as it is what the paper shows of them, not a
 * format of its own. Shown for a question with two or more.
 */
export function PerLineChoice({ question, onChange }: {
  question: ExamPaperQuestion;
  onChange: (patch: Pick<ExamPaperQuestion, 'perLine'>) => void;
}) {
  const { t } = usePartTranslation();
  if (!takesPerLine(question)) return null;
  return (
    <div className="space-y-1.5">
      <p className={TITLE}>{t('examPaper.format.perLine')}</p>
      <SegmentedControl<string>
        className={cn(SEGMENTS, '[&_button]:text-xs')}
        value={perLineChoice(question)}
        ariaLabel={t('examPaper.format.perLine')}
        options={PER_LINE_CHOICES.map((value) => ({ value, label: value === 'auto' ? t('examPaper.format.auto') : value }))}
        onChange={(choice) => onChange(perLineChange(choice))}
      />
    </div>
  );
}
