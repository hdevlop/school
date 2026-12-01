import type { RoutineDay } from '@sms/contracts/routines';

export type DutyRosterGroup = { id: string; label: string };
export type DutyRosterStaff = { id: string; name: string };

export interface DutyRosterCell {
  groupId: string;
  /** In turn order: the first holds the starting week. */
  staff: DutyRosterStaff[];
  onDutyThisWeek: DutyRosterStaff | null;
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
  rotationStartsOn: string;
  rotationStartSet: boolean;
  days: DutyRosterDay[];
}

/** What a save sends: the whole roster, each cell as staff ids in turn order. */
export interface DutyRosterDraft {
  name: string;
  groups: DutyRosterGroup[];
  rotationStartsOn: string | null;
  days: (DutyRosterHours & { dayOfWeek: RoutineDay; turns: { groupId: string; staffIds: string[] }[] })[];
}

export interface DutyRosterSettings {
  name: string;
  groups: DutyRosterGroup[];
  rotationStartsOn: string | null;
  days: RoutineDay[];
}
