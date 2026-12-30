import 'reflect-metadata';
import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { getRoutes } from 'najm-core';
import { getGuardMetadata } from 'najm-guard';
import { themeConfig } from '../../src/config/themeConfig';
import { AccessResetController } from '../../src/modules/accessReset/AccessResetController';
import { AccountController } from '../../src/modules/accounts/AccountController';
import { AttendanceController } from '../../src/modules/attendance/AttendanceController';
import { AttendanceValidator } from '../../src/modules/attendance/AttendanceValidator';
import { BackupController } from '../../src/modules/backup/BackupController';
import { ClassRoutineController } from '../../src/modules/classRoutines/ClassRoutineController';
import { CycleController } from '../../src/modules/cycles/CycleController';
import { FinancialAuditController } from '../../src/modules/financial/auditLog/FinancialAuditController';
import { ExpenseController } from '../../src/modules/financial/expenses/ExpenseController';
import { FeeController } from '../../src/modules/financial/fees/FeeController';
import { PaymentController } from '../../src/modules/financial/payments/PaymentController';
import { PayrollController } from '../../src/modules/financial/payroll/PayrollController';
import { RolloverController } from '../../src/modules/financial/rollover/RolloverController';
import { SettingsController } from '../../src/modules/settings/SettingsController';
import { createStaffDto, updateStaffDto } from '../../src/modules/staff/StaffDto';
import { StaffController } from '../../src/modules/staff/StaffController';
import { StaffValidator } from '../../src/modules/staff/StaffValidator';
import { StaffRoleController } from '../../src/modules/staff/roles/StaffRoleController';
import { MaintenanceController } from '../../src/modules/transport/maintenance/MaintenanceController';
import { StudentRouteController } from '../../src/modules/transport/studentRoutes/StudentRouteController';
import { withEnglishMessages } from '../support/englishMessages';

/** Pinned here, not read from the code under test. */
const SCHOOL_WIDE = ['admin', 'principal', 'accounting', 'secretary', 'driver', 'assistant', 'registrar'];
const admin = [['AuthGuard', null], ['RoleGuard', 'admin']];
const can = (permission: string) => [['AuthGuard', null], ['PermissionGuard', permission]];
const schoolWide = (permission: string) => [['AuthGuard', null], ['RoleGuard', SCHOOL_WIDE], ['PermissionGuard', permission]];

function guards(target: any, method?: string) {
  return getGuardMetadata(target, method).map((guard: any) => [guard.guardClass?.name, guard.params ?? null]);
}

/** Every route of a controller, grouped by the permission it asks for. */
function byPermission(controller: any) {
  const result: Record<string, string[]> = {};
  for (const { methodName } of getRoutes(controller)) {
    const chain = guards(controller, methodName);
    const key = chain.find(([name]) => name === 'PermissionGuard')?.[1]
      ?? (JSON.stringify(chain) === JSON.stringify(admin) ? 'admin' : JSON.stringify(chain));
    (result[key] ??= []).push(methodName);
  }
  for (const list of Object.values(result)) list.sort();
  return result;
}

const seedData = (name: string) => JSON.parse(readFileSync(
  new URL(`../../src/modules/seed-data/admin/${name}.json`, import.meta.url), 'utf8',
));

