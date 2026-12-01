import { sql } from 'drizzle-orm';
import { check, date, index, integer, jsonb, pgTable, text, time, uniqueIndex } from 'drizzle-orm/pg-core';

import { idField, timestamps } from '../../database/shared';
import { routineDayEnum } from '../classRoutines/ClassRoutineSchema';
import { staffRef } from '../staff/staffSchema';

/** One column of a roster: a group of levels sharing a gate, such as "CP-CE1". */
export type DutyRosterGroup = { id: string; label: string };

/**
 * A gate-duty roster ("garde") of one academic year: who watches pupils
 * arrive and leave, each day, for each group of levels. Turns rotate weekly
 * from `rotationStartsOn`; none means from the year's first teaching day.
 */
export const dutyRosters = pgTable('duty_rosters', {
  id: idField(10),
  academicYear: text('academic_year').notNull(),
  name: text('name').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  groups: jsonb('groups').$type<DutyRosterGroup[]>().notNull().default(sql`'[]'::jsonb`),
  rotationStartsOn: date('rotation_starts_on'),
  ...timestamps,
}, (table) => ({
  yearNameUnique: uniqueIndex('duty_rosters_year_name_unique').on(table.academicYear, table.name),
  groupsArrayCheck: check('duty_rosters_groups_array_check', sql`jsonb_typeof(${table.groups}) = 'array'`),
}));

/** A day the roster covers, with its arrival and departure watch. */
export const dutyRosterDays = pgTable('duty_roster_days', {
  id: idField(10),
  rosterId: text('roster_id').notNull().references(() => dutyRosters.id, { onDelete: 'cascade' }),
  dayOfWeek: routineDayEnum('day_of_week').notNull(),
  entryStart: time('entry_start'),
  entryEnd: time('entry_end'),
  exitStart: time('exit_start'),
  exitEnd: time('exit_end'),
  ...timestamps,
}, (table) => ({
  rosterDayUnique: uniqueIndex('duty_roster_days_roster_day_unique').on(table.rosterId, table.dayOfWeek),
}));

/** One staff member's place in a cell's weekly rotation; position 0 holds the starting week. */
export const dutyRosterTurns = pgTable('duty_roster_turns', {
  id: idField(10),
  rosterId: text('roster_id').notNull().references(() => dutyRosters.id, { onDelete: 'cascade' }),
  dayOfWeek: routineDayEnum('day_of_week').notNull(),
  groupId: text('group_id').notNull(),
  position: integer('position').notNull(),
  // A removed staff member leaves the cell instead of blocking the removal.
  staffId: staffRef('cascade'),
  ...timestamps,
}, (table) => ({
  cellPositionUnique: uniqueIndex('duty_roster_turns_cell_position_unique')
    .on(table.rosterId, table.dayOfWeek, table.groupId, table.position),
  rosterIdx: index('duty_roster_turns_roster_idx').on(table.rosterId),
  staffIdx: index('duty_roster_turns_staff_idx').on(table.staffId),
}));
