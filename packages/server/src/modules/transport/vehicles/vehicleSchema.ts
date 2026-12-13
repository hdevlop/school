import { sql } from 'drizzle-orm';
import { date, integer, numeric, pgEnum, pgTable, text } from 'drizzle-orm/pg-core';

import { idField, timestamps } from '../../../database/shared';
import { getEnumValues } from '../../../shared/enums';

export const vehicleStatusEnum = pgEnum('vehicleStatus', getEnumValues('vehicleStatus'));
export const vehicleTypeEnum = pgEnum('vehicleType', getEnumValues('vehicleType'));
export const vehicleDocumentTypeEnum = pgEnum('vehicleDocumentType', getEnumValues('vehicleDocumentType'));
export const busStatusEnum = pgEnum('busStatus', getEnumValues('busStatus'));

export const vehicles = pgTable('vehicles', {
  id: idField(),
  name: text('name').notNull(),
  brand: text('brand').notNull(),
  model: text('model').notNull(),
  year: integer('year').notNull(),
  type: vehicleTypeEnum('type').notNull().default('fullbus'),
  capacity: integer('capacity').notNull(),
  licensePlate: text('license_plate').notNull().unique(),
  purchaseDate: date('purchase_date').default(sql`CURRENT_DATE`),
  purchasePrice: numeric('purchase_price', { precision: 12, scale: 2 }).default('0'),
  initialMileage: numeric('initial_mileage', { precision: 10, scale: 2 }).default('0'),
  currentMileage: numeric('current_mileage', { precision: 10, scale: 2 }).default('0'),
  status: vehicleStatusEnum('status').notNull().default('active'),
  // The bus's photo; null shows a bus icon instead.
  image: text('image'),
  // The next oil change is due at the last one's reading plus this many km,
  // or its date plus this many months, whichever comes first.
  oilChangeIntervalKm: integer('oil_change_interval_km').default(10000),
  oilChangeIntervalMonths: integer('oil_change_interval_months').default(6),
  // The papers that expire, for the reminders.
  insuranceExpiresOn: date('insurance_expires_on'),
  technicalInspectionExpiresOn: date('technical_inspection_expires_on'),
  taxExpiresOn: date('tax_expires_on'),
  notes: text('notes'),
  ...timestamps,
});