describe('routes that were admin-only ask for a permission', () => {
  it('reads and writes payroll, staff and financial operations past ownership', () => {
    expect(byPermission(PayrollController)).toEqual({
      'read:payroll': ['getAll', 'getById', 'getByPeriod', 'getByStaff', 'getRoster'],
      'create:payroll': ['run'],
      'update:payroll': ['payPayslip', 'payStaffBulk', 'payStaffMember', 'unpayStaff', 'update'],
      'delete:payroll': ['deleteBulk', 'deleteById'],
    });
    expect(byPermission(StaffController)).toEqual({
      'read:staff': ['getByCin', 'getByEmployeeCode', 'getStaffByRole', 'getStaffCount', 'getStaffMember', 'listStaff'],
      'read:staff-attendance': ['getAttendanceRoster'],
      'create:staff': ['create', 'getNextEmployeeCode'],
      'update:staff': ['update'],
      'delete:staff': ['deleteBulk', 'deleteById'],
      // Reads only the caller's own record, so it asks for no permission.
      [JSON.stringify([['AuthGuard', null]])]: ['getOwnProfile'],
    });
    expect(byPermission(RolloverController)).toEqual({
      'read:financial-operations': ['getRun', 'preview'],
      'update:financial-operations': ['commit'],
    });
    expect(byPermission(FinancialAuditController)).toEqual({ 'read:financial-operations': ['getById', 'list'] });
    for (const route of ['getAll', 'getByPeriod']) expect(guards(PayrollController, route)).toEqual(schoolWide('read:payroll'));
    expect(guards(AttendanceController, 'upsertStaffRoster')).toEqual(schoolWide('update:staff-attendance'));
  });

  it('gives finance routes the finance permissions instead of the finance roles', () => {
    expect(guards(FeeController, 'getFees')).toEqual(schoolWide('read:fees'));
    expect(guards(FeeController, 'getSummary')).toEqual(schoolWide('read:fees'));
    expect(guards(FeeController, 'deleteById')).toEqual(schoolWide('delete:fees'));
    expect(guards(PaymentController, 'record')).toEqual(schoolWide('create:payments'));
    expect(guards(PaymentController, 'voidPayment')).toEqual(schoolWide('update:payments'));
    expect(guards(ExpenseController, 'handleApproval')).toEqual(schoolWide('update:expenses'));
  });

  it('keeps job titles, which can link any login role, with the administrator', () => {
    expect(byPermission(StaffRoleController)).toEqual({ 'read:staff': ['listActive', 'listAll'], admin: ['create', 'remove', 'update'] });
  });

  it('keeps delete-all and seeding with the administrator', () => {
    expect(guards(MaintenanceController, 'deleteAll')).toEqual(admin);
    expect(guards(AttendanceController, 'deleteAll')).toEqual(admin);
    expect(guards(AttendanceController, 'seedAttendanceDemo')).toEqual(admin);
    expect(guards(MaintenanceController)).toEqual([]);
  });

  it('asks plain permissions for school structure, settings and timetables', () => {
    expect(byPermission(CycleController)).toEqual({
      'read:cycles': ['getActiveCycles', 'getCycleById', 'getCycles'],
      'create:cycles': ['create'],
      'update:cycles': ['update'],
      'delete:cycles': ['delete'],
    });
    expect(guards(SettingsController, 'update')).toEqual(can('update:settings'));
    expect(guards(ClassRoutineController, 'publish')).toEqual(can('update:class-routines'));
    expect(guards(StudentRouteController, 'assign')).toEqual(schoolWide('create:student-routes'));
    expect(guards(AccessResetController)).toEqual(can('reset:users'));
    // Every person's login, past ownership: a teacher granted read:users still cannot list them.
    expect(guards(AccountController, 'getLinks')).toEqual(schoolWide('read:users'));
    expect(guards(AccountController, 'updateImage')).toEqual(can('update:users'));
  });

  it('keeps appearance and branding with the administrator alone', () => {
    const config = (themeConfig() as any).config.guards;
    for (const key of ['manageAppearance', 'manageBranding']) {
      class Probe { route() {} }
      for (const guard of [].concat(config[key])) {
        (guard as MethodDecorator)(Probe.prototype, 'route', Object.getOwnPropertyDescriptor(Probe.prototype, 'route')!);
      }
      expect(guards(Probe, 'route'), key).toEqual(admin);
    }
  });
});

