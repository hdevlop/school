import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { matchPermission } from 'najm-auth/client';
import { createSidebarItems } from '@/shared/schoolNavigation';
import {
  navHrefs, ROLE_WARMUP_PRIORITY, SLOW_WARMUP_PAGE_LIMIT, warmupLimit, warmupPages, warmupPriority, WARMUP_PAGE_LIMIT, WARMUP_PRIORITY,
} from '@/shared/PageWarmup/warmupPages';
import { WARMABLE_PAGES } from '@/shared/PageWarmup/pageReads';

const viewer = (role: string, permissions: string[]) => ({ role, can: (name: string) => matchPermission(permissions, name) });
const sidebar = (role: string, permissions: string[]) => navHrefs(createSidebarItems((key) => key, viewer(role, permissions)));
const warmed = (role: string, permissions: string[]) => warmupPages(sidebar(role, permissions), role);

const seeded: Array<{ roleName: string; permissions: string[] }> = JSON.parse(readFileSync(
  new URL('../../../../packages/server/src/modules/seed-data/admin/rolePermissions.json', import.meta.url), 'utf8'));
const seededWarm = (role: string) => warmed(role, seeded.find((item) => item.roleName === role)!.permissions);

describe('page warm-up', () => {
  it('warms each role its own pages first, in its order', () => {
    expect(seededWarm('admin')).toEqual(['/massar', '/attendance/students', '/students', '/fees', '/grades', '/competencies']);
    expect(seededWarm('teacher')).toEqual(['/attendance/students', '/grades', '/competencies', '/homework', '/class-routines', '/students']);
    expect(seededWarm('parent')).toEqual(['/homework', '/class-routines', '/competencies', '/announcements', '/behavior-rewards', '/calendar']);
    expect(seededWarm('accounting')).toEqual(['/fees', '/financial-operations', '/students', '/payroll', '/expenses', '/fee-types']);
    expect(seededWarm('supervisor')).toEqual(['/attendance/students', '/discipline', '/students', '/alerts', '/behavior-rewards', '/attendance/staff']);
  });

  it('warms only pages the account sidebar lists, the shared order filling the gaps', () => {
    // A teacher without competencies, homework or a timetable gets the shared list's next pages.
    const teacher = ['read:dashboard', 'read:students', 'read:classes', 'read:sections', 'read:attendance', 'read:grades',
      'read:assessments', 'read:exams', 'read:announcements', 'read:alerts', 'read:discipline', 'read:behavior-rewards', 'read:events'];
    expect(warmed('teacher', teacher)).toEqual(['/attendance/students', '/grades', '/students', '/assessments', '/announcements', '/alerts']);
    expect(warmed('accounting', ['read:dashboard', 'read:students', 'read:fees', 'read:expenses'])).toEqual(['/fees', '/students', '/expenses']);
  });

  it('gives a role with no order of its own the shared one, up to the page limit', () => {
    const pages = sidebar('custom-role', ['*:*']);
    expect(warmed('custom-role', ['*:*'])).toEqual(WARMUP_PRIORITY.filter((href) => pages.includes(href)).slice(0, WARMUP_PAGE_LIMIT));
    expect(warmupPriority(undefined)).toEqual([...WARMUP_PRIORITY]);
  });

  it('names only sidebar pages, each with opening reads', () => {
    const adminPages = sidebar('admin', ['*:*']);
    const named = new Set([...WARMUP_PRIORITY, ...Object.values(ROLE_WARMUP_PRIORITY).flat()]);
    for (const href of named) {
      expect(adminPages).toContain(href);
      expect(WARMABLE_PAGES).toContain(href);
    }
  });

  it('warms fewer pages on a slow connection, and none offline or with data saver on', () => {
    expect(warmupLimit('good', false)).toBe(WARMUP_PAGE_LIMIT);
    expect(warmupLimit('slow', false)).toBe(SLOW_WARMUP_PAGE_LIMIT);
    expect(warmupLimit('offline', false)).toBe(0);
    expect(warmupLimit('good', true)).toBe(0);
  });
});
