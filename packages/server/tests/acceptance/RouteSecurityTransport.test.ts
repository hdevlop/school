import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { and, count, eq, like } from 'drizzle-orm';
import type { RouteEntry } from 'najm-core';
import type { GuardPluginConfig } from 'najm-guard';
import { CacheService } from 'najm-cache';
import { PermissionService } from 'najm-auth';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';

const rawUrl = process.env.SCHOOL_HISTORY_TEST_DB_URL;
const adminPassword = process.env.SCHOOL_HISTORY_ADMIN_PASSWORD;
if (!rawUrl || !adminPassword) throw new Error('History fixture env is required');
const target = new URL(rawUrl);
if (!['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)
  || target.pathname !== '/school_history_test') throw new Error('Expected local school_history_test');
process.env.DB_URL = rawUrl;
// server.fetch() has no socket peer. Model one trusted proxy so this suite
// exercises rate limits even when development skips unresolved addresses.
process.env.SCHOOL_TRUSTED_PROXY_HOPS = '1';

const { INJECTION_TYPES } = await import('najm-core');
const { GUARD_CONFIG, getEffectiveGuards, getGuardMetadata } = await import('najm-guard');
const { db } = await import('../../src/database/db');
const { permissions, rolePermissions, roles, users, visitRequests, notifications, massarImports } = await import('../../src/database/schema');
const { template: massarTemplate } = await import('../massar/fixtures');
const { server } = await import('../../src/index');

// Reviewed routes that run no guard, each marked @Public(): sign-in,
// registration and password recovery; OAuth, which najm-auth answers with 404
// for a provider School has not configured; the sign-in page's appearance and
// branding; health probes; and cron triggers that check FINANCIAL_CRON_SECRET
// themselves. Public school visit enquiries: POST /api/visit-requests. Public
// teacher sign-ups, which create no account: POST /api/teacher-requests.
// Fingerprint terminals (ADMS push, /api/iclock), which have no session and
// are answered only for a serial listed in ATTENDANCE_DEVICE_SERIALS, and only
// from ATTENDANCE_DEVICE_NETWORKS when that is set.
const PUBLIC_ROUTES = [
  'POST /api/visit-requests',
  'POST /api/teacher-requests',
  'GET /api/appearance',
  'GET /api/auth/credential-setup/setup',
  'GET /api/auth/me',
  'GET /api/auth/oauth/github/callback',
  'GET /api/auth/oauth/github/start',
  'GET /api/auth/oauth/google/callback',
  'GET /api/auth/oauth/google/start',
  'GET /api/branding',
  'GET /api/branding/assets/:fileName',
  'GET /api/branding/factory/:fileName',
  'GET /api/health',
  'GET /api/health/ping',
  'GET /api/health/status',
  'GET /api/iclock/cdata',
  'GET /api/iclock/getrequest',
  'POST /api/iclock/cdata',
  'POST /api/iclock/devicecmd',
  'POST /api/auth/credential-setup/cancel',
  'POST /api/auth/credential-setup/change',
  'POST /api/auth/forgot-password',
  'POST /api/auth/login',
  'POST /api/auth/logout',
  'POST /api/auth/refresh',
  'POST /api/auth/register',
  'POST /api/auth/reset-password',
  'POST /api/auth/session/recover',
  'POST /api/financial-notifications/cron/check-due',
  'POST /api/financial-notifications/cron/overdue',
  'POST /api/financial-notifications/list-recent',
];

// Reviewed routes any signed-in account may call: its own chat, notifications,
// language, password, staff record and OAuth links; the stored files it is shown;
// the year list; the public settings and AI settings; and counts that ownership narrows.
// Sidebar layout reads use only the authenticated user's own role, with no role input.
const SIGN_IN_ROUTES = [
  'DELETE /api/chat/sessions/:key',
  'DELETE /api/notifications/push-subscriptions',
  'GET /api/academic-years',
  'GET /api/academic-years/:id',
  'GET /api/ai-settings',
  'GET /api/chat/sessions',
  'GET /api/chat/sessions/:key',
  'GET /api/dashboard/operations/kpis',
  // Any account tests its own device and sends the report (Preferences › Diagnose).
  'GET /api/diagnostics/download',
  'GET /api/diagnostics/server',
  'GET /api/navigation/sidebar',
  'GET /api/notifications',
  'GET /api/notifications/push-config',
  'GET /api/notifications/unread-count',
  'GET /api/settings/public',
  'GET /api/staff/me',
  'GET /api/users/lang',
  'PATCH /api/chat/sessions/:key',
  'PATCH /api/notifications/:id/read',
  'PATCH /api/notifications/read-all',
  'POST /api/auth/change-password',
  'POST /api/auth/oauth/github/link',
  'POST /api/auth/oauth/google/link',
  'POST /api/chat',
  'POST /api/diagnostics',
  'POST /api/notifications/push-subscriptions',
  'POST /api/users/lang/:language',
];

const base = 'http://school.local/api';
const requestIpParts = crypto.getRandomValues(new Uint8Array(2));
const requestIp = `198.18.${requestIpParts[0]}.${requestIpParts[1]}`;
const port = 5530;
const suffix = crypto.randomUUID().slice(0, 8);
const password = `Sec-${crypto.randomUUID()}-A1a`;
const mailbox = (name: string) => `${name}-${suffix}@security.example.test`;
// An active account with no role, as self-registration used to leave one, and
// one whose role grants read:class-routines and nothing else.
const roleless = { id: `security-roleless-${suffix}`, email: mailbox('roleless') };
const reader = { id: `security-reader-${suffix}`, email: mailbox('reader'), roleId: `security-reader-${suffix}` };
const notifier = { id: `security-notifier-${suffix}`, email: mailbox('notifier'), roleId: `security-notifier-${suffix}` };
// One role may add students but not edit them; the other may do both.
const studentAdder = { id: `security-adder-${suffix}`, email: mailbox('adder'), roleId: `security-adder-${suffix}` };
const studentEditor = { id: `security-editor-${suffix}`, email: mailbox('editor'), roleId: `security-editor-${suffix}` };
const namespace = `security-probe-${suffix}`;
// A one-pixel PNG, which the storage plugin accepts.
const png = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='),
  (char) => char.charCodeAt(0),
);

