'use client';

import { useMemo } from 'react';
import { Sparkles } from 'lucide-react';
import { useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'najm-i18n/react';
import type { Language } from '@sms/contracts';
import { buildRewardPrizeIdeaGroups, prizeIdeaOf } from '../config/behaviorRewardOptions';
import { STARS_PER_PUPIL_MONTH, type ChartPeriod } from '../config/rewardChart';

const chip = (active: boolean) => `rounded-full border px-3 py-1.5 text-sm transition-colors ${active
  ? 'border-primary bg-primary/10 text-primary'
  : 'border-border bg-background text-foreground hover:bg-muted'}`;

/** The goal the class can reach in the period, one click to use it. */
export function GoalSuggestion({ suggested, pupils }: { suggested: number | null; pupils: number }) {
  const { t } = useTranslation();
  const { setValue } = useFormContext();
  const goal = useWatch({ name: 'goal' }) as number | string | undefined;
  if (!suggested) return null;
  const chosen = Number(goal) === suggested;
  return (
    <button type="button" aria-pressed={chosen}
      onClick={() => setValue('goal', suggested, { shouldDirty: true, shouldValidate: true })}
      className={`flex w-full items-center gap-2 rounded-md border px-3 py-2 text-start text-sm font-medium transition-colors ${chosen
        ? 'border-primary bg-primary/10 text-primary'
        : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'}`}>
      <Sparkles aria-hidden className="size-4 shrink-0" />
      <span>{t('behaviorRewards.chart.goalSuggestion', { goal: suggested, pupils, stars: STARS_PER_PUPIL_MONTH })}</span>
    </button>
  );
}

/**
 * Prizes to pick instead of typing one, those that suit the period. A picked
 * idea is saved by name, so each sheet prints it in its own language.
 */
export function PrizeIdeas({ language, kind }: { language: Language; kind: ChartPeriod['kind'] | null }) {
  const { t } = useTranslation();
  const { setValue } = useFormContext();
  const prize = (useWatch({ name: 'prize' }) as string | undefined) ?? '';
  const groups = useMemo(() => buildRewardPrizeIdeaGroups(language, t, kind), [language, t, kind]);
  const picked = prizeIdeaOf(prize);

  return (
    <div className="space-y-3 rounded-md border border-dashed p-3">
      {groups.map(({ group, label, ideas }) => (
        <div key={group} className="space-y-1.5">
          <p className="text-sm font-semibold text-muted-foreground">{label}</p>
          <div className="flex flex-wrap gap-2">
            {ideas.map((idea) => (
              <button key={idea.value} type="button" aria-pressed={idea.value === picked} className={chip(idea.value === picked)}
                onClick={() => setValue('prize', idea.label, { shouldDirty: true, shouldValidate: true })}>
                {idea.label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
