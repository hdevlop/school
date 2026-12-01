import { z } from 'zod';
import {
  MAX_DUTY_GROUP_LABEL_LENGTH,
  MAX_DUTY_ROSTER_GROUPS,
  MAX_DUTY_ROSTER_NAME_LENGTH,
  MAX_DUTY_TURN_STAFF,
  ROUTINE_DAYS,
} from '@sms/contracts/routines';

type Translate = (key: string, params?: Record<string, unknown> | null) => string;

/** A select item cannot carry an empty value, so an empty week has its own. */
export const NO_STAFF = 'none';

/** Name, columns, start week and days of a roster. */
export const dutyRosterSettingsSchema = (t: Translate) => z.object({
  name: z.string().trim()
    .min(1, t('dutyRosters.ui.validation.nameRequired'))
    .max(MAX_DUTY_ROSTER_NAME_LENGTH, t('dutyRosters.ui.validation.nameMax')),
  rotationStartsOn: z.string(),
  days: z.array(z.enum(ROUTINE_DAYS)).min(1, t('dutyRosters.ui.validation.dayRequired')),
  groups: z.array(z.object({
    id: z.string(),
    label: z.string().trim()
      .min(1, t('dutyRosters.ui.validation.groupLabelRequired'))
      .max(MAX_DUTY_GROUP_LABEL_LENGTH, t('dutyRosters.ui.validation.groupLabelMax')),
  }))
    .min(1, t('dutyRosters.ui.validation.groupRequired'))
    .max(MAX_DUTY_ROSTER_GROUPS, t('dutyRosters.ui.validation.groupMax'))
    .refine((groups) => new Set(groups.map((group) => group.label.trim().toLocaleLowerCase())).size === groups.length,
      t('dutyRosters.ui.validation.groupLabelsDiffer')),
});

const minutes = (value: string) => {
  const [hours, mins] = value.split(':').map(Number);
  return hours * 60 + mins;
};

/** One day's arrival and departure watch: a start and a later end, or neither. */
export const dutyRosterHoursSchema = (t: Translate) => z.object({
  entryStart: z.string(),
  entryEnd: z.string(),
  exitStart: z.string(),
  exitEnd: z.string(),
  everyDay: z.boolean(),
}).superRefine((value, ctx) => {
  for (const [start, end] of [['entryStart', 'entryEnd'], ['exitStart', 'exitEnd']] as const) {
    if (!value[start] && !value[end]) continue;
    if (!value[start] || !value[end] || minutes(value[end]) <= minutes(value[start])) {
      ctx.addIssue({ code: 'custom', path: [end], message: t('dutyRosters.ui.validation.endAfterStart') });
    }
  }
});

/** A cell's staff for each week of the rotation; the same person twice would hold two weeks. */
export const dutyRosterCellSchema = (t: Translate) => z.object({
  turns: z.array(z.string()).max(MAX_DUTY_TURN_STAFF)
    .refine((turns) => {
      const chosen = turns.filter((id) => id && id !== NO_STAFF);
      return new Set(chosen).size === chosen.length;
    }, t('dutyRosters.ui.validation.staffDiffer')),
});

export type DutyRosterSettingsValues = z.infer<ReturnType<typeof dutyRosterSettingsSchema>>;
export type DutyRosterHoursValues = z.infer<ReturnType<typeof dutyRosterHoursSchema>>;
export type DutyRosterCellValues = z.infer<ReturnType<typeof dutyRosterCellSchema>>;
