'use client';

import { useMemo } from 'react';
import { z } from 'zod';
import { CalendarDays, Pencil, Target, Trash2 } from 'lucide-react';
import { useWatch } from 'react-hook-form';
import { FormInput, NButton, NForm } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { Language } from '@sms/contracts';
import { useDialog } from '@/shared/useDialog';
import { buildChartPeriodOptions } from '../config/behaviorRewardOptions';
import type { ClassGoalValues } from '../config/behaviorRewardSchemas';
import { defaultPrizeText, goalFor, goalPeriods, goalPrizeOrDefault, prizeToSave, type GoalSection } from '../config/classGoals';
import { parsePeriodKey, periodKey, suggestedGoal, type ChartPeriod } from '../config/rewardChart';
import { useClassGoals } from '../hooks/useClassGoals';
import ClassGoalForm, { CLASS_GOAL_FORM_ID } from './ClassGoalForm';

type Props = {
  sections: readonly GoalSection[];
  yearMonths: readonly string[];
  initialPeriod: ChartPeriod;
  language: Language;
};

const periodSchema = z.object({ period: z.string() });

/** The sections' goals for the chosen period: set, change or remove each one. */
function GoalRows({ sections, yearMonths, language }: Omit<Props, 'initialPeriod'>) {
  const { t } = useTranslation();
  const { push } = useDialog();
  const key = (useWatch({ name: 'period' }) as string | undefined) ?? '';
  const period = parsePeriodKey(key);
  const { classGoals, isClassGoalsLoading, setClassGoal, deleteClassGoal, isDeleting } = useClassGoals();

  if (!period) return null;
  if (!sections.length) return <p className="text-sm text-muted-foreground">{t('behaviorRewards.goals.empty')}</p>;

  const edit = (section: GoalSection) => {
    const current = goalFor(classGoals, section.id, key);
    const suggested = suggestedGoal(section.pupils, period, yearMonths);
    const label = [section.className, section.sectionName].filter(Boolean).join(' - ');
    void push({
      title: t('behaviorRewards.goals.formTitle', { section: label }),
      children: (
        <ClassGoalForm language={language} period={period} pupils={section.pupils} suggested={suggested}
          defaults={{ goal: current?.goal ?? suggested, prize: goalPrizeOrDefault(current, language) }} />
      ),
      primaryButton: {
        form: CLASS_GOAL_FORM_ID,
        text: t('behaviorRewards.goals.save'),
        onClick: async (values: ClassGoalValues) => {
          await setClassGoal({ sectionId: section.id, period: key, goal: values.goal, ...prizeToSave(values.prize) });
        },
      },
    });
  };

  return (
    <ul className="divide-y rounded-md border">
      {sections.map((section) => {
        const current = goalFor(classGoals, section.id, key);
        const prize = goalPrizeOrDefault(current, language);
        return (
          <li key={section.id} className="flex flex-wrap items-center gap-3 p-3">
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-sm font-semibold">
                <bdi>{[section.className, section.sectionName].filter(Boolean).join(' - ')}</bdi>
                <span className="ms-2 text-xs font-normal text-muted-foreground">{t('behaviorRewards.goals.pupils', { count: section.pupils })}</span>
              </p>
              {current ? (
                <>
                  <p className="text-sm"><Target aria-hidden className="me-1 inline size-3.5 text-primary" />
                    <b>{current.goal} ★</b> → <bdi>{prize}</bdi></p>
                  {current.setByUser?.name && <p className="text-xs text-muted-foreground">{t('behaviorRewards.goals.setBy', { name: current.setByUser.name })}</p>}
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {isClassGoalsLoading ? '…' : t('behaviorRewards.goals.byDefault', { goal: suggestedGoal(section.pupils, period, yearMonths), prize: defaultPrizeText(language) })}
                </p>
              )}
            </div>
            <div className="flex gap-2">
              <NButton type="button" size="sm" variant={current ? 'outline' : 'default'} leftIcon={current ? <Pencil className="size-3.5" /> : <Target className="size-3.5" />}
                onClick={() => edit(section)} disabled={isClassGoalsLoading}>
                {current ? t('behaviorRewards.goals.edit') : t('behaviorRewards.goals.set')}
              </NButton>
              {current && (
                <NButton type="button" size="sm" variant="ghost" aria-label={t('behaviorRewards.goals.remove')} title={t('behaviorRewards.goals.remove')}
                  disabled={isDeleting} leftIcon={<Trash2 className="size-3.5" />} onClick={() => { void deleteClassGoal(current.id); }} />
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Where a teacher sets their classes' goals, once, ahead of printing: the
 * star chart then prints each section's goal and prize whoever prints it.
 */
export default function ClassGoalsPanel({ sections, yearMonths, initialPeriod, language }: Props) {
  const { t } = useTranslation();
  const periodItems = useMemo(() => buildChartPeriodOptions(goalPeriods(yearMonths), t), [yearMonths, t]);
  return (
    <NForm schema={periodSchema} defaultValues={{ period: periodKey(initialPeriod) }} onSubmit={() => undefined}>
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">{t('behaviorRewards.goals.help')}</p>
        <FormInput name="period" type="select" icon={CalendarDays} formLabel={t('behaviorRewards.chart.periodField')} items={periodItems} />
        <GoalRows sections={sections} yearMonths={yearMonths} language={language} />
      </div>
    </NForm>
  );
}
