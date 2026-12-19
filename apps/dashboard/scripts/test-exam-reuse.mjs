// Run with bun apps/dashboard/scripts/test-exam-reuse.mjs
// The whole builder over papers and a bank kept here: an exercise saved from one paper, put on a second one and edited
// there, the first paper and the saved exercise unchanged; then a teacher's own template.
// SHOTS=<folder> also writes what the screens look like.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const texts = Object.fromEntries(['fr', 'ar'].map((language) => [language, JSON.parse(readFileSync(path(`../../../packages/contracts/src/locales/${language}.json`), 'utf8')).examPaper]));

// The exam's own form, its account and its settings are not what is tested: these stand in for them.
const STANDINS = [
  [/(^|\/)(ExamForm|AssessmentForm)$/, 'export default () => null;'],
  [/(^|\/)useExams$/, 'export const useExams = () => ({});'],
  [/(^|\/)useAssessments$/, 'export const useAssessments = () => ({});'],
  [/(^|\/)useViewerRole$/, 'const can = () => !new URLSearchParams(location.search).has("read"); export const useViewerRole = () => ({ can });'],
  [/(^|\/)useSchoolPrintOptions$/, 'const school = { name: "École Test", logo: null, contact: [] }; export const useSchoolPrintBranding = () => ({ school, isSettingsLoading: false });'],
  [/(^|\/)hooks\/useYearScopedQuery$/, `import { useQuery } from '@tanstack/react-query';
    const scope = { accountScope: new URLSearchParams(location.search).get('account') ?? 'x', academicYear: '2026', ready: true };
    export const useAcademicYearScope = () => scope;
    export const useYearScopedDetail = ({ resource, parts, fetch }) => { const query = useQuery({ queryKey: [resource, ...parts], queryFn: fetch }); return { ...query, data: query.data?.data ?? null }; };`],
  [/(^|\/)utils\/yearScope$/, 'export const withAcademicYear = (_year, run) => run(); export const yearScopedKey = (resource) => [resource];'],
  [/(^|\/)http$/, `const send = async (method, url, data, params) => {
      const query = params ? '?' + new URLSearchParams(params) : '';
      const answer = await fetch('/api' + url + query, { method, body: data === undefined ? undefined : JSON.stringify(data) });
      const body = await answer.json();
      if (!answer.ok) throw Object.assign(new Error(body.message), { status: answer.status });
      return { data: body };
    };
    export const api = { get: (url, options) => send('GET', url, undefined, options?.params), post: (url, data) => send('POST', url, data ?? {}), put: (url, data) => send('PUT', url, data), delete: (url) => send('DELETE', url) };`],
  [/^next\/link$/, 'import { createElement } from "react"; export default (props) => createElement("a", props);'],
  [/^next\/navigation$/, 'const router = { push() {}, replace() {}, back() {} }; export const useRouter = () => router; export const usePathname = () => "/"; export const useSearchParams = () => new URLSearchParams();'],
];
const standins = {
  name: 'stand-ins',
  setup(build) {
    for (const [index, [filter, contents]] of STANDINS.entries()) {
      build.onResolve({ filter }, () => ({ path: String(index), namespace: 'stand-in' }));
      build.onLoad({ filter: new RegExp(`^${index}$`), namespace: 'stand-in' }, () => ({ loader: 'js', contents, resolveDir: path('..') }));
    }
  },
};

/** The app's own style sheet: what shows, wraps and scrolls is what a teacher gets. */
async function styles() {
  const here = createRequire(import.meta.url);
  const postcss = createRequire(here.resolve('@tailwindcss/postcss'))('postcss');
  const from = path('../src/styles/globals.css');
  return (await postcss([here('@tailwindcss/postcss')()]).process(readFileSync(from, 'utf8'), { from })).css;
}

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const gap = { partId: null, beforeQuestionId: null };
const header = (total) => ({
  kind: 'local', subject: 'Mathématiques', component: '', level: 'CE1', session: '', duration: '1h', direction: '', school: 'École Test', totalPoints: total, finalScale: total, showPoints: true,
});
const paperOf = (change, total = 20, language = 'fr') => ({ version: 1, title: '', language, header: header(total), text: { none: true, title: '', body: '' }, freeBlocks: [], parts: [], ...change });
const question = { id: 'q1', type: 'short_answer', prompt: 'Écris la date.', points: 1, choices: [], correctChoiceId: null, answer: null, expected: '', lines: 2, sentences: [], pairs: [], table: { columns: [], rows: [] }, example: false, figure: { grid: true, columns: 32, rows: 10, axis: null, shapes: '' } };
/** Two exercises written freely: the first with a table, a picture and an answer area. */
const writing = (one, two) => [
  { id: 'one', kind: 'text', ...gap, paragraphs: one, runs: [{ start: 0, end: one[0].length, bold: true }], layout: [{ index: 1, points: 2 }] },
  { id: 'grid', kind: 'table', ...gap, rows: [['5 + 3', '8 - 2'], ['', '']], align: ['center', 'center'], header: true, shading: [{ row: 0, column: 0, color: 'd9eaf7' }] },
  { id: 'pic', kind: 'image', ...gap, src: PIXEL, width: 20, ratio: 1, align: 'center' },
  { id: 'area', kind: 'lines', ...gap, count: 3, ruling: 'seyes' },
  { id: 'two', kind: 'text', ...gap, paragraphs: two, layout: [{ index: 1, points: 3 }] },
];
const start = () => ({
  a: paperOf({ header: { ...header(20), textSize: 'large', page: { footer: 'Bon travail' } }, freeBlocks: writing(['Exercice 1 : Calcule', 'Complète le tableau.'], ['Exercice 2 : Écris', 'Une phrase sur l’école.']) }),
  b: paperOf({ freeBlocks: [{ id: 'own', kind: 'text', ...gap, paragraphs: ['Avant', '', 'Après'] }], parts: [{ id: 'part', title: 'Partie', planned: 0, questions: [question] }] }),
  c: paperOf({}),
  ar: paperOf({ freeBlocks: writing(['التمرين الأول : احسب', 'أكمل الجدول.'], ['التمرين الثاني : اكتب', 'جملة عن المدرسة.']) }, 20, 'ar'),
});

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', headless: true });

