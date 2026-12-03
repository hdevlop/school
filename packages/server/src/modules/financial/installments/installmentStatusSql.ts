import { sql } from 'drizzle-orm';
import { feeInstallments } from '../../../database/schema';
import { getOverdueCutoffDateOnly } from '../../../shared/businessDate';

type InstallmentStatus = typeof feeInstallments.$inferSelect.status;

/**
 * An installment's status as of today. The stored one is recalculated on
 * payments and edits only, with no daily job: an unpaid installment that
 * passed the grace days (OVERDUE_GRACE_DAYS) since then still reads
 * 'pending'. Reads show the status its due date gives today instead.
 */
export const installmentStatusToday = () => sql<InstallmentStatus>`(CASE
  WHEN ${feeInstallments.status} = 'pending' AND ${feeInstallments.dueDate} < ${getOverdueCutoffDateOnly()}::date THEN 'overdue'
  WHEN ${feeInstallments.status} = 'overdue' AND ${feeInstallments.dueDate} >= ${getOverdueCutoffDateOnly()}::date THEN 'pending'
  ELSE ${feeInstallments.status}::text
END)`;