let adminToken: string;
let rolelessToken: string;
let readerToken: string;
let studentAdderToken: string;
let studentEditorToken: string;
let addedPermission: string | undefined;
let addedVisitPermission: string | undefined;
const addedStudentPermissions: string[] = [];
let usersBefore: number;

type Init = { method?: string; token?: string | null; json?: unknown; body?: Uint8Array<ArrayBuffer> | FormData; type?: string };

async function send(path: string, init: Init = {}) {
  const token = init.token === undefined ? adminToken : init.token;
  const headers: Record<string, string> = { 'x-forwarded-for': requestIp };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (init.json !== undefined) headers['content-type'] = 'application/json';
  if (init.type) headers['content-type'] = init.type;
  return server.fetch(new Request(`${base}${path}`, {
    method: init.method ?? 'GET',
    headers,
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
  }));
}

async function status(path: string, init?: Init) {
  return (await send(path, init)).status;
}

async function login(email: string, secret: string) {
  const response = await send('/auth/login', { method: 'POST', token: null, json: { email, password: secret } });
  const body = await response.json() as Record<string, any>;
  expect(response.status, JSON.stringify(body)).toBe(200);
  const token = body.data?.accessToken ?? body.accessToken ?? body.data?.tokens?.accessToken;
  expect(typeof token).toBe('string');
  return token as string;
}