/** The papers and the bank, as the server keeps them: plain copies, never the page's own objects. */
function server({ papers: more = {}, bank = [], marks: totalMarks = 20 } = {}) {
  const papers = { ...start(), ...more };
  const uses = [];
  let fail = null;
  let refuse = false;
  const state = (id) => ({
    exam: {
      id, title: `Examen ${id}`, date: '2026-12-20', duration: 60, totalMarks, type: 'exam', planned: false, control: null, controls: [],
      subject: { id: 'S1', name: 'Mathématiques', nameAr: 'الرياضيات' }, class: { id: 'C1', name: 'CE1' }, teacher: null,
    },
    targets: [{ id, section: { id: 'A', name: 'A' } }], draft: papers[id], published: null, status: 'draft', updatedAt: '2026-12-19T00:00:00Z', publishedAt: null, spellcheck: false, paperImport: false,
  });
  const blocksOf = (row) => row.exercise?.blocks ?? row.selection?.blocks ?? row.template?.freeBlocks ?? [];
  const summary = (row) => {
    const questions = row.question ? [row.question] : row.exercise?.part.questions ?? row.template?.parts.flatMap((part) => part.questions) ?? [];
    const marks = blocksOf(row).flatMap((block) => block.layout ?? []).reduce((sum, item) => sum + (item.points ?? 0), 0);
    return {
      id: row.id, kind: ['question', 'exercise', 'selection', 'template'].find((kind) => row[kind]), title: row.title, type: questions[0]?.type ?? null, questionCount: questions.length, withText: false, uses: 0,
      language: row.language, subject: { id: 'S1', name: 'Mathématiques', nameAr: null }, level: row.level, points: marks + questions.reduce((sum, item) => sum + item.points, 0),
      excerpt: questions[0]?.prompt ?? blocksOf(row).flatMap((block) => block.paragraphs ?? []).join('\n'), hasPicture: blocksOf(row).some((block) => block.kind === 'image'),
      shared: row.shared, mine: true, canChange: true, author: null, updatedAt: '',
    };
  };
  const answer = (method, url, body) => {
    const [, resource, id, action] = url.pathname.replace('/api', '').split('/');
    if (action === 'paper') {
      if (method === 'PUT') papers[id] = body.paper;
      return { data: state(id) };
    }
    if (resource !== 'question-bank') return null;
    if (action === 'use') { uses.push(id); return { data: { id } }; }
    const row = bank.find((item) => item.id === id);
    if (method === 'POST') { const saved = { id: `bank${bank.length + 1}`, ...body }; bank.push(saved); return { data: { ...summary(saved), ...saved } }; }
    if (method === 'PUT') { Object.assign(row, body); return { data: { ...summary(row), ...row } }; }
    if (method === 'DELETE') { bank.splice(bank.indexOf(row), 1); return { data: { id } }; }
    if (row) return { data: { question: null, exercise: null, selection: null, template: null, ...summary(row), ...row } };
    const kind = url.searchParams.get('kind');
    return { data: bank.map(summary).filter((item) => (kind ? item.kind === kind : item.kind !== 'template')) };
  };
  return {
    papers, bank, uses, failNext: (message) => { fail = message; }, refuseSaves: (on) => { refuse = on; },
    handle: async (route) => {
      const request = route.request();
      if (request.method() === 'PUT' && refuse) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'down' }) });
      const body = request.postData() ? JSON.parse(request.postData()) : undefined;
      if (fail && request.method() === 'POST') { const message = fail; fail = null; return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message }) }); }
      const data = answer(request.method(), new URL(request.url()), body);
      return route.fulfill({ status: data ? 200 : 404, contentType: 'application/json', body: JSON.stringify(data ?? { message: 'missing' }) });
    },
  };
}

