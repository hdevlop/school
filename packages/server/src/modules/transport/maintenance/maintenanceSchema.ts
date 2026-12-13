import { date, index, jsonb, numeric, pgTable, text } from 'drizzle-orm/pg-core';
import type { MaintenanceOperation } from '@sms/contracts';

import { idField, timestamps } from '../../../database/shared';
import { expenses } from '../../financial/expenses/expenseSchema';
import { drivers } from '../drivers/driverSchema';
import { vehicles } from '../vehicles/vehicleSchema';

/**
 * One garage visit of one bus, as the school's paper log kept it: the day, the
 * odometer, what was done and what it cost. The year it belongs to is the
 * year holding `serviceDate`.
 */
export const maintenance = pgTable('maintenance', {
  id: idField(),
  vehicleId: text('vehicle_id').references(() => vehicles.id).notNull(),
  // The driver who took the bus in. Removing a driver keeps the bus's history.
  driverId: text('driver_id').references(() => drivers.id, { onDelete: 'set null' }),
  serviceDate: date('service_date').notNull(),
  mileage: numeric('mileage', { precision: 10, scale: 2 }),
  operations: jsonb('operations').$type<MaintenanceOperation[]>().notNull().default([]),
  // The school's own operations, by name ("Changement de retila").
  customOperations: jsonb('custom_operations').$type<string[]>().notNull().default([]),
  cost: numeric('cost', { precision: 10, scale: 2 }).notNull(),
  garage: text('garage'),
  // A photo or PDF of the invoice, in the private `transport` storage namespace.
  receiptFile: text('receipt_file'),
  // The pending expense created with the visit, when one was asked for.
  expenseId: text('expense_id').references(() => expenses.id, { onDelete: 'set null' }),
  notes: text('notes'),
  ...timestamps,
}, (table) => [
  index('maintenance_vehicle_date_idx').on(table.vehicleId, table.serviceDate),
]);
