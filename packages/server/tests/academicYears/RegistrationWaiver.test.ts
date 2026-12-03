import 'reflect-metadata';
import { describe, expect, it } from 'bun:test';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { FeeRepository } from '../../src/modules/financial/fees/FeeRepository';
import { FeeService } from '../../src/modules/financial/fees/FeeService';
import { REGISTRATION_WAIVER_PAID_MONTHS, registrationWaiverCents } from '../../src/modules/financial/fees/registrationWaiver';

describe('registration waiver rule', () => {
  it('waives the unpaid registration fee from the eighth paid tuition month', () => {
    expect(REGISTRATION_WAIVER_PAID_MONTHS).toBe(8);
    expect(registrationWaiverCents({ tuitionPaidMonths: 7, installmentCents: 110000, paidCents: 0, waiverCents: 0 })).toBe(0);
    expect(registrationWaiverCents({ tuitionPaidMonths: 8, installmentCents: 110000, paidCents: 0, waiverCents: 0 })).toBe(110000);
  });

  it('waives only what is still unpaid, and nothing of a fee already paid', () => {
    expect(registrationWaiverCents({ tuitionPaidMonths: 10, installmentCents: 110000, paidCents: 50000, waiverCents: 0 })).toBe(60000);
    expect(registrationWaiverCents({ tuitionPaidMonths: 10, installmentCents: 110000, paidCents: 110000, waiverCents: 0 })).toBe(0);
  });

  it('keeps a waiver already given, and takes it back below eight months', () => {
    expect(registrationWaiverCents({ tuitionPaidMonths: 10, installmentCents: 0, paidCents: 0, waiverCents: 110000 })).toBe(110000);
    expect(registrationWaiverCents({ tuitionPaidMonths: 7, installmentCents: 0, paidCents: 0, waiverCents: 110000 })).toBe(0);
  });
});

type State = {
  feeId: string; academicYear: string; netAmount: string; discountAmount: string; registrationWaiver: string;
  installmentId: string; installmentAmount: string; installmentPaid: string; installments: number; tuitionPaidMonths: number;
};

/** One registration fee of 1100 with its one installment, kept in memory. */
function harness(initial: Partial<State> = {}) {
  const state: State = {
    feeId: 'reg-1', academicYear: '2026-2027', netAmount: '1100.00', discountAmount: '0.00', registrationWaiver: '0.00',
    installmentId: 'inst-1', installmentAmount: '1100.00', installmentPaid: '0.00', installments: 1, tuitionPaidMonths: 10,
    ...initial,
  };
  const audits: { action: string; metadata: unknown }[] = [];
  const locks: string[] = [];
  const service = new FeeService(
    {
      getRegistrationWaiverStates: async () => [{ ...state }],
      getByIdAllYears: async () => ({ id: state.feeId }),
      updateAllYears: async (_id: string, data: Partial<State>) => { Object.assign(state, data); },
    } as any,
    {} as any,
    {
      lockFeeSchedule: async (id: string) => { locks.push(id); },
      setAmount: async (_id: string, amount: string) => { state.installmentAmount = amount; },
      recalculate: async () => {},
    } as any,
    {} as any, {} as any, {} as any,
    { record: async (entry: { action: string; metadata: unknown }) => { audits.push(entry); } } as any,
    {} as any, {} as any,
  );
  service.recalculate = async (id: string) => ({ id, netAmount: state.netAmount }) as any;
  return { service, state, audits, locks };
}

describe('applying the registration waiver', () => {
  it('records the waiver as a reduction, leaves nothing to pay, and changes nothing on a second run', async () => {
    const h = harness();
    const changed = await h.service.applyRegistrationWaivers('student-1', 'actor-1');
    expect(changed).toEqual([{ id: 'reg-1', netAmount: '0.00' }]);
    expect(h.state).toMatchObject({ registrationWaiver: '1100.00', discountAmount: '1100.00', netAmount: '0.00', installmentAmount: '0.00' });
    expect(h.locks).toEqual(['reg-1']);
    expect(h.audits).toEqual([{
      entityType: 'fee', entityId: 'reg-1', action: 'fee.registrationWaived', actorId: 'actor-1',
      before: { id: 'reg-1' }, after: { id: 'reg-1', netAmount: '0.00' },
      metadata: { tuitionPaidMonths: 10, threshold: 8, waiver: '1100.00' },
    }] as any);

    expect(await h.service.applyRegistrationWaivers('student-1')).toEqual([]);
    expect(h.audits).toHaveLength(1);
  });

  it('keeps a staff discount and waives only the rest', async () => {
    const h = harness({ netAmount: '900.00', discountAmount: '200.00', installmentAmount: '900.00', installmentPaid: '300.00' });
    await h.service.applyRegistrationWaivers('student-1');
    expect(h.state).toMatchObject({ registrationWaiver: '600.00', discountAmount: '800.00', netAmount: '300.00', installmentAmount: '300.00' });
  });

  it('gives the fee back when a cancelled payment leaves fewer than eight paid months', async () => {
    const h = harness({
      tuitionPaidMonths: 7, netAmount: '0.00', discountAmount: '1100.00', registrationWaiver: '1100.00', installmentAmount: '0.00',
    });
    await h.service.applyRegistrationWaivers('student-1');
    expect(h.state).toMatchObject({ registrationWaiver: '0.00', discountAmount: '0.00', netAmount: '1100.00', installmentAmount: '1100.00' });
    expect(h.audits.map(entry => entry.action)).toEqual(['fee.registrationWaiverRemoved']);
  });

  it('leaves a registration fee already paid, and one of a year not yet qualifying, as they are', async () => {
    for (const initial of [{ installmentPaid: '1100.00' }, { tuitionPaidMonths: 5 }]) {
      const h = harness(initial);
      expect(await h.service.applyRegistrationWaivers('student-1')).toEqual([]);
      expect(h.state).toMatchObject({ registrationWaiver: '0.00', netAmount: '1100.00', installmentAmount: '1100.00' });
    }
  });
});

describe('registration waiver query', () => {
  it('counts the paid tuition months of each year, by schedule, beside each registration fee and its live installments', async () => {
    const statements: string[] = [];
    const repo = new FeeRepository();
    repo.db = drizzle(async (sql) => {
      statements.push(sql);
      return { rows: [] };
    }) as any;
    await repo.getRegistrationWaiverStates('student-1');
    const [sql] = statements;
    expect(sql).toContain(`"fee_types"."category" = $`);
    expect(sql).toContain(`CASE "fees"."schedule"::text WHEN 'quarterly' THEN 3 WHEN 'semester' THEN 6 WHEN 'annually' THEN 12 ELSE 1 END`);
    expect(sql).toContain(`"fee_installments"."status" = $`);
    expect(sql).toContain(`"fee_installments"."status" <> $`);
    expect(sql).toContain(`count(*) OVER (PARTITION BY "fees"."id")`);
  });
});
