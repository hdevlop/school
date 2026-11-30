import { z } from 'zod';
import {
  behaviorRewardCategoryEnum,
  behaviorRewardCertificatePlaceEnum,
  behaviorRewardTypeEnum,
} from '../../shared/enums';

const behaviorRewardInput = z.object({
  studentId: z.string().min(1, 'Student is required'),
  behaviorAt: z.string().datetime({ offset: true, message: 'Behavior date must be a valid ISO timestamp' }),
  category: behaviorRewardCategoryEnum,
  // Optional: the category and reward already say what happened; a note only adds detail.
  description: z.string().trim().max(2000, 'Description is too long').optional(),
  // No points: the reward type decides them (BEHAVIOR_REWARD_TYPE_POINTS), and
  // points sent by an older client are dropped with the other unknown keys.
  rewardType: behaviorRewardTypeEnum,
  rewardNote: z.string().trim().max(1000, 'Reward note is too long').nullable().optional(),
  // Required with a `certificate` reward and dropped with any other; the service decides.
  certificatePlace: behaviorRewardCertificatePlaceEnum.nullable().optional(),
  // Optional: the subject the behavior was in; none for one outside a lesson.
  subjectId: z.string().trim().nullable().optional(),
});

export const createBehaviorRewardDto = behaviorRewardInput;
export const updateBehaviorRewardDto = behaviorRewardInput.partial();
export const behaviorRewardIdParam = z.object({ id: z.string().min(1) });

export type CreateBehaviorRewardDto = z.infer<typeof createBehaviorRewardDto>;
export type UpdateBehaviorRewardDto = z.infer<typeof updateBehaviorRewardDto>;
