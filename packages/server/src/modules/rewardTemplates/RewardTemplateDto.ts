import { z } from 'zod';
import { behaviorRewardCategoryEnum, behaviorRewardTypeEnum } from '../../shared/enums';

// The same fields as a recorded reward (BehaviorRewardDto), so a template
// always fills the reward form with values the reward route accepts. Like a
// reward it takes no points: its reward type decides them.
const rewardTemplateInput = z.object({
  title: z.string().trim().min(1, 'validationMessages.rewardTemplateTitleRequired')
    .max(120, 'validationMessages.rewardTemplateTitleTooLong'),
  category: behaviorRewardCategoryEnum,
  rewardType: behaviorRewardTypeEnum,
  description: z.string().trim().max(2000, 'Description is too long').optional(),
  active: z.boolean().optional(),
});

export const createRewardTemplateDto = rewardTemplateInput;
export const updateRewardTemplateDto = rewardTemplateInput.partial();
export const rewardTemplateIdParam = z.object({ id: z.string().min(1) });

export type CreateRewardTemplateDto = z.infer<typeof createRewardTemplateDto>;
export type UpdateRewardTemplateDto = z.infer<typeof updateRewardTemplateDto>;
