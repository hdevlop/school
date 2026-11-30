-- Class goals: the stars a section aims for over a period of a school year,
-- and the prize it wins. Its teacher sets the goal once; whoever prints the
-- star chart (a secretary, say) finds it there instead of typing it again.
CREATE TABLE IF NOT EXISTS "class_reward_goals" (
  "id" text PRIMARY KEY NOT NULL,
  "academic_year_id" text NOT NULL,
  "section_id" text NOT NULL,
  "period" text NOT NULL,
  "goal" integer NOT NULL,
  "prize" text,
  "prize_idea" text,
  "set_by" text,
  "created_at" timestamp DEFAULT now(),
  "updated_at" timestamp DEFAULT now(),
  CONSTRAINT "class_reward_goals_goal_check" CHECK ("goal" >= 1 AND "goal" <= 9999),
  CONSTRAINT "class_reward_goals_period_check" CHECK ("period" ~ '^(month:[0-9]{4}-(0[1-9]|1[0-2])|semester:[12]|year)$'),
  CONSTRAINT "class_reward_goals_prize_check" CHECK ("prize" IS NULL OR "prize_idea" IS NULL)
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "class_reward_goals" ADD CONSTRAINT "class_reward_goals_academic_year_id_academic_years_id_fk"
    FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "class_reward_goals" ADD CONSTRAINT "class_reward_goals_section_id_sections_id_fk"
    FOREIGN KEY ("section_id") REFERENCES "public"."sections"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "class_reward_goals" ADD CONSTRAINT "class_reward_goals_set_by_users_id_fk"
    FOREIGN KEY ("set_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "class_reward_goals_section_period_idx"
  ON "class_reward_goals" USING btree ("academic_year_id", "section_id", "period");
--> statement-breakpoint
-- Whoever records rewards sets their classes' goals (the validator keeps a
-- teacher to their own sections); the admin holds every permission already.
INSERT INTO "permissions" ("id", "name", "description", "resource", "action") VALUES
  ('school-update-class-goals', 'update:class-goals', 'Permission to set and remove the class goals printed on the star chart', 'class-goals', 'update')
ON CONFLICT ("name") DO NOTHING;
--> statement-breakpoint
WITH added AS (
  INSERT INTO "role_permissions" ("role_id", "permission_id")
  SELECT role."id", grant_."id"
  FROM "roles" role
  JOIN "permissions" grant_ ON grant_."name" = 'update:class-goals'
  WHERE role."id" IN (
    SELECT held."role_id" FROM "role_permissions" held
    JOIN "permissions" old ON old."id" = held."permission_id" AND old."name" = 'create:behavior-rewards'
  )
  ON CONFLICT DO NOTHING
  RETURNING "role_id"
)
-- Existing claims lack the new grant. Invalidate affected sessions once.
UPDATE "tokens" SET "status" = 'revoked', "updated_at" = now()
WHERE "status" = 'active' AND "user_id" IN (
  SELECT "id" FROM "users" WHERE "role_id" IN (SELECT "role_id" FROM added)
);
