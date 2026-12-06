-- The exam builder writes an exam's paper on the exam: the draft every save
-- replaces, and the version last published, which the staff print. A paper
-- changed since it was published shows "Publié · modifié" until published
-- again. Pupils and families never read either.
ALTER TABLE "exams" ADD COLUMN IF NOT EXISTS "paper" jsonb;
--> statement-breakpoint
ALTER TABLE "exams" ADD COLUMN IF NOT EXISTS "published_paper" jsonb;
--> statement-breakpoint
ALTER TABLE "exams" ADD COLUMN IF NOT EXISTS "paper_updated_at" timestamp;
--> statement-breakpoint
ALTER TABLE "exams" ADD COLUMN IF NOT EXISTS "paper_published_at" timestamp;
--> statement-breakpoint
-- Who writes papers: a teacher for their own exams (the exams' ownership), the
-- principal for every exam. Publishing is an edit (0075), so it is the same grant.
INSERT INTO "permissions" ("id", "name", "description", "resource", "action") VALUES
  ('school-read-exam-papers', 'read:exam-papers', 'Permission to open exam papers in the exam builder and print them: a teacher''s own exams, every exam school-wide', 'exam-papers', 'read'),
  ('school-update-exam-papers', 'update:exam-papers', 'Permission to write and publish exam papers in the exam builder: a teacher''s own exams, every exam school-wide', 'exam-papers', 'update')
ON CONFLICT ("name") DO NOTHING;
--> statement-breakpoint
WITH added AS (
  INSERT INTO "role_permissions" ("role_id", "permission_id")
  SELECT role."id", grant_."id"
  FROM "roles" role
  JOIN "permissions" grant_ ON grant_."name" IN ('read:exam-papers', 'update:exam-papers')
  WHERE role."name" IN ('principal', 'teacher')
  ON CONFLICT DO NOTHING
  RETURNING "role_id"
)
-- Existing claims lack the new grants. Invalidate affected sessions once.
UPDATE "tokens" SET "status" = 'revoked', "updated_at" = now()
WHERE "status" = 'active' AND "user_id" IN (
  SELECT "id" FROM "users" WHERE "role_id" IN (SELECT "role_id" FROM added)
);