async function open(app, school, query, { width = 1366, height = 820, touch = false, device } = {}) {
  // `device`: the same computer again, what its browser keeps with it.
  const context = device ?? await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('dialog', (dialog) => dialog.accept());
  await page.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/app.js') return route.fulfill({ contentType: 'text/javascript', body: app.source });
    if (pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: app.css });
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"><div id="app"></div><script type="module" src="/app.js"></script>' });
    if (pathname.startsWith('/api/')) return school.handle(route);
    return route.abort();
  });
  await page.goto('http://paper.test/?' + query);
  await page.locator('.exam-pages > .exam-paper').first().waitFor().catch((error) => { throw errors.length ? new Error(errors.join('\n')) : error; });
  const t = texts[query.includes('lang=ar') ? 'ar' : 'fr'];
  const field = (words) => page.locator('.exam-pages [data-writing]').filter({ hasText: words }).first();
  const it = {
    page, errors, t, field, context,
    dialog: page.getByRole('dialog'),
    /** The paper's own menu, opened on some of its words. */
    menu: async (words, entry) => {
      await field(words).click({ position: { x: 20, y: 8 } });
      await field(words).click({ button: 'right', position: { x: 20, y: 8 } });
      await page.getByRole('menuitem', { name: entry, exact: true }).click();
    },
    shot: async (name) => { if (process.env.SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } },
    /** Waits for what was saved to say so: the builder saves by itself. */
    saved: async (check) => {
      const deadline = Date.now() + 8000;
      while (!check()) { assert.ok(Date.now() < deadline, `not saved: ${check}`); await page.waitForTimeout(50); }
    },
    close: async () => { assert.deepEqual(errors, []); await context.close(); },
  };
  return it;
}

const kinds = (blocks) => blocks.map((block) => block.kind);
const marks = (paper) => paper.freeBlocks.flatMap((block) => block.layout ?? []).reduce((sum, item) => sum + (item.points ?? 0), 0);
const fits = (it, what) => it.page.evaluate(() => ({ page: document.documentElement.scrollWidth - innerWidth, dialog: [...document.querySelectorAll('[role=dialog]')].map((box) => { const { left, right, top, bottom } = box.getBoundingClientRect(); return Math.min(left, innerWidth - right, top, innerHeight - bottom); }) }))
  .then(({ page, dialog }) => { assert.ok(page <= 0, `${what}: the page scrolls sideways by ${page}`); assert.ok(dialog.every((room) => room >= -1), `${what}: the dialog leaves the screen (${dialog})`); });

/** The owner's check: an exercise saved, put on a second paper and its points edited there. */
async function testExercise(app) {
  const school = server();
  const before = structuredClone(school.papers.a);
  const a = await open(app, school, 'id=a');
  await a.menu('Complète le tableau', a.t.reuse.action);
  await a.dialog.getByRole('button', { name: a.t.reuse.scope.exercise, exact: true, pressed: true }).waitFor();
  assert.equal(await a.dialog.getByRole('checkbox', { checked: true }).count(), 5, 'its heading, instruction, table, picture and answer area');
  assert.equal(await a.dialog.locator('.exam-paper table').count(), 1);
  await fits(a, 'keep');
  await a.shot('keep-fr');
  // Refused once: the dialog stays, and saving again works.
  school.failNext('Plus de connexion');
  const save = a.dialog.getByRole('button', { name: a.t.bank.confirmSave, exact: true });
  await save.click();
  await a.page.getByText('Plus de connexion').waitFor();
  assert.equal(school.bank.length, 0);
  await save.click();
  await a.page.getByText(a.t.reuse.saved).waitFor();
  await a.dialog.waitFor({ state: 'detached' });
  assert.equal(school.bank[0].title, 'Exercice 1 : Calcule');
  assert.equal(school.bank[0].shared, false);
  assert.deepEqual(kinds(school.bank[0].selection.blocks), ['text', 'table', 'image', 'lines']);
  // The caret is back in the words: typing goes on.
  await a.page.waitForFunction(() => document.activeElement?.matches('[data-writing]'));
  await a.close();
  assert.deepEqual(school.papers.a, before, 'keeping changes nothing on the paper');
  const saved = structuredClone(school.bank[0]);

  const b = await open(app, school, 'id=b');
  await b.menu('Avant', b.t.reuse.insert);
  await b.dialog.getByRole('button', { name: /Exercice 1 : Calcule/ }).click();
  await b.dialog.locator('.exam-paper table').waitFor();
  await b.shot('bank-fr');
  await b.dialog.getByRole('button', { name: b.t.bank.insert, exact: true }).click();
  await b.page.getByText(b.t.reuse.inserted).waitFor();
  await b.saved(() => school.papers.b.freeBlocks.length === 5);
  const put = school.papers.b;
  assert.deepEqual(kinds(put.freeBlocks), ['text', 'table', 'image', 'lines', 'text']);
  assert.deepEqual(put.freeBlocks[0].paragraphs, ['Avant', 'Exercice 1 : Calcule', 'Complète le tableau.']);
  assert.deepEqual(put.freeBlocks[0].runs, [{ start: 6, end: 26, bold: true }]);
  assert.equal(marks(put), 2);
  assert.deepEqual(school.uses, ['bank1']);
  const known = [...before.freeBlocks, ...saved.selection.blocks].map((block) => block.id);
  assert.equal(put.freeBlocks.some((block) => known.includes(block.id)), false);
  await b.shot('inserted-fr');
  // One change: undone and done again at once.
  await b.page.keyboard.press('Control+z');
  await b.saved(() => school.papers.b.freeBlocks.length === 1);
  await b.page.keyboard.press('Control+y');
  await b.saved(() => school.papers.b.freeBlocks.length === 5);

  // Its points and its words changed on the second paper alone.
  await b.field('Complète le tableau').click();
  await b.page.keyboard.press('Control+End');
  await b.page.getByLabel(b.t.marks.value, { exact: true }).first().fill('4');
  await b.saved(() => marks(school.papers.b) === 4);
  await b.field('Complète le tableau').click();
  await b.page.keyboard.press('Control+End');
  await b.page.keyboard.type(' Vite.');
  await b.saved(() => school.papers.b.freeBlocks[0].paragraphs.at(-1).endsWith('Vite.'));
  await b.close();
  assert.deepEqual(school.papers.a, before, 'the first paper is unchanged');
  assert.deepEqual(school.bank[0], saved, 'the saved exercise is unchanged');

  // Opened again, it is all there.
  const again = await open(app, school, 'id=b');
  await again.field('Vite.').waitFor();
  await again.close();
}

