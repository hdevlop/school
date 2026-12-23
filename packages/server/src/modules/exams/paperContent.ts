import { sql } from 'drizzle-orm';
import type { assessments, exams } from '../../database/schema';

type PaperColumn =
  | typeof exams.paper | typeof exams.publishedPaper
  | typeof assessments.paper | typeof assessments.publishedPaper;

/**
 * Whether a stored paper, an exam's or an assessment's, holds anything: a
 * question, a reading text, or free writing. Opening the builder saves a paper
 * with none of them. A blank paper is under 1 kB, so a large one, its pictures
 * with it, is never unpacked.
 */
export const paperHasContent = (paper: PaperColumn) => sql`CASE
  WHEN ${paper} IS NULL THEN false
  WHEN pg_column_size(${paper}) > 8000 THEN true
  ELSE jsonb_path_exists(${paper}, '$.parts[*].questions[*]')
    OR jsonb_path_exists(${paper}, '$.text.body ? (@ like_regex "[^[:space:]]")')
    OR jsonb_path_exists(${paper}, '$.freeBlocks[*] ? (@.kind != "text" || exists (@.paragraphs[*] ? (@ like_regex "[^[:space:]]")))')
  END`;
