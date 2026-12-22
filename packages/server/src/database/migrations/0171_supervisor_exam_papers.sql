-- A supervisor opens and prints the exam papers of the sections they
-- supervise (the exams' ownership, ExamGuards), and writes none: the read
-- grant only. The same grant opens the class tests' papers of those
-- sections and the question bank's shared questions, both read-only.
WITH added AS (
  INSERT INTO "role_permissions" ("role_id", "permission_id")
  SELECT role."id", grant_."id"
  FROM "roles" role
  JOIN "permissions" grant_ ON grant_."name" = 'read:exam-papers'
  WHERE role."name" = 'supervisor'
  ON CONFLICT DO NOTHING
  RETURNING "role_id"
)
-- Existing claims lack the new grant. Invalidate affected sessions once.
UPDATE "tokens" SET "status" = 'revoked', "updated_at" = now()
WHERE "status" = 'active' AND "user_id" IN (
  SELECT "id" FROM "users" WHERE "role_id" IN (SELECT "role_id" FROM added)
);
