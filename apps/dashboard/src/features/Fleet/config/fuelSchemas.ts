import { z } from 'zod';

type T = (key: string) => string;

const optionalNumberField = (schema: z.ZodNumber): any =>
  z.preprocess((value) => (value === '' || value === null || value === undefined ? null : typeof value === 'string' ? Number(value) : value),
    schema.nullable().optional());

/**
 * The fill-up form. Litres and a price are what the paper sheet kept; the
 * total is asked, the price per litre is worked out from it. The server
 * checks the payload again (RefuelDto) and decides what is written.
 */
export const createRefuelSchema = (t: T) => z.object({
  id: z.string().optional(),
  vehicleId: z.string().min(1, t('fleet.validation.vehicleRequired')),
  driverId: z.preprocess((value) => (value === '' ? null : value), z.string().nullable().optional()),
  datetime: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, t('validationMessages.dateMustBeInYyyyMmDdFormat')),
  liters: z.preprocess((value) => (typeof value === 'string' && value.trim() !== '' ? Number(value) : value),
    z.number({ error: t('fleet.errors.invalidLiters') }).positive(t('fleet.errors.invalidLiters')).max(2000, t('fleet.errors.invalidLiters'))),
  totalCost: optionalNumberField(z.number({ error: t('validationMessages.mustBeAValidNumber') }).min(0, t('fleet.errors.invalidCost')).max(1_000_000, t('fleet.errors.invalidCost'))),
  mileageAtRefuel: optionalNumberField(z.number({ error: t('validationMessages.mustBeAValidNumber') }).min(0, t('fleet.errors.invalidMileage')).max(10_000_000, t('fleet.errors.invalidMileage'))),
  voucherNumber: z.string().trim().max(100).nullable().optional(),
  station: z.string().trim().max(200).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export type RefuelFormValues = z.input<ReturnType<typeof createRefuelSchema>>;
/** What the form holds once parsed; its untouched number fields start as ''. */
export type RefuelFormDefaults = z.output<ReturnType<typeof createRefuelSchema>>;
