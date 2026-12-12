export type FeePaymentDateFilters = { dateFrom?: string; dateTo?: string };

/** Selected fee year's collections and overdue balances, in major currency units. */
export type FeeSummary = {
  collected: string;
  cash: string;
  check: string;
  bankTransfer: string;
  bankDeposit: string;
  tpe: string;
  overdue: string;
};

/**
 * What the selected fee year collected in a payment period, for the payment
 * report. Amounts are allocations to that year's fees, in major units, the
 * same money as `FeeSummary.collected`: completed payments settled by today.
 * `notCollected` is the rest of the period's receipts, by status: awaiting
 * (`pending`, `deposited`, or completed but settling later, reported as
 * `pending`), or bounced, failed, refunded and voided.
 */
export type FeePaymentReport = {
  byMethod: { method: string; payments: number; amount: string }[];
  byDay: { date: string; method: string; amount: string }[];
  byFeeType: { name: string; labels: Record<string, string> | null; amount: string }[];
  notCollected: { status: string; payments: number; amount: string }[];
};
