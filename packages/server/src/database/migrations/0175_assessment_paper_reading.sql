-- Opening an assessment's paper gets a permission of its own, apart from the
-- exams' papers. Every role that opens papers keeps both; the secretary opens
-- and prints the assessments' only, and writes none.
INSERT INTO "permissions" ("id", "name", "description", "resource", "action") VALUES
  ('school-read-assessment-papers', 'read:assessment-papers', 'Permission to open and print the papers of the assessments one may see, without the exams''', 'assessment-papers', 'read')
ON CONFLICT ("name") DO NOTHING;
--> statement-breakpoint
WITH added AS (
  INSERT INTO "role_permissions" ("role_id", "permission_id")
  SELECT role."id", grant_."id"
  FROM "roles" role
  JOIN "permissions" grant_ ON grant_."name" = 'read:assessment-papers'
  WHERE role."name" = 'secretary' OR EXISTS (
    SELECT 1 FROM "role_permissions" held
    JOIN "permissions" papers ON papers."id" = held."permission_id" AND papers."name" = 'read:exam-papers'
    WHERE held."role_id" = role."id"
  )
  ON CONFLICT DO NOTHING
  RETURNING "role_id"
)
-- Existing claims lack the new grant. Invalidate affected sessions once.
UPDATE "tokens" SET "status" = 'revoked', "updated_at" = now()
WHERE "status" = 'active' AND "user_id" IN (
  SELECT "id" FROM "users" WHERE "role_id" IN (SELECT "role_id" FROM added)
);
