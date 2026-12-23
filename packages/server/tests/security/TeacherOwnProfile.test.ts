import 'reflect-metadata';
import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { getGuardMetadata } from 'najm-guard';
import { StaffService } from '../../src/modules/staff/StaffService';
import { StaffValidator } from '../../src/modules/staff/StaffValidator';
import { TeacherController } from '../../src/modules/teachers/TeacherController';
import { updateOwnTeacherProfileDto } from '../../src/modules/teachers/TeacherDto';
import { TeacherService } from '../../src/modules/teachers/TeacherService';
import { TeacherValidator } from '../../src/modules/teachers/TeacherValidator';
import { withEnglishMessages } from '../support/englishMessages';

/**
 * A teacher changes their own name, CIN, contacts and diplomas and nothing else.
 * Every write is recorded in `calls`, so a refusal is shown to change nothing.
 */

const record = {
  id: 'teacher', staffId: 'staff', userId: 'teacher-user', name: 'Sara', nameAr: null as string | null, email: 'sara@school.ma' as string | null,
  cin: 'AB123456', phone: '+212612345678', address: 'Rabat', academicDegrees: [{ title: 'Licence', year: 2010 }] as { title: string; year: number | null }[],
  emergencyContact: 'Omar', emergencyPhone: '+212600000000', salary: '9000', bankAccount: 'MA00', status: 'active',
};

