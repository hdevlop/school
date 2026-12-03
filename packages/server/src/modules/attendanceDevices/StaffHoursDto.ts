import { z } from 'zod';

const clockTime = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/u, 'validationMessages.invalidStartTimeFormatHhMm');
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, 'validationMessages.dateMustBeInYyyyMmDdFormat');

/**
 * Each cycle's hours for permanent staff: arrival and departure together, the
 * departure later; both null keep the school's.
 */
export const cycleHoursDto = z.object({
  cycles: z.array(z.object({
    cycleId: z.string().min(1).max(64),
    staffArrivalTime: clockTime.nullable(),
    staffDepartureTime: clockTime.nullable(),
  }).refine(
    ({ staffArrivalTime, staffDepartureTime }) => (staffArrivalTime === null) === (staffDepartureTime === null)
      && (!staffArrivalTime || !staffDepartureTime || staffArrivalTime < staffDepartureTime),
    { message: 'validationMessages.cycleHoursOrder', path: ['staffDepartureTime'] },
  )).max(100),
}).refine(
  ({ cycles }) => new Set(cycles.map((cycle) => cycle.cycleId)).size === cycles.length,
  { message: 'validationMessages.cycleArrivalsRepeated', path: ['cycles'] },
);

export const staffDayQuery = z.object({ date: isoDate });

/** Extra minutes one staff member may arrive late: every day, or between optional dates. */
export const createAllowanceDto = z.object({
  staffId: z.string().min(1).max(64),
  minutes: z.number().int('validationMessages.allowanceMinutesInvalid')
    .min(1, 'validationMessages.allowanceMinutesInvalid').max(240, 'validationMessages.allowanceMinutesInvalid'),
  startDate: isoDate.nullable().optional(),
  endDate: isoDate.nullable().optional(),
  reason: z.string().trim().max(120).nullable().optional(),
}).refine(
  ({ startDate, endDate }) => !startDate || !endDate || endDate >= startDate,
  { message: 'validationMessages.endDateMustBeOnOrAfterStartDate', path: ['endDate'] },
);

export const allowanceIdParam = z.object({ id: z.string().min(1).max(64) });

/** Who is excluded from staff attendance: the whole list, replacing the last one. */
export const exemptStaffDto = z.object({
  staffIds: z.array(z.string().min(1).max(64)).max(1000),
});

export type CycleHoursDto = z.infer<typeof cycleHoursDto>;
export type StaffDayQuery = z.infer<typeof staffDayQuery>;
export type CreateAllowanceDto = z.infer<typeof createAllowanceDto>;
export type ExemptStaffDto = z.infer<typeof exemptStaffDto>;
