-- "Diagnose" (Preferences): a person whose app feels slow runs a check on
-- their own device and sends the result to the administration. Each report
-- keeps who sent it, what the check concluded and the few numbers the admin
-- list shows as columns; the rest is the report as sent. Reports belong to
-- the installation, not to an academic year.
CREATE TABLE IF NOT EXISTS "diagnostic_reports" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text REFERENCES "users"("id") ON DELETE SET NULL,
  "findings" jsonb NOT NULL,
  "page" text NOT NULL,
  "ping_ms" integer,
  "download_kbps" integer,
  "report" jsonb NOT NULL,
  "created_at" timestamp DEFAULT now(),
  "updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "diagnostic_reports_created_idx" ON "diagnostic_reports" ("created_at");
--> statement-breakpoint
-- Sending a report needs sign-in only. Reading and deleting them are new
-- permissions: the admin holds them through its full grant, the principal
-- (everything but access control) is given them here, and the roles screen
-- gives them to anyone else who follows up on slow devices.
INSERT INTO "permissions" ("id", "name", "description", "resource", "action") VALUES
  ('school-read-diagnostics', 'read:diagnostics', 'Permission to read the device diagnostic reports people send from Preferences', 'diagnostics', 'read'),
  ('school-delete-diagnostics', 'delete:diagnostics', 'Permission to delete device diagnostic reports', 'diagnostics', 'delete')
ON CONFLICT ("name") DO NOTHING;
--> statement-breakpoint
WITH added AS (
  INSERT INTO "role_permissions" ("role_id", "permission_id")
  SELECT role."id", grant_."id"
  FROM "roles" role
  JOIN "permissions" grant_ ON grant_."name" IN ('read:diagnostics', 'delete:diagnostics')
  WHERE role."name" = 'principal'
  ON CONFLICT DO NOTHING
  RETURNING "role_id"
)
-- Existing claims lack the new grants. Invalidate affected sessions once.
UPDATE "tokens" SET "status" = 'revoked', "updated_at" = now()
WHERE "status" = 'active' AND "user_id" IN (
  SELECT "id" FROM "users" WHERE "role_id" IN (SELECT "role_id" FROM added)
);
--> statement-breakpoint
-- A role whose navigation was configured in the roles screen shows only the
-- entries it holds a sidebar:<page> grant for (see 0126). Give the entry to
-- those of the roles that read reports; the page still asks for
-- read:diagnostics. A role without a configured sidebar shows it already.
INSERT INTO "permissions" ("id", "name", "description", "resource", "action") VALUES
  ('school-sidebar-diagnostics', 'sidebar:diagnostics', 'Show diagnostics in sidebar', 'sidebar', 'show')
ON CONFLICT ("name") DO NOTHING;
--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT configured."role_id", entry."id"
FROM "role_permissions" configured
JOIN "permissions" flag ON flag."id" = configured."permission_id" AND flag."name" = 'sidebar:configured'
JOIN "roles" role ON role."id" = configured."role_id"
JOIN "permissions" entry ON entry."name" = 'sidebar:diagnostics'
WHERE role."name" IN ('admin', 'principal')
ON CONFLICT DO NOTHING;
