import { z } from 'zod';
import {
  MAX_DUTY_GROUP_LABEL_LENGTH,
  MAX_DUTY_ROSTER_GROUPS,
  MAX_DUTY_ROSTER_NAME_LENGTH,
  MAX_DUTY_TURN_STAFF,
  ROUTINE_DAYS,
} from '@sms/contracts/routines';

const id = z.string().min(1).max(64);
const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/u, 'dutyRosters.errors.invalidTime');
const isoDate = z.iso.date('validationMessages.dateMustBeAValidYyyyMmDdDate');
// The dashboard names a new column; the id only has to stay put when it is renamed.
const groupId = z.string().regex(/^[A-Za-z0-9_-]{1,24}$/u, 'dutyRosters.errors.unknownGroup');

export const dutyRosterIdParam = z.object({ id });

export const dutyRosterDayDto = z.object({
  dayOfWeek: z.enum(ROUTINE_DAYS),
  entryStart: clockTime.nullable(),
  entryEnd: clockTime.nullable(),
  exitStart: clockTime.nullable(),
  exitEnd: clockTime.nullable(),
  // Each cell's staff in turn order: the first holds the starting week.
  turns: z.array(z.object({
    groupId,
    staffIds: z.array(id).max(MAX_DUTY_TURN_STAFF, 'dutyRosters.errors.tooManyStaff'),
  }).strict()).max(MAX_DUTY_ROSTER_GROUPS),
}).strict();

/** A whole roster: a save replaces its days and turns, so an edit is one write. */
export const saveDutyRosterDto = z.object({
  name: z.string().trim().min(1, 'dutyRosters.errors.nameRequired').max(MAX_DUTY_ROSTER_NAME_LENGTH, 'dutyRosters.errors.nameTooLong'),
  groups: z.array(z.object({
    id: groupId,
    label: z.string().trim().min(1, 'dutyRosters.errors.groupLabelRequired').max(MAX_DUTY_GROUP_LABEL_LENGTH, 'dutyRosters.errors.groupLabelTooLong'),
  }).strict()).min(1, 'dutyRosters.errors.groupRequired').max(MAX_DUTY_ROSTER_GROUPS, 'dutyRosters.errors.tooManyGroups'),
  rotationStartsOn: isoDate.nullable().optional(),
  sortOrder: z.number().int().min(0).max(1000).optional(),
  days: z.array(dutyRosterDayDto).max(ROUTINE_DAYS.length),
}).strict();

export type SaveDutyRosterDto = z.infer<typeof saveDutyRosterDto>;
export type DutyRosterDayDto = z.infer<typeof dutyRosterDayDto>;
