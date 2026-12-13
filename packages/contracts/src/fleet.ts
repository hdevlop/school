/**
 * The school's buses after they are bought: what a garage visit did, and when
 * the next oil change and the next paper are due.
 *
 * Pure values and date arithmetic, shared by the server (which computes the
 * reminders) and the dashboard (which shows them).
 */

/**
 * What one garage visit may do; a visit ticks several. Stored as a JSON list
 * in `maintenance.operations`, so a removed value orphans the rows naming it.
 * Anything else is one of the school's own operations (`customOperations`).
 */
export const MAINTENANCE_OPERATION_VALUES = [
  'oilChange',
  'oilFilter',
  'fuelFilter',
  'airFilter',
  'cabinFilter',
  'belt',
  'tires',
  'brakes',
  'battery',
  'technicalInspection',
  'repair',
] as const;
export type MaintenanceOperation = (typeof MAINTENANCE_OPERATION_VALUES)[number];

/**
 * The school's own operations ("Changement de retila"): typed once, kept on
 * the visit by name, and offered again to every bus once a visit uses them.
 */
export const CUSTOM_OPERATION_MAX_LENGTH = 60;
export const MAX_CUSTOM_OPERATIONS_PER_VISIT = 10;

/**
 * The names as a visit keeps them: spaces tidied, empty ones dropped, and
 * the same name in another case kept once, as first written.
 */
export function normalizeCustomOperations(names: readonly string[] | null | undefined): string[] {
  const kept = new Map<string, string>();
  for (const raw of names ?? []) {
    const name = String(raw ?? '').replace(/\s+/g, ' ').trim();
    const key = name.toLocaleLowerCase();
    if (name && !kept.has(key)) kept.set(key, name);
  }
  return [...kept.values()];
}

/**
 * The usual groups of a visit, ticked in one click. "Vidange complète" is the
 * sheet's "vidange + filtre gasoil + filtre huile + filtre froid".
 */
export const MAINTENANCE_PACKS = {
  oilChange: ['oilChange', 'oilFilter'],
  fullService: ['oilChange', 'oilFilter', 'fuelFilter', 'airFilter', 'cabinFilter'],
} as const satisfies Record<string, readonly MaintenanceOperation[]>;
export type MaintenancePack = keyof typeof MAINTENANCE_PACKS;

/** What the reminders watch for each bus. */
export const FLEET_REMINDER_KIND_VALUES = ['oilChange', 'technicalInspection', 'insurance', 'tax'] as const;
export type FleetReminderKind = (typeof FLEET_REMINDER_KIND_VALUES)[number];

/** `unknown`: nothing recorded yet (no oil change logged, no expiry date entered). */
export const FLEET_REMINDER_STATUS_VALUES = ['overdue', 'dueSoon', 'ok', 'unknown'] as const;
export type FleetReminderStatus = (typeof FLEET_REMINDER_STATUS_VALUES)[number];

/** A new bus's oil-change interval until the school sets its own. */
export const DEFAULT_OIL_CHANGE_INTERVAL_KM = 10_000;
export const DEFAULT_OIL_CHANGE_INTERVAL_MONTHS = 6;

/** How close an oil change is "soon": either limit reached. */
export const OIL_CHANGE_SOON_KM = 1_000;
export const OIL_CHANGE_SOON_DAYS = 14;
/** A paper (insurance, visite technique, vignette) is "soon" this many days before it expires. */
export const DOCUMENT_SOON_DAYS = 30;

export type FleetReminder = {
  kind: FleetReminderKind;
  status: FleetReminderStatus;
  /** The date it is due or expires, YYYY-MM-DD. */
  dueOn: string | null;
  /** Negative once it is past. */
  daysLeft: number | null;
  /** Oil change only: the odometer reading it is due at. */
  dueKm: number | null;
  /** Oil change only: negative once it is past. */
  kmLeft: number | null;
  /** Oil change only: the last one recorded. */
  lastOn: string | null;
  lastKm: number | null;
};

export type FleetVehicleState = {
  currentMileage: number | null;
  oilChangeIntervalKm: number | null;
  oilChangeIntervalMonths: number | null;
  insuranceExpiresOn: string | null;
  technicalInspectionExpiresOn: string | null;
  taxExpiresOn: string | null;
};

export type LastOilChange = { serviceDate: string; mileage: number | null } | null;

const DAY_MS = 86_400_000;
const isoDay = /^\d{4}-\d{2}-\d{2}$/;

const utc = (day: string) => {
  const [year, month, date] = day.slice(0, 10).split('-').map(Number);
  return Date.UTC(year, month - 1, date);
};

/** Whole days from `from` to `to`, both YYYY-MM-DD. */
export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to) - utc(from)) / DAY_MS);
}

/** `day` plus `months`; the 31st of a shorter month lands on its last day. */
export function addMonths(day: string, months: number): string {
  const [year, month, date] = day.slice(0, 10).split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(date, lastDay));
  return target.toISOString().slice(0, 10);
}

