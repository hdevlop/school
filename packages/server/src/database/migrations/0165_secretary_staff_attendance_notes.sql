-- The secretary receives the papers an absent teacher or staff member sends
-- (a medical certificate, a letter) and records them: they see staff
-- attendance (read:staff-attendance) and note a justification on a mark
-- (note:staff-attendance), which turns an absence into an excused one.
-- Marking and times stay with update:staff-attendance. Additive and idempotent.
WITH added AS (
  INSERT INTO "role_permissions" ("role_id", "permission_id")
  SELECT role."id", grant_."id"
  FROM "roles" role
  JOIN "permissions" grant_ ON grant_."name" IN ('read:staff-attendance', 'note:staff-attendance')
  WHERE role."name" = 'secretary'
  ON CONFLICT DO NOTHING
  RETURNING "role_id"
)
-- Existing claims lack the new grants. Invalidate affected sessions once.
UPDATE "tokens" SET "status" = 'revoked', "updated_at" = now()
WHERE "status" = 'active' AND "user_id" IN (
  SELECT "id" FROM "users" WHERE "role_id" IN (SELECT "role_id" FROM added)
);
