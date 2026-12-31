import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';

/**
 * F10a: a paper never saved over newer work, over the real routes and
 * PostgreSQL, for exams and assessments. It signs in with accounts of its
 * own, made and taken away here: no fixture password is needed.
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
const { assessments } = await import('../../src/modules/assessments/assessmentSchema');
const { eq, inArray, sql } = await import('drizzle-orm');
const { EXAM_PAPER_READS } = await import('@sms/contracts');

const base = 'http://school.local/api';
const port = 5537;
const run = crypto.randomUUID().slice(0, 8);
const password = crypto.randomUUID();
const people = { one: `conflict-one-${run}`, two: `conflict-two-${run}` };
const tokens = { one: '', two: '' };
const planned = `conflict-entry-${run}`;
const made = { a: `conflict-a-${run}`, b: `conflict-b-${run}` };
const assessment = `conflict-c-${run}`;
type Who = keyof typeof people;

async function request(path: string, { as = 'one', method = 'GET', data }: { as?: Who; method?: string; data?: unknown } = {}) {
  const response = await server.fetch(new Request(`${base}${path}`, {
    method,
    headers: { 'X-Academic-Year': '2026-2027', 'X-Language': 'fr', ...(tokens[as] ? { Authorization: `Bearer ${tokens[as]}` } : {}), ...(data ? { 'content-type': 'application/json' } : {}) },
    ...(data ? { body: JSON.stringify(data) } : {}),
  }));
  return { status: response.status, body: await response.json() as Record<string, any> };
}
const paperOf = (words: string) => ({
  version: 1, title: 'Contrôle', language: 'fr',
  header: { kind: 'continuous', subject: '', component: '', level: '', session: '', duration: '', direction: '', school: '', totalPoints: 20, finalScale: 20, showPoints: true },
  text: { title: '', body: '', none: true }, parts: [],
  freeBlocks: [{ kind: 'text', id: 'words', partId: null, beforeQuestionId: null, paragraphs: [words] }],
});
const wordsOf = (paper: any) => paper?.freeBlocks?.[0].paragraphs[0] ?? null;

beforeAll(async () => {
  await server.listen(port);
  const hash = await Bun.password.hash(password, { algorithm: 'bcrypt', cost: 10 });
  for (const [who, id] of Object.entries(people)) {
    await db.execute(sql`insert into users (id, name, email, password, role_id, status, email_verified)
      select ${id}, ${id}, ${`${id}@history.example.test`}, ${hash}, id, 'active', true from roles where name = 'admin'`);
    const login = await request('/auth/login', { method: 'POST', data: { email: `${id}@history.example.test`, password } });
    expect(login.status).toBe(200);
    tokens[who as Who] = login.body.data?.accessToken ?? login.body.accessToken;
  }
  const row = (id: string) => ({
    id, date: '2026-12-01', sectionIds: ['history-section-2026-a'], academicYearId: 'history-year-2026',
    teacherAssignmentId: 'history-assignment-2026', title: `Conflict ${id}`, duration: 60, totalMarks: '20', passingMarks: '10',
  });
  // Two sections' exams of one Planning paper, and an assessment.
  await db.insert(exams).values([made.a, made.b].map((id) => ({ ...row(id), planningEntryId: planned, type: 'midterm' as const })));
  await db.insert(assessments).values({ ...row(assessment), type: 'quiz' } as any);
});

afterAll(async () => {
  await db.delete(exams).where(inArray(exams.id, Object.values(made)));
  await db.delete(assessments).where(eq(assessments.id, assessment));
  for (const id of Object.values(people)) await db.execute(sql`delete from users where id = ${id}`);
  await server.stop();
});

for (const [owner, path, ids] of [
  ['an exam', `/exams/${made.a}/paper`, [made.a, made.b]],
  ['an assessment', `/assessments/${assessment}/paper`, [assessment]],
] as const) {
  const rows = () => (path.startsWith('/exams')
    ? db.select().from(exams).where(inArray(exams.id, [...ids]))
    : db.select().from(assessments).where(inArray(assessments.id, [...ids])));
  const stored = async () => (await rows()).map((row) => wordsOf(row.paper));
  const read = async () => (await request(path)).body.data;
  const save = (words: string, revision: object, as: Who = 'one') => request(path, { as, method: 'PUT', data: { paper: paperOf(words), ...revision } });
  const publish = (revision: object) => request(`${path}/publish`, { method: 'POST', data: { supportsFreeText: true, ...revision } });

  describe(`${owner}'s paper open in two places`, () => {
    it('lets one page’s saves and publishing follow one another', async () => {
      let { updatedAt } = await read();
      expect(updatedAt).toBeNull();
      for (const words of ['un', 'deux', 'trois']) {
        const saved = await save(words, { updatedAt });
        expect(saved.status).toBe(200);
        expect(saved.body.data.updatedAt > (updatedAt ?? '')).toBe(true);
        updatedAt = saved.body.data.updatedAt;
        expect(saved.body.data.saves.every((each: any) => each.updatedAt === updatedAt)).toBe(true);
      }
      const published = await publish({ updatedAt });
      expect(published).toMatchObject({ status: 200, body: { data: { status: 'published' } } });
      expect((await save('quatre', { updatedAt: published.body.data.updatedAt })).body.data.status).toBe('modified');
    });

    it('refuses the save and the publishing of the page left behind, and writes nothing', async () => {
      const opened = (await read()).updatedAt;
      expect((await save('le premier', { updatedAt: opened }, 'two')).status).toBe(200);
      const refused = await save('le second', { updatedAt: opened });
      expect(refused.status).toBe(409);
      expect(JSON.stringify(refused.body)).toContain('enregistrée ailleurs');
      expect((await publish({ updatedAt: opened })).status).toBe(409);
      expect((await rows()).every((row) => wordsOf(row.paper) === 'le premier' && wordsOf(row.publishedPaper) === 'trois')).toBe(true);
      // Knowingly: with the save it was shown.
      expect((await save('le second', { updatedAt: (await read()).updatedAt })).status).toBe(200);
      expect(await stored()).toEqual(ids.map(() => 'le second'));
    });

    it('lets one of two saves sent together through, each time', async () => {
      for (let time = 0; time < 5; time++) {
        const { updatedAt } = await read();
        const both = await Promise.all([save(`une ${time}`, { updatedAt }), save(`autre ${time}`, { updatedAt }, 'two')]);
        expect(both.map((each) => each.status).sort()).toEqual([200, 409]);
        const won = both[0].status === 200 ? `une ${time}` : `autre ${time}`;
        expect(await stored()).toEqual(ids.map(() => won));
      }
    });

    it('still saves a page opened before the check, which says nothing of its save', async () => {
      expect((await save('ancienne page', {})).status).toBe(200);
      expect((await publish({})).status).toBe(200);
      expect(await stored()).toEqual(ids.map(() => 'ancienne page'));
    });

    it('keeps accepted score groups on reload and rejects a writer that would drop them', async () => {
      const base = paperOf('ancienne page');
      const paper = {
        ...base, header: { ...base.header, scoring: 'part' },
        parts: [0, 0, 1].map((scoreGroup, index) => ({ id: 'p' + index, title: 'Partie ' + index, planned: 10, questions: [], scoreGroup })),
      };
      const written = await request(path, { method: 'PUT', data: { paper, updatedAt: (await read()).updatedAt, reads: EXAM_PAPER_READS } });
      expect(written.status).toBe(200);
      const { draft, updatedAt } = await read();
      expect(draft.parts).toEqual(paper.parts);
      expect((await save('sans les groupes', { updatedAt, reads: 2 })).status).toBe(409);
      expect((await read()).draft.parts).toEqual(paper.parts);
      expect((await save('ancienne page', { updatedAt, reads: EXAM_PAPER_READS })).status).toBe(200);
    });

    it('refuses a page that cannot read the stored paper, in the teacher’s language, and lets one that can write', async () => {
      const newer = { ...paperOf('écrit depuis (2 pts)'), freeBlocks: [{ ...paperOf('écrit depuis (2 pts)').freeBlocks[0], layout: [{ index: 0, points: 2, pointsWritten: true }] }] };
      const before = (await read()).updatedAt;
      const written = await request(path, { method: 'PUT', data: { paper: newer, updatedAt: before, reads: EXAM_PAPER_READS } });
      expect(written.status).toBe(200);
      const { updatedAt } = written.body.data;
      for (const too of [{}, { reads: 1 }]) {
        const refused = await save('sans les points', { updatedAt, ...too });
        expect(refused.status).toBe(409);
        expect(JSON.stringify(refused.body)).toContain('trop ancienne');
        expect((await publish({ updatedAt, ...too })).status).toBe(409);
        expect((await request(`${path}/versions`, { method: 'POST', data: { updatedAt, ...too } })).status).toBe(409);
      }
      expect((await rows()).every((row) => (row.paper as any).freeBlocks[0].layout[0].pointsWritten === true && wordsOf(row.publishedPaper) === 'ancienne page')).toBe(true);
      expect((await read()).updatedAt).toBe(updatedAt);
      // A paper it reads is written on again, whatever the page.
      const plain = await save('sans elle', { updatedAt, reads: EXAM_PAPER_READS });
      expect(plain.status).toBe(200);
      expect((await save('ancienne page', { updatedAt: plain.body.data.updatedAt })).status).toBe(200);
    });
  });
}

describe('one Planning paper, its sections saved apart', () => {
  const at = '2026-12-05 09:00:00.5';
  const words = async () => Object.fromEntries((await db.select().from(exams).where(inArray(exams.id, Object.values(made)))).map((row) => [row.id, wordsOf(row.paper)]));

  it('writes none when one section holds another save, and all once it is replaced knowingly', async () => {
    await db.update(exams).set({ paper: paperOf('le texte de B') as any, paperUpdatedAt: at }).where(eq(exams.id, made.b));
    const { updatedAt, saves, draft } = (await request(`/exams/${made.a}/paper`)).body.data;
    const before = wordsOf(draft);
    expect(updatedAt).not.toBe(at);
    const put = (data: object) => request(`/exams/${made.a}/paper`, { method: 'PUT', data: { paper: paperOf('pour les deux'), ...data } });
    expect((await put({ updatedAt })).status).toBe(409);
    expect(await words()).toEqual({ [made.a]: before, [made.b]: 'le texte de B' });
    // What B holds is read from B's own exam, which the state names with its save.
    expect(saves).toHaveLength(2);
    expect(saves).toContainEqual({ id: made.b, updatedAt: at });
    expect((await request(`/exams/${made.b}/paper`)).body.data).toMatchObject({ updatedAt: at });
    expect((await put({ updatedAt, over: [at] })).status).toBe(200);
    expect(await words()).toEqual({ [made.a]: 'pour les deux', [made.b]: 'pour les deux' });
  });

  it('does not bring back a paper taken away since, until told to', async () => {
    const { updatedAt } = (await request(`/exams/${made.a}/paper`)).body.data;
    expect((await request(`/exams/${made.a}/paper`, { as: 'two', method: 'DELETE' })).status).toBe(200);
    const put = (revision: object) => request(`/exams/${made.a}/paper`, { method: 'PUT', data: { paper: paperOf('revenu'), ...revision } });
    expect((await put({ updatedAt })).status).toBe(409);
    expect(await words()).toEqual({ [made.a]: null, [made.b]: null });
    expect((await put({ updatedAt: null })).status).toBe(200);
  });
});
