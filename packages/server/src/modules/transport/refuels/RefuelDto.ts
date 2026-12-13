import { z } from 'zod';
import { optionalId } from '../../../shared/fields';

const amount = (max: number) => z.coerce.number().min(0, 'fleet.errors.invalidCost').max(max, 'fleet.errors.invalidCost');
const optionalText = (max: number) => z.string().trim().max(max).nullish();

/**
 * One fill-up. `datetime` takes a day (YYYY-MM-DD, kept at noon so the school
 * day never shifts with the time zone) or a full timestamp.
 */
export const refuelBaseSchema = z.object({
  id: z.string().optional(),
  vehicleId: z.string().min(1),
  driverId: optionalId,
  datetime: z.string().min(1),
  liters: z.coerce.number().positive('fleet.errors.invalidLiters').max(2000, 'fleet.errors.invalidLiters'),
  costPerLiter: amount(1000).nullish(),
  totalCost: amount(1_000_000).nullish(),
  fuelLevelAfter: z.coerce.number().min(0).max(100).nullish(),
  voucherNumber: optionalText(100),
  mileageAtRefuel: z.coerce.number().min(0, 'fleet.errors.invalidMileage').max(10_000_000, 'fleet.errors.invalidMileage').nullish(),
  station: optionalText(200),
  notes: optionalText(1000),
  // The price as a pending transport expense. Left out, a priced new fill-up
  // gets one when its author may write expenses, and an edit keeps the link
  // as it is; false on an edit removes the one created before.
  addToExpenses: z.boolean().optional(),
});

export const createRefuelDto = refuelBaseSchema.omit({ id: true });
export const createRefuelsBulkDto = z.array(createRefuelDto);
export const updateRefuelDto = createRefuelDto.partial();

export const refuelIdParam = z.object({ id: z.string().min(1) });
export const vehicleIdParam = z.object({ vehicleId: z.string().min(1) });
export const driverIdParam = z.object({ driverId: z.string().min(1) });
export const voucherNumberParam = z.object({ voucherNumber: z.string().min(1) });
export const dateParam = z.object({ date: z.string().min(1) });
/** The validation plugin restores the uploaded File fields into the body. */
export const refuelReceiptUploadDto = z.object({});

export type CreateRefuelDto = z.infer<typeof createRefuelDto>;
export type UpdateRefuelDto = z.infer<typeof updateRefuelDto>;