/** A paper kept as a template, then started from on a blank one; a look alone; renamed and deleted. */
async function testTemplate(app) {
  const school = server();
  const before = structuredClone(school.papers.a);
  const a = await open(app, school, 'id=a');
  const templates = async (it) => {
    await it.page.getByRole('button', { name: it.t.ribbon.file, exact: true }).click();
    await it.page.getByRole('menuitem', { name: it.t.templates.open }).click();
  };
  await templates(a);
  await fits(a, 'templates');
  await a.shot('templates-fr');
  await a.dialog.getByRole('button', { name: a.t.templates.save, exact: true }).click();
  await a.dialog.getByRole('textbox').fill('Contrôle de calcul');
  await a.shot('template-save-fr');
  await a.dialog.getByRole('button', { name: a.t.bank.confirmSave, exact: true }).click();
  await a.page.getByText(a.t.templates.saved, { exact: true }).waitFor();
  await a.dialog.getByRole('button', { name: a.t.templates.save, exact: true }).click();
  await a.dialog.getByText(a.t.templates.look, { exact: true }).click();
  await a.dialog.getByRole('textbox').fill('Ma mise en page');
  await a.dialog.getByRole('button', { name: a.t.bank.confirmSave, exact: true }).click();
  await a.dialog.getByRole('button', { name: /Ma mise en page/ }).waitFor();
  await a.close();
  assert.deepEqual(school.papers.a, before);
  const [whole, look] = school.bank;
  assert.equal(whole.template.header.school, '');
  assert.deepEqual([look.template.freeBlocks ?? [], look.template.parts], [[], []]);
  const saved = structuredClone(whole);

  const c = await open(app, school, 'id=c');
  await templates(c);
  await c.dialog.getByText(c.t.templates.own, { exact: true }).click();
  await c.dialog.getByRole('button', { name: /Contrôle de calcul/ }).click();
  await c.dialog.locator('.exam-pages > .exam-paper').first().waitFor();
  await c.shot('template-preview-fr');
  await c.dialog.getByRole('button', { name: c.t.templates.use, exact: true }).click();
  await c.saved(() => school.papers.c.freeBlocks.length === 5);
  assert.equal(school.papers.c.header.page.footer, 'Bon travail');
  assert.equal(school.papers.c.header.textSize, 'large');
  assert.equal(marks(school.papers.c), 5);
  await c.field('Complète le tableau').click();
  await c.page.keyboard.type('X');
  await c.saved(() => JSON.stringify(school.papers.c).includes('X'));
  assert.deepEqual(school.bank[0], saved, 'the template is unchanged');
  await c.close();

  // The look alone, on a paper with content: the content stays.
  const b = await open(app, school, 'id=b');
  await templates(b);
  await b.dialog.getByText(b.t.templates.own, { exact: true }).click();
  await b.dialog.getByRole('button', { name: /Ma mise en page/ }).click();
  await b.dialog.getByText(b.t.templates.lookHint).waitFor();
  await b.dialog.getByRole('button', { name: b.t.templates.use, exact: true }).click();
  await b.saved(() => school.papers.b.header.textSize === 'large');
  assert.equal(school.papers.b.parts[0].questions[0].prompt, 'Écris la date.');
  assert.deepEqual(school.papers.b.freeBlocks[0].paragraphs, ['Avant', '', 'Après']);
  await b.page.keyboard.press('Control+z');
  await b.saved(() => school.papers.b.header.textSize === undefined);
  await templates(b);
  await b.dialog.getByText(b.t.templates.own, { exact: true }).click();
  await b.dialog.getByRole('button', { name: /Ma mise en page/ }).click();
  await b.dialog.getByRole('button', { name: b.t.bank.options, exact: true }).click();
  await b.page.getByRole('menuitem', { name: b.t.templates.remove, exact: true }).click();
  await b.dialog.getByRole('button', { name: b.t.templates.remove, exact: true }).click();
  await b.saved(() => school.bank.length === 1);
  await b.close();
}

