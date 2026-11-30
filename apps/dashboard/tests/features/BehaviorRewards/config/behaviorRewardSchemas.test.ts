import { describe, expect, it } from 'bun:test';
import { schoolI18n } from '@sms/contracts/locales';
import {
  BEHAVIOR_REWARD_CATEGORY_VALUES,
  BEHAVIOR_REWARD_CERTIFICATE_PLACE_VALUES,
  BEHAVIOR_REWARD_TYPE_VALUES,
  rewardTypePoints,
} from '@sms/contracts';

import { createBehaviorRewardSchema } from '@/features/BehaviorRewards/config/behaviorRewardSchemas';

// The English catalog, so a message a test reads proves its key exists.
const english = (key: string, params?: Record<string, unknown>) => schoolI18n.translate('en', key as never, params as never);
const behaviorRewardSchema = createBehaviorRewardSchema(english);

const reward = {
  studentId: 'st1',
  behaviorDate: '2026-02-01',
  behaviorTime: '09:30',
  category: 'leadership',
  description: 'Ran the reading corner all week.',
  rewardType: 'badge',
};

describe('behaviorRewardSchema', () => {
  it('accepts every category and reward type the API accepts', () => {
    for (const category of BEHAVIOR_REWARD_CATEGORY_VALUES) {
      expect(behaviorRewardSchema.safeParse({ ...reward, category }).success).toBe(true);
    }
    for (const rewardType of BEHAVIOR_REWARD_TYPE_VALUES) {
      expect(behaviorRewardSchema.safeParse({ ...reward, rewardType, certificatePlace: 'first' }).success).toBe(true);
    }
  });

  it('asks a certificate for its place, and no other reward type', () => {
    const missing = behaviorRewardSchema.safeParse({ ...reward, rewardType: 'certificate' });
    expect(missing.success).toBe(false);
    expect(missing.error?.issues[0]).toMatchObject({ path: ['certificatePlace'], message: "Choose the certificate's place" });
    for (const certificatePlace of BEHAVIOR_REWARD_CERTIFICATE_PLACE_VALUES) {
      expect(behaviorRewardSchema.safeParse({ ...reward, rewardType: 'certificate', certificatePlace }).success).toBe(true);
    }
    expect(behaviorRewardSchema.safeParse({ ...reward, certificatePlace: null }).success).toBe(true);
  });

  it('takes no points: the reward type decides them, here and on the server', () => {
    expect(behaviorRewardSchema.parse({ ...reward, points: 25 })).not.toHaveProperty('points');
    for (const rewardType of BEHAVIOR_REWARD_TYPE_VALUES) expect(rewardTypePoints(rewardType)).toBeGreaterThan(0);
    expect(rewardTypePoints('verbal_praise')).toBeLessThan(rewardTypePoints('certificate'));
  });

  it('records a reward without a description', () => {
    expect(behaviorRewardSchema.safeParse({ ...reward, description: '' }).success).toBe(true);
    expect(behaviorRewardSchema.safeParse({ ...reward, description: undefined }).success).toBe(true);
  });

  it('needs both halves of the timestamp the form joins', () => {
    expect(behaviorRewardSchema.safeParse({ ...reward, behaviorDate: '' }).success).toBe(false);
    expect(behaviorRewardSchema.safeParse({ ...reward, behaviorTime: '' }).success).toBe(false);
  });
});
