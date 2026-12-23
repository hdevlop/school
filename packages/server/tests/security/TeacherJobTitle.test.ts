import 'reflect-metadata';
import { describe, expect, it } from 'bun:test';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { StorageService } from 'najm-storage';
import { StaffService } from '../../src/modules/staff/StaffService';
import { StaffValidator, type StaffActor } from '../../src/modules/staff/StaffValidator';
import { TeacherController } from '../../src/modules/teachers/TeacherController';
import { changeTeacherJobTitleDto } from '../../src/modules/teachers/TeacherDto';
import { TeacherRepository } from '../../src/modules/teachers/TeacherRepository';
import { TeacherService } from '../../src/modules/teachers/TeacherService';
import { TeacherValidator } from '../../src/modules/teachers/TeacherValidator';
import { withEnglishMessages } from '../support/englishMessages';

/**
 * Someone added as a teacher by mistake moves to their real job title: the
 * teacher profile goes, the staff member stays. Every write is recorded in
 * `calls`, so a refusal is shown to change nothing.
 */

const ADMIN: StaffActor = { role: 'admin', id: 'admin-user', permissions: ['read:students'] };

type Options = { taught?: boolean; accessRoleId?: string | null; userId?: string | null };

function harness({ taught = false, accessRoleId = 'supervisor-role', userId = 'teacher-user' }: Options = {}) {
  const calls: string[] = [];
  let staffRow: Record<string, any> = {
    id: 'staff', userId, role: 'teacher', email: 'sara@school.ma', gender: 'F', image: '/images/teacher_female.png',
  };
  const staffRepository = {
    getById: async () => staffRow,
    update: async (_id: string, data: Record<string, unknown>) => {
      calls.push(`staff ${JSON.stringify(data)}`);
      staffRow = { ...staffRow, ...data };
      return staffRow;
    },
  };
  const staffValidator = withEnglishMessages(new StaffValidator(
    staffRepository as never,
    { getByCode: async (code: string) => ({ code, active: true, accessRoleId }) } as never,
    { getPermissionsByRole: async () => [{ name: 'read:students' }] } as never,
  ));
  const userService = {
    getAuthRecordById: async () => ({ roleId: 'teacher-role' }),
    update: async (id: string, data: Record<string, unknown>) => {
      if ('roleId' in data) calls.push(`login ${id} -> ${data.roleId}`);
    },
    // staff.user_id is `set null`: the staff row loses its login with the user.
    delete: async (id: string) => {
      calls.push(`delete login ${id}`);
      staffRow = { ...staffRow, userId: null };
    },
  };
  const storage = Object.assign(Object.create(StorageService.prototype), {
    saveFile: async () => {},
    getServePath: (namespace: string, path: string) => `/api/${namespace}/files/serve/${path}`,
  });
  const staffService = new StaffService(
    staffRepository as never, staffValidator, userService as never, {} as never, storage, {} as never,
    { endCurrentForRole: async () => {} } as never, {} as never, {} as never,
  );

  const teacherRepository = {
    getById: async () => ({ id: 'teacher', staffId: 'staff', name: 'Sara' }),
    hasTaught: async () => taught,
    hasFiles: async () => false,
    delete: async () => { calls.push('delete teacher'); return { id: 'teacher' }; },
  };
  const teacherValidator = withEnglishMessages(new TeacherValidator(teacherRepository as any, {} as any, {} as any, {} as any, {} as any));
  const service = new TeacherService(teacherRepository as any, teacherValidator, {} as any, {} as any, {} as any, staffService, {} as any);
  return { calls, service };
}