/** A part with a question open: kept whole, its writing with it, and put back as a part, on an assessment. */
async function testPart(app) {
  const school = server();
  school.papers.b.freeBlocks.push({ id: 'mine', kind: 'text', partId: 'part', beforeQuestionId: 'q1', paragraphs: ['Observe bien.'], layout: [{ index: 0, points: 2 }] });
  const b = await open(app, school, 'id=b&assessment');
  await b.page.locator('.exam-pages [data-block="q:q1"]').first().click();
  // Nothing is added under the questions: no wish printed, no button floating there.
  await b.shot('question-chosen-fr');
  assert.equal(await b.page.locator('.exam-pages').getByText(/Bon courage/).count(), 0);
  assert.equal(await b.page.getByRole('button', { name: 'Insérer ici' }).count(), 0);
  await b.page.getByRole('button', { name: b.t.bank.save, exact: true }).first().click();
  await b.dialog.getByText(b.t.writing.bank).waitFor();
  await b.dialog.getByText(b.t.bank.scopeExercise.replace('{{count}}', '1')).click();
  await b.dialog.getByRole('button', { name: b.t.bank.confirmSave, exact: true }).click();
  await b.dialog.waitFor({ state: 'detached' });
  const saved = structuredClone(school.bank[0]);
  assert.deepEqual(saved.exercise.blocks.map((block) => block.id), ['mine']);
  await b.close();

  const a = await open(app, school, 'id=a&assessment');
  await a.menu('Une phrase', a.t.reuse.insert);
  await a.dialog.getByRole('button', { name: /Partie/ }).last().click();
  await a.dialog.getByRole('button', { name: a.t.bank.insertExercise, exact: true }).click();
  await a.saved(() => school.papers.a.parts.length === 1);
  const [part] = school.papers.a.parts;
  assert.equal(part.title, 'Partie');
  const block = school.papers.a.freeBlocks.find((item) => item.paragraphs?.[0] === 'Observe bien.');
  assert.deepEqual([block.partId, block.beforeQuestionId], [part.id, part.questions[0].id]);
  assert.notEqual(part.questions[0].id, 'q1');
  assert.equal(marks(school.papers.a), 7);
  assert.deepEqual(school.bank[0], saved);
  await a.close();
}

const text = (id, paragraphs, rest = {}) => ({ id, kind: 'text', ...gap, paragraphs, ...rest });
const picture = (id) => ({ id, kind: 'image', ...gap, src: PIXEL, width: 20, ratio: 1, align: 'center' });
const entry = (id, title, content) => ({ id, title, subjectId: 'S1', level: 'CE1', language: 'fr', shared: false, ...content });

/** A template marked out of 20 on an exam out of 200: its points stay ones a question may carry, and the teacher is told. */
async function testTemplatePoints(app) {
  const template = paperOf({ parts: [{ id: 'tp', title: 'Calcul', planned: 20, questions: [{ ...question, id: 't1', points: 15 }, { ...question, id: 't2', points: 5 }] }] });
  const school = server({ marks: 200, papers: { c: paperOf({}, 200) }, bank: [entry('bank1', 'Contrôle sur 20', { template })] });
  const c = await open(app, school, 'id=c');
  await c.page.getByRole('button', { name: c.t.ribbon.file, exact: true }).click();
  await c.page.getByRole('menuitem', { name: c.t.templates.open }).click();
  await c.dialog.getByText(c.t.templates.own, { exact: true }).click();
  await c.dialog.getByRole('button', { name: /Contrôle sur 20/ }).click();
  await c.dialog.getByRole('button', { name: c.t.templates.use, exact: true }).click();
  const told = c.t.toast.pointsKept.replace('{{total}}', '200').replace('{{max}}', '100');
  await c.page.getByText(told, { exact: true }).waitFor();
  await c.saved(() => school.papers.c.parts.length === 1);
  assert.deepEqual(school.papers.c.parts[0].questions.map((item) => item.points), [15, 5]);
  await c.shot('points-kept-fr');
  // « Ajuster à 200 » would do the same: it says why it does not.
  await c.page.getByRole('button', { name: c.t.meta.fit.replace('{{total}}', '200') }).first().click();
  await c.page.getByText(told, { exact: true }).nth(1).waitFor();
  assert.deepEqual(school.papers.c.parts[0].questions.map((item) => item.points), [15, 5]);
  await c.close();
}