function harness({ stored = record as typeof record | undefined, cinOwner = undefined as string | undefined, phoneOwner = undefined as string | undefined } = {}) {
  const calls: unknown[] = [];
  const asked: string[] = [];
  const staffRepository = {
    getById: async () => ({ id: 'staff', userId: 'teacher-user', role: 'teacher', email: stored?.email, image: '/images/teacher_female.png' }),
    getByCin: async () => (cinOwner ? { id: cinOwner } : undefined),
    update: async (id: string, data: unknown) => { calls.push(['staff', id, data]); return { id, role: 'teacher' }; },
  };
  const userService = { update: async (...args: unknown[]) => { calls.push(['login', ...args]); } };
  const staffService = new StaffService(
    staffRepository as never, withEnglishMessages(new StaffValidator(staffRepository as never, {} as never, {} as never)),
    userService as never,
    {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never,
  );
  const teacherRepository = {
    getByUserId: async (userId: string) => { asked.push(userId); return stored; },
    getByPhone: async () => (phoneOwner ? { id: phoneOwner } : undefined),
    update: async (id: string, data: unknown) => { calls.push(['teacher', id, data]); },
  };
  const validator = withEnglishMessages(new TeacherValidator(teacherRepository as never, {} as never, {} as never, {} as never, {} as never));
  const service = new TeacherService(teacherRepository as never, validator, userService as never, {} as never, {} as never, staffService,
    { invalidateAccessTokens: async (id: string) => { calls.push(['renew tokens', id]); } } as never);
  return { service, calls, asked };
}

describe('a teacher changing their own details', () => {
  it('reads the details they may change, without pay or bank account', async () => {
    const { service, asked } = harness();
    const profile = await service.getOwnProfile('teacher-user');
    expect(asked).toEqual(['teacher-user']);
    expect(Object.keys(profile).sort()).toEqual([
      'academicDegrees', 'address', 'cin', 'emergencyContact', 'emergencyPhone', 'name', 'nameAr', 'phone', 'phoneIsLogin',
    ]);
    expect(profile.phoneIsLogin).toBe(false);
  });

  it('writes to the record of the signed-in account, and leaves the login alone', async () => {
    const { service, calls, asked } = harness();
    await service.updateOwnProfile('teacher-user', { cin: 'CD654321', phone: '+212611111111', academicDegrees: [{ title: 'Master', year: 2015 }] });
    expect(new Set(asked)).toEqual(new Set(['teacher-user']));
    expect(calls).toEqual([
      ['staff', 'staff', { cin: 'CD654321', phone: '+212611111111' }],
      ['teacher', 'teacher', { academicDegrees: [{ title: 'Master', year: 2015 }] }],
    ]);
  });

  it('changes the name in both scripts, on the record and on the account', async () => {
    const { service, calls } = harness();
    await service.updateOwnProfile('teacher-user', { name: 'Sara Alami', nameAr: 'سارة العلمي' });
    expect(calls).toEqual([
      ['staff', 'staff', { name: 'Sara Alami', nameAr: 'سارة العلمي' }],
      ['login', 'teacher-user', { name: 'Sara Alami' }],
      ['renew tokens', 'teacher-user'],
    ]);
  });

  it('clears the optional details', async () => {
    const { service, calls } = harness();
    await service.updateOwnProfile('teacher-user', { academicDegrees: [], nameAr: null, emergencyContact: null, emergencyPhone: null });
    expect(calls).toEqual([
      ['staff', 'staff', { nameAr: null, emergencyContact: null, emergencyPhone: null }],
      ['teacher', 'teacher', { academicDegrees: [] }],
    ]);
  });

  it('writes no other field, even from a caller that skipped the DTO', async () => {
    const { service, calls } = harness();
    await service.updateOwnProfile('teacher-user', { salary: 1, status: 'inactive', bankAccount: 'Y', email: 'x@y.ma' } as never);
    expect(calls).toEqual([]);
  });

  it('refuses a CIN or a phone that belongs to someone else, and changes nothing', async () => {
    const cin = harness({ cinOwner: 'another-staff' });
    await expect(cin.service.updateOwnProfile('teacher-user', { cin: 'CD654321' })).rejects.toThrow();
    expect(cin.calls).toEqual([]);
    const phone = harness({ phoneOwner: 'another-teacher' });
    await expect(phone.service.updateOwnProfile('teacher-user', { phone: '+212611111111' })).rejects.toThrow('A teacher with this phone number already exists');
    expect(phone.calls).toEqual([]);
  });

  it('keeps the phone a teacher signs in with, and saves the rest', async () => {
    const stored = { ...record, email: null };
    const refused = harness({ stored });
    expect((await refused.service.getOwnProfile('teacher-user')).phoneIsLogin).toBe(true);
    await expect(refused.service.updateOwnProfile('teacher-user', { phone: '+212611111111' })).rejects.toThrow('only the school can change it');
    expect(refused.calls).toEqual([]);
    const kept = harness({ stored });
    await kept.service.updateOwnProfile('teacher-user', { phone: stored.phone, address: 'Fès' });
    expect(kept.calls).toEqual([['staff', 'staff', { phone: stored.phone, address: 'Fès' }]]);
  });

  it('answers not found for an account that is not a teacher', async () => {
    const { service } = harness({ stored: undefined });
    // `undefined` takes the default above, so the lookup is emptied here.
    (service as any).teacherRepository.getByUserId = async () => undefined;
    await expect(service.getOwnProfile('admin')).rejects.toThrow('Teacher not found');
    await expect(service.updateOwnProfile('admin', { address: 'Fès' })).rejects.toThrow('Teacher not found');
  });
});

describe('the own-profile route', () => {
  it('refuses fields that belong to the school instead of dropping them', () => {
    for (const field of ['email', 'salary', 'hourlyRate', 'bankAccount', 'status', 'hireDate', 'assignments', 'password', 'id', 'userId']) {
      expect(updateOwnTeacherProfileDto.safeParse({ [field]: 'x' }).success, field).toBe(false);
    }
    expect(updateOwnTeacherProfileDto.safeParse({ cin: 'AB123456', phone: '+212612345678', emergencyPhone: null }).success).toBe(true);
    expect(updateOwnTeacherProfileDto.safeParse({ address: '  ' }).success).toBe(false);
  });

  it('asks for its own permission, which teachers hold on a new school and an existing one', () => {
    for (const method of ['getOwnProfile', 'updateOwnProfile']) {
      const permissions = getGuardMetadata(TeacherController as never, method)
        .filter((guard: any) => guard.guardClass?.name === 'PermissionGuard').map((guard: any) => guard.params);
      expect(permissions, method).toEqual(['update:own-profile']);
    }
    const read = (path: string) => readFileSync(new URL(`../../src/${path}`, import.meta.url), 'utf8');
    const teacher = JSON.parse(read('modules/seed-data/admin/rolePermissions.json')).find((row: { roleName: string }) => row.roleName === 'teacher').permissions;
    expect(teacher).toContain('update:own-profile');
    expect(teacher).not.toContain('update:teachers');
    expect(read('database/migrations/0172_own_teacher_profile_permission.sql')).toContain(`role."name" IN ('principal', 'teacher')`);
    expect(JSON.parse(read('database/migrations/meta/_journal.json')).entries.map((entry: { tag: string }) => entry.tag)).toContain('0172_own_teacher_profile_permission');
  });
});
