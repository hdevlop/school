import { isPastOverdueGrace } from '@sms/contracts';

export const UPCOMING_STATUS_COLOR = { upcoming: 'info', due: 'warning' } as const;

// Due dates are calendar dates. Compare them with the school's business date,
// without converting through the browser's time zone or the payment date.
// An unpaid installment is owed once more than OVERDUE_GRACE_DAYS past its due
// date, when the server counts it late; until then it is still to come.
export const isInstallmentDue = (
  installment: { status: string; dueDate: string },
  businessDate: string,
) => installment.status !== 'paid' && installment.status !== 'cancelled'
  && (installment.status !== 'pending' || isPastOverdueGrace(installment.dueDate, businessDate));

/** Its due date has come, grace days or not: the payment dialog shows it without asking. */
export const hasReachedDueDate = (installment: { dueDate: string }, businessDate: string) =>
  installment.dueDate.slice(0, 10) <= businessDate;

/**
 * Unpaid and past the grace days is late, whatever status was stored: the
 * server recalculates stored statuses on payments and edits only.
 */
export const displayInstallmentStatus = (status: string, dueDate: string, businessDate: string) => (
  status === 'pending' || status === 'overdue'
    ? isPastOverdueGrace(dueDate, businessDate) ? 'overdue' : 'upcoming'
    : status
);
