// The whole exam paper builder over papers and a bank kept here: what the browser suites on it share (test-exam-reuse, test-exam-equation).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { examPaperFacts, examPaperNeeds, withExamFacts } from '@sms/contracts';

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const texts = Object.fromEntries(['fr', 'ar', 'en', 'es'].map((language) => [language, JSON.parse(readFileSync(path(`../../../packages/contracts/src/locales/${language}.json`), 'utf8')).examPaper]));

// The exam's own form, its account and its settings are not what is tested: these stand in for them.
const STANDINS = [
  [/(^|\/)(ExamForm|AssessmentForm)$/, 'export default () => null;'],
  [/(^|\/)useExams$/, 'export const useExams = () => ({});'],
  [/(^|\/)useAssessments$/, 'export const useAssessments = () => ({});'],
  [/(^|\/)useViewerRole$/, 'const asked = new URLSearchParams(location.search); const can = (permission) => !asked.has("read") && !(asked.has("teacher") && permission.startsWith("create:")); export const useViewerRole = () => ({ can });'],
  [/(^|\/)useSchoolPrintOptions$/, 'const school = { name: "École Test", logo: null, contact: [] }; export const useSchoolPrintBranding = () => ({ school, isSettingsLoading: false });'],
  [/(^|\/)hooks\/useYearScopedQuery$/, `import { useQuery } from '@tanstack/react-query';
    const scope = { accountScope: new URLSearchParams(location.search).get('account') ?? 'x', academicYear: '2026', ready: true };
    export const useAcademicYearScope = () => scope;
    export const useYearScopedDetail = ({ resource, parts, fetch, enabled }) => { const query = useQuery({ queryKey: [resource, ...parts], queryFn: fetch, enabled }); return { ...query, isFresh: query.isFetchedAfterMount, data: query.data?.data ?? null }; };`],
  [/(^|\/)utils\/yearScope$/, 'export const withAcademicYear = (_year, run) => run(); export const yearScopedKey = (resource) => [resource];'],
  [/(^|\/)http$/, `const send = async (method, url, data, params) => {
      const query = params ? '?' + new URLSearchParams(params) : '';
      const answer = await fetch('/api' + url + query, { method, body: data === undefined ? undefined : JSON.stringify(data) });
      const body = await answer.json();
      if (!answer.ok) throw Object.assign(new Error(body.message), { name: 'AuthError', status: answer.status });
      return { data: body };
    };
    export const api = { get: (url, options) => send('GET', url, undefined, options?.params), post: (url, data) => send('POST', url, data ?? {}), put: (url, data) => send('PUT', url, data), delete: (url) => send('DELETE', url) };`],
  [/^next\/link$/, 'import { createElement } from "react"; export default (props) => createElement("a", props);'],
  [/^next\/navigation$/, 'const router = { push(to) { (window.pushed ??= []).push(to); }, replace() {}, back() {} }; export const useRouter = () => router; export const usePathname = () => "/"; export const useSearchParams = () => new URLSearchParams();'],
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

// NAJM_EDITOR=<its built folder>: another najm-editor than the installed one, before it is published; React stays the app's.
const candidate = process.env.NAJM_EDITOR;
const najmEditor = {
  name: 'najm-editor',
  setup(build) {
    build.onResolve({ filter: /^najm-editor(\/(react|docx))?$/ }, ({ path: name }) => ({ path: `${candidate}/dist/${name.split('/')[1] ?? 'index'}.js` }));
    build.onResolve({ filter: /^(react|react-dom|scheduler)(\/.*)?$/ }, ({ path: name }) => ({ path: Bun.resolveSync(name, path('..')) }));
  },
};
/** najm-editor's own style sheet, of the one the pages are built with. */
export const editorStyles = () => readFileSync(candidate ? `${candidate}/dist/styles.css` : createRequire(import.meta.url).resolve('najm-editor/styles.css'), 'utf8');

/** The app's own style sheet: what shows, wraps and scrolls is what a teacher gets. */
export async function styles() {
  const here = createRequire(import.meta.url);
  const postcss = createRequire(here.resolve('@tailwindcss/postcss'))('postcss');
  const from = path('../src/styles/globals.css');
  return (await postcss([here('@tailwindcss/postcss')()]).process(readFileSync(from, 'utf8'), { from })).css;
}

export const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
export const gap = { partId: null, beforeQuestionId: null };
export const header = (total) => ({
  kind: 'local', subject: 'Mathématiques', component: '', level: 'CE1', session: '', duration: '1h', direction: '', school: 'École Test', totalPoints: total, finalScale: total, showPoints: true,
});
export const paperOf = (change, total = 20, language = 'fr') => ({ version: 1, title: '', language, header: header(total), text: { none: true, title: '', body: '' }, freeBlocks: [], parts: [], ...change });
export const question = { id: 'q1', type: 'short_answer', prompt: 'Écris la date.', points: 1, choices: [], correctChoiceId: null, answer: null, expected: '', lines: 2, sentences: [], pairs: [], table: { columns: [], rows: [] }, example: false, figure: { grid: true, columns: 32, rows: 10, axis: null, shapes: '' } };
/** Two exercises written freely: the first with a table, a picture and an answer area. */
export const writing = (one, two) => [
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

export const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', headless: true });

/** The papers and the bank, as the server keeps them: plain copies, never the page's own objects. `published`: the copies published, by paper. `ai`: what the AI import reads, whatever it is given; without it, the account has none. */
export function server({ papers: more = {}, published = {}, bank = [], marks: totalMarks = 20, ai = null, spelling = null, linked = [], newEditing = true } = {}) {
  const papers = { ...start(), ...more };
  const uses = [];
  const created = [];
  // Each paper's earlier versions, the last first: what a save replaced when it said why, and what was kept by hand (PaperVersionService.ts).
  const versions = {};
  const keep = (id, reason) => { if (papers[id]) (versions[id] ??= []).unshift({ id: `v${Object.values(versions).flat().length + 1}`, reason, published: false, savedAt: saves[id], author: 'Enseignant Test', paper: withExamFacts(structuredClone(papers[id]), examPaperFacts(state(id).exam)) }); };
  // What an exam was given since: its name, its marks.
  const exams = {};
  let fail = null;
  let refuse = false;
  let loseNext = false;
  let unreadable = false;
  let lost = 0;
  // When each paper was last saved, as the server keeps it: a save over another one than its page's is refused (paperRevision.ts).
  const saves = Object.fromEntries(Object.keys(papers).filter((id) => papers[id]).map((id) => [id, '2026-12-19T00:00:00Z']));
  let clock = Date.parse('2026-12-20T00:00:00Z');
  const together = (id) => linked.find((ids) => ids.includes(id)) ?? [id];
  let meanwhile = null;
  // What the page sent, the last last; and how much more of the format than it reads a paper is said to need, as after a later release.
  const sent = [];
  let later = 0;
  const reads = (id, body) => together(id).every((each) => examPaperNeeds(papers[each]) + later <= (body?.reads ?? 1));
  const fits = (id, body) => {
    const seen = [body?.updatedAt, ...(body?.over ?? [])];
    const rows = together(id).map((each) => saves[each] ?? null);
    return body?.updatedAt === undefined || (rows.every((row) => !row || seen.includes(row)) && (body.updatedAt === null || rows.includes(body.updatedAt)));
  };
  const write = (id, body, change) => {
    if (!fits(id, body) || !reads(id, body)) return false;
    clock += 1000;
    for (const each of together(id)) { change(each); saves[each] = new Date(clock).toISOString(); }
    return true;
  };
  const state = (id) => ({
    exam: {
      id, title: `Examen ${id}`, date: '2026-12-20', duration: 60, totalMarks, type: 'exam', planned: false, control: null, controls: [],
      subject: { id: 'S1', name: 'Mathématiques', nameAr: 'الرياضيات' }, class: { id: 'C1', name: 'CE1' }, teacher: null, ...exams[id],
    },
    targets: together(id).map((each, at) => ({ id: each, section: { id: 'ABC'[at], name: 'ABC'[at] } })), saves: together(id).map((each) => ({ id: each, updatedAt: saves[each] ?? null })), draft: papers[id] ?? null, published: published[id] ?? null, status: published[id] ? 'published' : 'draft', updatedAt: saves[id] ?? null, publishedAt: published[id] ? '2026-12-19T00:00:00Z' : null, newEditing, spellcheck: Boolean(spelling), paperImport: Boolean(ai),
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
    const [, resource, id, action, sub, versionId] = url.pathname.replace('/api', '').split('/');
    if (ai && id === 'paper' && action === 'import') return { data: ai };
    if (spelling && id === 'paper' && action === 'spellcheck') return { data: spelling(body.texts) };
    if (action === 'paper' && sub === 'versions') {
      const held = versions[id] ?? [];
      if (method === 'POST') {
        meanwhile?.();
        meanwhile = null;
        if (!fits(id, body)) return 409;
        keep(id, 'save');
      }
      else if (versionId) return held.some((each) => each.id === versionId) ? { data: structuredClone(held.find((each) => each.id === versionId).paper) } : null;
      return { data: (versions[id] ?? []).map(({ paper: _paper, ...version }) => version) };
    }
    // « Enregistrer sous »: the exam read, and another made from it.
    if ((resource === 'exams' || resource === 'assessments') && !action) {
      if (method === 'GET') return { data: { ...state(id).exam, class: { id: 'C1' }, section: { id: 'A' } } };
      if (method === 'POST') { created.push({ resource, ...body }); papers[`new${created.length}`] = null; return { data: { id: `new${created.length}` } }; }
    }
    if (action === 'paper') {
      const copy = structuredClone(body?.paper ?? papers[id]);
      if (method !== 'GET') sent.push({ method, id });
      if (method === 'PUT' && !write(id, body, (each) => { if (body.before) keep(each, body.before); papers[each] = copy; })) return 409;
      if (method === 'POST' && !write(id, body, (each) => { published[each] = copy; })) return 409;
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
    papers, published, saves, versions, bank, uses, sent, created,
    /** The papers are said to need more than this page reads: a later build wrote them. */
    needMore: (on) => { later = on ? 1000 : 0; },
    /** Saved from another page, on these papers alone. */
    saveElsewhere: (ids, change) => { clock += 1000; for (const id of ids) { papers[id] = change(structuredClone(papers[id])); saves[id] = new Date(clock).toISOString(); } },
    /** Something done elsewhere between a save by hand and the version asked for right after it. */
    beforeKeeping: (change) => { meanwhile = change; },
    keepNow: (id) => keep(id, 'save'),
    /** The exam itself changed, from its own form: its name, its marks. */
    changeExam: (id, change) => { exams[id] = { ...exams[id], ...change }; },
    takeAway: (id) => { papers[id] = null; delete saves[id]; },
    /** The next save or publishing is done, and its answer lost on the way. */
    loseAnswer: () => { loseNext = true; },
    lost: () => lost,
    refuseReads: (on) => { unreadable = on; }, failNext: (message) => { fail = message; }, refuseSaves: (on) => { refuse = on; },
    handle: async (route) => {
      const request = route.request();
      if ((request.method() === 'PUT' && refuse) || (request.method() === 'GET' && unreadable)) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'down' }) });
      const body = request.postData() ? JSON.parse(request.postData()) : undefined;
      if (fail && request.method() === 'POST') { const message = fail; fail = null; return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message }) }); }
      const data = answer(request.method(), new URL(request.url()), body);
      if (data === 409) return route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ message: 'newer' }) });
      if (loseNext && /\/paper(\/publish)?$/.test(new URL(request.url()).pathname) && request.method() !== 'GET') { loseNext = false; lost++; return route.abort(); }
      return route.fulfill({ status: data ? 200 : 404, contentType: 'application/json', body: JSON.stringify(data ?? { message: 'missing' }) });
    },
  };
}

