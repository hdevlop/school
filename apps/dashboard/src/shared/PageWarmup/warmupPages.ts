import type { NavItem } from 'najm-kit';
import type { ConnectionQuality } from '@/lib/connectionQuality';

/**
 * The pages a school opens most in a day, most used first: Massar, the
 * registers, the student list, fees, marks and competencies. Each has its
 * opening reads in `pageReads.ts`. Most roles put their own order first
 * (`ROLE_WARMUP_PRIORITY`); this shared list follows it.
 * The warm-up keeps those the account's own sidebar lists, so a role is
 * warmed only for pages it can open: a teacher gets the register, students
 * and marks, a parent their children and the school's news, an accountant fees.
 */
export const WARMUP_PRIORITY = [
  // Massar first: in a Contrôle's weeks it is opened all day, and its first sheet is the slowest to arrive.
  '/massar',
  '/attendance/students',
  '/students',
  '/fees',
  '/grades',
  '/competencies',
  '/attendance/staff',
  '/assessments',
  '/announcements',
  '/alerts',
  '/discipline',
  '/behavior-rewards',
  '/parents',
  '/teachers',
  '/expenses',
  '/calendar',
  '/homework',
  '/class-routines',
  '/financial-operations',
  '/payroll',
  '/fee-types',
] as const;

/**
 * Each role's own order, most used first. A role's list comes before the
 * shared one, which fills what its sidebar leaves out; a role not named here
 * (a driver, a custom role) uses the shared list alone.
 */
const SCHOOL_LEADERS = ['/massar', '/attendance/students', '/students', '/fees', '/grades', '/competencies'];
const FAMILY = ['/homework', '/class-routines', '/competencies', '/announcements', '/behavior-rewards', '/calendar'];
const FRONT_OFFICE = ['/students', '/parents', '/fees', '/attendance/students', '/announcements', '/teachers'];
const FLOOR = ['/attendance/students', '/discipline', '/students', '/alerts', '/behavior-rewards', '/attendance/staff'];

export const ROLE_WARMUP_PRIORITY: Readonly<Record<string, readonly string[]>> = {
  admin: SCHOOL_LEADERS,
  principal: SCHOOL_LEADERS,
  teacher: ['/attendance/students', '/grades', '/competencies', '/homework', '/class-routines', '/students'],
  parent: FAMILY,
  student: FAMILY,
  accounting: ['/fees', '/financial-operations', '/students', '/payroll', '/expenses', '/fee-types'],
  secretary: FRONT_OFFICE,
  registrar: FRONT_OFFICE,
  supervisor: FLOOR,
  monitor: FLOOR,
  assistant: FLOOR,
};

/** A role's order: its own pages first, then the shared list's others. */
export function warmupPriority(role: string | undefined): string[] {
  const own = (role && ROLE_WARMUP_PRIORITY[role]) || [];
  return [...new Set([...own, ...WARMUP_PRIORITY])];
}

/** How many pages one app open warms, one after another. */
export const WARMUP_PAGE_LIMIT = 6;
/** On a slow connection, only the first pages: the one the person opens next must not wait behind the rest. */
export const SLOW_WARMUP_PAGE_LIMIT = 2;

/**
 * How many pages to warm now. None while the connection is lost, nor when the
 * person asked their browser to save data; fewer when it is slow.
 */
export function warmupLimit(quality: ConnectionQuality, savingData: boolean): number {
  if (savingData || quality === 'offline') return 0;
  return quality === 'slow' ? SLOW_WARMUP_PAGE_LIMIT : WARMUP_PAGE_LIMIT;
}

/** Every page a sidebar links to, in its order. */
export function navHrefs(items: readonly NavItem[]): string[] {
  return items.flatMap((item) => [...(item.href ? [item.href] : []), ...(item.children ? navHrefs(item.children) : [])]);
}

/** The pages to warm for a `role` whose sidebar lists `sidebarHrefs`, most used first. */
export function warmupPages(sidebarHrefs: readonly string[], role?: string, limit = WARMUP_PAGE_LIMIT): string[] {
  const listed = new Set(sidebarHrefs);
  return warmupPriority(role).filter((href) => listed.has(href)).slice(0, limit);
}
