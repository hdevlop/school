-- Gate-duty rosters ("gardes"): who watches pupils arrive and leave, each day,
-- for each group of levels, with staff taking turns week by week in a cell.
CREATE TABLE IF NOT EXISTS "duty_rosters" (
  "id" text PRIMARY KEY NOT NULL,
  "academic_year" text NOT NULL,
  "name" text NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "groups" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "rotation_starts_on" date,
  "created_at" timestamp DEFAULT now(),
  "updated_at" timestamp DEFAULT now(),
  CONSTRAINT "duty_rosters_groups_array_check" CHECK (jsonb_typeof("groups") = 'array')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "duty_rosters_year_name_unique" ON "duty_rosters" USING btree ("academic_year","name");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "duty_roster_days" (
  "id" text PRIMARY KEY NOT NULL,
  "roster_id" text NOT NULL,
  "day_of_week" "routineDay" NOT NULL,
  "entry_start" time,
  "entry_end" time,
  "exit_start" time,
  "exit_end" time,
  "created_at" timestamp DEFAULT now(),
  "updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "duty_roster_days" ADD CONSTRAINT "duty_roster_days_roster_id_duty_rosters_id_fk" FOREIGN KEY ("roster_id") REFERENCES "public"."duty_rosters"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "duty_roster_days_roster_day_unique" ON "duty_roster_days" USING btree ("roster_id","day_of_week");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "duty_roster_turns" (
  "id" text PRIMARY KEY NOT NULL,
  "roster_id" text NOT NULL,
  "day_of_week" "routineDay" NOT NULL,
  "group_id" text NOT NULL,
  "position" integer NOT NULL,
  "staff_id" text NOT NULL,
  "created_at" timestamp DEFAULT now(),
  "updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "duty_roster_turns" ADD CONSTRAINT "duty_roster_turns_roster_id_duty_rosters_id_fk" FOREIGN KEY ("roster_id") REFERENCES "public"."duty_rosters"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "duty_roster_turns" ADD CONSTRAINT "duty_roster_turns_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "duty_roster_turns_cell_position_unique" ON "duty_roster_turns" USING btree ("roster_id","day_of_week","group_id","position");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "duty_roster_turns_roster_idx" ON "duty_roster_turns" USING btree ("roster_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "duty_roster_turns_staff_idx" ON "duty_roster_turns" USING btree ("staff_id");
