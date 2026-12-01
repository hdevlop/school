/** A staff member as the register sorts and filters them. */
interface RosterStaff {
  id: string;
  name?: string | null;
  role?: string | null;
  teacherId?: string | null;
  /** The cycles they teach in that year, the one with most classes first. */
  cycleIds?: readonly string[] | null;
}

/** Who the register shows: everyone, teachers only, or the staff who do not teach. */
export type StaffKind = '' | 'teachers' | 'staff';

export const isTeacher = (person: RosterStaff) => Boolean(person.teacherId) || person.role === 'teacher';

/**
 * The register's order: staff who do not teach first, then teachers by the
 * school's cycle order of the cycle they teach most in (maternelle, primaire,
 * then collège last), each group by name. A teacher with no class yet comes
 * before the cycles.
 */
export function orderStaffRoster<T extends RosterStaff>(people: readonly T[], cycleOrder: readonly string[]): T[] {
  const rank = (person: T) => {
    if (!isTeacher(person)) return -2;
    const main = person.cycleIds?.[0];
    const index = main ? cycleOrder.indexOf(main) : -1;
    return index === -1 ? -1 : index;
  };
  return [...people].sort((a, b) => rank(a) - rank(b) || String(a.name ?? '').localeCompare(String(b.name ?? ''), 'fr'));
}

/** Keeps the people of one kind and, when a cycle is chosen, the teachers who teach in it. */
export function filterStaffByKind<T extends RosterStaff>(people: readonly T[], filters: { kind: StaffKind; cycleId: string }): T[] {
  return people.filter((person) => {
    if (filters.kind === 'teachers' && !isTeacher(person)) return false;
    if (filters.kind === 'staff' && isTeacher(person)) return false;
    if (filters.cycleId && !(person.cycleIds ?? []).includes(filters.cycleId)) return false;
    return true;
  });
}
