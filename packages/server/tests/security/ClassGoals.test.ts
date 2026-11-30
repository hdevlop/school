import 'reflect-metadata';
import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { getRoutes } from 'najm-core';
import { getGuardMetadata } from 'najm-guard';
import { ClassGoalController } from '../../src/modules/classGoals/ClassGoalController';
import { setClassGoalDto } from '../../src/modules/classGoals/ClassGoalDto';
import { ClassGoalService } from '../../src/modules/classGoals/ClassGoalService';
import { ClassGoalValidator, periodInYear } from '../../src/modules/classGoals/ClassGoalValidator';
import { yearScopedModules } from '../../src/config/yearScope';
import rolePermissions from '../../src/modules/seed-data/admin/rolePermissions.json';
import { withEnglishMessages } from '../support/englishMessages';

const YEAR = { from: '2026-09', to: '2027-06' };

function setUp({ teaches = true, manages = false } = {}) {
  const written: Record<string, unknown>[] = [];
  const repository = {
    instructionMonths: () => YEAR,
    getSection: async (id: string) => (id === 'sec' ? { id, classId: 'cls' } : undefined),
    isTeacherAssignedToSection: async () => teaches,
    upsert: async (data: Record<string, unknown>) => { written.push(data); return data; },
    getById: async (id: string) => (id === 'g' ? { id, sectionId: 'sec' } : undefined),
    delete: async (id: string) => ({ id }),
  };
  const scope = { managesSection: async () => manages };
  const validator = withEnglishMessages(new ClassGoalValidator(repository as any, scope as any, scope as any));
  return { written, service: new ClassGoalService(repository as any, validator) };
}

const body = (extra: Record<string, unknown> = {}) => setClassGoalDto.parse({ sectionId: 'sec', period: 'month:2026-11', goal: 90, ...extra });

describe('class goals', () => {
  it('are set by their own permission and read with the rewards', () => {
    const routes = getRoutes(ClassGoalController);
    const guards = (name: string) => JSON.stringify(getGuardMetadata(ClassGoalController, name));
    expect(routes.map((route: { methodName: string }) => route.methodName).sort()).toEqual(['delete', 'list', 'set']);
    expect(guards('list')).toContain('read:behavior-rewards');
    expect(guards('set')).toContain('update:class-goals');
    expect(guards('delete')).toContain('update:class-goals');
    expect(yearScopedModules.class_goals).toBe(ClassGoalController);
  });

  it('go to every role that records rewards, on a new database and on deploy', () => {
    for (const role of rolePermissions) {
      expect(role.permissions.includes('update:class-goals'), role.roleName).toBe(role.permissions.includes('create:behavior-rewards'));
    }
    const migration = readFileSync(new URL('../../src/database/migrations/0150_class_reward_goals.sql', import.meta.url), 'utf8');
    expect(migration).toContain(`'update:class-goals'`);
    expect(migration).toContain(`old."name" = 'create:behavior-rewards'`);
  });

  it('take a month of the year, a semester or the year, and 1 to 9999 stars', () => {
    for (const period of ['month:2026-11', 'semester:1', 'semester:2', 'year']) expect(setClassGoalDto.safeParse({ sectionId: 'sec', period, goal: 1 }).success).toBe(true);
    for (const period of ['month:2026-13', 'semester:3', 'week:2026-11-23', '']) expect(setClassGoalDto.safeParse({ sectionId: 'sec', period, goal: 1 }).success).toBe(false);
    for (const goal of [0, 10000, 2.5]) expect(setClassGoalDto.safeParse({ sectionId: 'sec', period: 'year', goal }).success).toBe(false);
    expect(setClassGoalDto.safeParse({ sectionId: 'sec', period: 'year', goal: 9, prizeIdea: 'bribe' }).success).toBe(false);
    expect(periodInYear('month:2026-08', YEAR)).toBe(false);
    expect(periodInYear('month:2027-06', YEAR)).toBe(true);
    expect(periodInYear('semester:2', YEAR)).toBe(true);
  });

  it('refuse a month outside the selected year', async () => {
    const { service } = setUp();
    await expect(service.set(body({ period: 'month:2027-08' }), { id: 'u', role: 'admin' })).rejects.toThrow();
  });

  it('are set by a teacher for the sections they teach only', async () => {
    const teacher = { id: 'u', role: 'teacher' };
    const allowed = setUp();
    await allowed.service.set(body(), teacher);
    expect(allowed.written.at(-1)).toMatchObject({ sectionId: 'sec', period: 'month:2026-11', goal: 90, setBy: 'u' });
    await expect(setUp({ teaches: false }).service.set(body(), teacher)).rejects.toThrow();
    await expect(setUp({ teaches: false }).service.delete('g', teacher)).rejects.toThrow();
  });

  it('are set by a school-wide role anywhere, a monitor where they manage, and by no other role', async () => {
    await setUp({ teaches: false }).service.set(body(), { id: 'u', role: 'principal' });
    await setUp({ manages: true }).service.set(body(), { id: 'u', role: 'monitor' });
    await expect(setUp({ manages: false }).service.set(body(), { id: 'u', role: 'monitor' })).rejects.toThrow();
    await expect(setUp().service.set(body(), { id: 'u', role: 'parent' })).rejects.toThrow();
    await expect(setUp().service.set(body({ sectionId: 'nowhere' }), { id: 'u', role: 'admin' })).rejects.toThrow();
  });

  it('keep the prize as an idea or as words, never both', async () => {
    const { service, written } = setUp();
    await service.set(body({ prizeIdea: 'film', prize: 'ignored' }), { id: 'u', role: 'admin' });
    expect(written.at(-1)).toMatchObject({ prizeIdea: 'film', prize: null });
    await service.set(body({ prize: '  Une sortie  ' }), { id: 'u', role: 'admin' });
    expect(written.at(-1)).toMatchObject({ prizeIdea: null, prize: 'Une sortie' });
  });
});
