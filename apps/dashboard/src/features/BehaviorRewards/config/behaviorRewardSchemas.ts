import { z } from 'zod';
import {
  BEHAVIOR_REWARD_CATEGORY_VALUES,
  BEHAVIOR_REWARD_CERTIFICATE_PLACE_VALUES,
  BEHAVIOR_REWARD_TYPE_VALUES,
  CLASS_GOAL_MAX,
  CLASS_GOAL_PRIZE_MAX,
  LANGUAGE_VALUES,
} from '@sms/contracts';

type T = (key: string) => string;

/**
 * Recording a reward. It takes `t` so a refused field reads in the page's
 * language.
 *
 * The enums used to be spelled out twice — once inline in the global
 * validation module and once in this feature's constants file — and neither
 * copy was checked against the API. They now come from `@sms/contracts`, the
 * same tuples the DTO and the `pgEnum` column are built from.
 *
 * `behaviorDate` and `behaviorTime` are two inputs the form joins into one
 * `behaviorAt` timestamp before submitting, so they are validated as present
 * rather than as a shape: the form owns the format, the component owns the
 * join.
 */
export const createBehaviorRewardSchema = (t: T) => z.object({
  studentId: z.string().min(1, t('validationMessages.studentIsRequired')),
  behaviorDate: z.string().min(1, t('validationMessages.behaviorDateIsRequired')),
  behaviorTime: z.string().min(1, t('validationMessages.behaviorTimeIsRequired')),
  category: z.enum(BEHAVIOR_REWARD_CATEGORY_VALUES),
  description: z.string().trim().max(2000, t('validationMessages.descriptionIsTooLong')).optional(),
  // No points field: the reward type decides them (BEHAVIOR_REWARD_TYPE_POINTS).
  rewardType: z.enum(BEHAVIOR_REWARD_TYPE_VALUES),
  rewardNote: z.string().trim().max(1000, t('validationMessages.rewardNoteIsTooLong')).optional().nullable(),
  // Asked only for a certificate: the place its printed certificate names.
  certificatePlace: z.enum(BEHAVIOR_REWARD_CERTIFICATE_PLACE_VALUES).optional().nullable(),
  // A subject id, or NO_REWARD_SUBJECT for a behavior outside a lesson; the form sends null for it.
  subjectId: z.string().optional().nullable(),
}).superRefine((data, ctx) => {
  if (data.rewardType === 'certificate' && !data.certificatePlace) {
    ctx.addIssue({ code: 'custom', path: ['certificatePlace'], message: t('behaviorRewards.form.certificatePlaceRequired') });
  }
});

export type BehaviorRewardFormValues = z.input<ReturnType<typeof createBehaviorRewardSchema>>;

/** What the page's print dialog prints: the star chart, the star of the week, the checked rewards' certificates, the teacher's guide. */
export const REWARD_PRINT_SHEETS = ['chart', 'star', 'certificates', 'guide'] as const;
export type RewardPrintSheet = (typeof REWARD_PRINT_SHEETS)[number];

/**
 * The classroom print dialog. `period` is a chart period key (`month:2026-11`,
 * `semester:1`, `year`) and `week` a Monday (`2026-11-23`); each is asked only
 * for its own sheet. `language` is the sheet's, whatever the interface's is.
 * The class goals are not asked: each section's teacher sets them beforehand.
 */
export const createRewardPrintSchema = () => z.object({
  sheet: z.enum(REWARD_PRINT_SHEETS),
  language: z.enum(LANGUAGE_VALUES),
  period: z.string(),
  week: z.string(),
});

/**
 * A section's class goal for one period: the stars it aims for (required) and
 * its prize, typed or picked from the ideas. The server checks it again.
 */
export const createClassGoalSchema = (t: T) => z.object({
  goal: z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? undefined : Number(value)),
    z.number(t('behaviorRewards.chart.goalInvalid')).int(t('behaviorRewards.chart.goalInvalid'))
      .min(1, t('behaviorRewards.chart.goalInvalid')).max(CLASS_GOAL_MAX, t('behaviorRewards.chart.goalInvalid')),
  ),
  prize: z.string().trim().max(CLASS_GOAL_PRIZE_MAX, t('classGoals.errors.prizeTooLong')).optional(),
});

export type ClassGoalValues = z.output<ReturnType<typeof createClassGoalSchema>>;
export type RewardPrintValues = z.output<ReturnType<typeof createRewardPrintSchema>>;
