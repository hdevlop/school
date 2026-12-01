import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test';
import { getRoutes } from 'najm-core';
import { getGuardMetadata, guards, ROLE } from 'najm-guard';
import { validation } from 'najm-validation';
import { INJECTION_TYPES, Server, USER } from '../../src/najm';
import { AttendanceController } from '../../src/modules/attendance/AttendanceController';
import { AttendanceService } from '../../src/modules/attendance/AttendanceService';

const records = [{ id: 'staff-mark', type: 'staff' }];
const getStaffRecords = mock(async (_date?: string) => records);
const setStaffNotes = mock(async (id: string, notes: string | null, _justified?: boolean, _user?: unknown) => ({ id, notes }));
let server: Server;

beforeAll(async () => {
  server = new Server({ isolated: true, silent: true })
    .use(guards()).use(validation()).base('/api').load({ AttendanceController });
  server.container.set(AttendanceService, { getStaffRecords, setStaffNotes } as unknown as AttendanceService);
  for (const { methodName } of getRoutes(AttendanceController)) {
    for (const { guardClass } of getGuardMetadata(AttendanceController, methodName)) {
      server.container.set(guardClass);
    }
    server.container.setInjection({
      type: INJECTION_TYPES.MIDDLEWARE,
      target: AttendanceController,
      methodName,
      order: 1,
      handler: async (context: { req: { header(name: string): string | undefined } }, next: () => Promise<void>) => {
        const actor = context.req.header('x-test-user');
        if (actor) {
          const user = JSON.parse(actor);
          server.container.set(USER, user);
          server.container.set(ROLE, user.role);
        }
        await next();
      },
    });
  }
  await server.init();
});

afterAll(async () => { await server?.stop(); });

function request(path: string, permissions?: string[], role = 'accounting', init: { method?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = permissions ? { 'x-test-user': JSON.stringify({ id: 'reader', role, permissions }) } : {};
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  return server.fetch(new Request(`http://school.local/api/attendance${path}`, {
    method: init.method ?? 'GET',
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  }));
}

describe("the supervisor's justification note on a staff mark", () => {
  const note = (permissions: string[] | undefined, role: string, body: unknown = { notes: 'Certificat médical' }) =>
    request('/staff/mark-1/notes', permissions, role, { method: 'PUT', body });

  it('saves the note alone for the supervisor with the note permission', async () => {
    setStaffNotes.mockClear();
    const response = await note(['read:staff-attendance', 'note:staff-attendance'], 'supervisor');
    expect(response.status, await response.clone().text()).toBe(200);
    expect(setStaffNotes.mock.calls[0]?.slice(0, 3)).toEqual(['mark-1', 'Certificat médical', undefined]);
  });

  it('passes whether the absence is justified', async () => {
    setStaffNotes.mockClear();
    const response = await note(['note:staff-attendance'], 'supervisor', { notes: 'Certificat', justified: true });
    expect(response.status, await response.clone().text()).toBe(200);
    expect(setStaffNotes.mock.calls[0]?.slice(0, 3)).toEqual(['mark-1', 'Certificat', true]);
  });

  it('refuses the supervisor without it, scoped roles, and anonymous users', async () => {
    setStaffNotes.mockClear();
    for (const [permissions, role] of [
      [['read:staff-attendance'], 'supervisor'],
      [['update:staff-attendance'], 'supervisor'],
      [['note:staff-attendance'], 'teacher'],
      [['note:staff-attendance'], 'monitor'],
      [undefined, 'supervisor'],
    ] as const) {
      const response = await note(permissions ? [...permissions] : undefined, role);
      expect([401, 403]).toContain(response.status);
    }
    expect(setStaffNotes).not.toHaveBeenCalled();
  });

  it('rejects a note longer than 500 characters', async () => {
    setStaffNotes.mockClear();
    const response = await note(['note:staff-attendance'], 'supervisor', { notes: 'x'.repeat(501) });
    expect(response.status).toBe(400);
    expect(setStaffNotes).not.toHaveBeenCalled();
  });
});

describe('staff attendance read access', () => {
  it('loads a day with only staff View permission, ignoring a forged student type', async () => {
    getStaffRecords.mockClear();
    const response = await request('/staff/records?date=2026-10-23&type=student', ['read:staff-attendance']);
    expect(response.status, await response.clone().text()).toBe(200);
    expect(getStaffRecords).toHaveBeenCalledWith('2026-10-23');
  });

  it('loads the selected year with the same staff View permission', async () => {
    getStaffRecords.mockClear();
    const response = await request('/staff/records', ['read:staff-attendance']);
    expect(response.status, await response.clone().text()).toBe(200);
    expect(getStaffRecords).toHaveBeenCalledWith(undefined);
  });

  // The surveillant général watches staff presence (0154), read-only.
  it('lets the supervisor read staff attendance with the same View permission', async () => {
    getStaffRecords.mockClear();
    const response = await request('/staff/records?date=2026-10-23', ['read:staff-attendance'], 'supervisor');
    expect(response.status, await response.clone().text()).toBe(200);
    expect(getStaffRecords).toHaveBeenCalledWith('2026-10-23');
  });

  it('refuses student-only readers, writers without View, scoped roles and anonymous users', async () => {
    getStaffRecords.mockClear();
    for (const [permissions, role] of [
      [['read:attendance'], 'accounting'],
      [['update:staff-attendance'], 'accounting'],
      [['read:staff-attendance'], 'teacher'],
      [['read:staff-attendance'], 'monitor'],
      [['read:attendance'], 'supervisor'],
      [[], 'accounting'],
      [undefined, 'accounting'],
    ] as const) {
      const response = await request('/staff/records', permissions ? [...permissions] : undefined, role);
      expect([401, 403]).toContain(response.status);
    }
    expect(getStaffRecords).not.toHaveBeenCalled();
  });

  it('does not grant staff readers access to student attendance', async () => {
    const response = await request('/date/2026-10-23?type=student', ['read:staff-attendance']);
    expect(response.status).toBe(403);
  });

  it('rejects an invalid date before reading records', async () => {
    getStaffRecords.mockClear();
    const response = await request('/staff/records?date=invalid', ['read:staff-attendance']);
    expect(response.status).toBe(400);
    expect(getStaffRecords).not.toHaveBeenCalled();
  });
});
