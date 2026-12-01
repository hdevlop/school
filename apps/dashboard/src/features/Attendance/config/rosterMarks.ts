/** `excused` is a justified absence, offered by the staff register only. */
export type RosterStatus = 'present' | 'absent' | 'late' | 'excused';
export type RosterMark = RosterStatus | 'unmarked';

/** The marks a pupil's register offers. */
export const STUDENT_ROSTER_STATUSES: readonly RosterStatus[] = ['present', 'absent', 'late'];
/**
 * The marks the staff register offers. A justified absence is not a button of
 * its own: it is an absence ticked "justified" in its note, and shows as Absent.
 */
export const STAFF_ROSTER_STATUSES: readonly RosterStatus[] = ['present', 'absent', 'late'];

/** Absent, justified or not: such a mark shows no arrival or departure. */
export const isAbsence = (mark: RosterMark) => mark === 'absent' || mark === 'excused';

export function rosterMark(draft: RosterStatus | undefined, saved: unknown, fallback: RosterMark = 'unmarked'): RosterMark {
  if (draft) return draft;
  return saved === 'present' || saved === 'absent' || saved === 'late' || saved === 'excused' ? saved : fallback;
}

/** Include default marks for new records when the register supplies a default. */
export function changedRosterMarks<T extends { id: string }>(
  roster: T[],
  draft: Record<string, RosterStatus>,
  saved: Map<string, { id?: string; status: string }>,
  defaultStatus?: RosterStatus,
) {
  return roster.flatMap((person) => {
    const existing = saved.get(person.id);
    const status = rosterMark(draft[person.id], existing?.status, defaultStatus ?? 'unmarked');
    return status !== 'unmarked' && status !== existing?.status ? [{ person, status, existing }] : [];
  });
}
