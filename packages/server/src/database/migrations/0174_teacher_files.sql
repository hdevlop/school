-- Each teacher's documents: beside the papers of their exams and assessments,
-- the files they keep themselves (lessons, worksheets, photos), and those of
-- the secretary. They are the person's from one year to the next, so no school
-- year. An uploaded file's bytes are in storage under the row's id; a lesson
-- written in the app is in "content".
CREATE TABLE IF NOT EXISTS "teacher_files" (
  "id" text PRIMARY KEY NOT NULL,
  "staff_id" text NOT NULL,
  "name" text NOT NULL,
  "extension" text NOT NULL,
  "size" integer NOT NULL,
  "content" jsonb,
  "revision" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp DEFAULT now(),
  "updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "teacher_files" ADD CONSTRAINT "teacher_files_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "teacher_files_staff_idx" ON "teacher_files" USING btree ("staff_id");
--> statement-breakpoint
-- Teachers and the secretary reach their own files only (OwnTeacherFile); the
-- principal, who holds every permission but access control, everyone's.
INSERT INTO "permissions" ("id", "name", "description", "resource", "action") VALUES
  ('school-read-teacher-files', 'read:teacher-files', 'Permission to view the files teachers keep', 'teacher-files', 'read'),
  ('school-create-teacher-files', 'create:teacher-files', 'Permission to add files to a teacher''s folder', 'teacher-files', 'create'),
  ('school-update-teacher-files', 'update:teacher-files', 'Permission to rename the files teachers keep', 'teacher-files', 'update'),
  ('school-delete-teacher-files', 'delete:teacher-files', 'Permission to delete the files teachers keep', 'teacher-files', 'delete'),
  ('school-sidebar-teacher-files', 'sidebar:teacher-files', 'Show teacher files in sidebar', 'sidebar', 'show')
ON CONFLICT ("name") DO NOTHING;
--> statement-breakpoint
-- A role whose navigation was configured in the roles screen shows only the
-- entries it holds a sidebar:<page> grant for (see 0126).
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT configured."role_id", entry."id"
FROM "role_permissions" configured
JOIN "permissions" flag ON flag."id" = configured."permission_id" AND flag."name" = 'sidebar:configured'
JOIN "roles" role ON role."id" = configured."role_id"
JOIN "permissions" entry ON entry."name" = 'sidebar:teacher-files'
WHERE role."name" IN ('admin', 'principal', 'teacher', 'secretary')
ON CONFLICT DO NOTHING;
--> statement-breakpoint
WITH added AS (
  INSERT INTO "role_permissions" ("role_id", "permission_id")
  SELECT role."id", grant_."id"
  FROM "roles" role
  JOIN "permissions" grant_ ON grant_."resource" = 'teacher-files'
  WHERE role."name" IN ('principal', 'teacher', 'secretary')
  ON CONFLICT DO NOTHING
  RETURNING "role_id"
)
-- Existing claims lack the new grants. Invalidate affected sessions once.
UPDATE "tokens" SET "status" = 'revoked', "updated_at" = now()
WHERE "status" = 'active' AND "user_id" IN (
  SELECT "id" FROM "users" WHERE "role_id" IN (SELECT "role_id" FROM added)
);
