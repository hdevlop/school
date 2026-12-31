// Going back to an earlier build, rehearsed (F10 of the continuous editing plan). Papers are written with this build,
// opened and typed in with the earlier build's page, over the rules its server saves by, then opened and written on
// with this build again. Nothing written may be lost on the way; what the earlier build cannot open is listed.
// bun scripts/rehearse-exam-rollback.mjs <folder of the earlier build: its own checkout, installed>
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { examPaperPieces } from '@sms/contracts';
import { BASELINE } from '../tests/features/Exams/baseline/papers.ts';
import { NEWER, PIECES } from '../tests/features/Exams/rollout/papers.ts';
import * as today from './exam-builder-page.mjs';

if (!process.argv[2]) { console.error('Give the folder of the earlier build.'); process.exit(1); }
const folder = resolve(process.argv[2]);
const from = (path) => import(pathToFileURL(`${folder}/${path}`).href);
const earlier = await from('apps/dashboard/scripts/exam-builder-page.mjs');
const { saveExamPaperDto } = await from('packages/server/src/modules/exams/ExamPaperDto.ts');
// The earlier benches had no function for the editor's own styles.
const styled = async (bench, root) => `${await bench.styles()}\n${bench.editorStyles?.() ?? readFileSync(`${root}/node_modules/najm-editor/dist/styles.css`, 'utf8')}`;
const appOf = async (bench, root) => { const [css, source] = await Promise.all([styled(bench, root), bench.build('production')]); return { css, source }; };
/** The earlier page, put together in its own folder: packages are looked up from where the bundler runs. */
async function earlierPage() {
  const code = "const bench = await import('./scripts/exam-builder-page.mjs'); try { process.stdout.write(await bench.build('production')); } finally { await bench.browser.close(); }";
  const child = Bun.spawn([process.execPath, '-e', code], { cwd: `${folder}/apps/dashboard`, stdout: 'pipe', stderr: 'inherit' });
  const [source, css] = await Promise.all([new Response(child.stdout).text(), styled(earlier, folder)]);
  assert.equal(await child.exited, 0, 'the earlier page is put together');
  return { css, source };
}

const papers = { 'from before': { ...BASELINE.old.paper, freeBlocks: NEWER.freeBlocks.map(({ layout: _layout, ...block }) => block) }, ...PIECES, 'every piece': NEWER };
const copy = (value) => JSON.parse(JSON.stringify(value));

/** The one thing an earlier build may change: why a question is to look at again. It stays to look at. */
const LOOK = (said) => said.replaceAll('"review":"marked"', '"review":"unclear"');
const same = (now, written) => assert.deepEqual(JSON.parse(LOOK(JSON.stringify(now)).replace(' Encore.', '').replace(' Ancien.', '')), JSON.parse(LOOK(JSON.stringify(written))));

/** Types at the end of the free writing's first line; false when the page shows no paper to type on. */
async function type(it, words) {
  const sheet = it.page.locator('.ne-sheet').first();
  await it.page.waitForTimeout(500);
  if (!await sheet.count()) return false;
  const spot = await sheet.evaluate((root) => {
    const line = [...root.querySelectorAll('.ne-text [data-paragraph], .ne-text p, .ne-text div, .ne-text')].find((each) => each.textContent.trim() && !each.querySelector('.ne-text') && each.closest('[contenteditable=true]'));
    if (!line) return null;
    line.scrollIntoView({ block: 'center' });
    const range = document.createRange();
    range.selectNodeContents(line);
    const box = range.getClientRects()[0];
    return { x: box.left + 4, y: box.top + box.height / 2 };
  });
  if (!spot) return false;
  await it.page.mouse.click(spot.x, spot.y);
  await it.page.keyboard.press('End');
  await it.page.keyboard.type(words);
  return true;
}
const visit = async (bench, app, school, query, act) => {
  const it = await bench.open(app, school, `document&id=it&lang=fr${query}`, { ready: '#app > *' });
  try { return await act(it); } finally { await it.page.context().close(); }
};
const until = async (check, ms = 7000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (check()) return true; await new Promise((done) => setTimeout(done, 100)); } return check(); };

async function rehearse(name, paper, now, before, query) {
  // Written with this build.
  const school = today.server({ papers: { it: copy(paper) } });
  assert.ok(await visit(today, now, school, query, async (it) => { await type(it, ' Neuf.'); return until(() => JSON.stringify(school.papers.it).includes('Neuf.')); }), 'written with this build');
  const written = copy(school.papers.it);
  school.keepNow('it');

  // The earlier build, its server keeping its own rules.
  const back = earlier.server({ papers: { it: copy(written) } });
  let refused = 0;
  const handle = back.handle;
  back.handle = (route) => {
    const request = route.request();
    if (['PUT', 'POST'].includes(request.method()) && !saveExamPaperDto.safeParse(JSON.parse(request.postData())).success) { refused++; return route.fulfill({ status: 400, contentType: 'application/json', body: '{"message":"refused"}' }); }
    return handle(route);
  };
  const opened = await visit(earlier, before, back, query, async (it) => {
    const typed = await type(it, ' Ancien.');
    if (process.env.SHOTS) await it.page.screenshot({ path: `${process.env.SHOTS}/${name.replace(/\W+/gu, '-')}.png` });
    if (typed) await until(() => refused || JSON.stringify(back.papers.it).includes('Ancien.'));
    return typed;
  });
  const saved = JSON.stringify(back.papers.it).includes('Ancien.');
  // Whatever it could do, all that this build wrote is still there.
  same(back.papers.it, written);
  // A paper with none of the newer pieces is the earlier build's as much as this one's.
  if (!examPaperPieces(written).size) assert.deepEqual([opened, saved], [true, true]);

  // This build again, on what the earlier one left; the copy kept before it is whole.
  school.papers.it = copy(back.papers.it);
  assert.ok(await visit(today, now, school, query, async (it) => { await type(it, ' Encore.'); return until(() => JSON.stringify(school.papers.it).includes('Encore.')); }), 'written on with this build');
  same(school.papers.it, written);
  assert.deepEqual(copy(school.versions.it[0].paper), written);
  return { name, opened: opened ? 'opens' : 'does not open', saved: saved ? 'saves' : refused ? 'save refused' : 'nothing saved' };
}

let failed = 0;
try {
  const [now, before] = await Promise.all([appOf(today, resolve(import.meta.dir, '../../..')), earlierPage()]);
  const left = Object.entries(papers).filter(([name]) => name.includes(process.argv[3] ?? '')).flatMap(([name, paper]) => [[name, paper, ''], [`${name} (assessment)`, paper, '&assessment']]);
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let next = left.shift(); next; next = left.shift()) {
      const [name, paper, query] = next;
      await rehearse(name, paper, now, before, query).then(
        (told) => console.log(`ok    ${name}: nothing lost; the earlier build ${told.opened}, ${told.saved}`),
        (error) => { failed++; console.log(`FAIL  ${name}\n${String(error.stack ?? error).slice(0, 900)}`); });
    }
  }));
} finally { await Promise.all([today.browser.close(), earlier.browser.close()]); }
console.log(failed ? `${failed} failed` : 'passed');
process.exitCode = failed ? 1 : 0;
