import { index, numeric, pgEnum, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

import { idField, timestamps } from '../../../database/shared';
import { getEnumValues } from '../../../shared/enums';
import { expenses } from '../../financial/expenses/expenseSchema';
import { drivers } from '../drivers/driverSchema';
import { vehicles } from '../vehicles/vehicleSchema';

export const refuelStatusEnum = pgEnum('refuelStatus', getEnumValues('refuelStatus'));
export const fuelTypeEnum = pgEnum('fuelType', getEnumValues('fuelType'));

/** One fill-up of one bus. */
export const refuels = pgTable('refuels', {
  id: idField(),
  vehicleId: text('vehicle_id').references(() => vehicles.id).notNull(),
  // Removing a driver keeps the bus's fuel history.
  driverId: text('driver_id').references(() => drivers.id, { onDelete: 'set null' }),
  datetime: timestamp('datetime', { mode: 'string' }).notNull(),
  voucherNumber: text('voucher_number'),
  liters: numeric('liters', { precision: 8, scale: 2 }).notNull(),
  costPerLiter: numeric('cost_per_liter', { precision: 6, scale: 2 }),
  totalCost: numeric('total_cost', { precision: 10, scale: 2 }),
  mileageAtRefuel: numeric('mileage_at_refuel', { precision: 10, scale: 2 }),
  fuelLevelAfter: numeric('fuel_level_after', { precision: 5, scale: 1 }).default('100'),
  station: text('station'),
  // A photo or PDF of the ticket, in the private `transport` storage namespace.
  receiptFile: text('receipt_file'),
  // The pending expense created with the fill-up, when one was asked for.
  expenseId: text('expense_id').references(() => expenses.id, { onDelete: 'set null' }),
  notes: text('notes'),
  ...timestamps,
}, (table) => [
  index('refuels_vehicle_datetime_idx').on(table.vehicleId, table.datetime),
]);
