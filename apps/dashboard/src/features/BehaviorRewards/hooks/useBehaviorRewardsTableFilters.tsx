import { useMemo } from 'react';
import { useTranslation } from 'najm-i18n/react';
import { useNajmFormat } from 'najm-kit';
import {
  buildBehaviorRewardTypeOptions,
  buildRewardAwarderFilterOptions,
  buildRewardMonthFilterOptions,
  type RewardWithAwarder,
} from '../config/behaviorRewardOptions';

/** `rewards` lists what the month and "awarded by" filters offer: the months they were given in, and who gave them. */
export const useBehaviorRewardsTableFilters = (rewards: readonly (RewardWithAwarder & { behaviorAt?: string | null })[] = []) => {
  const { t, language } = useTranslation();
  const { timeZone } = useNajmFormat();
  const monthOptions = useMemo(() => buildRewardMonthFilterOptions(rewards, timeZone, t), [rewards, timeZone, t]);
  const awarderOptions = useMemo(() => buildRewardAwarderFilterOptions(rewards, language), [rewards, language]);

  return useMemo(() => [
    {
      name: 'behaviorRewardSearch',
      placeholder: t('behaviorRewards.filters.search'),
      type: 'search',
      // Najm lets a search box grow to 24rem; a pupil's name needs half of it.
      className: 'w-48 flex-none',
    },
    {
      name: 'rewardType',
      placeholder: t('behaviorRewards.filters.rewardType'),
      type: 'select',
      showIcon: false,
      options: buildBehaviorRewardTypeOptions(t),
    },
    {
      // The month the behavior happened in.
      name: 'behaviorAt',
      placeholder: t('behaviorRewards.filters.month'),
      type: 'select',
      showIcon: false,
      options: monthOptions,
    },
    {
      // The teacher (or staff member) who gave the reward.
      name: 'awardedByUser',
      placeholder: t('behaviorRewards.table.awardedBy'),
      type: 'select',
      showIcon: false,
      options: awarderOptions,
    },
  ], [t, monthOptions, awarderOptions]);
};
