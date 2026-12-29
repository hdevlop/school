-- النشاط العلمي is « Éveil scientifique » in French: the name the national
-- evaluation (PNEA) and the 2021 curriculum's guides use. A school that has
-- the subject as « Activité scientifique » gets the new name everywhere it was
-- saved as a label: Subjects, Planning, the exams' titles, and the heading of
-- their papers and templates, those pupils see too. What a teacher wrote stays.
-- A paper's dates do not move: one published is not said to have changed.
CREATE FUNCTION pg_temp.science_name(label text) RETURNS text LANGUAGE sql IMMUTABLE AS
$$ SELECT regexp_replace(label, 'activit[éeÉ]s?\s+scientifiques?', 'Éveil scientifique', 'gi') $$;
--> statement-breakpoint
CREATE FUNCTION pg_temp.is_old_science(label text) RETURNS boolean LANGUAGE sql IMMUTABLE AS
$$ SELECT label ~* '^\s*activit[éeÉ]s?\s+scientifiques?\s*$' $$;
--> statement-breakpoint
CREATE FUNCTION pg_temp.science_paper(paper jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS
$$ SELECT jsonb_set(titled, '{header,subject}', to_jsonb(pg_temp.science_name(titled #>> '{header,subject}')), false)
   FROM (SELECT CASE WHEN jsonb_typeof(paper -> 'title') = 'string' THEN jsonb_set(paper, '{title}', to_jsonb(pg_temp.science_name(paper ->> 'title'))) ELSE paper END AS titled) named
   WHERE jsonb_typeof(titled #> '{header,subject}') = 'string'
   UNION ALL
   SELECT CASE WHEN jsonb_typeof(paper -> 'title') = 'string' THEN jsonb_set(paper, '{title}', to_jsonb(pg_temp.science_name(paper ->> 'title'))) ELSE paper END
   WHERE jsonb_typeof(paper #> '{header,subject}') IS DISTINCT FROM 'string' $$;
--> statement-breakpoint
-- A school that has both names keeps them: they are two subjects there, and nothing below is touched.
UPDATE "subjects" SET "name" = 'Éveil scientifique', "updated_at" = now()
WHERE pg_temp.is_old_science("name")
  AND NOT EXISTS (SELECT 1 FROM "subjects" other WHERE lower(btrim(other."name")) = lower('Éveil scientifique'))
  AND (SELECT count(*) FROM "subjects" old WHERE pg_temp.is_old_science(old."name")) = 1;
--> statement-breakpoint
UPDATE "exam_planning" SET "updated_at" = now(), "months" = (
  SELECT jsonb_object_agg(month."key", CASE WHEN jsonb_typeof(month."value") = 'array' THEN coalesce((
    SELECT jsonb_agg(CASE WHEN pg_temp.is_old_science(entry."value" ->> 'subject') THEN jsonb_set(entry."value", '{subject}', to_jsonb('Éveil scientifique'::text)) ELSE entry."value" END ORDER BY entry."ordinality")
    FROM jsonb_array_elements(month."value") WITH ORDINALITY entry
  ), '[]'::jsonb) ELSE month."value" END)
  FROM jsonb_each("months") month
)
WHERE "months"::text ~* '"subject": "\s*activit[éeÉ]s?\s+scientifiques?\s*"'
  AND NOT EXISTS (SELECT 1 FROM "subjects" WHERE pg_temp.is_old_science("name"));
--> statement-breakpoint
UPDATE "exams" SET "title" = pg_temp.science_name("title"), "paper" = pg_temp.science_paper("paper"), "published_paper" = pg_temp.science_paper("published_paper")
WHERE ("title" IS DISTINCT FROM pg_temp.science_name("title") OR "paper" IS DISTINCT FROM pg_temp.science_paper("paper") OR "published_paper" IS DISTINCT FROM pg_temp.science_paper("published_paper"))
  AND NOT EXISTS (SELECT 1 FROM "subjects" WHERE pg_temp.is_old_science("name"));
--> statement-breakpoint
UPDATE "assessments" SET "title" = pg_temp.science_name("title"), "paper" = pg_temp.science_paper("paper"), "published_paper" = pg_temp.science_paper("published_paper")
WHERE ("title" IS DISTINCT FROM pg_temp.science_name("title") OR "paper" IS DISTINCT FROM pg_temp.science_paper("paper") OR "published_paper" IS DISTINCT FROM pg_temp.science_paper("published_paper"))
  AND NOT EXISTS (SELECT 1 FROM "subjects" WHERE pg_temp.is_old_science("name"));
--> statement-breakpoint
UPDATE "exam_question_bank" SET "template" = pg_temp.science_paper("template")
WHERE "template" IS DISTINCT FROM pg_temp.science_paper("template")
  AND NOT EXISTS (SELECT 1 FROM "subjects" WHERE pg_temp.is_old_science("name"));
--> statement-breakpoint
UPDATE "homework" SET "sub_subject" = 'Éveil scientifique'
WHERE pg_temp.is_old_science("sub_subject")
  AND NOT EXISTS (SELECT 1 FROM "subjects" WHERE pg_temp.is_old_science("name"));
