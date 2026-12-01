-- Staff hours beyond the school's one arrival and departure time: each cycle
-- may set the hours of permanent staff whose first (arrival) or last
-- (departure) lesson that day is in it, and a staff member may hold extra
-- minutes in the morning (a nursing mother's hour), every day or between two dates.
ALTER TABLE "cycles" ADD COLUMN IF NOT EXISTS "staff_arrival_time" text;
--> statement-breakpoint
ALTER TABLE "cycles" ADD COLUMN IF NOT EXISTS "staff_departure_time" text;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "staff_arrival_allowances" (
  "id" text PRIMARY KEY NOT NULL,
  "staff_id" text NOT NULL,
  "minutes" integer NOT NULL,
  "start_date" date,
  "end_date" date,
  "reason" text,
  "created_at" timestamp DEFAULT now(),
  "updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "staff_arrival_allowances" ADD CONSTRAINT "staff_arrival_allowances_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "staff_arrival_allowances_staff_idx" ON "staff_arrival_allowances" USING btree ("staff_id");
