import type { RefuelRecord } from '@/services/refuelApi';
import { HIGH_CONSUMPTION_RATIO } from './fleetFigures';

/** What the monthly report reads from a fill-up. */
export type FuelReportFill = Pick<RefuelRecord,
  'id' | 'vehicleId' | 'datetime' | 'liters' | 'totalCost' | 'voucherNumber' | 'mileageAtRefuel' | 'previousMileage' | 'hasReceipt' | 'vehicle' | 'driver'>;

/** The distance between two odometer readings and the fuel that covered it. */
type Interval = { kilometres: number; liters: number; cost: number | null };

export type FuelReportRow = {
  fill: FuelReportFill;
  liters: number;
  cost: number | null;
  reading: number | null;
  /** Set on the fill-up whose reading closes the distance. */
  interval: Interval | null;
  per100Km: number | null;
  /** Well above the same bus's usual consumption. */
  high: boolean;
  /** The odometer reads less than at the fill-up before. */
  lowerReading: boolean;
  /** Its litres are part of a measured distance. */
  measured: boolean;
};

export type FuelReportFigures = {
  fillUps: number;
  liters: number;
  cost: number;
  kilometres: number;
  per100Km: number | null;
  costPerKm: number | null;
  /** Fill-ups whose litres could not be set against a distance. */
  unmeasured: number;
};

export type FuelReportBus = FuelReportFigures & {
  vehicleId: string;
  name: string;
  plate: string;
  high: boolean;
  /** L/100 km against the month before, in percent. */
  change: number | null;
};

export const FUEL_CHECKS = ['high', 'lowerReading', 'noReading', 'noPrice', 'noTicket'] as const;
export type FuelCheck = (typeof FUEL_CHECKS)[number];

export type FuelReport = {
  month: string;
  previousMonth: string;
  totals: FuelReportFigures;
  /** The month before, or null when nothing was recorded in it. */
  previous: FuelReportFigures | null;
  buses: FuelReportBus[];
  /** The month's fill-ups, oldest first. */
  rows: FuelReportRow[];
  checks: { kind: FuelCheck; rows: FuelReportRow[] }[];
};

const toNumber = (value: unknown) => {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};
/** An odometer left at 0 was not read. */
const toReading = (value: unknown) => {
  const number = toNumber(value);
  return number != null && number > 0 ? number : null;
};
const round = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;

export function previousMonthOf(month: string) {
  const [year, number] = month.split('-').map(Number);
  return number === 1 ? `${year - 1}-12` : `${year}-${String(number - 1).padStart(2, '0')}`;
}

