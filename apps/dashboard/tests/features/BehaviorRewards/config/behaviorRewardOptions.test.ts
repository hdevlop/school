import { describe, expect, it } from 'bun:test';
import {
  BEHAVIOR_REWARD_CATEGORY_VALUES,
  BEHAVIOR_REWARD_TYPE_VALUES,
} from '@sms/contracts';

import {
  buildBehaviorRewardCategoryOptions,
  buildBehaviorRewardTypeOptions,
  buildRewardAwarderFilterOptions,
  buildRewardMonthFilterOptions,
  buildRewardSubjectOptions,
  NO_REWARD_SUBJECT,
  rewardMonth,
} from '@/features/BehaviorRewards/config/behaviorRewardOptions';

const echo = (key: string) => key;

describe('behaviour reward option builders', () => {
  it('offers exactly what the API accepts, in contract order', () => {
    expect(buildBehaviorRewardCategoryOptions(echo).map((o) => o.value)).toEqual([
      ...BEHAVIOR_REWARD_CATEGORY_VALUES,
    ]);
    expect(buildBehaviorRewardTypeOptions(echo).map((o) => o.value)).toEqual([
      ...BEHAVIOR_REWARD_TYPE_VALUES,
    ]);
  });

  it('uses the same translation keys the cards and tables already render', () => {
    expect(buildBehaviorRewardCategoryOptions(echo)[0]).toEqual({
      value: 'academic_effort',
      label: 'behaviorRewards.categories.academic_effort',
    });
    expect(buildBehaviorRewardTypeOptions(echo)[0]).toEqual({
      value: 'verbal_praise',
      label: 'behaviorRewards.rewardTypes.verbal_praise',
    });
  });
});

describe('the reward subject', () => {
  const subjects = [
    { id: 'fr', name: 'Français' },
    { id: 'maths', name: 'Mathématiques', code: 'MATH' },
    { id: 'ar', name: 'Arabe' },
  ];

  it("offers a teacher only their own subjects, every subject to the other roles", () => {
    expect(buildRewardSubjectOptions(subjects, new Set(['maths', 'ar']), echo).map((o) => o.value))
      .toEqual([NO_REWARD_SUBJECT, 'maths', 'ar']);
    // An edited reward keeps the subject it names, even one the teacher no longer teaches.
    expect(buildRewardSubjectOptions(subjects, new Set(['maths']), echo, 'fr').map((o) => o.value))
      .toEqual([NO_REWARD_SUBJECT, 'fr', 'maths']);
    expect(buildRewardSubjectOptions(subjects, null, echo).map((o) => o.value))
      .toEqual([NO_REWARD_SUBJECT, 'fr', 'maths', 'ar']);
    expect(buildRewardSubjectOptions(subjects, null, echo)[2].label).toBe('Mathématiques (MATH)');
  });

});

describe('the reward list filters', () => {
  it('filters by the months the rewards were given in, the latest first, in the school time zone', () => {
    const rewards = [
      { behaviorAt: '2026-11-10T09:00:00.000Z' },
      // Already December in Casablanca (UTC+1).
      { behaviorAt: '2026-11-30T23:30:00.000Z' },
      { behaviorAt: '2026-11-12T09:00:00.000Z' },
      { behaviorAt: '2027-01-05T09:00:00.000Z' },
      { behaviorAt: null },
    ];
    expect(buildRewardMonthFilterOptions(rewards, 'Africa/Casablanca', echo)).toEqual([
      { value: '2027-01', label: 'common.monthsLong.january 2027' },
      { value: '2026-12', label: 'common.monthsLong.december 2026' },
      { value: '2026-11', label: 'common.monthsLong.november 2026' },
    ]);
    expect(rewardMonth('not a date', 'Africa/Casablanca')).toBe('');
  });

  it('filters by who gave the rewards, each teacher once, by name', () => {
    const rewards = [
      { awardedByUser: { id: 'u2', name: 'Mme Zahra' } },
      { awardedByUser: { id: 'u1', name: 'M. Amine' } },
      { awardedByUser: { id: 'u2', name: 'Mme Zahra' } },
      { awardedByUser: null },
    ];
    expect(buildRewardAwarderFilterOptions(rewards, 'fr')).toEqual([
      { value: 'u1', label: 'M. Amine' },
      { value: 'u2', label: 'Mme Zahra' },
    ]);
    expect(buildRewardAwarderFilterOptions([])).toEqual([]);
  });
});