describe('seeded permissions', () => {
  const permissions = new Set<string>(seedData('permissions').map((permission: { name: string }) => permission.name));
  const grants = Object.fromEntries(seedData('rolePermissions').map((row: { roleName: string; permissions: string[] }) => [row.roleName, row.permissions]));

  // A guard naming a permission nobody can be granted (`read:refuels` against
  // the seeded `refuel`) silently leaves the route to `*:*` alone.
  it('declare every permission a server guard asks for', () => {
    const named = new Set<string>();
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) walk(path);
        else if (path.endsWith('.ts')) {
          for (const match of readFileSync(path, 'utf8').matchAll(/Can(?:SchoolWide)?\('([\w-]+:[\w-]+)'\)/g)) named.add(match[1]);
        }
      }
    };
    walk(new URL('../../src', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
    expect(named.size).toBeGreaterThan(40);
    expect([...named].filter((permission) => !permissions.has(permission)).sort()).toEqual([]);
  });

  it('grant only declared permissions', () => {
    for (const [role, list] of Object.entries(grants)) {
      expect(list.filter((permission) => permission !== '*:*' && !permissions.has(permission)), role).toEqual([]);
    }
  });

  it('give the principal everything but access control, and the administrator all', () => {
    expect(grants.admin).toContain('*:*');
    const principal = new Set(grants.principal);
    const missing = [...permissions].filter((permission) => permission !== '*:*' && !principal.has(permission));
    expect(missing.every((permission) => /^[\w-]+:(users|roles|system|\*)$/.test(permission)), missing.join(', ')).toBe(true);
    expect(principal.has('reset:users')).toBe(true);
  });

  it('lets accounting manage students, parents and teachers, read staff, and run finance', () => {
    const accounting = new Set(grants.accounting);
    for (const people of ['students', 'parents', 'teachers']) {
      expect(accounting.has(`create:${people}`) && accounting.has(`update:${people}`), people).toBe(true);
      expect(accounting.has(`delete:${people}`), people).toBe(false);
    }
    expect(accounting.has('read:staff')).toBe(true);
    for (const action of ['create', 'update', 'delete']) expect(accounting.has(`${action}:staff`)).toBe(false);
    for (const permission of ['delete:fees', 'delete:payments', 'delete:payroll', 'update:financial-operations', 'update:staff-attendance', 'delete:student-routes']) {
      expect(accounting.has(permission), permission).toBe(true);
    }
  });

  // A monitor follows its students like the surveillant
  // général, who alone edits student records, deals with parents and visits and
  // writes to the school.
  it('give the monitor the supervisor\'s work without student edits, parents, visits or sending', () => {
    // Monitors have no Massar access (decided 2026-11-06).
    const keptBySupervisor = ['read:massar', 'sidebar:massar', 'read:insurance', 'update:students', 'read:parents', 'read:visit-requests', 'update:visit-requests', 'create:alerts', 'create:announcements', 'update:announcements',
      // The supervisor opens Contrôles and sets exam days for their classes (0144); a monitor does not plan.
      'update:exam-planning', 'create:exam-controls', 'update:exam-controls', 'delete:exam-controls',
      // The supervisor opens and prints their sections' exam and assessment papers (0171, 0175); a monitor does not.
      'read:exam-papers', 'read:assessment-papers',
      // The supervisor sees staff attendance (0154) and notes justifications on it (0157); a monitor does not.
      'read:staff-attendance', 'note:staff-attendance'];
    expect([...grants.monitor].sort()).toEqual(grants.supervisor.filter((permission: string) => !keptBySupervisor.includes(permission)).sort());
    for (const received of ['read:alerts', 'update:alerts', 'read:announcements']) expect(grants.monitor).toContain(received);
  });

  // The secretary is the bridge to parents and visitors: they read a student's
  // record but do not create, change or delete one, and grades are not theirs to
  // see or change. Exam and assessment dates stay, to answer parents.
  it('keep the secretary out of student writes and grades', () => {
    for (const permission of ['create:students', 'update:students', 'delete:students', 'read:grades', 'create:grades', 'update:grades', 'delete:grades']) {
      expect(grants.secretary, permission).not.toContain(permission);
    }
    for (const kept of ['read:students', 'read:exams', 'read:assessments', 'read:parents', 'update:parents', 'read:visit-requests', 'update:visit-requests']) {
      expect(grants.secretary, kept).toContain(kept);
    }
  });

  // The secretary records the papers an absent teacher or staff member sends (0165):
  // they see staff attendance and justify a mark, but do not mark or change times.
  it('let the secretary justify a staff absence without marking', () => {
    for (const kept of ['read:staff-attendance', 'note:staff-attendance']) expect(grants.secretary, kept).toContain(kept);
    expect(grants.secretary).not.toContain('update:staff-attendance');
  });

  // The secretary keeps the school's planning: the timetable and the gate-duty
  // rosters (gardes), which share the class-routines permissions.
  it('let the secretary build and change the planning', () => {
    for (const permission of ['read:class-routines', 'create:class-routines', 'update:class-routines', 'delete:class-routines']) {
      expect(grants.secretary, permission).toContain(permission);
    }
  });

  it('let a teacher read their students and enter grades, but not change or delete a student', () => {
    for (const permission of ['create:students', 'update:students', 'delete:students']) {
      expect(grants.teacher, permission).not.toContain(permission);
    }
    for (const kept of ['read:students', 'read:grades', 'create:grades', 'update:grades']) {
      expect(grants.teacher, kept).toContain(kept);
    }
  });

  it('let the supervisor edit a student but not delete one, and only read grades', () => {
    expect(grants.supervisor).toContain('update:students');
    expect(grants.supervisor).not.toContain('delete:students');
    expect(grants.supervisor).toContain('read:grades');
    for (const permission of ['create:grades', 'update:grades', 'delete:grades']) {
      expect(grants.supervisor, permission).not.toContain(permission);
    }
  });
});