export async function open(app, school, query, { width = 1366, height = 820, touch = false, device, init, ready = '.exam-pages > .exam-paper' } = {}) {
  // `device`: the same computer again, what its browser keeps with it. `init`: run in every window before the page's own code.
  const context = device ?? await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce' });
  const page = await context.newPage();
  if (init) await page.addInitScript(init);
  page.setDefaultTimeout(8000);
  // Opening it is not what is tested: a busy computer is given the time to load the whole builder.
  page.setDefaultNavigationTimeout(45_000);
  // SLOW=4: the browser's processor four times slower, as on a teacher's old computer.
  if (process.env.SLOW) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.SLOW) });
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
  await page.locator(ready).first().waitFor({ timeout: 45_000 }).catch((error) => { throw errors.length ? new Error(errors.join('\n')) : error; });
  const t = texts[new URLSearchParams(query).get('lang') ?? 'fr'];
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

const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const choosing = async (it, press, name, buffer) => {
  const [chooser] = await Promise.all([it.page.waitForEvent('filechooser'), press()]);
  await chooser.setFiles({ name, mimeType: WORD, buffer });
};
/** An entry of Fichier, by its words: its shortcut may stand after them. */
export const fileEntry = async (it, entry) => {
  await it.page.getByRole('button', { name: it.t.ribbon.file, exact: true }).click();
  return it.page.getByRole('menuitem', { name: new RegExp(`^${entry}`) });
};
/** Fichier › Ouvrir un document Word: on the paper at once. */
export const openWordFile = async (it, name, buffer) => { const entry = await fileEntry(it, it.t.word.menu); await choosing(it, () => entry.click(), name, buffer); };
/** One of Fichier › Options' commands. */
export const option = async (it, entry) => { await (await fileEntry(it, it.t.file.options)).click(); await it.dialog.getByRole('button', { name: entry, exact: true }).click(); };
/** Insertion › Texte d'un fichier Word: its window, its preview open. */
export const insertWordFile = async (it, name, buffer) => {
  const { page, t } = it;
  let tool = page.locator('.ne-ribbon .ne-panel').getByRole('button', { name: t.word.insert, exact: true });
  if (await page.locator('.ne-dock').count()) {
    await page.locator('.ne-dock .ne-tab-list').selectOption({ label: t.ribbon.insert });
    tool = page.locator('.ne-dock, .ne-drawer').getByRole('button', { name: t.word.insert, exact: true }).filter({ visible: true }).first();
    if (!await tool.count()) await page.locator('.ne-dock .ne-more').click();
  } else {
    await page.locator('.ne-ribbon').getByRole('tab', { name: t.ribbon.insert, exact: true }).click();
    // A narrow window folds the tab's last groups.
    for (const folded of await page.locator('.ne-ribbon .ne-panel .ne-group[data-folded] > button').all()) { if (await tool.count()) break; await folded.click(); }
  }
  await choosing(it, () => tool.click(), name, buffer);
};

