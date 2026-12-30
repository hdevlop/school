-- The registrar opens and prints every exam's and assessment's paper, by class
-- in Documents or from the lists, and writes none: read grants only. In
-- Documents each person's own files stay theirs (OwnTeacherFile).
-- A role whose navigation was configured in the roles screen shows only the
-- entries it holds a sidebar:<page> grant for (see 0126).
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT configured."role_id", entry."id"
FROM "role_permissions" configured
JOIN "permissions" flag ON flag."id" = configured."permission_id" AND flag."name" = 'sidebar:configured'
JOIN "roles" role ON role."id" = configured."role_id"
JOIN "permissions" entry ON entry."name" = 'sidebar:teacher-files'
WHERE role."name" = 'registrar'
ON CONFLICT DO NOTHING;
--> statement-breakpoint
WITH added AS (
  INSERT INTO "role_permissions" ("role_id", "permission_id")
  SELECT role."id", grant_."id"
  FROM "roles" role
  JOIN "permissions" grant_ ON grant_."name" IN ('read:exam-papers', 'read:assessment-papers', 'read:teacher-files')
  WHERE role."name" = 'registrar'
  ON CONFLICT DO NOTHING
  RETURNING "role_id"
)
-- Existing claims lack the new grants. Invalidate affected sessions once.
UPDATE "tokens" SET "status" = 'revoked', "updated_at" = now()
WHERE "status" = 'active' AND "user_id" IN (
  SELECT "id" FROM "users" WHERE "role_id" IN (SELECT "role_id" FROM added)
);