/** Saved writing where there are no words: on an empty paragraph that carries points, and after the table whose cell is chosen. */
async function testPlaces(app) {
  const school = server({
    papers: {
      scored: paperOf({ freeBlocks: [text('own', ['Avant', '', 'Après'], { layout: [{ index: 1, points: 2 }] })] }),
      grid: paperOf({ freeBlocks: [text('own', ['Avant']), { id: 'grid', kind: 'table', ...gap, rows: [['5 + 3', '8 - 2'], ['', '']], align: ['center', 'center'], header: true }, text('end', ['Après'])] }),
    },
    bank: [entry('bank1', 'Exercice gardé', { selection: { blocks: [text('s', ['Exercice gardé', 'Calcule.'], { layout: [{ index: 1, points: 3 }] })] } })],
  });
  const insert = async (it) => {
    await it.dialog.getByRole('button', { name: /Exercice gardé/ }).click();
    await it.dialog.getByRole('button', { name: it.t.bank.insert, exact: true }).click();
    await it.page.getByText(it.t.reuse.inserted).waitFor();
  };
  const scored = await open(app, school, 'id=scored');
  await scored.field('Avant').click();
  await scored.page.keyboard.press('Control+Home');
  await scored.page.keyboard.press('ArrowDown');
  await fromRibbon(scored);
  await insert(scored);
  await scored.saved(() => marks(school.papers.scored) === 5);
  assert.deepEqual(school.papers.scored.freeBlocks.flatMap((block) => block.paragraphs), ['Avant', '', 'Exercice gardé', 'Calcule.', 'Après']);
  await scored.shot('scored-fr');
  await scored.page.keyboard.press('Control+z');
  await scored.saved(() => marks(school.papers.scored) === 2);
  await scored.close();

  const grid = await open(app, school, 'id=grid');
  await grid.page.locator('.exam-pages textarea[data-cell="1:0"]').first().click();
  await fromRibbon(grid);
  await insert(grid);
  await grid.saved(() => marks(school.papers.grid) === 3);
  assert.deepEqual(school.papers.grid.freeBlocks.map((block) => block.paragraphs ?? block.kind), [['Avant'], 'table', ['Exercice gardé', 'Calcule.', 'Après']]);
  await grid.shot('after-table-fr');
  await grid.close();
}

/** Accueil → Question → Depuis la banque, at the place the teacher was. */
async function fromRibbon(it) {
  await it.page.getByRole('tab', { name: it.t.ribbon.home, exact: true }).click();
  await it.page.locator('#ribbon-tools').getByRole('button', { name: it.t.part.addQuestion, exact: true }).first().click();
  await it.dialog.getByText(it.t.bank.tabBank, { exact: true }).first().click();
}

/** Points put on an empty paper before any words: still there when it is opened again, and under the first words typed. */
async function testPointsFirst(app) {
  const school = server();
  const c = await open(app, school, 'id=c');
  const points = async (it) => Number(await it.page.getByLabel(it.t.marks.value, { exact: true }).first().inputValue());
  await c.page.locator('.exam-pages [data-writing]').first().click();
  await c.page.locator('#ribbon-tools').getByRole('button', { name: c.t.marks.addHint, exact: true }).first().click();
  await c.page.getByLabel(c.t.marks.value, { exact: true }).first().fill('3');
  await c.saved(() => marks(school.papers.c) === 3);
  await c.close();
  const again = await open(app, school, 'id=c');
  await again.page.locator('.exam-pages [data-writing]').first().click();
  assert.equal(await points(again), 3);
  await again.shot('points-first-fr');
  await again.page.keyboard.type('Calcule.');
  await again.saved(() => JSON.stringify(school.papers.c).includes('Calcule.'));
  assert.equal(marks(school.papers.c), 3);
  await again.close();
}

/** Sharing: kept for a teacher's next exercise, never for a whole exam, nor for another account of the same computer. */
async function testSharing(app) {
  const school = server();
  const a = await open(app, school, 'id=a&account=one');
  const shared = (it) => it.dialog.getByRole('switch').getAttribute('aria-checked');
  const keep = (it) => it.menu('Complète le tableau', it.t.reuse.action);
  const asTemplate = async (it) => {
    await it.page.getByRole('button', { name: it.t.ribbon.file, exact: true }).click();
    await it.page.getByRole('menuitem', { name: it.t.templates.open }).click();
    await it.dialog.getByRole('button', { name: it.t.templates.save, exact: true }).click();
  };
  await keep(a);
  assert.equal(await shared(a), 'false');
  await a.dialog.getByRole('switch').click();
  await a.dialog.getByRole('button', { name: a.t.bank.confirmSave, exact: true }).click();
  await a.dialog.waitFor({ state: 'detached' });
  assert.equal(school.bank[0].shared, true);
  await keep(a);
  assert.equal(await shared(a), 'true', 'an exercise starts from the last choice');
  await a.page.keyboard.press('Escape');
  await a.dialog.waitFor({ state: 'detached' });

  await asTemplate(a);
  assert.equal(await shared(a), 'false', 'a whole exam starts private');
  // Shared as a look, then the whole exam chosen: asked again.
  await a.dialog.getByText(a.t.templates.look, { exact: true }).click();
  await a.dialog.getByRole('switch').click();
  await a.dialog.getByText(a.t.templates.content, { exact: true }).click();
  assert.equal(await shared(a), 'false', 'a look shared does not share the exam');
  await a.dialog.getByRole('button', { name: a.t.bank.confirmSave, exact: true }).click();
  await a.saved(() => school.bank.length === 2);
  assert.equal(school.bank[1].shared, false);
  await a.page.getByText(a.t.templates.saved, { exact: true }).waitFor();

  // Another teacher on the same computer.
  const other = await open(app, school, 'id=a&account=two', { device: a.context });
  await keep(other);
  assert.equal(await shared(other), 'false', 'the choice is its account’s own');
  assert.deepEqual(other.errors, []);
  await a.close();
}

