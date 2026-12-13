import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { eq, inArray } from 'drizzle-orm';

const rawUrl = process.env.SCHOOL_HISTORY_TEST_DB_URL;
const adminPassword = process.env.SCHOOL_HISTORY_ADMIN_PASSWORD;
if (!rawUrl || !adminPassword) throw new Error('History fixture env is required');
const target = new URL(rawUrl);
if (!['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)
  || target.pathname !== '/school_history_test') throw new Error('Expected local school_history_test');
process.env.DB_URL = rawUrl;

const { db } = await import('../../src/database/db');
const { maintenance, vehicles, expenses } = await import('../../src/database/schema');
const { academicYears } = await import('../../src/modules/academicYears/AcademicYearSchema');
const { server } = await import('../../src/index');
const { yearScopedModules } = await import('../../src/config/yearScope');
const { scopedHistoryRepository } = await import('../academicYears/fixtures/scopedHistoryRepository');
const { MaintenanceRepository } = await import('../../src/modules/transport/maintenance/MaintenanceRepository');
const base = 'http://school.local/api';
const port = 5521;
const suffix = crypto.randomUUID().slice(0, 8);
const vehicleId = `history-maintenance-vehicle-${suffix}`;
const oldId = `history-maintenance-old-${suffix}`;
const newId = `history-maintenance-new-${suffix}`;
let token: string;

async function request(path: string, year?: string, method = 'GET', body?: object) {
  const response = await server.fetch(new Request(`${base}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(year ? { 'X-Academic-Year': year } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }));
  return { status: response.status, body: await response.json() as Record<string, any> };
}

beforeAll(async () => {
  await db.insert(vehicles).values({
    id: vehicleId, name: 'History maintenance vehicle', brand: 'Ford', model: 'Transit',
    year: 2024, capacity: 20, licensePlate: `H-M-${suffix}`, currentMileage: '1000',
    oilChangeIntervalKm: 10000, oilChangeIntervalMonths: 6,
  });
  await db.insert(maintenance).values([
    { id: oldId, vehicleId, serviceDate: '2025-11-10', mileage: '500', operations: ['oilChange', 'oilFilter'], cost: '700.00' },
    { id: newId, vehicleId, serviceDate: '2026-11-10', mileage: '900', operations: ['technicalInspection'], cost: '300.00' },
  ]);
  await server.listen(port);
  const response = await server.fetch(new Request(`${base}/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'admin@history.example.test', password: adminPassword }),
  }));
  const body = await response.json() as Record<string, any>;
  expect(response.status).toBe(200);
  token = body.data?.accessToken ?? body.accessToken ?? body.data?.tokens?.accessToken;
  expect(typeof token).toBe('string');
});

afterAll(async () => {
  await server.stop();
  const linked = await db.select({ expenseId: maintenance.expenseId }).from(maintenance).where(eq(maintenance.vehicleId, vehicleId));
  await db.delete(maintenance).where(eq(maintenance.vehicleId, vehicleId));
  const expenseIds = linked.map((row) => row.expenseId).filter((id): id is string => !!id);
  if (expenseIds.length) await db.delete(expenses).where(inArray(expenses.id, expenseIds));
  await db.delete(vehicles).where(eq(vehicles.id, vehicleId));
});