beforeAll(async () => {
  const [before] = await db.select({ count: count() }).from(users);
  usersBefore = before.count;
  const [existing] = await db.select({ id: permissions.id }).from(permissions).where(eq(permissions.name, 'read:class-routines'));
  if (!existing) {
    addedPermission = `security-read-routines-${suffix}`;
    await db.insert(permissions).values({ id: addedPermission, name: 'read:class-routines', resource: 'class-routines', action: 'read' });
  }
  await db.insert(roles).values({ id: reader.roleId, name: `security-reader-${suffix}` });
  await db.insert(rolePermissions).values({ roleId: reader.roleId, permissionId: existing?.id ?? addedPermission! });
  let [visitPermission] = await db.select().from(permissions).where(eq(permissions.name, 'read:visit-requests'));
  if (!visitPermission) {
    addedVisitPermission = `security-visit-read-${suffix}`;
    [visitPermission] = await db.insert(permissions).values({ id: addedVisitPermission, name: 'read:visit-requests', resource: 'visit-requests', action: 'read' }).returning();
  }
  await db.insert(roles).values({ id: notifier.roleId, name: `security-notifier-${suffix}` });
  await db.insert(rolePermissions).values({ roleId: notifier.roleId, permissionId: visitPermission.id });
  const studentPermission = async (action: 'create' | 'update') => {
    const name = `${action}:students`;
    const [found] = await db.select({ id: permissions.id }).from(permissions).where(eq(permissions.name, name));
    if (found) return found.id;
    const id = `security-${action}-students-${suffix}`;
    await db.insert(permissions).values({ id, name, resource: 'students', action });
    addedStudentPermissions.push(id);
    return id;
  };
  const createStudents = await studentPermission('create');
  const updateStudents = await studentPermission('update');
  await db.insert(roles).values([
    { id: studentAdder.roleId, name: `security-adder-${suffix}` },
    { id: studentEditor.roleId, name: `security-editor-${suffix}` },
  ]);
  await db.insert(rolePermissions).values([
    { roleId: studentAdder.roleId, permissionId: createStudents },
    { roleId: studentEditor.roleId, permissionId: createStudents },
    { roleId: studentEditor.roleId, permissionId: updateStudents },
  ]);
  const hash = await Bun.password.hash(password, { algorithm: 'bcrypt', cost: 10 });
  await db.insert(users).values([
    { id: notifier.id, name: 'Security notification recipient', email: notifier.email, password: hash, roleId: notifier.roleId, status: 'active', emailVerified: true },
    { id: roleless.id, name: 'Security role-less', email: roleless.email, password: hash, status: 'active', emailVerified: true },
    { id: reader.id, name: 'Security reader', email: reader.email, password: hash, roleId: reader.roleId,
      status: 'active', emailVerified: true },
    { id: studentAdder.id, name: 'Security student adder', email: studentAdder.email, password: hash, roleId: studentAdder.roleId, status: 'active', emailVerified: true },
    { id: studentEditor.id, name: 'Security student editor', email: studentEditor.email, password: hash, roleId: studentEditor.roleId, status: 'active', emailVerified: true },
  ]);
  await server.listen(port);
  if (process.env.REDIS_URL?.trim()) expect(server.container.get(CacheService).type).toBe('redis');
  adminToken = await login('admin@history.example.test', adminPassword);
  rolelessToken = await login(roleless.email, password);
  readerToken = await login(reader.email, password);
  studentAdderToken = await login(studentAdder.email, password);
  studentEditorToken = await login(studentEditor.email, password);
});

afterAll(async () => {
  await server.stop();
  await rm(join(process.cwd(), 'storage', namespace), { recursive: true, force: true });
  await db.delete(users).where(like(users.email, `%-${suffix}@security.example.test`));
  const visits = await db.select({ id: visitRequests.id }).from(visitRequests).where(eq(visitRequests.parentName, `Security visit ${suffix}`));
  for (const visit of visits) await db.delete(notifications).where(eq(notifications.sourceKey, `visit-request:${visit.id}`));
  await db.delete(visitRequests).where(eq(visitRequests.parentName, `Security visit ${suffix}`));
  await db.delete(roles).where(eq(roles.id, reader.roleId));
  await db.delete(roles).where(eq(roles.id, notifier.roleId));
  await db.delete(roles).where(eq(roles.id, studentAdder.roleId));
  await db.delete(roles).where(eq(roles.id, studentEditor.roleId));
  if (addedPermission) await db.delete(permissions).where(eq(permissions.id, addedPermission));
  if (addedVisitPermission) await db.delete(permissions).where(eq(permissions.id, addedVisitPermission));
  for (const id of addedStudentPermissions) await db.delete(permissions).where(eq(permissions.id, id));
  const [after] = await db.select({ count: count() }).from(users);
  expect(after.count).toBe(usersBefore);
});