describe('the registrar role', () => {
  const sql = readFileSync(new URL('../../src/database/migrations/0098_registrar_role.sql', import.meta.url), 'utf8');
  const seeded = (seedData('rolePermissions') as { roleName: string; permissions: string[] }[])
    .find((row) => row.roleName === 'registrar')!.permissions;

  // School grades and exam papers stay read-only; the separate Massar workflow belongs to the registrar.
  it('imports and edits students, reads School grades and written papers, and manages the Massar exchange', () => {
    expect([...seeded].sort()).toEqual([
      'create:students', 'manage:massar', 'read:assessment-papers', 'read:assessments', 'read:classes', 'read:dashboard', 'read:exam-papers', 'read:exams', 'read:grades', 'read:massar',
      'read:sections', 'read:students', 'read:subjects', 'read:teacher-files', 'read:teachers', 'sidebar:massar', 'update:massar-marks', 'update:students',
    ]);
  });

  it('gives an existing database the role a new one is seeded with', () => {
    const massarSql = readFileSync(new URL('../../src/database/migrations/0101_massar_grade_sheets.sql', import.meta.url), 'utf8');
    expect(massarSql).toContain("r.name IN ('admin', 'principal', 'registrar')");
    const papersSql = readFileSync(new URL('../../src/database/migrations/0179_registrar_exam_papers.sql', import.meta.url), 'utf8');
    const migrated = [...sql.matchAll(/'([\w-]+:[\w-]+)'/g), ...papersSql.matchAll(/'(read:[\w-]+)'/g), ...massarSql.matchAll(/'((?:read:massar|manage:massar|update:massar-marks|sidebar:massar))'/g)].map(match => match[1]);
    expect([...new Set(migrated)].sort()).toEqual([...seeded].sort());
    expect((seedData('roles') as { name: string }[]).some((role) => role.name === 'registrar')).toBe(true);
  });

  it('links the registrar job title to the login', () => {
    expect(sql).toContain(`SELECT 'registrar', 'Registrar'`);
    expect(sql).toContain(`WHERE "roles"."name" = 'registrar'`);
  });
});

