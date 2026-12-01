import { MAX_DUTY_TURN_STAFF, ROUTINE_DAYS, type RoutineDay } from '@sms/contracts/routines';
import { NO_STAFF } from '../config/dutyRosterSchemas';
import type { DutyRoster, DutyRosterDraft, DutyRosterHours, DutyRosterSettings } from '../types';

const NO_HOURS: DutyRosterHours = { entryStart: null, entryEnd: null, exitStart: null, exitEnd: null };
const byWeek = (a: { dayOfWeek: RoutineDay }, b: { dayOfWeek: RoutineDay }) =>
  ROUTINE_DAYS.indexOf(a.dayOfWeek) - ROUTINE_DAYS.indexOf(b.dayOfWeek);

/** A saved roster as the whole document a save sends back. */
export function toDraft(roster: DutyRoster): DutyRosterDraft {
  return {
    name: roster.name,
    groups: roster.groups.map((group) => ({ ...group })),
    rotationStartsOn: roster.rotationStartSet ? roster.rotationStartsOn : null,
    days: roster.days.map((day) => ({
      dayOfWeek: day.dayOfWeek,
      entryStart: day.entryStart,
      entryEnd: day.entryEnd,
      exitStart: day.exitStart,
      exitEnd: day.exitEnd,
      turns: day.turns.map((cell) => ({ groupId: cell.groupId, staffIds: cell.staff.map((member) => member.id) })),
    })),
  };
}

/** One cell's staff, in turn order; an empty list clears the cell. */
export function withCell(draft: DutyRosterDraft, dayOfWeek: RoutineDay, groupId: string, staffIds: readonly string[]): DutyRosterDraft {
  return {
    ...draft,
    days: draft.days.map((day) => day.dayOfWeek !== dayOfWeek ? day : {
      ...day,
      turns: [
        ...day.turns.filter((cell) => cell.groupId !== groupId),
        ...(staffIds.length ? [{ groupId, staffIds: [...staffIds] }] : []),
      ],
    }),
  };
}

/** One day's hours, or every day's when `everyDay` is set. */
export function withHours(draft: DutyRosterDraft, dayOfWeek: RoutineDay, hours: DutyRosterHours, everyDay = false): DutyRosterDraft {
  return {
    ...draft,
    days: draft.days.map((day) => everyDay || day.dayOfWeek === dayOfWeek ? { ...day, ...hours } : day),
  };
}

/**
 * Name, columns, start week and days. A kept day keeps its hours and staff; a
 * new day takes the hours of the first kept one, or `defaultHours`. A removed
 * column takes its cells with it.
 */
export function withSettings(draft: DutyRosterDraft, settings: DutyRosterSettings, defaultHours: DutyRosterHours = NO_HOURS): DutyRosterDraft {
  const groupIds = new Set(settings.groups.map((group) => group.id));
  const kept = draft.days.filter((day) => settings.days.includes(day.dayOfWeek));
  const template = kept[0] ?? draft.days[0];
  const hours: DutyRosterHours = template
    ? { entryStart: template.entryStart, entryEnd: template.entryEnd, exitStart: template.exitStart, exitEnd: template.exitEnd }
    : defaultHours;
  const added = settings.days
    .filter((dayOfWeek) => !kept.some((day) => day.dayOfWeek === dayOfWeek))
    .map((dayOfWeek) => ({ dayOfWeek, ...hours, turns: [] }));
  return {
    name: settings.name,
    groups: settings.groups,
    rotationStartsOn: settings.rotationStartsOn,
    days: [...kept, ...added].sort(byWeek).map((day) => ({
      ...day,
      turns: day.turns.filter((cell) => groupIds.has(cell.groupId)),
    })),
  };
}

export const EMPTY_DRAFT: DutyRosterDraft = { name: '', groups: [], rotationStartsOn: null, days: [] };

/** Arrival watch for the half hour before the school day, departure for the half hour after it. */
export function hoursAroundSchoolDay(start?: string | null, end?: string | null): DutyRosterHours {
  const shift = (value: string | null | undefined, minutes: number) => {
    const match = value?.match(/^(\d{1,2}):(\d{2})/);
    if (!match) return null;
    const total = Number(match[1]) * 60 + Number(match[2]) + minutes;
    if (total < 0 || total >= 24 * 60) return null;
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  };
  const entryStart = shift(start, -30);
  const exitEnd = shift(end, 30);
  return {
    entryStart,
    entryEnd: entryStart ? shift(start, 0) : null,
    exitStart: exitEnd ? shift(end, 0) : null,
    exitEnd,
  };
}

/** A short id for a new column; it only has to differ from the roster's others. */
export function newGroupId(taken: readonly string[]): string {
  for (;;) {
    const id = Math.random().toString(36).slice(2, 10);
    if (id && !taken.includes(id)) return id;
  }
}

export const chosenStaff = (id: string | undefined): id is string => Boolean(id) && id !== NO_STAFF;

/**
 * How many week selects a cell shows: up to the last filled one and one more,
 * so a cell grows one turn at a time and an emptied week never hides a later one.
 */
export function visibleTurns(turns: readonly (string | undefined)[]) {
  let last = -1;
  turns.forEach((id, index) => { if (chosenStaff(id)) last = index; });
  return Math.min(last + 2, MAX_DUTY_TURN_STAFF);
}

/** Takes one week out of a cell: the weeks after it move up, and the last week is left free. */
export function withoutTurn(turns: readonly string[], index: number) {
  if (index < 0 || index >= turns.length) return [...turns];
  return [...turns.slice(0, index), ...turns.slice(index + 1), NO_STAFF];
}