const positive = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;

const blank = (kind: FleetReminderKind): FleetReminder => ({
  kind, status: 'unknown', dueOn: null, daysLeft: null, dueKm: null, kmLeft: null, lastOn: null, lastKm: null,
});

/**
 * The next oil change: due at the last one's reading plus the interval in
 * km, or the last one's date plus the interval in months, whichever comes
 * first. A bus with no oil change recorded is `unknown`.
 */
export function oilChangeReminder(vehicle: FleetVehicleState, last: LastOilChange, today: string): FleetReminder {
  if (!last) return blank('oilChange');
  const intervalKm = positive(vehicle.oilChangeIntervalKm);
  const intervalMonths = positive(vehicle.oilChangeIntervalMonths);
  const lastKm = typeof last.mileage === 'number' && Number.isFinite(last.mileage) ? last.mileage : null;
  const dueKm = intervalKm != null && lastKm != null ? lastKm + intervalKm : null;
  const currentKm = typeof vehicle.currentMileage === 'number' && Number.isFinite(vehicle.currentMileage)
    ? Math.max(vehicle.currentMileage, lastKm ?? 0) : lastKm;
  const kmLeft = dueKm != null && currentKm != null ? dueKm - currentKm : null;
  const dueOn = intervalMonths != null ? addMonths(last.serviceDate, intervalMonths) : null;
  const daysLeft = dueOn ? daysBetween(today, dueOn) : null;

  let status: FleetReminderStatus = 'unknown';
  if (kmLeft != null || daysLeft != null) {
    if ((kmLeft != null && kmLeft <= 0) || (daysLeft != null && daysLeft < 0)) status = 'overdue';
    else if ((kmLeft != null && kmLeft <= OIL_CHANGE_SOON_KM) || (daysLeft != null && daysLeft <= OIL_CHANGE_SOON_DAYS)) status = 'dueSoon';
    else status = 'ok';
  }
  return { kind: 'oilChange', status, dueOn, daysLeft, dueKm, kmLeft, lastOn: last.serviceDate.slice(0, 10), lastKm };
}

/** A paper that expires: `unknown` until its date is entered on the bus. */
export function documentReminder(kind: Exclude<FleetReminderKind, 'oilChange'>, expiresOn: string | null, today: string): FleetReminder {
  if (!expiresOn || !isoDay.test(expiresOn.slice(0, 10))) return blank(kind);
  const dueOn = expiresOn.slice(0, 10);
  const daysLeft = daysBetween(today, dueOn);
  const status: FleetReminderStatus = daysLeft < 0 ? 'overdue' : daysLeft <= DOCUMENT_SOON_DAYS ? 'dueSoon' : 'ok';
  return { ...blank(kind), status, dueOn, daysLeft };
}

/** Every reminder of one bus, in FLEET_REMINDER_KIND_VALUES order. */
export function vehicleReminders(vehicle: FleetVehicleState, last: LastOilChange, today: string): FleetReminder[] {
  return [
    oilChangeReminder(vehicle, last, today),
    documentReminder('technicalInspection', vehicle.technicalInspectionExpiresOn, today),
    documentReminder('insurance', vehicle.insuranceExpiresOn, today),
    documentReminder('tax', vehicle.taxExpiresOn, today),
  ];
}

const STATUS_RANK: Record<FleetReminderStatus, number> = { overdue: 0, dueSoon: 1, ok: 2, unknown: 3 };

/** Most urgent first: by status, then by the nearest date or reading. */
export function compareReminders(a: FleetReminder, b: FleetReminder): number {
  const byStatus = STATUS_RANK[a.status] - STATUS_RANK[b.status];
  if (byStatus) return byStatus;
  const urgency = (reminder: FleetReminder) => Math.min(
    reminder.daysLeft ?? Number.POSITIVE_INFINITY,
    // About 50 km a school day: a reading counts like the days it takes to cover it.
    reminder.kmLeft != null ? reminder.kmLeft / 50 : Number.POSITIVE_INFINITY,
  );
  return urgency(a) - urgency(b);
}

/** Needs someone's attention now. */
export const isActionableReminder = (reminder: Pick<FleetReminder, 'status'>) =>
  reminder.status === 'overdue' || reminder.status === 'dueSoon';

/**
 * Litres per 100 km for one fill-up, filling the tank each time: the litres
 * put in now covered the distance since the previous fill-up. Null when the
 * distance is unknown or not positive.
 */
export function litersPer100Km(liters: number, mileage: number | null, previousMileage: number | null): number | null {
  if (mileage == null || previousMileage == null || !Number.isFinite(liters)) return null;
  const distance = mileage - previousMileage;
  if (!(distance > 0)) return null;
  return Math.round((liters / distance) * 1000) / 10;
}