describe('maintenance history on the local fixture', () => {
  it('attributes garage visits to the year holding their service day', async () => {
    expect(yearScopedModules).toHaveProperty('vehicle-maintenance');
    const { repo, inYear } = await scopedHistoryRepository(MaintenanceRepository, db);
    const years = await db.select({ id: academicYears.id, label: academicYears.label }).from(academicYears);
    const yearId = (label: string) => {
      const id = years.find((row) => row.label === label)?.id;
      if (!id) throw new Error(`Missing fixture year ${label}`);
      return id;
    };
    expect((await inYear(yearId('2025-2026'), () => repo.getByVehicleId(vehicleId))).map((row) => row.id)).toEqual([oldId]);
    expect((await inYear(yearId('2026-2027'), () => repo.getByVehicleId(vehicleId))).map((row) => row.id)).toEqual([newId]);
    expect(await inYear(yearId('2025-2026'), () => repo.getById(newId))).toBeNull();
    // The last oil change is read in every year: the next one is due from it.
    const last = (await repo.lastOilChanges()).find((row) => row.vehicleId === vehicleId);
    expect(last).toMatchObject({ serviceDate: '2025-11-10' });
  });

  it('scopes admin REST and MCP, links an expense and raises the odometer', async () => {
    for (const [year, shown, hidden] of [['2025-2026', oldId, newId], ['2026-2027', newId, oldId]] as const) {
      const list = await request('/maintenance', year);
      expect(list.status).toBe(200);
      const ids = list.body.data.map((row: { id: string }) => row.id);
      expect(ids).toContain(shown);
      expect(ids).not.toContain(hidden);
      expect((await request(`/maintenance/${hidden}`, year)).status).toBe(404);
      expect((await request(`/maintenance/${hidden}`, year, 'DELETE')).status).toBe(404);
    }
    expect((await request('/maintenance', 'invalid')).status).toBe(400);

    const visit = { vehicleId, operations: ['oilChange', 'oilFilter'], cost: 1570 };
    expect((await request('/maintenance', '2025-2026', 'POST', { ...visit, serviceDate: '2026-11-01' })).status).toBe(409);
    expect((await request('/maintenance', '2025-2026', 'POST', { ...visit, serviceDate: '2025-10-10', operations: [] })).status).toBe(400);
    expect((await request('/maintenance', '2025-2026', 'POST', { ...visit, serviceDate: '2025-10-10', customOperations: ['x'.repeat(61)] })).status).toBe(400);

    const created = await request('/maintenance', '2025-2026', 'POST', {
      ...visit, serviceDate: '2025-10-10', mileage: 12_000, garage: 'Garage Atlas', addToExpenses: true,
    });
    expect(created.status).toBe(200);
    const createdId = created.body.data.id as string;
    const expenseId = created.body.data.expenseId as string;
    expect(expenseId).toBeTruthy();
    const [expense] = await db.select().from(expenses).where(eq(expenses.id, expenseId));
    expect(expense).toMatchObject({ category: 'transport', amount: '1570.00', expenseDate: '2025-10-10', vendor: 'Garage Atlas', status: 'pending' });
    const [bus] = await db.select({ currentMileage: vehicles.currentMileage }).from(vehicles).where(eq(vehicles.id, vehicleId));
    expect(Number(bus.currentMileage)).toBe(12_000);

    expect((await request(`/maintenance/${createdId}`, '2026-2027')).status).toBe(404);
    expect((await request(`/maintenance/${createdId}`, '2025-2026', 'PUT', { serviceDate: '2026-11-01' })).status).toBe(409);
    // A lower reading entered later never winds the odometer back.
    expect((await request(`/maintenance/${createdId}`, '2025-2026', 'PUT', { cost: 1600, mileage: 11_000 })).status).toBe(200);
    const [synced] = await db.select().from(expenses).where(eq(expenses.id, expenseId));
    expect(synced.amount).toBe('1600.00');
    const [after] = await db.select({ currentMileage: vehicles.currentMileage }).from(vehicles).where(eq(vehicles.id, vehicleId));
    expect(Number(after.currentMileage)).toBe(12_000);

    // Unticking the box removes the pending expense.
    const unlinked = await request(`/maintenance/${createdId}`, '2025-2026', 'PUT', { addToExpenses: false });
    expect(unlinked.status).toBe(200);
    expect(unlinked.body.data.expenseId).toBeNull();
    expect(await db.select().from(expenses).where(eq(expenses.id, expenseId))).toEqual([]);

    const reminders = await request('/maintenance/reminders', '2025-2026');
    expect(reminders.status).toBe(200);
    const ours = reminders.body.data.find((row: { vehicle: { id: string } }) => row.vehicle.id === vehicleId);
    expect(ours.reminders.map((reminder: { kind: string }) => reminder.kind))
      .toEqual(['oilChange', 'technicalInspection', 'insurance', 'tax']);
    expect(ours.reminders[0]).toMatchObject({ lastOn: '2025-11-10', dueKm: 10_500 });

    expect((await request(`/maintenance/${createdId}`, '2025-2026', 'DELETE')).status).toBe(200);

    const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
    const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
    const client = new Client({ name: 'school-maintenance-history-test', version: '1.0.0' });
    const transport = new StreamableHTTPClientTransport(new URL(`http://localhost:${port}/api/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${token}`, 'X-Academic-Year': '2025-2026' } },
    });
    await client.connect(transport);
    try {
      const result = await client.callTool({ name: 'vehicle-maintenance_list_maintenances', arguments: {} }) as {
        content: Array<{ text: string }>; isError?: boolean;
      };
      if (result.isError) throw new Error(JSON.stringify(result.content));
      const ids = (JSON.parse(result.content[0].text) as Array<{ id: string }>).map((row) => row.id);
      expect(ids).toContain(oldId);
      expect(ids).not.toContain(newId);
    } finally { await transport.close(); }
    expect((await db.select().from(maintenance).where(inArray(maintenance.id, [oldId, newId]))).length).toBe(2);
  });
});
