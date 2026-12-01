import { date, index, integer, pgTable, text } from 'drizzle-orm/pg-core';

import { idField, timestamps } from '../../database/shared';
import { staffRef } from '../staff/staffSchema';

/**
 * Extra minutes a staff member may arrive after their deadline: a nursing
 * mother's hour each morning, for instance. It applies every day, unless a
 * start or end date (the last day) limits it.
 */
export const staffArrivalAllowances = pgTable('staff_arrival_allowances', {
  id: idField(),
  staffId: staffRef('cascade'),
  minutes: integer('minutes').notNull(),
  startDate: date('start_date'),
  endDate: date('end_date'),
  reason: text('reason'),
  ...timestamps,
}, (table) => ({
  staffIdx: index('staff_arrival_allowances_staff_idx').on(table.staffId),
}));
