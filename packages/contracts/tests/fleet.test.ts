import { describe, expect, it } from 'bun:test';

import {
  addMonths, compareReminders, daysBetween, documentReminder, isActionableReminder, litersPer100Km,
  MAINTENANCE_OPERATION_VALUES, MAINTENANCE_PACKS, normalizeCustomOperations,
  oilChangeReminder, vehicleReminders, type FleetVehicleState,
} from '../src/fleet';

const bus = (overrides: Partial<FleetVehicleState> = {}): FleetVehicleState => ({
  currentMileage: 96_800,
  oilChangeIntervalKm: 10_000,
  oilChangeIntervalMonths: 6,
  insuranceExpiresOn: null,
  technicalInspectionExpiresOn: null,
  taxExpiresOn: null,
  ...overrides,
});

describe('fleet dates', () => {
  it('adds months and keeps the end of a shorter month', () => {
    expect(addMonths('2026-11-11', 6)).toBe('2027-05-11');
    expect(addMonths('2026-08-31', 6)).toBe('2027-02-28');
    expect(addMonths('2027-08-31', 6)).toBe('2028-02-29');
  });

  it('counts whole days in either direction', () => {
    expect(daysBetween('2026-12-13', '2026-12-20')).toBe(7);
    expect(daysBetween('2026-12-13', '2026-12-01')).toBe(-12);
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
  });
});

describe('oil change reminder', () => {
  const today = '2026-12-13';

  it('is unknown until an oil change is recorded', () => {
    expect(oilChangeReminder(bus(), null, today).status).toBe('unknown');
  });

  it('is due at the last reading plus the interval', () => {
    const reminder = oilChangeReminder(bus(), { serviceDate: '2026-11-11', mileage: 96_300 }, today);
    expect(reminder).toMatchObject({ status: 'ok', dueKm: 106_300, kmLeft: 9_500, dueOn: '2027-05-11', lastKm: 96_300 });
  });

  it('is overdue past the reading even when the date is far', () => {
    const reminder = oilChangeReminder(bus({ currentMileage: 212_900 }), { serviceDate: '2026-11-01', mileage: 200_000 }, today);
    expect(reminder.status).toBe('overdue');
    expect(reminder.kmLeft).toBe(-2_900);
  });

  it('is overdue past the date even when the bus barely moved', () => {
    const reminder = oilChangeReminder(bus({ currentMileage: 50_100 }), { serviceDate: '2026-05-01', mileage: 50_000 }, today);
    expect(reminder.status).toBe('overdue');
    expect(reminder.daysLeft).toBeLessThan(0);
  });

  it('is due soon within 1000 km or 14 days', () => {
    expect(oilChangeReminder(bus({ currentMileage: 105_500 }), { serviceDate: '2026-11-11', mileage: 96_300 }, today).status).toBe('dueSoon');
    expect(oilChangeReminder(bus(), { serviceDate: '2026-06-20', mileage: 96_300 }, today).status).toBe('dueSoon');
  });

  it('follows the date alone when no reading was taken', () => {
    const reminder = oilChangeReminder(bus(), { serviceDate: '2026-11-11', mileage: null }, today);
    expect(reminder).toMatchObject({ status: 'ok', dueKm: null, kmLeft: null, dueOn: '2027-05-11' });
  });

  it('never counts the odometer behind the last oil change', () => {
    const reminder = oilChangeReminder(bus({ currentMileage: 1_000 }), { serviceDate: '2026-11-11', mileage: 96_300 }, today);
    expect(reminder.kmLeft).toBe(10_000);
  });

  it('is unknown when the bus has no interval at all', () => {
    const reminder = oilChangeReminder(bus({ oilChangeIntervalKm: null, oilChangeIntervalMonths: 0 }), { serviceDate: '2026-11-11', mileage: 1 }, today);
    expect(reminder.status).toBe('unknown');
  });
});

describe('paper reminders', () => {
  const today = '2026-12-13';

  it('reads an expiry date against today', () => {
    expect(documentReminder('insurance', '2026-12-20', today)).toMatchObject({ status: 'dueSoon', daysLeft: 7 });
    expect(documentReminder('insurance', '2026-12-12', today)).toMatchObject({ status: 'overdue', daysLeft: -1 });
    expect(documentReminder('insurance', '2027-03-01', today).status).toBe('ok');
    expect(documentReminder('tax', null, today).status).toBe('unknown');
  });

  it('lists every reminder of a bus in a fixed order', () => {
    expect(vehicleReminders(bus(), null, today).map((reminder) => reminder.kind))
      .toEqual(['oilChange', 'technicalInspection', 'insurance', 'tax']);
  });

  it('puts the most urgent first and marks what needs action', () => {
    const reminders = [
      documentReminder('insurance', '2027-06-01', today),
      documentReminder('tax', null, today),
      documentReminder('technicalInspection', '2026-12-20', today),
      documentReminder('insurance', '2026-12-01', today),
    ].sort(compareReminders);
    expect(reminders.map((reminder) => reminder.status)).toEqual(['overdue', 'dueSoon', 'ok', 'unknown']);
    expect(reminders.map(isActionableReminder)).toEqual([true, true, false, false]);
  });
});

describe('fuel consumption', () => {
  it('reads litres per 100 km from the distance since the last fill-up', () => {
    expect(litersPer100Km(55, 96_800, 96_350)).toBe(12.2);
    expect(litersPer100Km(55, 96_800, null)).toBeNull();
    expect(litersPer100Km(55, 96_800, 96_800)).toBeNull();
    expect(litersPer100Km(55, 96_000, 96_800)).toBeNull();
  });
});

describe("the school's own operations", () => {
  it('keeps each name once, tidied, as first written', () => {
    expect(normalizeCustomOperations(['  Changement de  retila ', 'changement de retila', '', '  ', 'Vitres']))
      .toEqual(['Changement de retila', 'Vitres']);
    expect(normalizeCustomOperations(null)).toEqual([]);
  });

  it('builds the packs from operations a visit can tick', () => {
    for (const operations of Object.values(MAINTENANCE_PACKS)) {
      for (const operation of operations) expect(MAINTENANCE_OPERATION_VALUES).toContain(operation);
    }
  });
});
