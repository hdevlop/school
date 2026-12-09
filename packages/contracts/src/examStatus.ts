import type { ExamStatus } from './enums';
import type { ExamPaperStatus } from './examPaper';

/**
 * An exam's status as its day makes it: one still planned (or moved, or under
 * way) whose day has passed is done, and one whose day is today is under way.
 * A cancelled or completed exam stays as it was set. `today` and `date` are
 * the school's days ("2026-12-07").
 */
export function examStatusOn(status: ExamStatus, date: string | Date | null | undefined, today: string): ExamStatus {
  if (status === 'cancelled' || status === 'completed' || !date) return status;
  const day = (date instanceof Date ? date.toISOString() : String(date)).slice(0, 10);
  if (day < today) return 'completed';
  if (day === today) return 'active';
  return status;
}

/**
 * A paper as its exam's day makes it: once the exam is done (its day has
 * passed, or it was marked completed) a paper never published counts as
 * published, so a held exam does not ask to be prepared. A paper changed since
 * it was published, and a cancelled exam's paper, stay as they are.
 */
export function examPaperStatusOn(paper: ExamPaperStatus, status: ExamStatus, date: string | Date | null | undefined, today: string): ExamPaperStatus {
  if (paper !== 'none' && paper !== 'draft') return paper;
  return examStatusOn(status, date, today) === 'completed' ? 'published' : paper;
}
