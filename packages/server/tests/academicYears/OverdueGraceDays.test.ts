import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { FeeRepository } from '../../src/modules/financial/fees/FeeRepository';
import { calculateFeeStatus, calculateInstallmentStatus } from '../../src/modules/financial/utils/recalculations';
import { buildInstallments } from '../../src/modules/financial/utils/scheduleBuilder';
import { getOverdueCutoffDateOnly } from '../../src/shared/businessDate';

// Today is 3 December 2026: December's installment (due the 1st) is not late
// until 12 December; November's (due the 1st) is.
let saved: string | undefined;
beforeEach(() => {
  saved = process.env.APP_BUSINESS_DATE;
  process.env.APP_BUSINESS_DATE = '2026-12-03';
});
afterEach(() => {
  if (saved === undefined) delete process.env.APP_BUSINESS_DATE;
  else process.env.APP_BUSINESS_DATE = saved;
});

describe('overdue after 10 grace days', () => {
  it('cuts off at today minus 10 days', () => {
    expect(getOverdueCutoffDateOnly()).toBe('2026-11-23');
  });

  it('keeps an installment pending within the 10 days, and late after them', () => {
    expect(calculateInstallmentStatus(1400, 0, '2026-12-01')).toBe('pending');
    expect(calculateInstallmentStatus(1400, 0, '2026-11-23')).toBe('pending');
    expect(calculateInstallmentStatus(1400, 0, '2026-11-22')).toBe('overdue');
    expect(calculateInstallmentStatus(1400, 0, '2026-11-01')).toBe('overdue');
  });

  it('calls a fee overdue only for an installment past the 10 days', () => {
    expect(calculateFeeStatus(1400, 0, [{ dueDate: '2026-12-01', status: 'overdue' }])).toBe('pending');
    expect(calculateFeeStatus(2800, 0, [{ dueDate: '2026-11-01', status: 'pending' }, { dueDate: '2026-12-01', status: 'pending' }])).toBe('overdue');
  });

  it('generates a schedule with only the installments past the 10 days already late', () => {
    const statuses = buildInstallments({ feeId: 'fee', netAmount: 4200, count: 3, interval: 1, start: new Date(2026, 9, 1) })
      .map(({ dueDate, status }) => [dueDate, status]);
    expect(statuses).toEqual([['2026-10-01', 'overdue'], ['2026-11-01', 'overdue'], ['2026-12-01', 'pending']]);
  });

  it('measures the fee list\'s late balance against the cutoff, not today', async () => {
    const statements: { sql: string; params: unknown[] }[] = [];
    const repo = new FeeRepository();
    (repo as any).year = { id: 'year-2026', label: '2026-2027' };
    repo.db = drizzle(async (sql, params) => {
      statements.push({ sql, params });
      // The summary reads one aggregate row; the list may be empty.
      return { rows: statements.length > 1 ? [[0, '0', 0]] : [] };
    }) as any;
    await repo.getAll(undefined, undefined, { classId: 'cp' });
    expect(statements[0].params).toContain('2026-11-23');
    await repo.getOverdueSummary();
    expect(statements[1].params).toContain('2026-11-23');
    expect(statements[1].params).not.toContain('2026-12-03');
  });
});
