import { describe, expect, it } from 'bun:test';
import { schoolI18n } from '@sms/contracts/locales';
import { FLEET_REMINDER_KIND_VALUES, FLEET_REMINDER_STATUS_VALUES, MAINTENANCE_OPERATION_VALUES } from '@sms/contracts';

import { createMaintenanceSchema } from '@/features/Fleet/config/maintenanceSchemas';
import { createRefuelSchema } from '@/features/Fleet/config/fuelSchemas';
import {
  buildOperationOptions, buildPackOptions, customOperationChoices, operationsLabel, reminderKindLabel, togglePack,
} from '@/features/Fleet/config/fleetOptions';
import {
  consumptionByRefuel, entryMonths, fleetTotals, fuelEntries, maintenanceEntries, monthlyCosts,
} from '@/features/Fleet/config/fleetFigures';

// The English catalog, so a message a test reads proves its key exists.
const english = (key: string, params?: Record<string, unknown>) => schoolI18n.translate('en', key as never, params as never);
const firstMessage = (result: { success: boolean; error?: { issues: { message: string; path: PropertyKey[] }[] } }) =>
  result.error?.issues[0] ? { path: result.error.issues[0].path.join('.'), message: result.error.issues[0].message } : null;

describe('garage-visit form', () => {
  const schema = createMaintenanceSchema(english);
  // A row of the old "réparation des transports" sheet: bus 6, 11/11, vidange and three filters.
  const visit = {
    vehicleId: 'bus6', driverId: '', serviceDate: '2026-11-11', mileage: '',
    operations: ['oilChange', 'oilFilter', 'fuelFilter', 'cabinFilter'], customOperations: [], cost: '1570', garage: '', notes: '',
  };

  it('takes the sheet row as it was written, odometer left blank', () => {
    const parsed = schema.parse(visit);
    expect(parsed.cost).toBe(1570);
    expect(parsed.mileage).toBeNull();
    expect(parsed.driverId).toBeNull();
  });

  it('asks for a bus and at least one operation', () => {
    expect(firstMessage(schema.safeParse({ ...visit, vehicleId: '' }))).toEqual({ path: 'vehicleId', message: 'Choose a bus' });
    expect(firstMessage(schema.safeParse({ ...visit, operations: [] }))).toEqual({ path: 'operations', message: 'Tick at least one operation' });
  });

  it("takes a visit that did only one of the school's own operations", () => {
    expect(schema.safeParse({ ...visit, operations: [], customOperations: ['Changement de retila'] }).success).toBe(true);
    expect(firstMessage(schema.safeParse({ ...visit, customOperations: ['x'.repeat(61)] })))
      .toEqual({ path: 'customOperations.0', message: 'Keep the operation name to 60 characters' });
  });
});

describe('fill-up form', () => {
  const schema = createRefuelSchema(english);
  const fill = { vehicleId: 'bus6', datetime: '2026-11-20', liters: '80', totalCost: '', mileageAtRefuel: '' };

  it('takes litres alone', () => {
    expect(schema.safeParse(fill).success).toBe(true);
  });

  // The server decides the expense: the form sends no switch.
  it('has no expense switch', () => {
    expect(Object.keys(schema.shape)).not.toContain('addToExpenses');
    expect(Object.keys(createMaintenanceSchema(english).shape)).not.toContain('addToExpenses');
  });
});

describe('operation labels', () => {
  it('offers every operation the server accepts, each translated', () => {
    const options = buildOperationOptions(english);
    expect(options.map((option) => option.value)).toEqual([...MAINTENANCE_OPERATION_VALUES]);
    for (const option of options) expect(option.label).not.toContain('fleet.');
    for (const kind of FLEET_REMINDER_KIND_VALUES) expect(reminderKindLabel(english, kind)).not.toContain('fleet.');
    for (const status of FLEET_REMINDER_STATUS_VALUES) expect(english(`fleet.reminders.statuses.${status}`)).not.toContain('fleet.');
  });

  it("names the school's own operations after the listed ones", () => {
    expect(operationsLabel(english, ['oilChange'], ['Changement de retila'])).toBe('Oil change · Changement de retila');
  });

  it('ticks a pack in one click, and unticks it once complete', () => {
    const [oil, full] = buildPackOptions(english);
    expect([oil.label, full.label]).toEqual(['Oil change', 'Full service']);
    expect(togglePack(['tires'], oil.operations)).toEqual(['tires', 'oilChange', 'oilFilter']);
    expect(togglePack(['oilChange'], full.operations)).toEqual(['oilChange', 'oilFilter', 'fuelFilter', 'airFilter', 'cabinFilter']);
    expect(togglePack(['oilChange', 'oilFilter', 'tires'], oil.operations)).toEqual(['tires']);
  });

  it("offers the school's own operations once each, most used first, then this visit's", () => {
    const used = [{ name: 'Changement de retila', uses: 3 }, { name: 'Vitres', uses: 1 }];
    expect(customOperationChoices(used, ['changement de retila', 'Climatisation']))
      .toEqual(['Changement de retila', 'Vitres', 'Climatisation']);
  });
});

describe('transport figures', () => {
  const visits = [
    { vehicleId: 'bus6', serviceDate: '2026-09-10', cost: '1570', mileage: '150000' },
    { vehicleId: 'bus7', serviceDate: '2026-11-23', cost: '700', mileage: null },
  ];
  const fills = [
    { vehicleId: 'bus6', datetime: '2026-11-01 12:00:00', totalCost: '960', liters: '80', mileageAtRefuel: '151000' },
  ];
  const entries = [...maintenanceEntries(visits), ...fuelEntries(fills)];

  it('adds the year and spreads it over the kilometres the readings cover', () => {
    expect(fleetTotals(entries)).toEqual({ maintenance: 2270, fuel: 960, liters: 80, kilometres: 1000, costPerKm: 3.23 });
    expect(fleetTotals(maintenanceEntries([visits[1]])).costPerKm).toBeNull();
  });

  it('draws every month from the first to the last, empty ones at zero', () => {
    expect(monthlyCosts(entries)).toEqual([
      { month: '2026-09', maintenance: 1570, fuel: 0 },
      { month: '2026-10', maintenance: 0, fuel: 0 },
      { month: '2026-11', maintenance: 700, fuel: 960 },
    ]);
    expect(entryMonths(['2026-09-10', '2026-11-23', '2026-11-01'])).toEqual(['2026-11', '2026-09']);
  });

  it('flags a fill-up well above its own bus\'s median, once three readings compare', () => {
    const row = (id: string, liters: number, mileage: number, previous: number) => ({ id, vehicleId: 'bus6', liters, mileageAtRefuel: mileage, previousMileage: previous });
    const rows = [row('a', 30, 1000, 900), row('b', 30, 1100, 1000), row('c', 31, 1200, 1100), row('d', 45, 1300, 1200)];
    const consumption = consumptionByRefuel(rows);
    expect(consumption(rows[0])).toEqual({ value: 30, high: false });
    expect(consumption(rows[3])).toEqual({ value: 45, high: true });
    // Two readings are not enough to call one high.
    expect(consumptionByRefuel(rows.slice(2)).call(null, rows[3]).high).toBe(false);
  });
});