/** A part's title ticked alone: nothing to save, and why is said; with a question, it saves. */
async function testTitleAlone(app) {
  const school = server();
  school.papers.b.freeBlocks.push({ id: 'mine', kind: 'text', partId: 'part', beforeQuestionId: 'q1', paragraphs: ['Observe bien.'] });
  const b = await open(app, school, 'id=b');
  await b.menu('Observe bien.', b.t.reuse.action);
  const save = b.dialog.getByRole('button', { name: b.t.bank.confirmSave, exact: true });
  for (const box of await b.dialog.getByRole('checkbox').all()) await box.uncheck();
  await b.dialog.getByText(b.t.reuse.choose).waitFor();
  const title = b.dialog.getByRole('checkbox', { name: 'Partie' });
  await title.check();
  await b.dialog.getByText(b.t.reuse.titleAlone).waitFor();
  assert.equal(await save.isDisabled(), true);
  await b.shot('title-alone-fr');
  await b.dialog.getByRole('checkbox', { name: 'Écris la date.' }).check();
  await save.click();
  await b.saved(() => school.bank.length === 1);
  assert.equal(school.bank[0].exercise.part.title, 'Partie');
  await b.close();
}

/** A template with more points than its mark, on an exam of a larger one: its part would pass what the server takes. */
async function testPartPoints(app) {
  const questions = Array.from({ length: 22 }, (_, index) => ({ ...question, id: `t${index}`, points: 2 }));
  const template = paperOf({ parts: [{ id: 'tp', title: 'Calcul', planned: 44, questions }] });
  const school = server({ marks: 500, papers: { c: paperOf({}, 500) }, bank: [entry('bank1', 'Contrôle chargé', { template })] });
  const c = await open(app, school, 'id=c');
  await c.page.getByRole('button', { name: c.t.ribbon.file, exact: true }).click();
  await c.page.getByRole('menuitem', { name: c.t.templates.open }).click();
  await c.dialog.getByText(c.t.templates.own, { exact: true }).click();
  await c.dialog.getByRole('button', { name: /Contrôle chargé/ }).click();
  await c.dialog.getByRole('button', { name: c.t.templates.use, exact: true }).click();
  await c.page.getByText(c.t.toast.partPointsKept.replace('{{total}}', '500').replace('{{max}}', '1000'), { exact: true }).waitFor();
  await c.saved(() => school.papers.c.parts.length === 1);
  assert.equal(school.papers.c.parts[0].planned, 44);
  await c.close();
}

/** An exercise whose figure has no room: nothing of it goes on the paper, and the teacher is told why. */
async function testNoPictureRoom(app) {
  const full = paperOf({ freeBlocks: [text('own', ['Avant']), ...Array.from({ length: 12 }, (_, index) => picture(`p${index}`))] });
  const school = server({
    papers: { full },
    bank: [entry('bank1', 'La figure', { exercise: { part: { id: 'e', title: 'La figure', planned: 0, questions: [{ ...question, id: 'eq', prompt: 'Observe la figure.', image: { src: PIXEL, width: 50 } }] }, text: null } })],
  });
  const before = structuredClone(full);
  const it = await open(app, school, 'id=full');
  await it.menu('Avant', it.t.reuse.insert);
  await it.dialog.getByRole('button', { name: /La figure/ }).last().click();
  await it.dialog.getByRole('button', { name: it.t.bank.insertExercise, exact: true }).click();
  await it.page.getByText(it.t.bank.tooManyPictures.replace('{{count}}', '1').replace('{{room}}', '0'), { exact: true }).waitFor();
  await it.shot('no-picture-room-fr');
  assert.equal(await it.page.locator('.exam-pages').getByText('Observe la figure.').count(), 0);
  assert.deepEqual(school.uses, []);
  // The paper can still be written on and saved, with nothing added.
  await it.field('Avant').click();
  await it.page.keyboard.press('End');
  await it.page.keyboard.type('!');
  await it.saved(() => school.papers.full.freeBlocks[0].paragraphs[0] === 'Avant!');
  assert.deepEqual(school.papers.full.parts, before.parts);
  assert.deepEqual(school.papers.full.freeBlocks.slice(1), before.freeBlocks.slice(1));
  await it.close();
}

