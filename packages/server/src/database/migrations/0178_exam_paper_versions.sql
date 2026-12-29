-- A paper's earlier copies, an exam's or an assessment's, to go back to: the
-- last twenty, and every one published. A paper shared by several sections'
-- exams is one version of each. A large picture is kept once, whatever the
-- number of versions that show it.
ALTER TABLE "exams" ADD COLUMN "paper_saved_by" text REFERENCES "users"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "exams" ADD COLUMN "paper_sitting_at" timestamp;
--> statement-breakpoint
ALTER TABLE "assessments" ADD COLUMN "paper_saved_by" text REFERENCES "users"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "assessments" ADD COLUMN "paper_sitting_at" timestamp;
--> statement-breakpoint
CREATE TABLE "exam_paper_versions" (
  "id" text PRIMARY KEY NOT NULL,
  "document" jsonb NOT NULL,
  "format" integer NOT NULL,
  "digest" text NOT NULL,
  "reason" text NOT NULL,
  "published" boolean DEFAULT false NOT NULL,
  "author_id" text REFERENCES "users"("id") ON DELETE SET NULL,
  "saved_at" timestamp NOT NULL,
  "kept_at" timestamp DEFAULT (clock_timestamp() at time zone 'utc') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "exam_paper_version_records" (
  "version_id" text NOT NULL REFERENCES "exam_paper_versions"("id") ON DELETE CASCADE,
  "exam_id" text REFERENCES "exams"("id") ON DELETE CASCADE,
  "assessment_id" text REFERENCES "assessments"("id") ON DELETE CASCADE,
  CONSTRAINT "exam_paper_version_records_one_owner" CHECK (num_nonnulls("exam_id", "assessment_id") = 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "exam_paper_version_records_exam_idx" ON "exam_paper_version_records" ("exam_id", "version_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "exam_paper_version_records_assessment_idx" ON "exam_paper_version_records" ("assessment_id", "version_id");
--> statement-breakpoint
CREATE INDEX "exam_paper_version_records_version_idx" ON "exam_paper_version_records" ("version_id");
--> statement-breakpoint
CREATE TABLE "exam_paper_pictures" (
  "id" text PRIMARY KEY NOT NULL,
  "data" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "exam_paper_version_pictures" (
  "version_id" text NOT NULL REFERENCES "exam_paper_versions"("id") ON DELETE CASCADE,
  "picture_id" text NOT NULL REFERENCES "exam_paper_pictures"("id") ON DELETE RESTRICT,
  PRIMARY KEY ("version_id", "picture_id")
);
--> statement-breakpoint
CREATE INDEX "exam_paper_version_pictures_picture_idx" ON "exam_paper_version_pictures" ("picture_id");
--> statement-breakpoint
-- A version goes with the last exam or assessment that held it, however that
-- one goes. The rows are locked first: of two sections' exams deleted at once,
-- the second then sees that the first is gone.
CREATE FUNCTION drop_unheld_exam_paper_versions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM exam_paper_versions
    WHERE id IN (SELECT version_id FROM gone) ORDER BY id FOR UPDATE;
  DELETE FROM exam_paper_versions version
    WHERE version.id IN (SELECT version_id FROM gone)
      AND NOT EXISTS (SELECT 1 FROM exam_paper_version_records held WHERE held.version_id = version.id);
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER drop_unheld_exam_paper_versions AFTER DELETE ON "exam_paper_version_records"
  REFERENCING OLD TABLE AS gone FOR EACH STATEMENT EXECUTE FUNCTION drop_unheld_exam_paper_versions();
--> statement-breakpoint
-- A picture goes with the last version that shows it.
CREATE FUNCTION drop_unused_exam_paper_pictures() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM exam_paper_pictures
    WHERE id IN (SELECT picture_id FROM gone) ORDER BY id FOR UPDATE;
  DELETE FROM exam_paper_pictures picture
    WHERE picture.id IN (SELECT picture_id FROM gone)
      AND NOT EXISTS (SELECT 1 FROM exam_paper_version_pictures used WHERE used.picture_id = picture.id);
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER drop_unused_exam_paper_pictures AFTER DELETE ON "exam_paper_version_pictures"
  REFERENCING OLD TABLE AS gone FOR EACH STATEMENT EXECUTE FUNCTION drop_unused_exam_paper_pictures();
