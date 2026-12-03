/** What a student still owes for the installments due in one calendar month. */
export type FeeMonthBalance = {
  /** `YYYY-MM` of the installments' due date. */
  month: string;
  /** Unpaid balance as of today, in major units; `0.00` when that month is paid. */
  owed: string;
  /** True when an installment of that month is unpaid and its due date has passed. */
  overdue: boolean;
};

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * Merges each fee's installments into one entry per month, so a student
 * charged tuition and transport in October has a single October balance.
 * Sums in cents: the balances arrive as JSON numbers.
 */
export function mergeFeeMonthBalances(perFee: unknown): FeeMonthBalance[] {
  const months = new Map<string, { cents: number; overdue: boolean }>();
  for (const installments of Array.isArray(perFee) ? perFee : []) {
    for (const installment of Array.isArray(installments) ? installments : []) {
      const month = installment?.month;
      const cents = Math.round(Number(installment?.owed) * 100);
      if (typeof month !== 'string' || !MONTH.test(month) || !Number.isFinite(cents)) continue;
      const entry = months.get(month) ?? { cents: 0, overdue: false };
      entry.cents += Math.max(cents, 0);
      entry.overdue ||= installment.overdue === true;
      months.set(month, entry);
    }
  }
  return [...months]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, { cents, overdue }]) => ({ month, owed: (cents / 100).toFixed(2), overdue: overdue && cents > 0 }));
}
