-- A teacher changes their own name, CIN, contacts and diplomas (PUT
-- /teachers/my-profile), behind a permission of its own so the roles screen can
-- take it away. The route reads the caller's own teacher record only; the
-- principal holds every permission but access control. Additive and idempotent.
INSERT INTO "permissions" ("id", "name", "description", "resource", "action") VALUES
  ('school-update-own-profile', 'update:own-profile', 'Lets a teacher change their own name, CIN, contacts and diplomas', 'own-profile', 'update')
ON CONFLICT ("name") DO NOTHING;
--> statement-breakpoint
WITH added AS (
  INSERT INTO "role_permissions" ("role_id", "permission_id")
  SELECT role."id", grant_."id"
  FROM "roles" role
  JOIN "permissions" grant_ ON grant_."name" = 'update:own-profile'
  WHERE role."name" IN ('principal', 'teacher')
  ON CONFLICT DO NOTHING
  RETURNING "role_id"
)
-- Existing claims lack the new grant. Invalidate affected sessions once.
UPDATE "tokens" SET "status" = 'revoked', "updated_at" = now()
WHERE "status" = 'active' AND "user_id" IN (
  SELECT "id" FROM "users" WHERE "role_id" IN (SELECT "role_id" FROM added)
);
