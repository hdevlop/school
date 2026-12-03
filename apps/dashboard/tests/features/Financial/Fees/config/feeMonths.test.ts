import { describe, expect, it } from 'bun:test';
import {
  feeMonthOptions, matchesFeeMonths, owedForFeeMonths, parseFeeMonths, sortFeeMonths, unpaidFeeMonths,
} from '@/features/Financial/Fees/config/feeMonths';

// Today is 3 December; each monthly installment is 400, due on the 1st.
// December is within the 10 grace days, so not owed yet.
const month = (m: string, owed: number, overdue = owed > 0 && m < '2026-12') => ({ month: m, owed: owed.toFixed(2), overdue });
const row = (name: string, sep: number, oct: number, nov: number, dec: number) => ({
  name,
  monthBalances: [month('2026-09', sep), month('2026-10', oct), month('2026-11', nov), month('2026-12', dec), month('2027-01', 400)],
});
const ali = row('Ali', 0, 400, 400, 400);
const sara = row('Sara', 400, 0, 0, 0);
const omar = row('Omar', 0, 0, 400, 400);
const yasmine = row('Yasmine', 0, 0, 0, 400);
const karim = { name: 'Karim', monthBalances: [month('2026-09', 0), month('2026-10', 0), month('2026-11', 0), month('2026-12', 0), month('2027-01', 0)] };
const roster = [ali, sara, omar, yasmine, karim];

const names = (months: string[]) => roster.filter(student => matchesFeeMonths(student, months)).map(student => student.name);

describe('unpaid months filter', () => {
  it('lists who has not paid October, then October or November', () => {
    expect(names(['2026-10'])).toEqual(['Ali']);
    expect(names(['2026-10', '2026-11'])).toEqual(['Ali', 'Omar']);
    expect(names(['2026-09', '2026-10'])).toEqual(['Ali', 'Sara']);
  });

  it('owes only the ticked months, in cents', () => {
    expect(owedForFeeMonths(ali, ['2026-10', '2026-11'])).toBe(800);
    expect(owedForFeeMonths(omar, ['2026-10', '2026-11'])).toBe(400);
    expect(owedForFeeMonths({ monthBalances: [{ month: '2026-10', owed: '0.10' }, { month: '2026-11', owed: '0.20' }] }, ['2026-10', '2026-11'])).toBe(0.3);
    expect(owedForFeeMonths(ali, [])).toBe(0);
  });

  it('offers each month with how many students owe it and its state', () => {
    expect(feeMonthOptions(roster)).toEqual([
      { month: '2026-09', students: 1, owed: 400, state: 'overdue' },
      { month: '2026-10', students: 1, owed: 400, state: 'overdue' },
      { month: '2026-11', students: 2, owed: 800, state: 'overdue' },
      { month: '2026-12', students: 3, owed: 1200, state: 'upcoming' },
      { month: '2027-01', students: 4, owed: 1600, state: 'upcoming' },
    ]);
    expect(feeMonthOptions([karim])[0]).toEqual({ month: '2026-09', students: 0, owed: 0, state: 'paid' });
    // Lateness is the server's: more than 10 days past the due date.
    expect(feeMonthOptions([{ monthBalances: [month('2026-12', 400, true)] }])[0].state).toBe('overdue');
    // Due on 25 November and unpaid on 3 December: still within the 10 days, so not owed yet.
    expect(feeMonthOptions([{ monthBalances: [month('2026-11', 400, false)] }])[0].state).toBe('upcoming');
  });

  it('shows the months owed now, past the grace days, and one not owed yet only once ticked', () => {
    expect(unpaidFeeMonths(ali).map(balance => balance.month)).toEqual(['2026-10', '2026-11']);
    expect(unpaidFeeMonths(karim)).toEqual([]);
    expect(unpaidFeeMonths(yasmine)).toEqual([]);
    expect(unpaidFeeMonths(yasmine, ['2026-12', '2027-01']).map(balance => balance.month)).toEqual(['2026-12', '2027-01']);
  });

  it('ignores rows without month balances', () => {
    expect(matchesFeeMonths({}, ['2026-10'])).toBe(false);
    expect(feeMonthOptions([{}, { monthBalances: 'x' }])).toEqual([]);
  });

  it('keeps ticked months in order without repeats, and rejects a malformed remembered list', () => {
    expect(sortFeeMonths(['2026-11', '2026-10', '2026-11'])).toEqual(['2026-10', '2026-11']);
    expect(parseFeeMonths(['2026-11', '2026-10'])).toEqual(['2026-10', '2026-11']);
    for (const value of [null, 'x', ['2026-13'], [2026], { months: [] }]) expect(parseFeeMonths(value)).toBeUndefined();
  });
});
