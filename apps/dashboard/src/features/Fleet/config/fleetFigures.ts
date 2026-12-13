import { litersPer100Km } from '@sms/contracts';

/** What the figures need from a garage visit or a fill-up. */
export type FleetEntry = {
  kind: 'maintenance' | 'fuel';
  vehicleId: string;
  /** YYYY-MM-DD */
  day: string;
  amount: number;
  mileage: number | null;
  liters?: number;
};

const toNumber = (value: unknown) => {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

export function maintenanceEntries(rows: readonly { vehicleId: string; serviceDate: string; cost: string | number; mileage: string | number | null }[] = []): FleetEntry[] {
  return rows.map((row) => ({
    kind: 'maintenance', vehicleId: row.vehicleId, day: row.serviceDate.slice(0, 10),
    amount: toNumber(row.cost) ?? 0, mileage: toNumber(row.mileage),
  }));
}

export function fuelEntries(rows: readonly { vehicleId: string; datetime: string; totalCost: string | number | null; liters: string | number; mileageAtRefuel: string | number | null }[] = []): FleetEntry[] {
  return rows.map((row) => ({
    kind: 'fuel', vehicleId: row.vehicleId, day: row.datetime.slice(0, 10),
    amount: toNumber(row.totalCost) ?? 0, mileage: toNumber(row.mileageAtRefuel), liters: toNumber(row.liters) ?? 0,
  }));
}

export type FleetTotals = { maintenance: number; fuel: number; liters: number; kilometres: number; costPerKm: number | null };

/**
 * Totals of the entries given, and the cost of one kilometre: everything
 * spent over the distance the odometer readings cover, bus by bus. Null
 * until some bus has two readings apart.
 */
export function fleetTotals(entries: readonly FleetEntry[]): FleetTotals {
  let maintenance = 0, fuel = 0, liters = 0;
  const readings = new Map<string, { min: number; max: number }>();
  for (const entry of entries) {
    if (entry.kind === 'maintenance') maintenance += entry.amount;
    else { fuel += entry.amount; liters += entry.liters ?? 0; }
    if (entry.mileage != null) {
      const range = readings.get(entry.vehicleId);
      readings.set(entry.vehicleId, range
        ? { min: Math.min(range.min, entry.mileage), max: Math.max(range.max, entry.mileage) }
        : { min: entry.mileage, max: entry.mileage });
    }
  }
  const kilometres = [...readings.values()].reduce((sum, range) => sum + (range.max - range.min), 0);
  const round = (value: number) => Math.round(value * 100) / 100;
  return {
    maintenance: round(maintenance), fuel: round(fuel), liters: round(liters), kilometres,
    costPerKm: kilometres > 0 ? round((maintenance + fuel) / kilometres) : null,
  };
}

export type MonthCosts = { month: string; maintenance: number; fuel: number };

/** Costs per month, every month from the first entry to the last, oldest first. */
export function monthlyCosts(entries: readonly FleetEntry[]): MonthCosts[] {
  if (!entries.length) return [];
  const byMonth = new Map<string, MonthCosts>();
  for (const entry of entries) {
    const month = entry.day.slice(0, 7);
    const row = byMonth.get(month) ?? { month, maintenance: 0, fuel: 0 };
    row[entry.kind === 'maintenance' ? 'maintenance' : 'fuel'] += entry.amount;
    byMonth.set(month, row);
  }
  const months = [...byMonth.keys()].sort();
  const result: MonthCosts[] = [];
  let [year, month] = months[0].split('-').map(Number);
  const [lastYear, lastMonth] = months[months.length - 1].split('-').map(Number);
  while (year < lastYear || (year === lastYear && month <= lastMonth)) {
    const key = `${year}-${String(month).padStart(2, '0')}`;
    const row = byMonth.get(key) ?? { month: key, maintenance: 0, fuel: 0 };
    result.push({ month: key, maintenance: Math.round(row.maintenance * 100) / 100, fuel: Math.round(row.fuel * 100) / 100 });
    month += 1;
    if (month > 12) { month = 1; year += 1; }
  }
  return result;
}

/** The months entries fall in, newest first, for a month filter. */
export const entryMonths = (days: readonly string[]) => [...new Set(days.map((day) => day.slice(0, 7)))].sort().reverse();

/** A fill-up uses this much more than its bus's median: worth a look. */
export const HIGH_CONSUMPTION_RATIO = 1.25;

/**
 * Litres per 100 km of each fill-up, and whether it stands out from the same
 * bus's median (with at least three readings to compare).
 */
export function consumptionByRefuel(rows: readonly { id: string; vehicleId: string; liters: string | number; mileageAtRefuel: string | number | null; previousMileage: string | number | null }[] = []) {
  const per = new Map<string, number | null>();
  const byVehicle = new Map<string, number[]>();
  for (const row of rows) {
    const value = litersPer100Km(toNumber(row.liters) ?? 0, toNumber(row.mileageAtRefuel), toNumber(row.previousMileage));
    per.set(row.id, value);
    if (value != null) byVehicle.set(row.vehicleId, [...(byVehicle.get(row.vehicleId) ?? []), value]);
  }
  const medians = new Map<string, number>();
  for (const [vehicleId, values] of byVehicle) {
    if (values.length < 3) continue;
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    medians.set(vehicleId, sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2);
  }
  return (row: { id: string; vehicleId: string }) => {
    const value = per.get(row.id) ?? null;
    const median = medians.get(row.vehicleId);
    return { value, high: value != null && median != null && value > median * HIGH_CONSUMPTION_RATIO };
  };
}
