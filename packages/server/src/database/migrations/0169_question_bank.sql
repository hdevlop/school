-- The exam builder's question bank: a question saved from a paper, or a whole
-- exercise (a part and the reading text it is about), to put on another paper,
-- this year or the next. Kept whole, its pictures with it, by the teacher who
-- saved it, for them alone or shared with colleagues; `uses` counts the papers
-- it was put on. Not tied to a school year, an exam or a class: the class is
-- kept by its name.
-- Whoever writes papers uses it, under the exam-paper permissions they already
-- hold (0161): no grant and no session to renew.
CREATE TABLE IF NOT EXISTS "exam_question_bank" (
  "id" text PRIMARY KEY NOT NULL,
  "author_id" text,
  "title" text NOT NULL,
  "subject_id" text,
  "level" text DEFAULT '' NOT NULL,
  "language" text NOT NULL,
  "kind" text DEFAULT 'question' NOT NULL,
  "question" jsonb,
  "exercise" jsonb,
  "shared" boolean DEFAULT true NOT NULL,
  "uses" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp DEFAULT now(),
  "updated_at" timestamp DEFAULT now(),
  -- A question or an exercise, as its kind says: the other is empty.
  CONSTRAINT "exam_question_bank_content_check" CHECK (
    ("kind" = 'question' AND "question" IS NOT NULL AND "exercise" IS NULL)
    OR ("kind" = 'exercise' AND "exercise" IS NOT NULL AND "question" IS NULL)
  )
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "exam_question_bank" ADD CONSTRAINT "exam_question_bank_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "exam_question_bank" ADD CONSTRAINT "exam_question_bank_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "exam_question_bank_author_idx" ON "exam_question_bank" USING btree ("author_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "exam_question_bank_subject_level_idx" ON "exam_question_bank" USING btree ("subject_id","level");
