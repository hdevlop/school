'use client';

import { useId, type ReactNode } from 'react';
import { RectangleHorizontal, RectangleVertical } from 'lucide-react';
import { cn, SegmentedControl } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import {
  EXAM_PAPER_ORIENTATION_VALUES, EXAM_PAPER_PAGE, EXAM_PAPER_PAGE_FRAME_VALUES, EXAM_PAPER_PAGE_NUMBER_VALUES,
  type ExamPaperHeader, type ExamPaperMargins, type ExamPaperOrientation, type ExamPaperPage,
} from '@sms/contracts';
import { changePage, clampMargin, MARGIN_PRESETS, marginPreset, pageSetup, type MarginPreset, type PageFrame, type PageSetup } from '../config/paperPage';
import { NumberField, TextField } from './paperFields';
import type { PaperLayout } from './PaperFormat';
import { TOOL } from './paperTools';

/** A change to the paper's page: typed (a margin, a running line), its keystrokes are one step to undo. */
export type OnPage = (patch: PaperLayout, typingId?: string) => void;
type Props = { header: ExamPaperHeader; onLayout: OnPage };

export const ORIENTATION_ICONS = { portrait: RectangleVertical, landscape: RectangleHorizontal } as const;
const MARGIN_SIDES = ['top', 'bottom', 'left', 'right'] as const;
const NUMBER_CHOICES = ['auto', ...EXAM_PAPER_PAGE_NUMBER_VALUES] as const;
export const FRAME_CHOICES = ['usual', ...EXAM_PAPER_PAGE_FRAME_VALUES] as const;
const SMALL = 'text-xs font-medium text-muted-foreground';

/** The patch a change to the page makes to the paper's header. */
export const pagePatch = (header: Pick<ExamPaperHeader, 'page'>, change: Partial<ExamPaperPage>): PaperLayout => ({ page: changePage(header.page, change) });

/** Millimetres as a word processor says them: « 2,5 ». */
export const inCm = (mm: number, language: string) => {
  const text = String(Math.round(mm * 10) / 100);
  return language === 'en' ? text : text.replace('.', ',');
};

export function OrientationChoice({ header, onLayout }: Props) {
  const { t } = useTranslation();
  return (
    <SegmentedControl<ExamPaperOrientation>
      className="flex w-full p-0.5 [&_button]:h-9 [&_button]:flex-1 [&_button]:text-xs"
      value={pageSetup(header).orientation}
      ariaLabel={t('examPaper.page.orientation')}
      options={EXAM_PAPER_ORIENTATION_VALUES.map((value) => ({ value, label: t(`examPaper.page.${value}`) }))}
      onChange={(orientation) => onLayout(pagePatch(header, { orientation }))}
    />
  );
}

/** A choice of a short list, its words and a sample of it on a row of their own. */
function Choice({ checked, onClick, children, hint }: { checked: boolean; onClick: () => void; children: ReactNode; hint?: ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={checked} onClick={onClick}
      className={cn(TOOL, 'h-auto min-h-8 w-full justify-between gap-4 px-2 text-foreground', checked && 'bg-primary/10 text-primary')}>
      <span>{children}</span>
      {hint && <span className="text-xs tabular-nums text-muted-foreground" dir="ltr">{hint}</span>}
    </button>
  );
}

