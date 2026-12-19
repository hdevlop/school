-- The question bank also keeps a selection of free writing (its words, tables,
-- pictures and answer areas) and a teacher's own templates (a whole paper to
-- start others from). What is already saved stays as it is: two empty columns
-- more, and the check that each row holds exactly what its kind names.
ALTER TABLE "exam_question_bank" ADD COLUMN IF NOT EXISTS "selection" jsonb;
--> statement-breakpoint
ALTER TABLE "exam_question_bank" ADD COLUMN IF NOT EXISTS "template" jsonb;
--> statement-breakpoint
ALTER TABLE "exam_question_bank" DROP CONSTRAINT IF EXISTS "exam_question_bank_content_check";
--> statement-breakpoint
ALTER TABLE "exam_question_bank" ADD CONSTRAINT "exam_question_bank_content_check" CHECK (
  num_nonnulls("question", "exercise", "selection", "template") = 1 AND (
    ("kind" = 'question' AND "question" IS NOT NULL)
    OR ("kind" = 'exercise' AND "exercise" IS NOT NULL)
    OR ("kind" = 'selection' AND "selection" IS NOT NULL)
    OR ("kind" = 'template' AND "template" IS NOT NULL)
  )
);
