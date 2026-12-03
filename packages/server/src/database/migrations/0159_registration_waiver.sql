-- A student who has paid at least 8 months of the year's tuition owes no
-- registration fee (fees/registrationWaiver.ts). The waived part is recorded
-- apart from staff discounts so the rule can take it back if the paid months
-- fall below 8 again.
ALTER TABLE "fees" ADD COLUMN IF NOT EXISTS "registration_waiver" numeric(10, 2) DEFAULT '0' NOT NULL;
--> statement-breakpoint
-- Students who already qualify: the unpaid rest of their registration fee is
-- waived now, as the rule does after a payment. Paid amounts stay as they are.
WITH tuition AS (
  SELECT f.student_id, f.academic_year,
    sum(CASE f.schedule::text WHEN 'quarterly' THEN 3 WHEN 'semester' THEN 6 WHEN 'annually' THEN 12 ELSE 1 END) AS months
  FROM fees f
  JOIN fee_types ft ON ft.id = f.fee_type_id AND ft.category = 'tuition'
  JOIN fee_installments i ON i.fee_id = f.id AND i.status = 'paid'
  GROUP BY f.student_id, f.academic_year
),
target AS (
  SELECT f.id AS fee_id, i.id AS installment_id, i.amount - coalesce(i.paid_amount, 0) AS waiver
  FROM fees f
  JOIN fee_types ft ON ft.id = f.fee_type_id AND ft.category = 'registration'
  JOIN tuition t ON t.student_id = f.student_id AND t.academic_year = f.academic_year AND t.months >= 8
  JOIN fee_installments i ON i.fee_id = f.id AND i.status <> 'cancelled'
  WHERE f.schedule <> 'occasional'
    AND f.registration_waiver = 0
    AND i.amount > coalesce(i.paid_amount, 0)
    AND (SELECT count(*) FROM fee_installments o WHERE o.fee_id = f.id AND o.status <> 'cancelled') = 1
),
waived_installments AS (
  UPDATE fee_installments i
  SET amount = i.amount - t.waiver, status = 'paid', updated_at = now()
  FROM target t
  WHERE i.id = t.installment_id
  RETURNING i.id
)
UPDATE fees f
SET registration_waiver = t.waiver,
  discount_amount = coalesce(f.discount_amount, 0) + t.waiver,
  net_amount = greatest(f.net_amount - t.waiver, 0),
  status = 'paid',
  updated_at = now()
FROM target t
WHERE f.id = t.fee_id;