/** What the strip says of saving never moves what stands beside it, from before the first save to a failed one. */
async function testSavingStaysStill(app) {
  for (const [id, language, width] of [['b', 'fr', 1366], ['ar', 'ar', 1366], ['b', 'fr', 390]]) {
    const school = server();
    const it = await open(app, school, `id=${id}&lang=${language}`, { width });
    await it.page.clock.install();
    const words = it.page.locator('.exam-pages [data-writing]').first();
    await words.click();
    await it.page.evaluate(() => document.fonts.ready);
    // Every frame: where the strip's own buttons and badge stand.
    await it.page.evaluate((publish) => {
      const button = [...document.querySelectorAll('button')].find((item) => item.getAttribute('aria-label') === publish);
      const strip = button.parentElement;
      window.places = new Set();
      const look = () => {
        window.places.add([...strip.children].map((item) => { const box = item.getBoundingClientRect(); return `${Math.round(box.left)}-${Math.round(box.right)}`; }).join(' '));
        requestAnimationFrame(look);
      };
      look();
    }, it.t.actions.publish);
    const said = (text) => it.page.getByText(text, { exact: true }).waitFor({ state: width < 640 ? 'attached' : 'visible' });
    await it.page.keyboard.type('x');
    await said(it.t.save.savedNow);
    await it.page.clock.fastForward(90_000);
    await it.page.getByText(new RegExp(`^${it.t.save.savedAt.split('{{')[0]}`)).waitFor({ state: 'attached' });
    await it.page.keyboard.type('y');
    await said(it.t.save.savedNow);
    if (width >= 640) {
      school.refuseSaves(true);
      await it.page.keyboard.type('z');
      await said(it.t.save.failed);
      await it.shot(`save-failed-${language}`);
    }
    const places = await it.page.evaluate(() => [...window.places]);
    assert.equal(places.length, 1, `${language} ${width}: the strip moved\n${places.join('\n')}`);
    await it.close();
  }
}

/** Arabic on a phone, touched: kept and put back; and a reader is offered neither. */
async function testPhoneAndReading(app) {
  const school = server();
  const a = await open(app, school, 'id=ar&lang=ar', { width: 390, height: 780, touch: true });
  await a.field('أكمل الجدول').tap();
  await a.page.getByRole('button', { name: a.t.reuse.action, exact: true }).tap();
  await a.dialog.getByRole('button', { name: a.t.reuse.scope.exercise, exact: true, pressed: true }).waitFor();
  await fits(a, 'keep on a phone');
  await a.shot('keep-ar-390');
  await a.dialog.getByRole('button', { name: a.t.bank.confirmSave, exact: true }).tap();
  await a.saved(() => school.bank.length === 1);
  await a.dialog.waitFor({ state: 'detached' });
  assert.equal(school.bank[0].language, 'ar');
  await a.close();
  const wide = await open(app, school, 'id=ar&lang=ar', { width: 1280 });
  await wide.menu('أكمل الجدول', wide.t.reuse.action);
  await wide.shot('keep-ar-1280');
  await wide.close();

  // On the narrowest computer screen, in both languages, the bar still shows every group open.
  for (const language of ['fr', 'ar']) {
    const bar = await open(app, school, `id=${language === 'ar' ? 'ar' : 'a'}&lang=${language}`, { width: 1280 });
    await bar.page.locator('.exam-pages [data-writing]').first().click();
    for (const label of [bar.t.reuse.action, bar.t.panel.plan, bar.t.writing.justify]) {
      const box = await bar.page.getByRole('button', { name: label, exact: true }).first().boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= 1280, `${language}: « ${label} » shows in the bar`);
    }
    await bar.shot(`bar-${language}-1280`);
    await bar.close();
  }

  const reading = await open(app, school, 'id=a&read');
  assert.equal(await reading.page.getByRole('button', { name: reading.t.reuse.action, exact: true }).count(), 0);
  assert.equal(await reading.page.locator('[data-writing]').count(), 0);
  await reading.close();
}

try {
  const css = await styles();
  for (const mode of ['development', 'production']) {
    const result = await Bun.build({ entrypoints: [path('../tests/features/Exams/paperReuse.fixture.tsx')], target: 'browser', plugins: [standins], define: { 'process.env.NODE_ENV': JSON.stringify(mode) } });
    if (!result.success) throw new AggregateError(result.logs, 'Could not build the fixture');
    const app = { css, source: await result.outputs[0].text() };
    // A few pages at a time: more at once, and a slow computer makes one time out.
    const results = [];
    for (const tests of [[testExercise, testTemplate, testPart, testPhoneAndReading], [testTemplatePoints, testPlaces, testNoPictureRoom, testSavingStaysStill], [testPointsFirst, testSharing, testTitleAlone, testPartPoints]]) {
      results.push(...await Promise.allSettled(tests.map((test) => test(app))));
    }
    const failed = results.flatMap((each) => (each.status === 'rejected' ? [each.reason] : []));
    for (const error of failed) console.error(error);
    if (failed.length) throw new Error(`${mode}: ${failed.length} failed`);
    console.log(`${mode}: passed`);
  }
} finally {
  await browser.close();
}
