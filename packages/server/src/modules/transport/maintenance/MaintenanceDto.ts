import { z } from 'zod';
import {
  CUSTOM_OPERATION_MAX_LENGTH, MAX_CUSTOM_OPERATIONS_PER_VISIT, normalizeCustomOperations, type MaintenanceOperation,
} from '@sms/contracts';
import { optionalId, requiredId } from '../../../shared/fields';
import { maintenanceOperationEnum } from '../../../shared/enums';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');
const reading = z.coerce.number().min(0, 'fleet.errors.invalidMileage').max(10_000_000, 'fleet.errors.invalidMileage');
const price = z.coerce.number().min(0, 'fleet.errors.invalidCost').max(10_000_000, 'fleet.errors.invalidCost')
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6, 'fleet.errors.invalidCost');
const optionalText = (max: number) => z.string().trim().max(max).nullish();

/** One garage visit, as the form sends it. */
const maintenanceSchema = z.object({
  vehicleId: requiredId,
  driverId: optionalId,
  serviceDate: isoDate,
  mileage: reading.nullish(),
  operations: z.array(maintenanceOperationEnum).max(20)
    .transform((operations) => [...new Set(operations)] as MaintenanceOperation[]),
  // Left out, an edit keeps the visit's own operations; never defaulted, or
  // every partial update would clear them.
  customOperations: z.array(z.string().max(CUSTOM_OPERATION_MAX_LENGTH, 'fleet.errors.customOperationTooLong'))
    .max(MAX_CUSTOM_OPERATIONS_PER_VISIT, 'fleet.errors.tooManyCustomOperations')
    .transform(normalizeCustomOperations)
    .optional(),
  cost: price,
  garage: optionalText(200),
  notes: optionalText(1000),
  // The price as a pending transport expense. Left out, a new visit gets one
  // when its author may write expenses, and an edit keeps the link as it is;
  // false on an edit removes the one created before.
  addToExpenses: z.boolean().optional(),
});

/** A visit did something: a listed operation or one of the school's own. */
const somethingDone = (data: { operations?: string[]; customOperations?: string[] }) =>
  (data.operations?.length ?? 0) + (data.customOperations?.length ?? 0) > 0;

export const createMaintenanceDto = maintenanceSchema.refine(somethingDone, { message: 'fleet.errors.operationRequired', path: ['operations'] });
// An edit may send either list alone; the service checks the visit as it will be saved.
export const updateMaintenanceDto = maintenanceSchema.partial();

export const maintenanceIdParam = z.object({ id: z.string().min(1) });
export const vehicleIdParam = z.object({ vehicleId: z.string().min(1) });
/** The validation plugin restores the uploaded File fields into the body. */
export const receiptUploadDto = z.object({});

export type CreateMaintenanceDto = z.infer<typeof createMaintenanceDto>;
export type UpdateMaintenanceDto = z.infer<typeof updateMaintenanceDto>;