describe('changing a teacher\'s job title', () => {
  it('moves the teacher to a title with app access, and their login with them', async () => {
    const { calls, service } = harness();
    await service.changeJobTitle('teacher', { role: 'supervisor' }, ADMIN);
    expect(calls).toEqual([
      'login teacher-user -> supervisor-role',
      'staff {"role":"supervisor"}',
      'delete teacher',
    ]);
  });

  it('refuses a title with no app access until the login removal is confirmed, changing nothing', async () => {
    const { calls, service } = harness({ accessRoleId: null });
    await expect(service.changeJobTitle('teacher', { role: 'cleaner' }, ADMIN))
      .rejects.toThrow("confirm that this person's login is deleted");
    expect(calls).toEqual([]);
  });

  it('deletes the login when the removal is confirmed, then changes the title', async () => {
    const { calls, service } = harness({ accessRoleId: null });
    await service.changeJobTitle('teacher', { role: 'cleaner', removeLogin: true }, ADMIN);
    expect(calls).toEqual(['delete login teacher-user', 'staff {"role":"cleaner"}', 'delete teacher']);
  });

  it('keeps the login when the new title has app access, even if its removal was sent', async () => {
    const { calls, service } = harness();
    await service.changeJobTitle('teacher', { role: 'supervisor', removeLogin: true }, ADMIN);
    expect(calls).not.toContain('delete login teacher-user');
  });

  it('needs no confirmation for a teacher who has no login', async () => {
    const { calls, service } = harness({ accessRoleId: null, userId: null });
    await service.changeJobTitle('teacher', { role: 'cleaner' }, ADMIN);
    expect(calls).toEqual(['staff {"role":"cleaner"}', 'delete teacher']);
  });

  it('is the admin\'s alone, as on the Staff page', async () => {
    const { calls, service } = harness();
    await expect(service.changeJobTitle('teacher', { role: 'supervisor' }, { ...ADMIN, role: 'principal' }))
      .rejects.toThrow('Only an administrator');
    expect(calls).toEqual([]);
  });

  it('removes no login stronger than the admin\'s own permissions', async () => {
    const { calls, service } = harness({ accessRoleId: null });
    await expect(service.changeJobTitle('teacher', { role: 'cleaner', removeLogin: true }, { ...ADMIN, permissions: [] }))
      .rejects.toThrow();
    expect(calls).toEqual([]);
  });

  it('refuses a teacher who taught: classes or attendance in any year', async () => {
    const { calls, service } = harness({ taught: true });
    await expect(service.changeJobTitle('teacher', { role: 'supervisor' }, ADMIN)).rejects.toThrow('they stay a teacher');
    expect(calls).toEqual([]);
  });

  it('refuses "teacher" as the new title', async () => {
    const { calls, service } = harness();
    await expect(service.changeJobTitle('teacher', { role: 'teacher' }, ADMIN)).rejects.toThrow('other than Teacher');
    expect(calls).toEqual([]);
  });

  it('passes the signed-in account to the service', async () => {
    const received: unknown[] = [];
    const controller = new TeacherController({ changeJobTitle: async (...args: unknown[]) => received.push(args) } as any);
    await controller.changeJobTitle('teacher', { role: 'cleaner', removeLogin: true }, ['read:students'], 'admin', 'admin-user');
    expect(received).toEqual([['teacher', { role: 'cleaner', removeLogin: true }, ADMIN]]);
  });

  it('takes a job title code and an optional login removal', () => {
    expect(changeTeacherJobTitleDto.safeParse({ role: ' cleaner ', removeLogin: true }).data).toEqual({ role: 'cleaner', removeLogin: true });
    expect(changeTeacherJobTitleDto.safeParse({ role: '' }).success).toBe(false);
    expect(changeTeacherJobTitleDto.safeParse({}).success).toBe(false);
  });

  it('looks for classes and attendance in every year, not the selected one', async () => {
    const captured: string[] = [];
    const repo = new TeacherRepository();
    repo.db = drizzle(async (sql) => { captured.push(sql); return { rows: [] }; }) as any;
    expect(await repo.hasTaught('teacher')).toBe(false);
    expect(captured).toHaveLength(2);
    expect(captured[0]).toContain('"teacher_assignments"');
    expect(captured[1]).toContain('"attendance"."teacher_id"');
    for (const sql of captured) expect(sql).not.toContain('academic_year');
  });
});
