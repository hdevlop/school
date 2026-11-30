'use client';

import { useMemo } from 'react';
import { Gift, Target } from 'lucide-react';
import { FormInput, NForm } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { Language } from '@sms/contracts';
import { useDialog } from '@/shared/useDialog';
import { createClassGoalSchema, type ClassGoalValues } from '../config/behaviorRewardSchemas';
import type { ChartPeriod } from '../config/rewardChart';
import { GoalSuggestion, PrizeIdeas } from './ClassGoalFields';

export const CLASS_GOAL_FORM_ID = 'class-goal-form';

type Props = {
  language: Language;
  period: ChartPeriod;
  pupils: number;
  suggested: number | null;
  defaults: { goal?: number; prize?: string };
};

/** One section's goal for one period: the stars, the prize, the suggestion and the ideas. Submitting hands the values to the dialog. */
export default function ClassGoalForm({ language, period, pupils, suggested, defaults }: Props) {
  const { t } = useTranslation();
  const { pop } = useDialog();
  const schema = useMemo(() => createClassGoalSchema(t), [t]);

  return (
    <NForm id={CLASS_GOAL_FORM_ID} schema={schema} defaultValues={{ goal: defaults.goal, prize: defaults.prize ?? '' }}
      onSubmit={(values: ClassGoalValues) => { pop(values); }}>
      <div className="space-y-4">
        <div className="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] [&>*]:min-w-0">
          <FormInput name="goal" type="number" icon={Target} formLabel={t('behaviorRewards.chart.goal')}
            placeholder={suggested ? String(suggested) : ''} min={1} required />
          <FormInput name="prize" type="text" icon={Gift} formLabel={t('behaviorRewards.chart.prize')} placeholder={t('behaviorRewards.chart.prizePlaceholder')} />
        </div>
        <GoalSuggestion suggested={suggested} pupils={pupils} />
        <PrizeIdeas language={language} kind={period.kind} />
      </div>
    </NForm>
  );
}
