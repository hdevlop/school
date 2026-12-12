-- An assessment's paper is written in the exam builder, as an exam's is
-- (0161): the draft every save replaces, and the version last published,
-- which the staff print. The same exam-papers permissions open, write and
-- publish it, so no grant changes. Pupils and families never read either.
ALTER TABLE "assessments" ADD COLUMN IF NOT EXISTS "paper" jsonb;
--> statement-breakpoint
ALTER TABLE "assessments" ADD COLUMN IF NOT EXISTS "published_paper" jsonb;
--> statement-breakpoint
ALTER TABLE "assessments" ADD COLUMN IF NOT EXISTS "paper_updated_at" timestamp;
--> statement-breakpoint
ALTER TABLE "assessments" ADD COLUMN IF NOT EXISTS "paper_published_at" timestamp;