/** Nothing leaves the screen: neither the page nor its dialog. */
export const fits = (it, what) => it.page.evaluate(() => ({ page: document.documentElement.scrollWidth - innerWidth, dialog: [...document.querySelectorAll('[role=dialog]')].map((box) => { const { left, right, top, bottom } = box.getBoundingClientRect(); return Math.min(left, innerWidth - right, top, innerHeight - bottom); }) }))
  .then(({ page, dialog }) => { assert.ok(page <= 0, `${what}: the page scrolls sideways by ${page}`); assert.ok(dialog.every((room) => room >= -1), `${what}: the dialog leaves the screen (${dialog})`); });

/** The builder's code for the browser, as one file. */
export async function build(mode, more = {}) {
  const result = await Bun.build({ entrypoints: [path('../tests/features/Exams/paperReuse.fixture.tsx')], target: 'browser', plugins: [standins, ...(candidate ? [najmEditor] : [])], define: { 'process.env.NODE_ENV': JSON.stringify(mode) }, ...more });
  if (!result.success) throw new AggregateError(result.logs, 'Could not build the fixture');
  return result.outputs[0].text();
}

/** Every group of tests on both builds: a few pages at a time, as with more at once a slow computer makes one time out. */
export async function run(groups) {
  try {
    // najm-editor's own too, which the app loads with its pages: without it they are laid another way.
    const css = `${await styles()}\n${editorStyles()}`;
    for (const mode of ['development', 'production']) {
      const app = { css, source: await build(mode) };
      const results = [];
      for (const tests of groups) {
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
}