describe('the student record access migration', () => {
  const sql = readFileSync(new URL('../../src/database/migrations/0097_student_record_access.sql', import.meta.url), 'utf8');

  it('removes exactly these grants, and only from these roles', () => {
    expect(sql).toContain(`DELETE FROM "role_permissions"`);
    const removed = [...sql.matchAll(/\('([\w-]+)', '([\w-]+:[\w-]+)'\)/g)].map((match) => `${match[1]} ${match[2]}`).sort();
    expect(removed).toEqual([
      'secretary create:grades', 'secretary create:students', 'secretary delete:grades', 'secretary delete:students',
      'secretary read:grades', 'secretary update:grades', 'secretary update:students',
      'supervisor create:grades', 'supervisor delete:grades', 'supervisor delete:students', 'supervisor update:grades',
      'teacher delete:students', 'teacher update:students',
    ]);
  });

  // A role not listed above would lose nothing, and neither would these pairs
  // if the seed still handed them to a new database.
  it('leaves none of them in the seeded defaults', () => {
    const seeded = seedData('rolePermissions') as { roleName: string; permissions: string[] }[];
    for (const match of sql.matchAll(/\('([\w-]+)', '([\w-]+:[\w-]+)'\)/g)) {
      expect(seeded.find((row) => row.roleName === match[1])?.permissions, match[0]).not.toContain(match[2]);
    }
  });

  it('revokes the sessions whose claims still carry them', () => {
    expect(sql).toContain(`UPDATE "tokens" SET "status" = 'revoked'`);
  });
});

describe('the deploy migration', () => {
  const sql = readFileSync(new URL('../../src/database/migrations/0066_role_permission_defaults.sql', import.meta.url), 'utf8');
  const grantedTo = (role: string) => {
    const block = sql.split('--> statement-breakpoint').find((part) => part.includes(`"roles"."name" = '${role}'`)) ?? '';
    return new Set([...block.matchAll(/'([\w-]+:[\w-]+)'/g)].map((match) => match[1]));
  };
  const finance = ['fees', 'payments', 'expenses', 'feeTypes'].flatMap((resource) =>
    ['create', 'read', 'update', 'delete'].map((action) => `${action}:${resource}`));

  // isFinancial() let these roles in by name; the routes now ask for the permission.
  it('keeps the finance roles in finance', () => {
    for (const role of ['accounting', 'principal']) {
      const granted = grantedTo(role);
      expect(finance.filter((permission) => !granted.has(permission)), role).toEqual([]);
    }
  });

  it('keeps the principal in settings, timetables and staff attendance', () => {
    const granted = grantedTo('principal');
    for (const permission of ['read:settings', 'update:settings', 'manage:class-routines', 'manage:staff-attendance']) {
      expect(granted.has(permission), permission).toBe(true);
    }
  });

  // New defaults are adopted once with seed:role-permissions, never on deploy.
  it('grants nothing the role did not reach before', () => {
    expect(grantedTo('principal').has('read:payroll')).toBe(false);
    expect(grantedTo('accounting').has('create:staff')).toBe(false);
    expect(grantedTo('secretary').size).toBe(0);
  });
});

// 0089 added the role as floor_manager; 0102 renames it to monitor.
describe('the monitor role migration', () => {
  const sql = readFileSync(new URL('../../src/database/migrations/0089_floor_manager_role.sql', import.meta.url), 'utf8');

  // An existing database gets the role a new one is seeded with.
  it('grants the seeded defaults', () => {
    const grants = seedData('rolePermissions').find((row: { roleName: string }) => row.roleName === 'monitor').permissions;
    // 0099 removes offline reading and this grant with it.
    const migrated = [...sql.matchAll(/'([\w-]+:[\w-]+)'/g)].map((match) => match[1]).filter((name) => name !== 'read:offline');
    // 0094 separates timetable reading from the existing classes grant.
    if (migrated.includes('read:classes')) migrated.push('read:class-routines');
    // 0096 grants the dashboard to every role that opened it by role.
    migrated.push('read:dashboard');
    // Homework (0119) is a new default, not a moved guard: no migration grants
    // it, and an existing database adopts it once with `bun run seed:role-permissions`.
    migrated.push('read:homework');
    // Competencies (0125) likewise.
    migrated.push('read:competencies');
    // 0143 lets every role that records rewards read the reward bank.
    migrated.push('read:reward-templates');
    // 0150 lets every role that records rewards set its classes' goals.
    migrated.push('update:class-goals');
    expect(migrated.sort()).toEqual([...grants].sort());
  });

  it('links the monitor job title to the login', () => {
    expect(sql).toContain(`SELECT 'floorManager', 'Floor Manager'`);
    expect(sql).toContain(`WHERE "roles"."name" = 'floor_manager'`);
  });
});

