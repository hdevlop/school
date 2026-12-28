-- The local exam (3AC, CE6) is planned like a Contrôle but is none: Massar
-- counts the others without it. Every Contrôle saved so far stays one.
ALTER TABLE "exam_controls" ADD COLUMN IF NOT EXISTS "local_exam" boolean DEFAULT false NOT NULL;
