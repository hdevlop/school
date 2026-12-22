import { describe, expect, it } from 'bun:test';
import { yearsAheadISODate } from '@/lib/utils';
import { LICENSE_YEARS_AHEAD } from '@/features/Drivers/config/driverSchemas';
import { VEHICLE_PAPER_YEARS_AHEAD } from '@/features/Vehicles/config/vehicleSchemas';

describe('a date picked in the years ahead', () => {
  it('runs to the last day of the year that many years from now', () => {
    expect(yearsAheadISODate(20, new Date(2026, 11, 16))).toBe('2046-12-31');
    expect(yearsAheadISODate(0, new Date(2026, 0, 1))).toBe('2026-12-31');
  });

  it('lets a licence expire beyond its ten years of validity', () => {
    expect(LICENSE_YEARS_AHEAD).toBeGreaterThanOrEqual(10);
  });

  it('lets a vehicle paper expire after the current year', () => {
    expect(VEHICLE_PAPER_YEARS_AHEAD).toBeGreaterThanOrEqual(1);
  });
});
