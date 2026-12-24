import { describe, expect, it } from 'bun:test';
import { schoolI18n } from '@sms/contracts/locales';
import { buildFuelReport, percentChange, previousMonthOf, type FuelReportFill } from '@/features/Fleet/config/fuelReport';
import { buildFuelReportDocument } from '@/features/Fleet/config/fuelReportDocument';

let next = 0;
const fill = (day: string, reading: number | null, liters: number, extra: Partial<FuelReportFill> & { bus?: string } = {}): FuelReportFill => {
  const { bus = 'Bus 1', ...rest } = extra;
  next += 1;
  return {
    id: `f${next}`, vehicleId: bus, datetime: `${day} 12:00:00`, liters: String(liters), totalCost: String(liters * 12),
    voucherNumber: null, mileageAtRefuel: reading == null ? null : String(reading), previousMileage: null, hasReceipt: true,
    vehicle: { id: bus, name: bus, licensePlate: '1-A-1' }, driver: null, ...rest,
  };
};
const november = (fills: FuelReportFill[], vehicleId?: string) => buildFuelReport(fills, { month: '2026-11', vehicleId });
const kinds = (report: ReturnType<typeof november>) => report.checks.map((check) => check.kind);

describe('monthly fuel report', () => {
  it('counts each distance in the month of the fill-up that ends it, and compares with the month before', () => {
    const report = november([
      fill('2026-10-01', 1000, 50), fill('2026-10-20', 1500, 100),
      fill('2026-11-05', 2000, 110), fill('2026-11-20', 2500, 130),
      fill('2026-12-02', 3000, 100),
    ]);
    expect(report.totals).toEqual({ fillUps: 2, liters: 240, cost: 2880, kilometres: 1000, per100Km: 24, costPerKm: 2.88, unmeasured: 0 });
    expect(report.previous).toMatchObject({ liters: 150, kilometres: 500, per100Km: 20, unmeasured: 1 });
    expect(report.buses).toHaveLength(1);
    expect(report.buses[0].change).toBe(20);
    expect(report.checks).toEqual([]);
  });

  it("starts from the last reading of the year before, which only the server's previousMileage holds", () => {
    expect(november([fill('2026-11-05', 1500, 100, { previousMileage: '1000' })]).totals).toMatchObject({ kilometres: 500, per100Km: 20 });
  });

  it('adds the litres of a fill-up without a reading to the distance they covered', () => {
    const report = november([fill('2026-11-01', 1000, 50), fill('2026-11-08', null, 60), fill('2026-11-15', 1500, 40)]);
    expect(report.totals).toMatchObject({ liters: 150, kilometres: 500, per100Km: 20, unmeasured: 1 });
    expect(kinds(report)).toEqual(['noReading']);
  });

  it('measures two fill-ups of one day one after the other', () => {
    // The server gives both the reading of an earlier day.
    const report = november([
      fill('2026-11-10', 1300, 60, { previousMileage: '1000' }), fill('2026-11-10', 1100, 20, { previousMileage: '1000' }),
    ]);
    expect(report.totals).toMatchObject({ kilometres: 300, liters: 80 });
  });

  it('counts no distance around a reading that goes down', () => {
    const report = november([
      fill('2026-11-01', 1000, 50), fill('2026-11-05', 1500, 100), fill('2026-11-10', 200, 100),
      fill('2026-11-15', 2500, 100), fill('2026-11-20', 3000, 100),
    ]);
    expect(report.totals).toMatchObject({ kilometres: 500, per100Km: 20, unmeasured: 4 });
    expect(report.checks).toMatchObject([{ kind: 'lowerReading', rows: [{ reading: 200 }] }]);
  });

  it("flags a fill-up well above the bus's usual over the year", () => {
    const report = november([
      fill('2026-09-01', 1000, 50), fill('2026-09-15', 1500, 100), fill('2026-10-01', 2000, 100), fill('2026-11-01', 2500, 100),
      fill('2026-11-15', 3000, 150),
    ]);
    expect(report.checks).toMatchObject([{ kind: 'high', rows: [{ per100Km: 30 }] }]);
    expect(report.buses[0].high).toBe(true);
  });

  it('leaves an unpriced distance out of the cost per km, and lists what is missing', () => {
    const report = november([
      fill('2026-11-01', 1500, 100, { previousMileage: '1000' }), fill('2026-11-10', 2000, 100, { totalCost: null, hasReceipt: false }),
    ]);
    expect(report.totals).toMatchObject({ cost: 1200, kilometres: 1000, costPerKm: 2.4 });
    expect(kinds(report)).toEqual(['noPrice', 'noTicket']);
  });

  it('keeps buses apart, in number order, and reports one alone', () => {
    const fills = [
      fill('2026-11-01', 9000, 40, { bus: 'Bus 10', previousMileage: '8800' }), fill('2026-11-02', 1500, 100, { bus: 'Bus 2', previousMileage: '1000' }),
    ];
    expect(november(fills).buses.map((bus) => [bus.name, bus.kilometres])).toEqual([['Bus 2', 500], ['Bus 10', 200]]);
    expect(november(fills, 'Bus 2').totals).toMatchObject({ fillUps: 1, kilometres: 500 });
  });

  it('steps back over the new year and compares only with something', () => {
    expect(previousMonthOf('2027-01')).toBe('2026-12');
    expect(percentChange(12, 0)).toBeNull();
    expect(percentChange(12, null)).toBeNull();
    expect(percentChange(9, 12)).toBe(-25);
  });
});

describe('printed sheet', () => {
  const sheet = (language: string, singleBus: boolean, inProgress = false) => {
    const fills = [
      fill('2026-10-10', 1000, 100, { previousMileage: '500' }), fill('2026-11-05', 1500, 110, { hasReceipt: false }),
      fill('2026-11-09', null, 30, { vehicle: { id: 'Bus 1', name: '<b>Bus</b>', licensePlate: '"x"' }, driver: { id: 'd', name: '<i>Ali</i>' } }),
    ];
    return buildFuelReportDocument(november(fills), {
      language, singleBus, inProgress, t: (key, params) => schoolI18n.translate(language as 'en', key as never, params as never),
      title: 'Fuel', date: 'November', details: [], columns: [], school: { name: 'School', contact: [] }, totalLabel: 'Total', signature: 'Signature',
      assetOrigin: 'http://localhost', accent: { color: '#123456', foreground: '#fff' }, previousMonthLabel: 'October',
      number: (value, digits = 0) => value.toFixed(digits), money: (value) => value.toFixed(2), day: (value) => value,
    });
  };

  it('has every label in every language, for both sheets', () => {
    for (const language of ['en', 'fr', 'ar', 'es']) for (const single of [true, false]) {
      expect(sheet(language, single)).not.toMatch(/fleet\.|\{\{|undefined|NaN/);
    }
    expect(sheet('ar', false)).toContain('dir="rtl"');
  });

  it('escapes what people typed', () => {
    const html = sheet('en', true);
    expect(html).not.toContain('<i>Ali</i>');
    expect(html).toContain('&lt;i&gt;Ali&lt;/i&gt;');
    expect(sheet('en', false)).not.toContain('<b>Bus</b>');
  });

  it('compares a finished month only', () => {
    expect(sheet('en', false)).toContain('vs October');
    expect(sheet('en', false, true)).not.toContain('vs October');
  });
});
