import { z } from 'zod';
import { CUSTOM_OPERATION_MAX_LENGTH, MAINTENANCE_OPERATION_VALUES, MAX_CUSTOM_OPERATIONS_PER_VISIT } from '@sms/contracts';

type T = (key: string) => string;

const numberField = (schema: z.ZodNumber): any =>
  z.preprocess((value) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed === '' ? value : Number(trimmed);
  }, schema);

/** An empty number input is "not given", not zero. */
const optionalNumberField = (schema: z.ZodNumber): any =>
  z.preprocess((value) => (value === '' || value === null || value === undefined ? null : typeof value === 'string' ? Number(value) : value),
    schema.nullable().optional());

const isoDate = (t: T) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, t('validationMessages.dateMustBeInYyyyMmDdFormat'));

/**
 * The garage-visit form. The server checks the same payload again
 * (MaintenanceDto) and alone decides what is written: the selected year, a
 * visit not in the future, the driver and the bus.
 */
export const createMaintenanceSchema = (t: T) => z.object({
  id: z.string().optional(),
  vehicleId: z.string().min(1, t('fleet.validation.vehicleRequired')),
  driverId: z.preprocess((value) => (value === '' ? null : value), z.string().nullable().optional()),
  serviceDate: isoDate(t),
  mileage: optionalNumberField(z.number({ error: t('validationMessages.mustBeAValidNumber') }).min(0, t('fleet.errors.invalidMileage')).max(10_000_000, t('fleet.errors.invalidMileage'))),
  operations: z.array(z.enum(MAINTENANCE_OPERATION_VALUES)),
  // The school's own operations, by name, as the server keeps them.
  customOperations: z.array(z.string().trim().min(1).max(CUSTOM_OPERATION_MAX_LENGTH, t('fleet.errors.customOperationTooLong')))
    .max(MAX_CUSTOM_OPERATIONS_PER_VISIT, t('fleet.errors.tooManyCustomOperations')),
  cost: numberField(z.number({ error: t('validationMessages.mustBeAValidNumber') }).min(0, t('fleet.errors.invalidCost')).max(10_000_000, t('fleet.errors.invalidCost'))),
  garage: z.string().trim().max(200).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
}).refine((data) => data.operations.length + data.customOperations.length > 0, {
  message: t('fleet.errors.operationRequired'),
  path: ['operations'],
});

export type MaintenanceFormValues = z.input<ReturnType<typeof createMaintenanceSchema>>;
export type MaintenanceFormOutput = z.output<ReturnType<typeof createMaintenanceSchema>>;