/** The margins: the paper's usual ones or wider by name, else each side in centimetres. */
export function MarginChoices({ header, onLayout }: Props) {
  const { t, language } = useTranslation();
  const id = useId();
  const { margins } = pageSetup(header);
  const preset = marginPreset(margins);
  const set = (next: ExamPaperMargins, typingId?: string) => onLayout(pagePatch(header, { margins: next }), typingId);
  const hint = (sides: ExamPaperMargins) => {
    const sizes = Object.values(sides);
    const [least, most] = [Math.min(...sizes), Math.max(...sizes)];
    return `${least === most ? '' : `${inCm(least, language)} – `}${inCm(most, language)} cm`;
  };
  return (
    <div className="grid gap-2">
      <div role="radiogroup" aria-label={t('examPaper.page.margins')} className="grid gap-0.5">
        {(Object.keys(MARGIN_PRESETS) as MarginPreset[]).map((name) => (
          <Choice key={name} checked={preset === name} onClick={() => set({ ...MARGIN_PRESETS[name] })} hint={hint(MARGIN_PRESETS[name])}>
            {t(`examPaper.page.marginPresets.${name}`)}
          </Choice>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 border-t pt-2">
        {MARGIN_SIDES.map((side) => (
          <div key={side} className="grid gap-1">
            <label htmlFor={`${id}-${side}`} className={SMALL}>{t(`examPaper.page.sides.${side}`)} (cm)</label>
            <NumberField id={`${id}-${side}`} value={Math.round(margins[side] * 10) / 100} step={0.1} min={EXAM_PAPER_PAGE.marginMin / 10} max={EXAM_PAPER_PAGE.marginMax / 10}
              onValue={(cm) => set({ ...margins, [side]: clampMargin(cm * 10) }, 'page-margins')} className="h-8 w-full" />
          </div>
        ))}
      </div>
      <p className="max-w-64 whitespace-normal text-xs text-muted-foreground">
        {t('examPaper.page.marginsHint', { min: inCm(EXAM_PAPER_PAGE.marginMin, language), max: inCm(EXAM_PAPER_PAGE.marginMax, language) })}
      </p>
    </div>
  );
}

/** The lines that run on the pages: at the top after the first, which has the school's header, and at the foot. */
export function RunningLines({ header, onLayout }: Props) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div className="grid gap-2.5">
      {(['header', 'footer'] as const).map((line) => (
        <div key={line} className="grid gap-1">
          <label htmlFor={`${id}-${line}`} className={SMALL}>{t(`examPaper.page.${line}`)}</label>
          <TextField id={`${id}-${line}`} value={header.page?.[line] ?? ''} maxLength={EXAM_PAPER_PAGE.running} aria-describedby={`${id}-${line}-hint`}
            onChange={(event) => onLayout(pagePatch(header, { [line]: event.target.value }), `page-${line}`)} />
          <p id={`${id}-${line}-hint`} className="whitespace-normal text-xs text-muted-foreground">{t(`examPaper.page.${line}Hint`)}</p>
        </div>
      ))}
    </div>
  );
}

const NUMBER_SAMPLES: Partial<Record<PageSetup['numbers'], string>> = { total: '1 / 3', number: '1' };

export function PageNumberChoices({ header, onLayout }: Props) {
  const { t } = useTranslation();
  const { numbers } = pageSetup(header);
  return (
    <div role="radiogroup" aria-label={t('examPaper.page.numbers')} className="grid gap-0.5">
      {NUMBER_CHOICES.map((value) => (
        <Choice key={value} checked={numbers === value} hint={NUMBER_SAMPLES[value]}
          onClick={() => onLayout(pagePatch(header, { numbers: value === 'auto' ? undefined : value }))}>
          {t(`examPaper.page.numberChoices.${value}`)}
        </Choice>
      ))}
    </div>
  );
}

/** A frame on a small sheet, as it prints; none, the sheet's edge alone. */
export function FrameIcon({ frame, className }: { frame: PageFrame; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={cn('size-4', className)} aria-hidden>
      {frame === 'usual' && <><rect x="4" y="2" width="16" height="20" rx="1.5" strokeWidth="1.5" /><rect x="7.5" y="5.5" width="9" height="13" strokeWidth="1.5" /></>}
      {frame === 'thick' && <rect x="5" y="3" width="14" height="18" strokeWidth="4" />}
      {frame === 'none' && <rect x="4" y="2" width="16" height="20" rx="1" strokeWidth="1.5" strokeDasharray="2.5 3" />}
    </svg>
  );
}

/** The border around each page: the paper's usual double line, a thick one, or none. */
export function PageFrameChoices({ header, onLayout }: Props) {
  const { t } = useTranslation();
  const { frame } = pageSetup(header);
  return (
    <div role="radiogroup" aria-label={t('examPaper.page.frame')} className="grid gap-0.5">
      {FRAME_CHOICES.map((value) => (
        <Choice key={value} checked={frame === value} hint={<FrameIcon frame={value} className="size-5" />}
          onClick={() => onLayout(pagePatch(header, { frame: value === 'usual' ? undefined : value }))}>
          {t(`examPaper.page.frameChoices.${value}`)}
        </Choice>
      ))}
    </div>
  );
}

/** All of it one under the other: a phone's Format sheet. */
export function PageSetupChoices(props: Props) {
  const { t } = useTranslation();
  const block = (title: string, children: ReactNode) => <div className="grid gap-1.5"><p className={SMALL}>{title}</p>{children}</div>;
  return (
    <div className="grid gap-4">
      {block(t('examPaper.page.orientation'), <OrientationChoice {...props} />)}
      {block(t('examPaper.page.margins'), <MarginChoices {...props} />)}
      {block(t('examPaper.page.frame'), <PageFrameChoices {...props} />)}
      <RunningLines {...props} />
      {block(t('examPaper.page.numbers'), <PageNumberChoices {...props} />)}
    </div>
  );
}
