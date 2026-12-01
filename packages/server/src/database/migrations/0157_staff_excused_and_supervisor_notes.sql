-- A justified absence ("absent justifié") is a staff attendance status of its
-- own; a pupil's mark never holds it (the API refuses it). The supervisor may
-- record the justification note on a staff mark (note:staff-attendance),
-- while status and times stay with update:staff-attendance; every role that
-- already edits staff attendance gets the note too. Additive and idempotent.
ALTER TYPE "attendanceStatus" ADD VALUE IF NOT EXISTS 'excused';
--> statement-breakpoint
INSERT INTO "permissions" ("id", "name", "description", "resource", "action")
VALUES ('perm_note_staff_attendance', 'note:staff-attendance', 'Permission to record a justification note on a staff attendance mark', 'staff-attendance', 'note')
ON CONFLICT DO NOTHING;
--> statement-breakpoint
WITH added AS (
  INSERT INTO "role_permissions" ("role_id", "permission_id")
  SELECT role."id", grant_."id"
  FROM "roles" role
  JOIN "permissions" grant_ ON grant_."name" = 'note:staff-attendance'
  WHERE role."name" = 'supervisor' OR role."id" IN (
    SELECT rp."role_id" FROM "role_permissions" rp
    JOIN "permissions" p ON p."id" = rp."permission_id"
    WHERE p."name" = 'update:staff-attendance'
  )
  ON CONFLICT DO NOTHING
  RETURNING "role_id"
)
-- Existing claims lack the new grant. Invalidate affected sessions once.
UPDATE "tokens" SET "status" = 'revoked', "updated_at" = now()
WHERE "status" = 'active' AND "user_id" IN (
  SELECT "id" FROM "users" WHERE "role_id" IN (SELECT "role_id" FROM added)
);
