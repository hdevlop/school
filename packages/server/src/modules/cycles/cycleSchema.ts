import { boolean, integer, jsonb, pgTable, text } from 'drizzle-orm/pg-core';

import { createRef, idField, timestamps } from '../../database/shared';

export const cycles = pgTable('cycles', {
  id: idField(),
  name: text('name').notNull(),
  labels: jsonb('labels').$type<Record<string, string>>(),
  sortOrder: integer('sort_order').default(0),
  active: boolean('active').notNull().default(true),
  // Permanent staff hours in this cycle, `HH:MM`: due by the arrival time when
  // their first lesson of the day is in it, expected to stay until the
  // departure time when their last one is. None keeps the school's hours.
  staffArrivalTime: text('staff_arrival_time'),
  staffDepartureTime: text('staff_departure_time'),
  ...timestamps,
});

export const cycleRef = createRef('cycle_id', () => cycles.id, 'set null');

export type Cycle = typeof cycles.$inferSelect;
export type NewCycle = typeof cycles.$inferInsert;
