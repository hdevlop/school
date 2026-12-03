import { describe, expect, it } from 'bun:test';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { FeeRepository } from '../../src/modules/financial/fees/FeeRepository';
import { mergeFeeMonthBalances } from '../../src/modules/financial/fees/feeMonthBalances';

describe('fee month balances', () => {
  it('merges every fee into one balance per month, in month order, summing in cents', () => {
    const tuition = [
      { month: '2026-10', owed: 400, overdue: true },
      { month: '2026-09', owed: 0, overdue: false },
      { month: '2026-12', owed: 400.1, overdue: false },
    ];
    const transport = [
      { month: '2026-10', owed: 150.2, overdue: true },
      { month: '2026-12', owed: 0.2, overdue: false },
    ];
    expect(mergeFeeMonthBalances([tuition, transport])).toEqual([
      { month: '2026-09', owed: '0.00', overdue: false },
      { month: '2026-10', owed: '550.20', overdue: true },
      { month: '2026-12', owed: '400.30', overdue: false },
    ]);
  });

  it('keeps a paid month so the strip can show it, and never calls a paid month overdue', () => {
    expect(mergeFeeMonthBalances([[{ month: '2026-09', owed: 0, overdue: true }]]))
      .toEqual([{ month: '2026-09', owed: '0.00', overdue: false }]);
  });

  it('ignores fees without installments and malformed entries', () => {
    expect(mergeFeeMonthBalances(null)).toEqual([]);
    expect(mergeFeeMonthBalances([null, [], [{ month: '2026-13', owed: 1 }, { month: '2026-10', owed: 'x' }, { owed: 5 }]])).toEqual([]);
  });

  it('reads each fee installment month with its balance as of today, cancelled installments excluded', async () => {
    const statements: string[] = [];
    const repo = new FeeRepository();
    (repo as any).year = { id: 'year-2026', label: '2026-2027' };
    repo.db = drizzle(async (sql) => {
      statements.push(sql);
      return { rows: [] };
    }) as any;
    await repo.getAll(undefined, undefined, { classId: 'cp' });
    const [sql] = statements;
    expect(sql).toContain(`to_char("due_date", 'YYYY-MM')`);
    expect(sql).toContain(`'owed', "installment_left"`);
    expect(sql).toContain('json_agg("fee_due_months") filter (where "fee_due_months" is not null)');
    expect(sql).toContain(`"fee_installments"."status" != 'cancelled'`);
  });
});
