'use client';

import { useMemo } from 'react';
import { CalendarDays, FileText, Languages } from 'lucide-react';
import { useWatch } from 'react-hook-form';
import { FormInput, NForm } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { useDialog } from '@/shared/useDialog';
import { createRewardPrintSchema, type RewardPrintValues } from '../config/behaviorRewardSchemas';
import {
  buildChartPeriodOptions, buildPrintLanguageOptions, buildRewardPrintSheetOptions, buildStarWeekOptions,
} from '../config/behaviorRewardOptions';
import type { ChartColumn, ChartPeriod } from '../config/rewardChart';

export const REWARD_PRINT_FORM_ID = 'reward-print-form';

type Props = {
  periods: readonly ChartPeriod[];
  weeks: readonly ChartColumn[];
  /** Rewards checked in the table, whose certificates the dialog prints. */
  selected: number;
  defaults: Pick<RewardPrintValues, 'sheet' | 'period' | 'week' | 'language'>;
};

const help = (text: string) => <p className="text-sm text-muted-foreground">{text}</p>;

/** The fields of the sheet being printed: its language, and the chart's period or the star's week. */
function SheetFields({ periods, weeks, selected }: Pick<Props, 'periods' | 'weeks' | 'selected'>) {
  const { t } = useTranslation();
  const sheet = useWatch({ name: 'sheet' });
  const periodItems = useMemo(() => buildChartPeriodOptions(periods, t), [periods, t]);
  const weekItems = useMemo(() => buildStarWeekOptions(weeks, t), [weeks, t]);
  const languageItems = useMemo(() => buildPrintLanguageOptions(), []);

  const language = <FormInput name="language" type="select" icon={Languages} formLabel={t('behaviorRewards.chart.language')} items={languageItems} required />;
  if (sheet === 'certificates') {
    return <>{language}{help(selected
      ? t('behaviorRewards.chart.certificatesHelp', { count: selected })
      : t('behaviorRewards.certificates.selectToPrint'))}</>;
  }
  if (sheet === 'guide') return <>{language}{help(t('behaviorRewards.chart.guideHelp'))}</>;
  if (sheet === 'star') {
    return (
      <>
        {language}
        <div className="md:col-span-2"><FormInput name="week" type="select" icon={CalendarDays} formLabel={t('behaviorRewards.star.weekField')} items={weekItems} required /></div>
        {help(t('behaviorRewards.chart.starHelp'))}
      </>
    );
  }
  return (
    <>
      {language}
      <div className="md:col-span-2"><FormInput name="period" type="select" icon={CalendarDays} formLabel={t('behaviorRewards.chart.periodField')} items={periodItems} required /></div>
      {help(t('behaviorRewards.chart.chartHelp'))}
    </>
  );
}

/** The page's one print dialog: which sheet, then what that sheet needs. Submitting hands the values to the dialog. */
export default function RewardPrintForm({ periods, weeks, selected, defaults }: Props) {
  const { t } = useTranslation();
  const { pop } = useDialog();
  const schema = useMemo(() => createRewardPrintSchema(), []);
  const sheetItems = useMemo(() => buildRewardPrintSheetOptions(t), [t]);

  return (
    <NForm
      id={REWARD_PRINT_FORM_ID}
      schema={schema}
      defaultValues={defaults}
      onSubmit={(values: RewardPrintValues) => { pop(values); }}
    >
      <div className="grid gap-4 md:grid-cols-2 [&>*]:min-w-0 [&>p]:md:col-span-2">
        <FormInput name="sheet" type="select" icon={FileText} formLabel={t('behaviorRewards.chart.sheet')} items={sheetItems} required />
        <SheetFields periods={periods} weeks={weeks} selected={selected} />
      </div>
    </NForm>
  );
}
