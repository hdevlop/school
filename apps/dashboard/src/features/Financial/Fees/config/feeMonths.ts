/**
 * The fee list's "unpaid months" filter. Each roster row carries
 * `monthBalances`: one entry per month an installment falls due, with what is
 * still owed for it as of today. Ticking months narrows the list to the
 * students who owe any of them; it never changes the collection cards.
 */

export type FeeMonthBalance = { month: string; owed: string; overdue: boolean };

/**
 * paid: nobody owes it. overdue: an installment is more than the grace days
 * (OVERDUE_GRACE_DAYS) past its due date, the server's flag. upcoming: not
 * owed yet, a later month or one still within the grace days.
 */
export type FeeMonthState = 'paid' | 'overdue' | 'upcoming';
export type FeeMonthSummary = { month: string; students: number; owed: number; state: FeeMonthState };

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

const toCents = (value: unknown) => {
  const cents = Math.round(Number(value) * 100);
  return Number.isFinite(cents) && cents > 0 ? cents : 0;
};

export const isFeeMonth = (value: unknown): value is string => typeof value === 'string' && MONTH.test(value);

/** `YYYY-MM` of a `YYYY-MM-DD` date. */
export const monthOf = (date: string) => date.slice(0, 7);

export function feeMonthBalances(row: { monthBalances?: unknown } | null | undefined): FeeMonthBalance[] {
  const balances = row?.monthBalances;
  return Array.isArray(balances) ? balances.filter(balance => isFeeMonth(balance?.month)) : [];
}

/** What the student owes for the ticked months, in major units. */
export function owedForFeeMonths(row: { monthBalances?: unknown }, months: readonly string[]) {
  const cents = feeMonthBalances(row)
    .filter(balance => months.includes(balance.month))
    .reduce((sum, balance) => sum + toCents(balance.owed), 0);
  return cents / 100;
}

/** Owes at least one of the ticked months. */
export const matchesFeeMonths = (row: { monthBalances?: unknown }, months: readonly string[]) =>
  owedForFeeMonths(row, months) > 0;

/**
 * Months owed now, the list's "Unpaid months" badges: those more than the
 * grace days past their due date. A month not owed yet shows only once ticked.
 */
export function unpaidFeeMonths(row: { monthBalances?: unknown }, ticked: readonly string[] = []) {
  return feeMonthBalances(row).filter(balance => toCents(balance.owed) > 0
    && (balance.overdue === true || ticked.includes(balance.month)));
}

/** One option per month any listed student has an installment in, in date order, with who still owes it. */
export function feeMonthOptions(rows: readonly { monthBalances?: unknown }[]): FeeMonthSummary[] {
  const months = new Map<string, { students: number; cents: number; overdue: boolean }>();
  for (const row of rows) {
    for (const balance of feeMonthBalances(row)) {
      const entry = months.get(balance.month) ?? { students: 0, cents: 0, overdue: false };
      const cents = toCents(balance.owed);
      if (cents > 0) {
        entry.students += 1;
        entry.cents += cents;
        entry.overdue ||= balance.overdue === true;
      }
      months.set(balance.month, entry);
    }
  }
  return [...months].sort(([a], [b]) => a.localeCompare(b)).map(([month, entry]) => ({
    month,
    students: entry.students,
    owed: entry.cents / 100,
    state: entry.students === 0 ? 'paid'
      : entry.overdue ? 'overdue' : 'upcoming',
  }));
}

/** Ticked months, in month order and without repeats. */
export const sortFeeMonths = (months: readonly string[]) => [...new Set(months)].sort();

/** A remembered selection, or undefined when it is malformed. */
export function parseFeeMonths(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw) || !raw.every(isFeeMonth)) return undefined;
  return sortFeeMonths(raw);
}
