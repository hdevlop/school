-- An installment is late only once it is more than 10 days past its due date
-- (OVERDUE_GRACE_DAYS in @sms/contracts). Statuses are stored when a payment
-- or a schedule recalculates them, so the ones already marked overdue within
-- those 10 days go back to pending; the next recalculation after the grace
-- days marks them overdue again.
UPDATE "fee_installments"
SET "status" = 'pending', "updated_at" = now()
WHERE "status" = 'overdue' AND "due_date" >= CURRENT_DATE - 10;
--> statement-breakpoint
UPDATE "fees" f
SET "status" = 'pending', "updated_at" = now()
WHERE f."status" = 'overdue'
  AND NOT EXISTS (
    SELECT 1 FROM "fee_installments" i
    WHERE i."fee_id" = f."id"
      AND i."status" NOT IN ('paid', 'cancelled')
      AND i."due_date" < CURRENT_DATE - 10
  );
