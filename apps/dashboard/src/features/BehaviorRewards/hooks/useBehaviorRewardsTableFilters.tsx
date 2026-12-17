import { useMemo } from 'react';
import { useTranslation } from 'najm-i18n/react';
import {
  buildBehaviorRewardCategoryOptions,
  buildBehaviorRewardTypeOptions,
  buildRewardAwarderFilterOptions,
  buildRewardSubjectFilterOptions,
  type RewardWithAwarder,
  type RewardWithSubject,
} from '../config/behaviorRewardOptions';

/** `rewards` lists what the subject and "awarded by" filters offer: the subjects the rewards name, and who gave them. */
export const useBehaviorRewardsTableFilters = (rewards: readonly (RewardWithSubject & RewardWithAwarder)[] = []) => {
  const { t, language } = useTranslation();
  const subjectOptions = useMemo(() => buildRewardSubjectFilterOptions(rewards, t, language), [rewards, t, language]);
  const awarderOptions = useMemo(() => buildRewardAwarderFilterOptions(rewards, language), [rewards, language]);

  return useMemo(() => [
    {
      name: 'behaviorRewardSearch',
      placeholder: t('behaviorRewards.filters.search'),
      type: 'search',
      className: 'w-full lg:w-72',
    },
    {
      name: 'category',
      placeholder: t('behaviorRewards.filters.category'),
      type: 'select',
      showIcon: false,
      options: buildBehaviorRewardCategoryOptions(t),
    },
    {
      name: 'rewardType',
      placeholder: t('behaviorRewards.filters.rewardType'),
      type: 'select',
      showIcon: false,
      options: buildBehaviorRewardTypeOptions(t),
    },
    {
      name: 'subject',
      placeholder: t('behaviorRewards.filters.subject'),
      type: 'select',
      showIcon: false,
      options: subjectOptions,
    },
    {
      // The teacher (or staff member) who gave the reward.
      name: 'awardedByUser',
      placeholder: t('behaviorRewards.table.awardedBy'),
      type: 'select',
      showIcon: false,
      options: awarderOptions,
    },
  ], [t, subjectOptions, awarderOptions]);
};
