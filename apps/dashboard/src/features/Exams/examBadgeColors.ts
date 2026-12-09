import type { ExamPaperStatus } from '@sms/contracts';
import type { BadgeColor } from 'najm-kit';

/*
 * Each column of an exam row speaks in its own hues, so type, status and
 * paper never read as one block of the same color: a past class test reads
 * blue, green, then the brand color; an upcoming one blue, then amber. The
 * soft `secondary` and `accent` badges are left out: they do not read on white.
 */
export const EXAM_TYPE_COLORS: Record<string, BadgeColor> = {
  test: 'info',
  midterm: 'neutral',
  final: 'destructive',
  standardized: 'warning',
};

export const EXAM_STATUS_COLORS: Record<string, BadgeColor> = {
  scheduled: 'warning',
  active: 'primary',
  completed: 'success',
  cancelled: 'destructive',
  rescheduled: 'neutral',
};

export const EXAM_PAPER_STATUS_COLORS: Record<ExamPaperStatus, BadgeColor> = {
  none: 'neutral',
  draft: 'neutral',
  published: 'primary',
  modified: 'warning',
};
