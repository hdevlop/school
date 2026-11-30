'use client';

import { Award } from 'lucide-react';
import { useWatch } from 'react-hook-form';
import { useTranslation } from 'najm-i18n/react';
import { rewardTypePoints, type BehaviorRewardType } from '@sms/contracts';
import { PointsMark } from './BehaviorRewardTags';

type Props = {
  /** An edited reward: it keeps the points it was given until its type changes. */
  stored?: { rewardType: BehaviorRewardType; points?: number | null } | null;
};

/**
 * The points the chosen reward type gives, shown instead of typed: every
 * teacher's verbal praise is worth the same, so points compare between
 * classes. The server sets them the same way (BEHAVIOR_REWARD_TYPE_POINTS).
 */
export function RewardTypePointsField({ stored = null }: Props) {
  const { t } = useTranslation();
  const rewardType = useWatch({ name: 'rewardType' }) as BehaviorRewardType | undefined;
  const points = stored && stored.rewardType === rewardType
    ? Number(stored.points ?? 0)
    : rewardType ? rewardTypePoints(rewardType) : 0;

  return (
    <div className="space-y-2">
      <p className="flex items-center gap-2 text-sm font-medium">
        <Award aria-hidden className="size-4 text-muted-foreground" />
        {t('behaviorRewards.form.points')}
      </p>
      <div className="flex h-10 items-center justify-between gap-2 rounded-md border bg-muted/40 px-3" aria-live="polite">
        <PointsMark points={points} />
        <span className="truncate text-xs text-muted-foreground">{t('behaviorRewards.form.pointsByType')}</span>
      </div>
    </div>
  );
}
