import { z } from 'zod';
import { CLASS_GOAL_MAX, CLASS_GOAL_PERIOD_PATTERN, CLASS_GOAL_PRIZE_MAX } from '@sms/contracts';
import { classGoalPrizeIdeaEnum } from '../../shared/enums';

/**
 * A goal is set (created or replaced) by its section and period. The prize is
 * an idea or typed words; an idea wins when both are sent.
 */
export const setClassGoalDto = z.object({
  sectionId: z.string().trim().min(1, 'validationMessages.sectionIsRequired'),
  period: z.string().regex(CLASS_GOAL_PERIOD_PATTERN, 'classGoals.errors.invalidPeriod'),
  goal: z.number().int('classGoals.errors.invalidGoal')
    .min(1, 'classGoals.errors.invalidGoal').max(CLASS_GOAL_MAX, 'classGoals.errors.invalidGoal'),
  prize: z.string().trim().max(CLASS_GOAL_PRIZE_MAX, 'classGoals.errors.prizeTooLong').nullable().optional(),
  prizeIdea: classGoalPrizeIdeaEnum.nullable().optional(),
});
export const classGoalIdParam = z.object({ id: z.string().min(1) });

export type SetClassGoalDto = z.infer<typeof setClassGoalDto>;
