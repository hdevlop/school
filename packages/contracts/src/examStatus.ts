import type { ExamStatus } from './enums';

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
