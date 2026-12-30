import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';

/**
 * What the registrar reads in Documents, over the real routes and PostgreSQL:
 * every written paper of the school, and no one's own files. It signs in with
 * accounts of its own, made and taken away here: no fixture password is needed.
 */
const rawUrl = process.env.SCHOOL_HISTORY_TEST_DB_URL;
if (!rawUrl) throw new Error('SCHOOL_HISTORY_TEST_DB_URL is required');
const target = new URL(rawUrl);
if (!['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)
  || target.pathname !== '/school_history_test') throw new Error('Expected local school_history_test');
process.env.DB_URL = rawUrl;

const { server } = await import('../../src/index');
const { db } = await import('../../src/database/db');
const { exams, teacherFiles } = await import('../../src/database/schema');
const { eq, inArray, sql } = await import('drizzle-orm');

const base = 'http://school.local/api';
const port = 5538;
const YEAR = '2026-2027';
const run = crypto.randomUUID().slice(0, 8);
const password = crypto.randomUUID();
const people = { admin: `reg-admin-${run}`, registrar: `reg-registrar-${run}`, secretary: `reg-secretary-${run}` };
const made = { written: `reg-a-${run}`, planned: `reg-b-${run}` };
const kept = `reg-file-${run}`;
const tokens = { admin: '', registrar: '', secretary: '', nobody: '' };

async function request(path: string, { as = 'admin', method = 'GET', data }: { as?: keyof typeof tokens; method?: string; data?: unknown } = {}) {
  const response = await server.fetch(new Request(`${base}${path}`, {
    method,
    headers: { 'X-Academic-Year': YEAR, ...(tokens[as] ? { Authorization: `Bearer ${tokens[as]}` } : {}), ...(data ? { 'content-type': 'application/json' } : {}) },
    ...(data ? { body: JSON.stringify(data) } : {}),
  }));
  return { status: response.status, body: await response.json() as Record<string, any> };
}

const paper = {
  version: 1, title: 'Contrôle', language: 'fr',
  header: { kind: 'continuous', subject: '', component: '', level: '', session: '', duration: '', direction: '', school: '', totalPoints: 20, finalScale: 20, showPoints: true },
  text: { title: '', body: '', none: true }, parts: [],
  freeBlocks: [{ kind: 'text', id: 'words', partId: null, beforeQuestionId: null, paragraphs: ['Cite deux fruits.'] }],
};

beforeAll(async () => {
  await server.listen(port);
  const hash = await Bun.password.hash(password, { algorithm: 'bcrypt', cost: 10 });
  for (const [name, id] of Object.entries(people)) {
    await db.execute(sql`insert into users (id, name, email, password, role_id, status, email_verified)
      select ${id}, ${id}, ${`${id}@history.example.test`}, ${hash}, id, 'active', true from roles where name = ${name}`);
    const login = await request('/auth/login', { as: 'nobody', method: 'POST', data: { email: `${id}@history.example.test`, password } });
    expect(login.status).toBe(200);
    tokens[name as keyof typeof people] = login.body.data?.accessToken ?? login.body.accessToken;
  }
  await db.insert(exams).values(Object.values(made).map((id) => ({
    id, date: '2026-12-01', sectionIds: ['history-section-2026-a'], academicYearId: 'history-year-2026',
    teacherAssignmentId: 'history-assignment-2026', title: `Paper exam ${id}`, type: 'midterm' as const, duration: 60, totalMarks: '20', passingMarks: '10',
  })));
  expect((await request(`/exams/${made.written}/paper`, { method: 'PUT', data: { paper } })).status).toBe(200);
  // A file a member of staff keeps for themselves.
  await db.execute(sql`insert into teacher_files (id, staff_id, name, extension, size) select ${kept}, id, 'Personnel', 'pdf', 1 from staff limit 1`);
  expect(await db.select().from(teacherFiles).where(eq(teacherFiles.id, kept))).toHaveLength(1);
});

afterAll(async () => {
  await db.delete(teacherFiles).where(eq(teacherFiles.id, kept));
  await db.delete(exams).where(inArray(exams.id, Object.values(made)));
  // Their sessions go with them.
  for (const id of Object.values(people)) await db.execute(sql`delete from users where id = ${id}`);
  await server.stop();
});

describe('the registrar\'s documents over the real routes', () => {
  it('list every exam, each saying whether its paper is written', async () => {
    const listed = await request('/exams', { as: 'registrar' });
    expect(listed.status).toBe(200);
    const written = Object.fromEntries(listed.body.data.map((exam: { id: string; hasPaper: boolean }) => [exam.id, exam.hasPaper]));
    expect(written).toMatchObject({ [made.written]: true, [made.planned]: false });
    expect((await request('/assessments', { as: 'registrar' })).status).toBe(200);
  });

  it('open a whole paper the registrar may not change, publish, delete or see the earlier versions of', async () => {
    const path = `/exams/${made.written}/paper`;
    const opened = await request(path, { as: 'registrar' });
    expect(opened.status).toBe(200);
    expect(opened.body.data.draft.freeBlocks[0].paragraphs).toEqual(['Cite deux fruits.']);
    expect((await request(path, { as: 'registrar', method: 'PUT', data: { paper } })).status).toBe(403);
    expect((await request(`${path}/publish`, { as: 'registrar', method: 'POST', data: {} })).status).toBe(403);
    expect((await request(`${path}/versions`, { as: 'registrar' })).status).toBe(403);
    expect((await request(path, { as: 'registrar', method: 'DELETE' })).status).toBe(403);
  });

  it('hold no one else\'s files, and take none', async () => {
    const files = await request('/teacher-files', { as: 'registrar' });
    expect(files).toMatchObject({ status: 200, body: { data: [] } });
    expect((await request(`/teacher-files/${kept}`, { as: 'registrar', method: 'DELETE' })).status).toBe(403);
    expect((await request('/teacher-files/lessons', { as: 'registrar', method: 'POST', data: { name: 'Cours', content: {} } })).status).toBe(403);
    expect((await request('/teacher-files')).body.data.map(({ id }: { id: string }) => id)).toContain(kept);
  });

  it('leave the secretary without exam papers, as decided', async () => {
    expect((await request(`/exams/${made.written}/paper`, { as: 'secretary' })).status).toBe(403);
  });
});
