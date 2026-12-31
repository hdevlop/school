import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';

/**
 * F12a: a paper's earlier versions, over the real routes and PostgreSQL, for
 * exams and assessments. It signs in with accounts of its own, made and taken
 * away here: no fixture password is needed.
 */
const rawUrl = process.env.SCHOOL_HISTORY_TEST_DB_URL;
if (!rawUrl) throw new Error('SCHOOL_HISTORY_TEST_DB_URL is required');
const target = new URL(rawUrl);
if (!['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)
  || target.pathname !== '/school_history_test') throw new Error('Expected local school_history_test');
process.env.DB_URL = rawUrl;

const { server } = await import('../../src/index');
const { db } = await import('../../src/database/db');
const { exams, assessments, paperPictures, paperVersionRecords, paperVersions } = await import('../../src/database/schema');
const { eq, inArray, or, sql } = await import('drizzle-orm');

const base = 'http://school.local/api';
const port = 5538;
const run = crypto.randomUUID().slice(0, 8);
const password = crypto.randomUUID();
const people = { one: `versions-one-${run}`, two: `versions-two-${run}`, reader: `versions-reader-${run}` };
const tokens = { one: '', two: '', reader: '' };
type Who = keyof typeof people;
const planned = `versions-entry-${run}`;
const made = { a: `versions-a-${run}`, b: `versions-b-${run}`, alone: `versions-c-${run}` };
const assessment = `versions-d-${run}`;
/** Papers of their own, for what a publication or a save by hand must not lose or take. */
const plannedOld = `versions-old-${run}`;
const old = { a: `versions-e-${run}`, b: `versions-f-${run}` };
const oldAssessment = `versions-g-${run}`;

async function request(path: string, { as = 'one', method = 'GET', data }: { as?: Who; method?: string; data?: unknown } = {}) {
  const response = await server.fetch(new Request(`${base}${path}`, {
    method,
    headers: { 'X-Academic-Year': '2026-2027', 'X-Language': 'fr', ...(tokens[as] ? { Authorization: `Bearer ${tokens[as]}` } : {}), ...(data ? { 'content-type': 'application/json' } : {}) },
    ...(data ? { body: JSON.stringify(data) } : {}),
  }));
  return { status: response.status, body: await response.json() as Record<string, any> };
}
const pictureOf = (letter: string) => `data:image/png;base64,${letter.repeat(4_000)}`;
const paperOf = (words: string, picture?: string) => ({
  version: 1, title: 'Contrôle', language: 'fr',
  header: { kind: 'continuous', subject: '', component: '', level: '', session: '', duration: '', direction: '', school: '', totalPoints: 20, finalScale: 20, showPoints: true },
  text: { title: '', body: '', none: true }, parts: [],
  freeBlocks: [
    { kind: 'text', id: 'words', partId: null, beforeQuestionId: null, paragraphs: [words] },
    ...(picture ? [{ kind: 'image', id: 'picture', partId: null, beforeQuestionId: null, src: picture, width: 40, ratio: 1, align: 'center' }] : []),
  ],
});
const wordsOf = (paper: any) => paper?.freeBlocks?.[0].paragraphs[0] ?? null;

beforeAll(async () => {
  await server.listen(port);
  const hash = await Bun.password.hash(password, { algorithm: 'bcrypt', cost: 10 });
  for (const [who, id] of Object.entries(people)) {
    await db.execute(sql`insert into users (id, name, email, password, role_id, status, email_verified)
      select ${id}, ${id}, ${`${id}@history.example.test`}, ${hash}, id, 'active', true from roles where name = ${who === 'reader' ? 'secretary' : 'admin'}`);
    const login = await request('/auth/login', { method: 'POST', data: { email: `${id}@history.example.test`, password } });
    expect(login.status).toBe(200);
    tokens[who as Who] = login.body.data?.accessToken ?? login.body.accessToken;
  }
  const row = (id: string) => ({
    id, date: '2027-03-02', sectionIds: ['history-section-2026-a'], academicYearId: 'history-year-2026',
    teacherAssignmentId: 'history-assignment-2026', title: `Versions ${id}`, duration: 60, totalMarks: '20', passingMarks: '10',
  });
  await db.insert(exams).values([made.a, made.b].map((id) => ({ ...row(id), planningEntryId: planned, type: 'midterm' as const })));
  await db.insert(exams).values({ ...row(made.alone), type: 'midterm' });
  await db.insert(exams).values(Object.values(old).map((id) => ({ ...row(id), planningEntryId: plannedOld, type: 'midterm' as const })));
  for (const id of [assessment, oldAssessment]) await db.insert(assessments).values({ ...row(id), type: 'quiz' } as any);
});

const mine = () => db.select({ id: paperVersionRecords.versionId }).from(paperVersionRecords)
  .where(or(inArray(paperVersionRecords.examId, Object.values(made)), eq(paperVersionRecords.assessmentId, assessment)));

afterAll(async () => {
  await db.delete(exams).where(inArray(exams.id, [...Object.values(made), ...Object.values(old)]));
  await db.delete(assessments).where(inArray(assessments.id, [assessment, oldAssessment]));
  for (const id of Object.values(people)) await db.execute(sql`delete from users where id = ${id}`);
  await server.stop();
});

for (const [owner, path, ids] of [
  ['an exam', `/exams/${made.a}/paper`, [made.a, made.b]],
  ['an assessment', `/assessments/${assessment}/paper`, [assessment]],
] as const) {
  const isExam = path.startsWith('/exams');
  const read = async () => (await request(path)).body.data;
  const save = async (words: string, more: { as?: Who; before?: string; picture?: string } = {}) => {
    const { updatedAt } = await read();
    const saved = await request(path, { as: more.as, method: 'PUT', data: { paper: paperOf(words, more.picture), updatedAt, ...(more.before ? { before: more.before } : {}) } });
    expect(saved.status).toBe(200);
    return saved.body.data;
  };
  const versions = async (as?: Who) => (await request(`${path}/versions`, { as })).body.data as { id: string; reason: string; published: boolean; author: string | null }[];
  const wordsIn = async () => Promise.all((await versions()).map(async ({ id, reason }) => [reason, wordsOf((await request(`${path}/versions/${id}`)).body.data)]));
  /** As if the paper had been left for this long. */
  const later = async (minutes: number) => {
    const table = sql.raw(isExam ? 'exams' : 'assessments');
    for (const id of ids) await db.execute(sql`update ${table} set paper_updated_at = paper_updated_at - make_interval(mins => ${minutes}), paper_sitting_at = paper_sitting_at - make_interval(mins => ${minutes}) where id = ${id}`);
  };

  describe(`${owner}'s paper and its versions`, () => {
    it('keeps none while it is first written', async () => {
      for (const words of ['un', 'un deux', 'un deux trois']) await save(words);
      expect(await versions()).toEqual([]);
    });

    it('keeps how it stood before work is resumed, once, with who wrote it', async () => {
      await later(45);
      await save('repris');
      await save('repris encore');
      expect(await wordsIn()).toEqual([['sitting', 'un deux trois']]);
      await save('par une autre personne', { as: 'two' });
      expect(await wordsIn()).toEqual([['sitting', 'repris encore'], ['sitting', 'un deux trois']]);
      expect((await versions()).map(({ author }) => author)).toEqual([people.one, people.one]);
      await save('un autre', { as: 'one' });
      expect((await versions())[0].author).toBe(people.two);
    });

    it('keeps the copy an import replaces, and gives it back with its picture, the one it replaced kept in turn', async () => {
      await save('avant l’import', { picture: pictureOf('A') });
      await save('importé', { before: 'import' });
      const [version] = await versions();
      expect(version).toMatchObject({ reason: 'import', published: false });
      const { data: found } = (await request(`${path}/versions/${version.id}`)).body;
      expect([wordsOf(found), found.freeBlocks[1].src]).toEqual(['avant l’import', pictureOf('A')]);
      // Restored as the builder does: saved as the draft, over the copy it saw.
      const { updatedAt, published } = await read();
      const restored = await request(path, { method: 'PUT', data: { paper: found, updatedAt, before: 'restore' } });
      expect(restored.status).toBe(200);
      expect(wordsOf(restored.body.data.draft)).toBe('avant l’import');
      expect(restored.body.data.published).toEqual(published);
      expect((await wordsIn()).slice(0, 2)).toEqual([['restore', 'importé'], ['import', 'avant l’import']]);
      if (isExam) expect((await db.select().from(exams).where(inArray(exams.id, [...ids]))).map((row) => wordsOf(row.paper))).toEqual(['avant l’import', 'avant l’import']);
    });

    it('keeps nothing of a restoring refused for a newer copy', async () => {
      const { updatedAt } = await read();
      await save('plus récent', { as: 'two' });
      const before = await wordsIn();
      expect((await request(path, { method: 'PUT', data: { paper: paperOf('vieille page'), updatedAt, before: 'restore' } })).status).toBe(409);
      expect(await wordsIn()).toEqual(before);
      expect(wordsOf((await read()).draft)).toBe('plus récent');
    });

    it('keeps a copy saved by hand, the last of several in a row, and never the same one twice', async () => {
      const count = (await versions()).length;
      for (const words of ['à la main 1', 'à la main 2', 'à la main 3']) {
        await save(words);
        expect((await request(`${path}/versions`, { method: 'POST' })).status).toBe(200);
        await request(`${path}/versions`, { method: 'POST' });
      }
      const now = await wordsIn();
      expect(now[0]).toEqual(['save', 'à la main 3']);
      expect(now.filter(([reason]) => reason === 'save')).toHaveLength(1);
      // The first of them was another person's copy resumed, kept too.
      expect(now.length).toBe(count + 2);
    });

    it('keeps every published one, however old, and the last twenty of all', async () => {
      const { updatedAt } = await read();
      expect((await request(`${path}/publish`, { method: 'POST', data: { supportsFreeText: true, updatedAt } })).status).toBe(200);
      // The very copy saved by hand just before: published, not kept twice.
      expect((await versions()).filter(({ published }) => published)).toHaveLength(1);
      expect((await wordsIn())[0]).toEqual(['publish', 'à la main 3']);
      for (let at = 0; at < 22; at++) await save(`essai ${at}`, { before: 'template', picture: pictureOf('B') });
      const all = await wordsIn();
      expect(all).toHaveLength(21);
      expect(all.at(-1)).toEqual(['publish', 'à la main 3']);
      expect(all[0]).toEqual(['template', 'essai 20']);
      expect(all.at(-2)).toEqual(['template', 'essai 1']);
      // The picture twenty-one of them show is there once, and those of versions let go are gone.
      const stored = await db.select().from(paperPictures).where(inArray(paperPictures.data, [pictureOf('A'), pictureOf('B')]));
      expect(stored.map(({ data }) => data)).toEqual([pictureOf('B')]);
    }, 60_000);

    it('is closed to who does not write papers, and to another paper’s versions', async () => {
      const [{ id }] = await versions();
      expect((await request(`${path}/versions`, { as: 'reader' })).status).toBe(403);
      expect((await request(`${path}/versions/${id}`, { as: 'reader' })).status).toBe(403);
      expect((await request(`/exams/${made.alone}/paper/versions/${id}`)).status).toBe(404);
      expect((await request(`${path}/versions/inconnue`)).status).toBe(404);
    });
  });
}

for (const [owner, path, ids] of [
  ['an exam', `/exams/${old.a}/paper`, [old.a, old.b]],
  ['an assessment', `/assessments/${oldAssessment}/paper`, [oldAssessment]],
] as const) {
  const isExam = path.startsWith('/exams');
  const table = sql.raw(isExam ? 'exams' : 'assessments');
  const read = async () => (await request(path)).body.data;
  const save = async (words: string, as: Who = 'one', picture?: string) => {
    const { updatedAt } = await read();
    const saved = await request(path, { as, method: 'PUT', data: { paper: paperOf(words, picture), updatedAt } });
    expect(saved.status).toBe(200);
    return saved.body.data.updatedAt as string;
  };
  const publish = async () => {
    const { updatedAt } = await read();
    expect((await request(`${path}/publish`, { method: 'POST', data: { supportsFreeText: true, updatedAt } })).status).toBe(200);
  };
  const history = async () => Promise.all(((await request(`${path}/versions`)).body.data as { id: string; reason: string; published: boolean }[])
    .map(async ({ id, reason, published }) => { const paper = (await request(`${path}/versions/${id}`)).body.data; return { words: wordsOf(paper), picture: paper.freeBlocks[1]?.src, reason, published }; }));
  const publications = async () => (await history()).filter(({ published }) => published).map(({ words }) => words);
  /** As a paper published before versions were kept: the copy is in its record alone. */
  const forgetHistory = async () => {
    await db.delete(paperVersionRecords).where(inArray(isExam ? paperVersionRecords.examId : paperVersionRecords.assessmentId, [...ids]));
    for (const id of ids) await db.execute(sql`update ${table} set paper_saved_by = null, paper_sitting_at = null where id = ${id}`);
    expect(await history()).toEqual([]);
  };

  describe(`${owner}'s paper published before versions were kept`, () => {
    it('keeps the publication the next one replaces, its picture with it, once', async () => {
      await save('publié avant', 'one', pictureOf('G'));
      await publish();
      await forgetHistory();
      await save('corrigé');
      await save('corrigé encore');
      await publish();
      expect(wordsOf((await read()).published)).toBe('corrigé encore');
      expect(await publications()).toEqual(['corrigé encore', 'publié avant']);
      expect((await history()).find(({ words }) => words === 'publié avant')?.picture).toBe(pictureOf('G'));
      await publish();
      await save('troisième');
      await publish();
      expect(await publications()).toEqual(['troisième', 'corrigé encore', 'publié avant']);
    });

    it('published again unchanged, is in its history once', async () => {
      await forgetHistory();
      await publish();
      expect(await publications()).toEqual(['troisième']);
    });

    if (isExam) it('keeps each section’s own publication when one takes their place', async () => {
      await forgetHistory();
      await db.update(exams).set({ publishedPaper: paperOf('publié pour B') as any, paperPublishedAt: '2026-12-01 09:00:00' }).where(eq(exams.id, old.b));
      await save('pour les deux');
      await publish();
      expect((await publications()).sort()).toEqual(['pour les deux', 'publié pour B', 'troisième']);
      expect((await request(`/exams/${old.b}/paper/versions`)).body.data).toHaveLength((await history()).length);
    });
  });

  describe(`${owner}'s paper saved by hand while another person writes`, () => {
    const keep = (updatedAt: string, as: Who = 'one') => request(`${path}/versions`, { as, method: 'POST', data: { updatedAt } });

    it('never keeps the other’s copy in this one’s name', async () => {
      const mine = await save('le mien');
      const theirs = await save('le leur', 'two');
      const before = await history();
      expect((await keep(mine)).status).toBe(409);
      expect(await history()).toEqual(before);
      expect(before.some(({ words }) => words === 'le leur')).toBe(false);
      expect((await keep(theirs, 'two')).status).toBe(200);
      expect((await history())[0]).toMatchObject({ words: 'le leur', reason: 'save' });
      expect((await request(`${path}/versions`, { method: 'POST', data: { updatedAt: theirs, reason: 'publish' } })).status).toBe(400);
    });
  });
}

describe('an exam renamed and out of other marks since', () => {
  for (const [owner, path, table, id] of [['an exam', `/exams/${old.a}/paper`, exams, old.a], ['an assessment', `/assessments/${oldAssessment}/paper`, assessments, oldAssessment]] as const) {
    it(`reads ${owner}'s version as it was saved, and opens the paper as the exam is now`, async () => {
      const { updatedAt } = (await request(path)).body.data;
      expect((await request(path, { method: 'PUT', data: { paper: paperOf('avant'), updatedAt } })).status).toBe(200);
      expect((await request(`${path}/versions`, { method: 'POST' })).status).toBe(200);
      await db.update(table).set({ title: 'Renommé', totalMarks: '10' }).where(eq(table.id, id));
      const [version] = (await request(`${path}/versions`)).body.data;
      const kept = (await request(`${path}/versions/${version.id}`)).body.data;
      const { draft } = (await request(path)).body.data;
      expect([kept, draft].map((paper) => [paper.title, paper.header.totalPoints, paper.header.finalScale])).toEqual([[`Versions ${id}`, 20, 20], ['Renommé', 10, 10]]);
    });
  }
});

describe('one Planning paper, its sections apart', () => {
  it('is one history for both, and each section’s own copy is kept before one replaces them', async () => {
    const list = async (id: string) => (await request(`/exams/${id}/paper/versions`)).body.data as { id: string }[];
    expect(await list(made.b)).toEqual(await list(made.a));
    await db.update(exams).set({ paper: paperOf('le texte de B') as any, paperUpdatedAt: '2030-01-05 09:00:00.5' }).where(eq(exams.id, made.b));
    const { updatedAt } = (await request(`/exams/${made.a}/paper`)).body.data;
    const before = new Set((await list(made.a)).map(({ id }) => id));
    expect((await request(`/exams/${made.a}/paper`, { method: 'PUT', data: { paper: paperOf('pour les deux'), updatedAt, over: ['2030-01-05 09:00:00.5'] } })).status).toBe(200);
    const added = (await list(made.a)).filter(({ id }) => !before.has(id));
    const words = await Promise.all(added.map(async ({ id }) => wordsOf((await request(`/exams/${made.a}/paper/versions/${id}`)).body.data)));
    expect(words.sort()).toEqual(['essai 21', 'le texte de B']);
  });

  it('stays with the section left, and goes with the last one, its pictures too', async () => {
    const held = [...new Set((await mine()).map(({ id }) => id))];
    await db.delete(exams).where(eq(exams.id, made.a));
    const left = (await request(`/exams/${made.b}/paper/versions`)).body.data;
    expect(left.length).toBeGreaterThan(15);
    expect((await request(`/exams/${made.b}/paper`, { method: 'DELETE' })).status).toBe(200);
    expect((await request(`/exams/${made.b}/paper/versions`)).body.data).toEqual([]);
    await db.delete(assessments).where(eq(assessments.id, assessment));
    expect(await mine()).toEqual([]);
    expect(await db.select({ id: paperVersions.id }).from(paperVersions).where(inArray(paperVersions.id, held))).toEqual([]);
    expect(await db.select({ id: paperPictures.id }).from(paperPictures).where(eq(paperPictures.data, pictureOf('B')))).toEqual([]);
  });

  it('goes with both sections deleted at the same moment', async () => {
    await db.insert(exams).values([made.a].map((id) => ({
      id, date: '2027-03-02', sectionIds: ['history-section-2026-a'], academicYearId: 'history-year-2026', teacherAssignmentId: 'history-assignment-2026',
      title: id, duration: 60, totalMarks: '20', passingMarks: '10', planningEntryId: planned, type: 'midterm' as const })));
    const put = (words: string, more: object) => request(`/exams/${made.a}/paper`, { method: 'PUT', data: { paper: paperOf(words, pictureOf('E')), ...more } });
    expect((await put('un', { updatedAt: null })).status).toBe(200);
    const { updatedAt } = (await request(`/exams/${made.a}/paper`)).body.data;
    expect((await put('deux', { updatedAt, before: 'import' })).status).toBe(200);
    const held = (await mine()).map(({ id }) => id);
    expect(held).toHaveLength(2);
    expect(new Set(held).size).toBe(1);
    await Promise.all([made.a, made.b].map((id) => db.delete(exams).where(eq(exams.id, id))));
    expect(await db.select({ id: paperVersions.id }).from(paperVersions).where(inArray(paperVersions.id, held))).toEqual([]);
    expect(await db.select({ id: paperPictures.id }).from(paperPictures).where(eq(paperPictures.data, pictureOf('E')))).toEqual([]);
  });
});
