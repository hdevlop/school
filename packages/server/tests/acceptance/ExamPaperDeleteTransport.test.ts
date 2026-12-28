import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';

/**
 * An exam's paper deleted as the folders do it, over the real routes and
 * PostgreSQL: DELETE /exams/:id/paper. It signs in with accounts of its own,
 * made and taken away here: no fixture password is needed.
 */
const rawUrl = process.env.SCHOOL_HISTORY_TEST_DB_URL;
if (!rawUrl) throw new Error('SCHOOL_HISTORY_TEST_DB_URL is required');
const target = new URL(rawUrl);
if (!['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)
  || target.pathname !== '/school_history_test') throw new Error('Expected local school_history_test');
process.env.DB_URL = rawUrl;

const { server } = await import('../../src/index');
const { db } = await import('../../src/database/db');
const { exams } = await import('../../src/modules/exams/examSchema');
const { grades } = await import('../../src/modules/grades/gradeSchema');
const { eq, inArray, sql } = await import('drizzle-orm');

const base = 'http://school.local/api';
const port = 5535;
// The working year: other roles than the administrators' open no other, whatever their permissions.
const YEAR = '2026-2027';
const OTHER_YEAR = '2025-2026';
const run = crypto.randomUUID().slice(0, 8);
const password = crypto.randomUUID();
// By the fixture's roles: a supervisor reads papers and edits none, a teacher edits those of their own exams.
const people = { admin: `paper-admin-${run}`, supervisor: `paper-supervisor-${run}`, teacher: `paper-teacher-${run}` };
const planned = `paper-entry-${run}`;
const made = { planned: `paper-a-${run}`, shared: `paper-b-${run}`, other: `paper-c-${run}` };
const graded = `paper-grade-${run}`;
const tokens = { admin: '', supervisor: '', teacher: '', nobody: '' };

async function request(path: string, { as = 'admin', year = YEAR, method = 'GET', data }: { as?: keyof typeof tokens; year?: string; method?: string; data?: unknown } = {}) {
  const response = await server.fetch(new Request(`${base}${path}`, {
    method,
    headers: { 'X-Academic-Year': year, ...(tokens[as] ? { Authorization: `Bearer ${tokens[as]}` } : {}), ...(data ? { 'content-type': 'application/json' } : {}) },
    ...(data ? { body: JSON.stringify(data) } : {}),
  }));
  return { status: response.status, body: await response.json() as Record<string, any> };
}
const paperOf = async (id: string) => (await request(`/exams/${id}/paper`)).body.data;
const stored = async (id: string) => (await db.select().from(exams).where(eq(exams.id, id)))[0];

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
  const exam = (id: string, planningEntryId: string | null) => ({
    id, planningEntryId, date: '2026-12-01', sectionIds: ['history-section-2026-a'], academicYearId: 'history-year-2026',
    teacherAssignmentId: 'history-assignment-2026', title: `Paper exam ${id}`, type: 'midterm' as const, duration: 60, totalMarks: '20', passingMarks: '10',
  });
  // Two exams of one planned paper, and one of its own.
  await db.insert(exams).values([exam(made.planned, planned), exam(made.shared, planned), exam(made.other, null)]);
});

afterAll(async () => {
  await db.delete(grades).where(eq(grades.id, graded));
  await db.delete(exams).where(inArray(exams.id, Object.values(made)));
  // Their sessions go with them.
  for (const id of Object.values(people)) await db.execute(sql`delete from users where id = ${id}`);
  await server.stop();
});

describe('an exam’s paper deleted over the real routes', () => {
  const paper = {
    version: 1, title: 'Contrôle', language: 'fr',
    header: { kind: 'continuous', subject: '', component: '', level: '', session: '', duration: '', direction: '', school: '', totalPoints: 20, finalScale: 20, showPoints: true },
    text: { title: '', body: '', none: true }, parts: [],
    freeBlocks: [{ kind: 'text', id: 'words', partId: null, beforeQuestionId: null, paragraphs: ['Cite deux fruits.'] }],
  };

  it('is written, published and read for both exams it is planned for', async () => {
    expect((await paperOf(made.planned)).draft).toBeNull();
    for (const id of [made.planned, made.other]) {
      expect(await request(`/exams/${id}/paper`, { method: 'PUT', data: { paper } })).toMatchObject({ status: 200 });
      expect(await request(`/exams/${id}/paper/publish`, { method: 'POST', data: { supportsFreeText: true } })).toMatchObject({ status: 200 });
    }
    for (const id of Object.values(made)) expect((await paperOf(id)).published.freeBlocks[0].paragraphs).toEqual(['Cite deux fruits.']);
  });

  it('is refused to who may not edit papers, to another teacher, to who is not signed in, from another year and for an unknown exam', async () => {
    const path = `/exams/${made.planned}/paper`;
    // 404 on reading: past the permission, and not their exam. 403 on deleting: the permission itself.
    expect((await request(path, { as: 'supervisor' })).status).toBe(404);
    expect((await request(path, { as: 'supervisor', method: 'DELETE' })).status).toBe(403);
    expect((await request(path, { as: 'teacher', method: 'DELETE' })).status).toBe(404);
    expect((await request(path, { as: 'nobody', method: 'DELETE' })).status).toBe(401);
    expect((await request(path, { year: OTHER_YEAR, method: 'DELETE' })).status).toBe(404);
    expect((await request('/exams/missing-exam/paper', { method: 'DELETE' })).status).toBe(404);
    for (const id of Object.values(made)) expect((await stored(id)).publishedPaper).not.toBeNull();
  });

  it('goes from every exam it is planned for, draft and published; the exams, their marks and other papers stay', async () => {
    await db.insert(grades).values({ id: graded, studentId: 'history-student-01', examId: made.planned, marksObtained: '15', academicYearId: 'history-year-2026' });
    const before = await stored(made.planned);
    const deleted = await request(`/exams/${made.planned}/paper`, { method: 'DELETE' });
    expect(deleted.status).toBe(200);
    expect([...deleted.body.data.ids].sort()).toEqual([made.planned, made.shared]);
    for (const id of [made.planned, made.shared]) {
      expect(await stored(id)).toMatchObject({ paper: null, publishedPaper: null, paperUpdatedAt: null, paperPublishedAt: null });
      expect(await paperOf(id)).toMatchObject({ draft: null, published: null });
    }
    const { title, date, totalMarks, sectionIds, planningEntryId, parts, status } = before;
    expect(await stored(made.planned)).toMatchObject({ title, date, totalMarks, sectionIds, planningEntryId, parts, status });
    expect((await request(`/exams/${made.planned}`)).status).toBe(200);
    expect((await db.select().from(grades).where(eq(grades.id, graded)))[0]).toMatchObject({ examId: made.planned, marksObtained: '15.00' });
    expect((await paperOf(made.other)).published.freeBlocks[0].paragraphs).toEqual(['Cite deux fruits.']);
  });

  it('can be deleted again without harm, and written anew', async () => {
    expect((await request(`/exams/${made.planned}/paper`, { method: 'DELETE' })).status).toBe(200);
    expect((await request(`/exams/${made.planned}/paper`, { method: 'PUT', data: { paper } })).status).toBe(200);
    expect((await paperOf(made.shared)).draft.freeBlocks[0].paragraphs).toEqual(['Cite deux fruits.']);
  });
});
