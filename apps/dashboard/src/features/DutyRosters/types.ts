import type { RoutineDay } from '@sms/contracts/routines';

export type DutyRosterGroup = { id: string; label: string };
export type DutyRosterStaff = { id: string; name: string };

export interface DutyRosterCell {
  groupId: string;
  /** Everyone on duty in the cell, together, in the order they were listed. */
  staff: DutyRosterStaff[];
}

export interface DutyRosterHours {
  entryStart: string | null;
  entryEnd: string | null;
  exitStart: string | null;
  exitEnd: string | null;
}

export interface DutyRosterDay extends DutyRosterHours {
  dayOfWeek: RoutineDay;
  turns: DutyRosterCell[];
}

export interface DutyRoster {
  id: string;
  name: string;
  sortOrder: number;
  groups: DutyRosterGroup[];
  days: DutyRosterDay[];
}

/** What a save sends: the whole roster, each cell as the staff ids on duty there. */
export interface DutyRosterDraft {
  name: string;
  groups: DutyRosterGroup[];
  days: (DutyRosterHours & { dayOfWeek: RoutineDay; turns: { groupId: string; staffIds: string[] }[] })[];
}

export interface DutyRosterSettings {
  name: string;
  groups: DutyRosterGroup[];
  days: RoutineDay[];
}
