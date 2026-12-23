-- A teacher's diplomas become a list, each with the year it was obtained, so
-- reports can read them. Text already recorded is kept whole as one diploma
-- whose year is still to be filled in.
ALTER TABLE "teachers" ALTER COLUMN "academic_degrees" SET DATA TYPE jsonb USING
  CASE WHEN btrim(coalesce("academic_degrees", '')) = '' THEN '[]'::jsonb
  ELSE jsonb_build_array(jsonb_build_object('title', btrim("academic_degrees"), 'year', NULL)) END;
--> statement-breakpoint
ALTER TABLE "teachers" ALTER COLUMN "academic_degrees" SET DEFAULT '[]'::jsonb;
--> statement-breakpoint
ALTER TABLE "teachers" ALTER COLUMN "academic_degrees" SET NOT NULL;
