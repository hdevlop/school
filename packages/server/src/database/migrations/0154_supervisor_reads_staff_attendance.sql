-- The supervisor (surveillant général) sees staff attendance, read-only: the
-- register, each person's arrival and departure, and the fingerprint device's
-- list. Marking and linking stay with update:staff-attendance. Additive and
-- idempotent.
WITH added AS (
  INSERT INTO "role_permissions" ("role_id", "permission_id")
  SELECT role."id", grant_."id"
  FROM "roles" role
  JOIN "permissions" grant_ ON grant_."name" = 'read:staff-attendance'
  WHERE role."name" = 'supervisor'
  ON CONFLICT DO NOTHING
  RETURNING "role_id"
)
-- Existing claims lack the new grant. Invalidate affected sessions once.
UPDATE "tokens" SET "status" = 'revoked', "updated_at" = now()
WHERE "status" = 'active' AND "user_id" IN (
  SELECT "id" FROM "users" WHERE "role_id" IN (SELECT "role_id" FROM added)
);
