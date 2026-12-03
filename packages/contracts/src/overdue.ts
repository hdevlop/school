/**
 * An installment is late ("en retard") only once it is more than this many
 * days past its due date: one due on 1 December is late from 12 December.
 */
export const OVERDUE_GRACE_DAYS = 10;

/**
 * The first due date that is not yet late on `today` (both `YYYY-MM-DD`): an
 * unpaid installment due before it is overdue. Calendar arithmetic only, so no
 * time zone moves the day.
 */
export function overdueCutoff(today: string, graceDays: number = OVERDUE_GRACE_DAYS): string {
  const date = new Date(`${today.slice(0, 10)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - graceDays);
  return date.toISOString().slice(0, 10);
}

/** Due more than OVERDUE_GRACE_DAYS days before `today`. */
export const isPastOverdueGrace = (dueDate: string, today: string) => dueDate.slice(0, 10) < overdueCutoff(today);
