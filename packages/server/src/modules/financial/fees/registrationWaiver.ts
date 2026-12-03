/**
 * A student who has paid at least REGISTRATION_WAIVER_PAID_MONTHS months of the year's tuition owes
 * no registration fee: what is still unpaid of it is waived, recorded as a
 * reduction in `fees.registration_waiver` so the rule can take it back if the
 * paid months fall below the threshold again (a payment cancelled). What was
 * already paid of the registration fee stays paid: no refund, no credit.
 */
import { REGISTRATION_WAIVER_PAID_MONTHS } from '@sms/contracts';

export { REGISTRATION_WAIVER_PAID_MONTHS };

/** The months one paid tuition installment covers, by the fee's schedule. */
export const TUITION_MONTHS_PER_INSTALLMENT: Record<string, number> = {
  quarterly: 3,
  semester: 6,
  annually: 12,
};

export type RegistrationWaiverState = {
  /** Tuition months fully paid in the registration fee's year. */
  tuitionPaidMonths: number;
  /** The registration installment's amount as stored, after any waiver. */
  installmentCents: number;
  /** What has been paid of that installment. */
  paidCents: number;
  /** What the rule waives now. */
  waiverCents: number;
};

/** What the rule should waive: the unpaid rest of the fee once the year qualifies, otherwise nothing. */
export function registrationWaiverCents({ tuitionPaidMonths, installmentCents, paidCents, waiverCents }: RegistrationWaiverState) {
  if (tuitionPaidMonths < REGISTRATION_WAIVER_PAID_MONTHS) return 0;
  const chargedCents = installmentCents + waiverCents;
  return Math.max(0, chargedCents - Math.max(0, paidCents));
}