describe('the monitor rename migration', () => {
  const sql = readFileSync(new URL('../../src/database/migrations/0102_rename_floor_manager_to_monitor.sql', import.meta.url), 'utf8');

  it('renames the role, the job title, the staff records, the assignments table and the default avatars', () => {
    expect(sql).toContain(`SET "name" = 'monitor'`);
    expect(sql).toContain(`WHERE "name" = 'floor_manager'`);
    expect(sql).toContain(`SET "code" = 'monitor'`);
    expect(sql).toContain(`UPDATE "staff" SET "role" = 'monitor' WHERE "role" = 'floorManager'`);
    expect(sql).toContain(`ALTER TABLE IF EXISTS "floor_manager_assignments" RENAME TO "monitor_assignments"`);
    expect(sql).toContain(`'/images/floorManager_'`);
  });

  it('leaves a name another role or job title already holds, and revokes the renamed sessions', () => {
    expect(sql).toContain(`NOT EXISTS (SELECT 1 FROM "roles" WHERE "name" = 'monitor')`);
    expect(sql).toContain(`NOT EXISTS (SELECT 1 FROM "staff_roles" WHERE "code" = 'monitor')`);
    expect(sql).toContain(`UPDATE "tokens" SET "status" = 'revoked'`);
  });
});

describe('the offline removal migration', () => {
  const sql = readFileSync(new URL('../../src/database/migrations/0099_remove_offline_reads.sql', import.meta.url), 'utf8');

  // An existing database ends up with what a new one is seeded with.
  it('removes the stored copies, the permission and its grants, grants first', () => {
    expect(sql).toContain('DROP TABLE IF EXISTS "offline_read_snapshots"');
    const grants = sql.indexOf('DELETE FROM "role_permissions"');
    const permission = sql.indexOf('DELETE FROM "permissions"');
    expect(grants).toBeGreaterThan(-1);
    expect(permission).toBeGreaterThan(grants);
  });

  it('leaves the permission out of the seeded defaults', () => {
    expect(seedData('permissions').some((row: { name: string }) => row.name === 'read:offline')).toBe(false);
    for (const role of seedData('rolePermissions')) expect(role.permissions).not.toContain('read:offline');
  });
});

describe('the dashboard permission migration', () => {
  const sql = readFileSync(new URL('../../src/database/migrations/0096_dashboard_permission.sql', import.meta.url), 'utf8');
  /** Pinned here: the roles the dashboard page admitted by role before. */
  const OPENED_BY_ROLE = ['principal', 'accounting', 'teacher', 'secretary', 'assistant', 'supervisor', 'monitor'];
  // 0096 predates the rename: its floor_manager is today's monitor (0102).
  const migratedRoles = [...(sql.match(/"name" IN \(([^)]*)\)/)?.[1] ?? '').matchAll(/'([\w-]+)'/g)]
    .map((match) => match[1] === 'floor_manager' ? 'monitor' : match[1]);

  // The administrator holds *:*, which already matches it.
  it('keeps the dashboard for every role that opened it, and grants no other', () => {
    expect(migratedRoles.sort()).toEqual([...OPENED_BY_ROLE].sort());
  });

  it('seeds a new database with the same grants', () => {
    const grants = seedData('rolePermissions') as { roleName: string; permissions: string[] }[];
    const holders = grants.filter((row) => row.permissions.includes('read:dashboard')).map((row) => row.roleName);
    // The registrar came later and is granted it by its own migration, 0098.
    expect(holders.sort()).toEqual([...OPENED_BY_ROLE, 'registrar'].sort());
    expect(seedData('permissions').some((permission: { name: string }) => permission.name === 'read:dashboard')).toBe(true);
  });

  it('revokes the sessions whose claims lack the new grant', () => {
    expect(sql).toContain(`UPDATE "tokens" SET "status" = 'revoked'`);
  });
});

