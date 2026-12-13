-- Bus maintenance and fuel follow-up, as the school's paper log kept it.
--
-- Each bus gets its oil-change interval and the expiry dates of its papers,
-- for the reminders. A maintenance row becomes one garage visit (a day, the
-- odometer, what was done, the price) instead of a job planned in engine
-- hours. A refuel's driver column becomes driver_id, optional, and removing a
-- driver no longer deletes the bus's fuel history (it was ON DELETE CASCADE).
-- Existing rows are converted, none is deleted.

ALTER TABLE "vehicles" ADD COLUMN IF NOT EXISTS "oil_change_interval_km" integer DEFAULT 10000;
--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN IF NOT EXISTS "oil_change_interval_months" integer DEFAULT 6;
--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN IF NOT EXISTS "insurance_expires_on" date;
--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN IF NOT EXISTS "technical_inspection_expires_on" date;
--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN IF NOT EXISTS "tax_expires_on" date;
--> statement-breakpoint

-- Refuels: the driver, the station, the ticket and the linked expense.
ALTER TABLE "refuels" DROP CONSTRAINT IF EXISTS "refuels_operator_id_drivers_id_fk";
--> statement-breakpoint
ALTER TABLE "refuels" RENAME COLUMN "operator_id" TO "driver_id";
--> statement-breakpoint
ALTER TABLE "refuels" ALTER COLUMN "driver_id" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "refuels" ADD CONSTRAINT "refuels_driver_id_drivers_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."drivers"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "refuels" RENAME COLUMN "attendant" TO "station";
--> statement-breakpoint
ALTER TABLE "refuels" ADD COLUMN "receipt_file" text;
--> statement-breakpoint
ALTER TABLE "refuels" ADD COLUMN "expense_id" text;
--> statement-breakpoint
ALTER TABLE "refuels" ADD CONSTRAINT "refuels_expense_id_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "public"."expenses"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "refuels_vehicle_datetime_idx" ON "refuels" ("vehicle_id", "datetime");
--> statement-breakpoint

-- Maintenance: the visit's columns.
ALTER TABLE "maintenance" ADD COLUMN "driver_id" text;
--> statement-breakpoint
ALTER TABLE "maintenance" ADD CONSTRAINT "maintenance_driver_id_drivers_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."drivers"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "maintenance" ADD COLUMN "service_date" date;
--> statement-breakpoint
ALTER TABLE "maintenance" ADD COLUMN "mileage" numeric(10, 2);
--> statement-breakpoint
ALTER TABLE "maintenance" ADD COLUMN "operations" jsonb DEFAULT '[]'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "maintenance" ADD COLUMN "custom_operations" jsonb DEFAULT '[]'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "maintenance" ADD COLUMN "garage" text;
--> statement-breakpoint
ALTER TABLE "maintenance" ADD COLUMN "receipt_file" text;
--> statement-breakpoint
ALTER TABLE "maintenance" ADD COLUMN "expense_id" text;
--> statement-breakpoint
ALTER TABLE "maintenance" ADD CONSTRAINT "maintenance_expense_id_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "public"."expenses"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint

-- A planned job becomes a visit on its completion day, else its planned day,
-- else the day it was entered. Its type becomes the matching operation; a
-- scheduled or other job becomes one of the school's own operations, named by
-- its title (60 characters at most, the rest stays in the notes). Parts and a
-- status other than completed are kept in the notes, and whoever it was
-- assigned to becomes the garage.
UPDATE "maintenance" SET
  "service_date" = COALESCE("completed_at"::date, "scheduled_date", "created_at"::date, CURRENT_DATE),
  "operations" = CASE "type"::text
    WHEN 'oilChange' THEN '["oilChange"]'::jsonb
    WHEN 'filterChange' THEN '["oilFilter"]'::jsonb
    WHEN 'inspection' THEN '["technicalInspection"]'::jsonb
    WHEN 'repair' THEN '["repair"]'::jsonb
    -- A job with no type and no title was still work on the bus.
    ELSE CASE WHEN btrim("title") = '' THEN '["repair"]'::jsonb ELSE '[]'::jsonb END
  END,
  "custom_operations" = CASE
    WHEN "type"::text IN ('scheduled', 'other') AND btrim("title") <> ''
      THEN jsonb_build_array(left(regexp_replace(btrim("title"), '\s+', ' ', 'g'), 60))
    ELSE '[]'::jsonb
  END,
  "garage" = "assigned_to",
  "cost" = COALESCE("cost", 0),
  "notes" = NULLIF(concat_ws(E'\n',
    CASE WHEN "type"::text NOT IN ('scheduled', 'other') OR length(btrim("title")) > 60 THEN "title" END,
    CASE WHEN "parts_used" IS NOT NULL THEN 'Parts: ' || "parts_used" END,
    CASE WHEN "status" IS DISTINCT FROM 'completed' THEN 'Status: ' || COALESCE("status"::text, 'scheduled') END,
    "notes"
  ), '');
--> statement-breakpoint
ALTER TABLE "maintenance" ALTER COLUMN "service_date" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "maintenance" ALTER COLUMN "cost" TYPE numeric(10, 2);
--> statement-breakpoint
ALTER TABLE "maintenance" ALTER COLUMN "cost" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "maintenance" DROP COLUMN "type";
--> statement-breakpoint
ALTER TABLE "maintenance" DROP COLUMN "title";
--> statement-breakpoint
ALTER TABLE "maintenance" DROP COLUMN "status";
--> statement-breakpoint
ALTER TABLE "maintenance" DROP COLUMN "due_hours";
--> statement-breakpoint
ALTER TABLE "maintenance" DROP COLUMN "scheduled_date";
--> statement-breakpoint
ALTER TABLE "maintenance" DROP COLUMN "completed_at";
--> statement-breakpoint
ALTER TABLE "maintenance" DROP COLUMN "priority";
--> statement-breakpoint
ALTER TABLE "maintenance" DROP COLUMN "parts_used";
--> statement-breakpoint
ALTER TABLE "maintenance" DROP COLUMN "assigned_to";
--> statement-breakpoint
DROP TYPE IF EXISTS "public"."maintenanceType";
--> statement-breakpoint
DROP TYPE IF EXISTS "public"."maintenanceStatus";
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "maintenance_vehicle_date_idx" ON "maintenance" ("vehicle_id", "service_date");