/** Percent change, null without something to compare with. */
export function percentChange(current: number | null | undefined, previous: number | null | undefined) {
  if (current == null || previous == null || previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/**
 * One bus's fill-ups, oldest first, each reading set against the one before.
 * A fill-up without a reading is carried to the next reading, whose distance
 * its litres covered too. When a reading goes down, either it or the one
 * before is wrong, so no distance that starts or ends at the two is counted.
 */
function measureBus(fills: readonly FuelReportFill[]): FuelReportRow[] {
  const rows: FuelReportRow[] = fills.map((fill) => ({
    fill, liters: toNumber(fill.liters) ?? 0, cost: toNumber(fill.totalCost), reading: toReading(fill.mileageAtRefuel),
    interval: null, per100Km: null, high: false, lowerReading: false, measured: false,
  })).sort((a, b) => a.fill.datetime.localeCompare(b.fill.datetime) || (a.reading ?? 0) - (b.reading ?? 0) || a.fill.id.localeCompare(b.fill.id));
  if (!rows.length) return rows;

  // The reading before the first row may belong to an earlier school year.
  const before = toReading(rows[0].fill.previousMileage);
  const points: { value: number; row: FuelReportRow | null; doubtful: boolean }[] = [
    ...(before != null ? [{ value: before, row: null, doubtful: false }] : []),
    ...rows.flatMap((row) => row.reading != null ? [{ value: row.reading, row, doubtful: false }] : []),
  ];
  for (let index = 1; index < points.length; index += 1) {
    if (points[index].value >= points[index - 1].value) continue;
    points[index].doubtful = true;
    points[index - 1].doubtful = true;
    points[index].row!.lowerReading = true;
  }

  const pointOf = new Map(points.map((point) => [point.row, point]));
  let start = before != null ? points[0] : null;
  let pending: FuelReportRow[] = [];
  for (const row of rows) {
    pending.push(row);
    const end = row.reading != null ? pointOf.get(row)! : null;
    if (!end) continue;
    const kilometres = start && !start.doubtful && !end.doubtful ? end.value - start.value : null;
    start = end;
    // The same reading twice: a top-up, part of the next distance.
    if (kilometres === 0) continue;
    if (kilometres != null) {
      const liters = pending.reduce((sum, item) => sum + item.liters, 0);
      row.interval = {
        kilometres, liters,
        cost: pending.every((item) => item.cost != null) ? pending.reduce((sum, item) => sum + item.cost!, 0) : null,
      };
      row.per100Km = round((liters / kilometres) * 100, 1);
      for (const item of pending) item.measured = true;
    }
    pending = [];
  }

  const values = rows.flatMap((row) => row.per100Km ?? []).sort((a, b) => a - b);
  if (values.length >= 3) {
    const middle = Math.floor(values.length / 2);
    const median = values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
    for (const row of rows) row.high = row.per100Km != null && row.per100Km > median * HIGH_CONSUMPTION_RATIO;
  }
  return rows;
}

function figures(rows: readonly FuelReportRow[]): FuelReportFigures {
  const intervals = rows.flatMap((row) => row.interval ?? []);
  const kilometres = intervals.reduce((sum, item) => sum + item.kilometres, 0);
  const priced = intervals.filter((item) => item.cost != null);
  const pricedKilometres = priced.reduce((sum, item) => sum + item.kilometres, 0);
  return {
    fillUps: rows.length,
    liters: round(rows.reduce((sum, row) => sum + row.liters, 0)),
    cost: round(rows.reduce((sum, row) => sum + (row.cost ?? 0), 0)),
    kilometres: round(kilometres),
    per100Km: kilometres > 0 ? round((intervals.reduce((sum, item) => sum + item.liters, 0) / kilometres) * 100, 1) : null,
    costPerKm: pricedKilometres > 0 ? round(priced.reduce((sum, item) => sum + item.cost!, 0) / pricedKilometres) : null,
    unmeasured: rows.filter((row) => !row.measured).length,
  };
}

const CHECKS: Record<FuelCheck, (row: FuelReportRow) => boolean> = {
  high: (row) => row.high,
  lowerReading: (row) => row.lowerReading,
  noReading: (row) => row.reading == null,
  noPrice: (row) => row.cost == null,
  noTicket: (row) => !row.fill.hasReceipt,
};

/**
 * One month of fuel, for every bus or a single one. `fills` is the whole
 * school year, so a distance may start in an earlier month and a bus's usual
 * consumption is its year's, as on the Fuel page.
 */
export function buildFuelReport(fills: readonly FuelReportFill[], { month, vehicleId }: { month: string; vehicleId?: string }): FuelReport {
  const byBus = new Map<string, FuelReportFill[]>();
  for (const fill of fills) {
    if (vehicleId && fill.vehicleId !== vehicleId) continue;
    byBus.set(fill.vehicleId, [...(byBus.get(fill.vehicleId) ?? []), fill]);
  }
  const previousMonth = previousMonthOf(month);
  const inMonth = (rows: readonly FuelReportRow[], wanted: string) => rows.filter((row) => row.fill.datetime.startsWith(wanted));

  const current: FuelReportRow[] = [], earlier: FuelReportRow[] = [], buses: FuelReportBus[] = [];
  for (const [id, busFills] of byBus) {
    const measured = measureBus(busFills);
    const rows = inMonth(measured, month), before = inMonth(measured, previousMonth);
    current.push(...rows);
    earlier.push(...before);
    if (!rows.length) continue;
    const totals = figures(rows);
    buses.push({
      ...totals, vehicleId: id, name: rows[0].fill.vehicle?.name ?? '', plate: rows[0].fill.vehicle?.licensePlate ?? '',
      high: rows.some((row) => row.high), change: percentChange(totals.per100Km, figures(before).per100Km),
    });
  }
  buses.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  current.sort((a, b) => a.fill.datetime.localeCompare(b.fill.datetime));

  return {
    month, previousMonth, buses, rows: current,
    totals: figures(current),
    previous: earlier.length ? figures(earlier) : null,
    checks: FUEL_CHECKS.map((kind) => ({ kind, rows: current.filter(CHECKS[kind]) })).filter((check) => check.rows.length),
  };
}