describe('route security over the history fixture', () => {
  it('requires Massar permissions and previews multipart exports without changing the catalog', async () => {
    expect(await status('/massar/rounds', { token: rolelessToken })).toBe(403);
    expect(await status('/massar/setup', { token: readerToken })).toBe(403);
    const body = new FormData(); body.append('upload0', new File([new Uint8Array(massarTemplate)], 'synthetic.xlsx'));
    const response = await send('/massar/imports/preview', { method: 'POST', body });
    const result = await response.json() as any;
    expect(response.status, JSON.stringify(result)).toBe(200);
    expect(result.data).toMatchObject({ acceptedCount: 1, hasCleanTemplate: true });
    const id = result.data.previewId;
    const [preview] = await db.select().from(massarImports).where(eq(massarImports.id, id));
    expect(preview).toBeDefined();
    try {
      expect(await status(`/massar/files/serve/${preview.fileId}`)).toBe(403);
      expect(await status(`/massar/imports/${id}/cancel`, { method: 'POST', token: readerToken })).toBe(403);
      expect(await status(`/massar/imports/${id}/cancel`, { method: 'POST' })).toBe(200);
      expect(await db.select().from(massarImports).where(eq(massarImports.id, id))).toHaveLength(0);
      const { StorageService } = await import('najm-storage');
      const storage = await server.container.resolve(StorageService);
      expect(await storage.get('massar', preview.fileId)).toBeNull();
    }
    finally {
      await db.delete(massarImports).where(eq(massarImports.id, id));
      const { StorageService } = await import('najm-storage');
      await (await server.container.resolve(StorageService)).delete('massar', preview.fileId);
    }
  });
  it('cleans expired Massar preview files and records through the running maintenance service', async () => {
    const body = new FormData(); body.append('upload0', new File([new Uint8Array(massarTemplate)], 'synthetic.xlsx'));
    const response = await send('/massar/imports/preview', { method: 'POST', body });
    const result = await response.json() as any;
    expect(response.status).toBe(200);
    const [preview] = await db.select().from(massarImports).where(eq(massarImports.id, result.data.previewId));
    const { StorageService } = await import('najm-storage');
    const { MassarCleanupService } = await import('../../src/modules/massar/MassarCleanupService');
    const storage = await server.container.resolve(StorageService);
    try {
      await db.update(massarImports).set({ expiresAt: new Date(Date.now() - 1000).toISOString() }).where(eq(massarImports.id, preview.id));
      await (await server.container.resolve(MassarCleanupService)).cleanup();
      expect(await db.select().from(massarImports).where(eq(massarImports.id, preview.id))).toHaveLength(0);
      expect(await storage.get('massar', preview.fileId)).toBeNull();
    } finally {
      await db.delete(massarImports).where(eq(massarImports.id, preview.id));
      await storage.delete('massar', preview.fileId);
    }
  });
  it('refuses a student import to a role that may add students but not edit them', async () => {
    const request = { method: 'POST', json: {} };
    expect(await status('/students/import', { ...request, token: studentAdderToken })).toBe(403);
    // An empty body is invalid, so passing the guards creates nobody.
    expect(await status('/students/import', { ...request, token: studentEditorToken })).toBe(400);
  });

  it('accepts public visits, silently drops honeypots, notifies staff and limits the sixth submission', async () => {
    const input = { parentName: `Security visit ${suffix}`, phone: '+212612345678' };
    const before = await db.select({ count: count() }).from(visitRequests);
    const honey = await send('/visit-requests', { method: 'POST', token: null, json: { ...input, website: 'robot', cycleId: 'invalid' } });
    expect(honey.status, await honey.clone().text()).toBe(201);
    expect(await honey.json()).toMatchObject({ data: { received: true } });
    expect(await db.select({ count: count() }).from(visitRequests)).toEqual(before);
    const valid = await send('/visit-requests', { method: 'POST', token: null, json: input });
    expect(valid.status, await valid.clone().text()).toBe(201);
    expect(await valid.json()).toMatchObject({ data: { received: true } });
    const [created] = await db.select().from(visitRequests).where(eq(visitRequests.parentName, input.parentName));
    expect(created).toBeDefined();
    // EventService.emit dispatches async subscribers without awaiting them.
    // Assert eventual delivery instead of racing the notification insert.
    let delivered = await db.select().from(notifications).where(eq(notifications.sourceKey, `visit-request:${created.id}`));
    for (let attempt = 0; delivered.length === 0 && attempt < 50; attempt++) {
      await Bun.sleep(20);
      delivered = await db.select().from(notifications).where(eq(notifications.sourceKey, `visit-request:${created.id}`));
    }
    expect(delivered.length).toBeGreaterThan(0);
    expect(delivered.some(row => row.recipientUserId === notifier.id)).toBe(true);
    expect(new Set(delivered.map(row => row.recipientUserId)).size).toBe(delivered.length);
    for (let attempt = 3; attempt <= 5; attempt++) expect(await status('/visit-requests', { method: 'POST', token: null, json: { ...input, website: 'robot' } })).toBe(201);
    expect(await status('/visit-requests', { method: 'POST', token: null, json: input })).toBe(429);
    expect(await status('/visit-requests', { token: null })).toBe(401);
    expect(await status('/visit-requests', { token: readerToken })).toBe(403);
    expect(await status(`/visit-requests/${created.id}`, { method: 'PUT', token: null, json: { status: 'contacted' } })).toBe(401);
    let [permission] = await db.select().from(permissions).where(eq(permissions.name, 'read:visit-requests'));
    if (!permission) {
      addedVisitPermission = `security-visit-read-${suffix}`;
      [permission] = await db.insert(permissions).values({ id: addedVisitPermission, name: 'read:visit-requests', resource: 'visit-requests', action: 'read' }).returning();
    }
    await server.container.get(PermissionService).assignPermissionToRole(reader.roleId, permission.id);
    // Re-login after the grant, so the signed session carries the new rights.
    const visitReader = await login(reader.email, password);
    readerToken = visitReader;
    expect(await status('/visit-requests', { token: visitReader })).toBe(200);
    expect(await status(`/visit-requests/${created.id}`, { method: 'PUT', token: visitReader, json: { status: 'contacted' } })).toBe(403);
    expect(await status(`/visit-requests/${created.id}`, { method: 'PUT', json: { status: 'contacted', staffNote: 'Called family' } })).toBe(200);
    await db.delete(rolePermissions).where(and(eq(rolePermissions.permissionId, permission.id), eq(rolePermissions.roleId, reader.roleId)));
  });
  // Routes are sorted by the guards that run: their own, none for @Public(),
  // or School's default sign-in guard. A route added without a guard, a route
  // behind sign-in alone, or a public route that lost @Public() fails here
  // until it is reviewed. Disabled plugin controllers must not appear at all.
  it('leaves no route open, or behind sign-in alone, that was not reviewed', () => {
    const config = server.container.get(GUARD_CONFIG) as GuardPluginConfig;
    class Undeclared { read() {} }
    expect(getEffectiveGuards(Undeclared, 'read', config).map((guard) => guard.guardClass.name)).toEqual(['AuthGuard']);

    const routes = server.container.getInjections<RouteEntry>(INJECTION_TYPES.ROUTE);
    const open: string[] = [];
    const signInOnly: string[] = [];
    const defaultOnly: string[] = [];
    for (const route of routes) {
      const names = getEffectiveGuards(route.target, route.methodName, config).map((guard) => guard.guardClass.name);
      const declared = [...getGuardMetadata(route.target), ...getGuardMetadata(route.target, route.methodName)];
      const line = `${route.method.toUpperCase()} ${route.path}`;
      expect(route.path).not.toMatch(/^\/api\/tools\/(auth|users|roles|permissions)(\/|$)/);
      if (names.length === 0) open.push(line);
      else if (names.every((name) => name === 'AuthGuard')) signInOnly.push(line);
      // The default is a safety net: every route says what it needs.
      if (declared.length === 0 && names.length > 0) defaultOnly.push(line);
    }
    expect(open.sort()).toEqual([...PUBLIC_ROUTES].sort());
    expect(signInOnly.sort()).toEqual([...SIGN_IN_ROUTES].sort());
    expect(defaultOnly).toEqual([]);
  });

  it('answers the deliberate public routes without sign-in', async () => {
    for (const path of ['/appearance', '/branding', '/health', '/health/ping']) {
      expect(await status(path, { token: null }), path).toBe(200);
    }
    // Readiness answers 503 when a dependency is down, never a sign-in refusal.
    expect(await status('/health/status', { token: null })).not.toBe(401);
    expect(await status('/auth/logout', { method: 'POST', token: null })).toBe(200);
    // The cron triggers refuse a missing secret themselves.
    const cron = await send('/financial-notifications/cron/overdue', { method: 'POST', token: null, json: {} });
    expect(cron.status).toBe(401);
    expect(await cron.text()).toContain('FINANCIAL_CRON_SECRET');
  });

  it('does not mount the disabled storage studio', async () => {
    for (const path of ['/storage-studio/namespaces', '/storage-studio/capabilities', '/storage-studio/usage']) {
      for (const token of [null, rolelessToken, readerToken, adminToken]) {
        expect(await status(path, { token }), path).toBe(404);
      }
    }
    const folder = { method: 'POST', token: rolelessToken, json: { path: 'probe' } };
    expect(await status(`/storage-studio/${namespace}/folders`, folder)).toBe(404);
  });

  it('leaves stored files to administrators, and serves them to any signed-in account', async () => {
    const upload = await send(`/${namespace}/files/probe.png`, { method: 'POST', body: png, type: 'image/png' });
    for (const [name, type] of [['probe.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'], ['probe.txt', 'text/plain']]) {
      expect(await status(`/${namespace}/files/${name}`, { method: 'POST', body: new Uint8Array([1, 2, 3]), type })).toBe(400);
    }
    expect(upload.status, await upload.clone().text()).toBe(200);

    const refused = [
      ['GET', `/${namespace}/files`],
      ['GET', `/${namespace}/files/info/probe.png`],
      ['POST', `/${namespace}/files/other.png`],
      ['DELETE', `/${namespace}/files/probe.png`],
      ['DELETE', `/${namespace}/files`],
    ] as const;
    for (const token of [rolelessToken, readerToken]) {
      for (const [method, path] of refused) {
        const init = method === 'POST' ? { method, token, body: png, type: 'image/png' } : { method, token };
        // Signed in and refused: 403, so the client does not refresh and retry.
        expect(await status(path, init), `${method} ${path}`).toBe(403);
      }
    }

    const served = await send(`/${namespace}/files/serve/probe.png`, { token: rolelessToken });
    expect(served.status, await served.clone().text()).toBe(200);
    for (const namespace of ['massar', 'MaSsAr']) for (const token of [rolelessToken, adminToken]) {
      expect(await status(`/${namespace}/files/serve/private.xlsx`, { token })).toBe(403);
    }
    expect(new Uint8Array(await served.arrayBuffer())).toEqual(png);
    expect(await status(`/${namespace}/files/serve/probe.png`, { token: null })).toBe(401);

    const listed = await send(`/${namespace}/files`);
    expect(listed.status).toBe(200);
    const files = JSON.stringify(await listed.json());
    expect(files).toContain('probe.png');
    expect(files).not.toContain('other.png');
    expect(await status(`/${namespace}/files/probe.png`, { method: 'DELETE' })).toBe(200);
  });

  it('offers no storage or auth helpers over MCP, and runs timetable tools for read:class-routines alone', async () => {
    const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
    const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
    const connect = async (token: string) => {
      const client = new Client({ name: 'school-route-security-test', version: '1.0.0' });
      const transport = new StreamableHTTPClientTransport(new URL(`http://localhost:${port}/api/mcp`), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
      });
      await client.connect(transport);
      return { client, transport };
    };
    // A guard refusal may come back as a tool error or as a protocol error.
    const refused = (call: Promise<unknown>) =>
      call.then((result) => (result as { isError?: boolean }).isError === true, () => true);

    const sessions = [await connect(adminToken), await connect(rolelessToken), await connect(readerToken)];
    try {
      const [admin, outsider, timetableReader] = sessions;
      const tools = (await admin.client.listTools()).tools.map((tool) => tool.name);
      expect(tools).toContain('class-routines_get_periods');
      expect(tools.filter((name) => /^(storage|auth|users|roles|permissions)_/.test(name))).toEqual([]);
      for (const name of ['auth_register', 'auth_login', 'auth_refresh', 'users_get_all', 'roles_get_all', 'permissions_get_all']) {
        expect(tools).not.toContain(name);
        expect(await refused(admin.client.callTool({ name, arguments: {} }))).toBe(true);
      }

      const call = { name: 'class-routines_get_periods', arguments: {} };
      expect(await refused(outsider.client.callTool(call))).toBe(true);
      expect(await refused(timetableReader.client.callTool(call))).toBe(false);
    } finally {
      await Promise.all(sessions.map(({ transport }) => transport.close()));
    }
  });

  it('reads timetables with read:class-routines, and refuses an account with no role', async () => {
    for (const path of ['/class-routines/periods', '/class-routines']) {
      expect(await status(path, { token: rolelessToken }), path).toBe(403);
      const read = await send(path, { token: readerToken });
      expect(read.status, `${path} ${await read.clone().text()}`).toBe(200);
    }
  });

  it('keeps built-in registration pending, strips privileged fields and rate-limits attempts', async () => {
    const email = mailbox('self');
    const registered = await send('/auth/register', { method: 'POST', token: null, json: {
      name: 'Security self', email, password, roleId: 'history-role-admin', status: 'active', emailVerified: true,
    } });
    expect(registered.status, await registered.clone().text()).toBe(200);
    const [account] = await db.select().from(users).where(eq(users.email, email));
    expect(account).toMatchObject({ status: 'pending', roleId: null, emailVerified: false });
    expect(await status('/auth/login', { method: 'POST', token: null, json: { email, password } })).toBe(403);
    const retries: number[] = [];
    for (let attempt = 2; attempt <= 6; attempt += 1) {
      retries.push(await status('/auth/register', { method: 'POST', token: null, json: { email, password } }));
    }
    expect(retries.slice(0, 4)).not.toContain(429);
    expect(retries[4]).toBe(429);
  });

  it('does not mount duplicate auth or account-management REST routes', async () => {
    for (const token of [null, adminToken]) {
      for (const action of ['register', 'login', 'refresh', 'logout', 'me']) {
        expect(await status(`/tools/auth/${action}`, {
          method: action === 'me' ? 'GET' : 'POST', token,
        }), action).toBe(404);
      }
      for (const resource of ['users', 'roles', 'permissions']) {
        expect(await status(`/tools/${resource}`, { token }), resource).toBe(404);
      }
    }
  });

  it('keeps built-in account-management routes available to the dashboard', async () => {
    for (const resource of ['users', 'roles', 'permissions']) {
      expect(await status(`/${resource}`), resource).toBe(200);
    }
    const email = mailbox('created');
    const created = await send('/users', { method: 'POST', json: { name: 'Security created', email, password, status: 'active' } });
    expect(created.status, await created.clone().text()).toBe(200);
    const [account] = await db.select().from(users).where(eq(users.email, email));
    expect(account.status).toBe('active');
    expect(await status('/auth/login', { method: 'POST', token: null, json: { email, password } })).toBe(200);
  });
});