describe('staff logins', () => {
  const roles: Record<string, string[]> = {
    admin: ['*:*'],
    principal: ['read:students', 'create:staff', 'read:payroll'],
    driver: ['read:students'],
  };
  const validator = withEnglishMessages(new StaffValidator(
    {} as any,
    {} as any,
    { getPermissionsByRole: async (roleId: string) => (roles[roleId] ?? []).map((name) => ({ name })) } as any,
  ));
  const accountant = { permissions: ['read:students', 'create:staff', 'read:fees'] };

  it('are given only for a role whose every permission the actor holds', async () => {
    await expect(validator.ensureCanManageLogin(accountant, 'driver')).resolves.toBeUndefined();
    await expect(validator.ensureCanManageLogin(accountant, 'principal')).rejects.toMatchObject({ status: 403 });
    await expect(validator.ensureCanManageLogin(accountant, 'admin')).rejects.toMatchObject({ status: 403 });
    await expect(validator.ensureCanManageLogin({ permissions: ['*:*'] }, 'admin')).resolves.toBeUndefined();
  });

  it('are left to in-process callers, which pass no actor', async () => {
    await expect(validator.ensureCanManageLogin(undefined, 'admin')).resolves.toBeUndefined();
  });

  it('are never linked from a request body', () => {
    const body = { name: 'Amina Idrissi', address: 'Rue 1', role: 'secretary', salary: 4000, hireDate: '2026-09-01', cin: 'AB123456', phone: '212612345678' };
    expect('userId' in createStaffDto.parse({ ...body, userId: 'admin-user' })).toBe(false);
    expect('userId' in updateStaffDto.parse({ userId: 'admin-user' })).toBe(false);
  });
});

describe('staff attendance', () => {
  const validator = withEnglishMessages(new AttendanceValidator(...(Array(8).fill({}) as [any])));

  it('is marked by a school-wide role holding update:staff-attendance', () => {
    expect(() => validator.ensureStaffAttendanceAuthorized({ role: 'accounting', permissions: ['update:staff-attendance'] })).not.toThrow();
    expect(() => validator.ensureStaffAttendanceAuthorized({ role: 'admin', permissions: ['*:*'] })).not.toThrow();
    expect(() => validator.ensureStaffAttendanceAuthorized({ role: 'supervisor', permissions: ['manage:attendance'] })).toThrow();
    expect(() => validator.ensureStaffAttendanceAuthorized({ role: 'teacher', permissions: ['update:staff-attendance'] })).toThrow();
  });
});

// A backup holds every account and its password hash: only the administrator,
// through *:*, holds these by default, and the principal does not.
describe('backup routes', () => {
  it('download with backup:system and restore with restore:system', () => {
    expect(byPermission(BackupController)).toEqual({ 'backup:system': ['download'], 'restore:system': ['restore'], admin: ['reset'] });
    const grants = Object.fromEntries(seedData('rolePermissions').map((row: { roleName: string; permissions: string[] }) => [row.roleName, row.permissions]));
    for (const [role, permissions] of Object.entries(grants)) {
      if (role === 'admin') continue;
      expect(permissions.filter((permission) => ['backup:system', 'restore:system'].includes(permission)), role).toEqual([]);
    }
  });
});
