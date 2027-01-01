-- The June exam (provincial for CE6, regional for 3AC) is planned like the local
-- exam and is no Contrôle either. Everything saved so far stays what it was.
ALTER TABLE "exam_controls" ADD COLUMN IF NOT EXISTS "final_exam" boolean DEFAULT false NOT NULL;
