// Run with bun apps/dashboard/scripts/test-exam-live.mjs [words of a check's name]
// E11 of the reusable editor plan, step 2: the paper in najm-editor over School's own undo steps and saving (useExamPaperEditor).
// Each change is one change of the paper's, saved by School alone, to the paper it was made in; what School changes meanwhile stays;
// what the paper cannot hold is refused and said; a print is one copy. SHOTS=<folder>: the pages.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { BASELINE } from '../tests/features/Exams/baseline/papers.ts';
import { browser, build, styles } from './exam-builder-page.mjs';

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const css = `${await styles()}\n${readFileSync(createRequire(import.meta.url).resolve('najm-editor/styles.css'), 'utf8')}`;
const source = await build('production', { entrypoints: [path('../tests/features/Exams/adapter/live.fixture.tsx')] });
const HTML = '<!doctype html><link rel="stylesheet" href="/app.css"><div id="app"></div><script type="module" src="/app.js"></script>';

async function open(query, name) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 820 }, reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => { if (window !== window.top) window.print = () => { (window.top.printed ??= []).push(document.body.innerHTML); window.dispatchEvent(new Event('afterprint')); }; });
  await page.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/app.js') return route.fulfill({ contentType: 'text/javascript', body: source });
    if (pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css });
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: HTML });
    return route.abort();
  });
  // A secure page, as the app's: the clipboard is there on no other.
  await page.goto(`https://paper.test/?${query}`);
  await page.locator('.ne-sheet').waitFor();
  await page.waitForTimeout(150);
  return {
    page,
    type: (words) => page.keyboard.type(words),
    press: async (keys, times = 1) => { for (let at = 0; at < times; at++) await page.keyboard.press(keys); },
    focus: () => page.evaluate(() => window.live.paper.focus()),
    /** The paper as School has it. */
    paper: () => page.evaluate(() => window.live.editor.latest()),
    /** What stands on the sheet, in words. */
    sheet: () => page.locator('.ne-sheet').innerText(),
    saves: () => page.evaluate(() => window.saves),
    status: async (wanted) => { await page.locator('#status', { hasText: new RegExp(`^${wanted}$`, 'u') }).waitFor(); },
    toast: (words) => page.locator('[data-sonner-toast]', { hasText: words }).waitFor(),
    /** Typing after this is a step of its own. */
    pause: () => page.waitForTimeout(1100),
    /** Clicks at the end of a text of the sheet. */
    end: async (words) => { await page.locator('.ne-sheet .ne-text', { hasText: words }).first().click(); await page.keyboard.press('Control+End'); },
    close: async () => {
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name.replace(/\W+/gu, '-')}.png` });
      await context.close();
      assert.deepEqual(errors, []);
    },
  };
}

const wordsOf = (paper) => (paper.freeBlocks ?? []).flatMap((block) => (block.kind === 'text' ? block.paragraphs : []));
const questionsOf = (paper) => paper.parts.flatMap((part) => part.questions);
/** A picture of this size, as a file on the clipboard would be. */
const pastePicture = (page, width, height) => page.evaluate(async ([w, h]) => {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  canvas.getContext('2d').fillRect(0, 0, w, h);
  const blob = await new Promise((done) => { canvas.toBlob(done); });
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}, [width, height]).then(() => page.keyboard.press('Control+V'));

const CHECKS = [
  ['a change that would make a paper the editor cannot open is refused, and nothing of it saved', 'paper=blank', async (it) => {
    await it.focus();
    await it.type('Avant');
    await it.status('saved');
    const saves = (await it.saves()).length;
    const from = (layout) => it.page.evaluate((added) => window.live.editor.change((paper) => ({ ...paper, freeBlocks: [...paper.freeBlocks, { id: 'word', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: ['Depuis Word'], layout: [{ index: 0, ...added }] }] }), { undoable: true, before: 'import' }), layout);
    assert.equal(await from({ formatFromLater: { fill: 'eeeeee' } }), false);
    await it.page.waitForTimeout(700);
    assert.deepEqual(wordsOf(await it.paper()), ['Avant']);
    assert.equal((await it.saves()).length, saves);
    assert.equal(await from({ align: 'center' }), true);
    await it.status('saved');
    assert.deepEqual(wordsOf((await it.saves()).at(-1).paper), ['Avant', 'Depuis Word']);
  }],
  ['a new exam is written in at once, saved, undone and done again', 'paper=blank', async (it) => {
    await it.focus();
    await it.type('Exercice 1');
    await it.status('saved');
    assert.deepEqual(wordsOf((await it.saves()).at(-1).paper), ['Exercice 1']);
    await it.press('Control+z');
    assert.deepEqual(wordsOf(await it.paper()), []);
    await it.press('Control+y');
    assert.deepEqual(wordsOf(await it.paper()), ['Exercice 1']);
    await it.press('Control+End');
    await it.type(' bis');
    assert.deepEqual(wordsOf(await it.paper()), ['Exercice 1 bis']);
  }],
  ['a paper with a part and a reading text is written in where writing begins', 'paper=fresh', async (it) => {
    await it.focus();
    await it.type('Consigne');
    const paper = await it.paper();
    assert.deepEqual(paper.freeBlocks.map(({ partId, beforeQuestionId, paragraphs }) => [partId, beforeQuestionId, paragraphs]), [[null, null, ['Consigne']]]);
  }],
  ['typing that goes on is one step; a pause, an Enter or bold begins another', 'paper=blank', async (it) => {
    await it.focus();
    await it.type('un deux');
    await it.pause();
    await it.type(' trois');
    await it.press('Control+a');
    await it.press('Control+b');
    const bold = async () => (await it.paper()).freeBlocks?.[0]?.runs?.some((run) => run.bold) ?? false;
    assert.equal(await bold(), true);
    await it.press('Control+z');
    assert.deepEqual([wordsOf(await it.paper()), await bold()], [['un deux trois'], false]);
    await it.press('Control+z');
    assert.deepEqual(wordsOf(await it.paper()), ['un deux']);
    await it.press('Control+z');
    assert.deepEqual(wordsOf(await it.paper()), []);
    assert.equal(await it.page.evaluate(() => window.live.editor.canUndo), false);
  }],
  ['what School changes meanwhile stays, and the caret with it', 'paper=mixed', async (it) => {
    await it.end('Entre deux questions');
    await it.type(' Avant');
    await it.page.evaluate(() => window.live.editor.change((paper) => ({ ...paper, parts: paper.parts.map((part) => ({ ...part, questions: part.questions.map((q) => (q.id === 'm-q1' ? { ...q, prompt: 'Le chien ____ le facteur.' } : q)) })) }), { undoable: true }));
    await it.type(' après');
    const paper = await it.paper();
    assert.ok(wordsOf(paper).includes('Entre deux questions. Avant après'), wordsOf(paper).join('|'));
    assert.equal(questionsOf(paper)[0].prompt, 'Le chien ____ le facteur.');
    assert.match(await it.sheet(), /Le chien/u);
    // Undone one by one, whoever made them.
    await it.press('Control+z');
    assert.equal(questionsOf(await it.paper())[0].prompt, 'Le chien ____ le facteur.');
    await it.press('Control+z');
    assert.equal(questionsOf(await it.paper())[0].prompt, 'Le chat ____ la souris.');
    assert.ok(wordsOf(await it.paper()).includes('Entre deux questions. Avant'));
  }],
  ['a question deleted on the sheet goes with its answers, and comes back whole', 'paper=mixed', async (it) => {
    const before = await it.paper();
    await it.page.locator('.ne-sheet .ne-extension', { hasText: 'Le chat' }).click();
    await it.press('Delete');
    assert.ok(!questionsOf(await it.paper()).some((q) => q.id === 'm-q1'));
    await it.press('Control+z');
    assert.deepEqual(await it.paper(), before);
    assert.match(await it.sheet(), /Le chat/u);
  }],
  ['a question copied is one of its own, drawn as itself', 'paper=mixed', async (it) => {
    await it.page.locator('.ne-sheet .ne-extension', { hasText: 'Le chat' }).click();
    await it.press('Control+c');
    await it.end('À la fin de la première partie');
    await it.press('Control+v');
    const copies = questionsOf(await it.paper()).filter((q) => q.prompt.startsWith('Le chat'));
    assert.equal(copies.length, 2);
    assert.notEqual(copies[0].id, copies[1].id);
    await it.page.evaluate((id) => window.live.editor.change((paper) => ({ ...paper, parts: paper.parts.map((part) => ({ ...part, questions: part.questions.map((q) => (q.id === id ? { ...q, prompt: 'Le loup ____ la lune.' } : q)) })) }), { undoable: true }), copies[1].id);
    await it.page.locator('.ne-sheet .ne-extension', { hasText: 'Le loup' }).waitFor();
    assert.equal(await it.page.locator('.ne-sheet .ne-extension', { hasText: 'Le chat' }).count(), 1);
  }],
  ['a slow save loses nothing typed meanwhile, and goes one at a time', 'paper=blank', async (it) => {
    await it.page.evaluate(() => { window.saving.wait = 700; });
    await it.focus();
    await it.type('un');
    await it.page.waitForTimeout(700);
    await it.type(' deux');
    await it.status('saved');
    const saves = await it.saves();
    assert.deepEqual(saves.map(({ paper }) => wordsOf(paper)), [['un'], ['un deux']]);
  }],
  ['a save that fails says so, keeps the words, and the next change saves them all', 'paper=blank', async (it) => {
    await it.page.evaluate(() => { window.saving.fail = true; });
    await it.focus();
    await it.type('un');
    await it.status('failed');
    assert.deepEqual(wordsOf(await it.paper()), ['un']);
    await it.page.evaluate(() => { window.saving.fail = false; });
    await it.type(' deux');
    await it.status('saved');
    assert.deepEqual((await it.saves()).map(({ paper }) => wordsOf(paper)), [['un deux']]);
  }],
  ['left before it is saved, a paper is saved to its own owner; the next one has none of it, steps included', 'paper=blank&owner=exams:one', async (it) => {
    await it.focus();
    await it.type('pour un');
    // The same id under the other owner, with the same words: nothing.
    await it.page.evaluate(() => window.live.show('assessments:one', 'blank'));
    await it.page.waitForFunction(() => window.saves.length === 1);
    assert.deepEqual(wordsOf(await it.paper()), []);
    await it.focus();
    await it.press('Control+z');
    await it.type('pour deux');
    await it.page.evaluate(() => window.live.show('exams:one', 'blank'));
    await it.page.waitForFunction(() => window.saves.length === 2);
    await it.focus();
    await it.type('encore un');
    await it.page.waitForFunction(() => window.saves.length === 3);
    assert.deepEqual((await it.saves()).map(({ owner, paper }) => [owner, ...wordsOf(paper)]), [['exams:one', 'pour un'], ['assessments:one', 'pour deux'], ['exams:one', 'encore un']]);
  }],
  ['a picture is as wide as the paper takes it, however tall', 'paper=blank', async (it) => {
    await it.focus();
    await it.type('Observe');
    await pastePicture(it.page, 300, 900);
    await it.page.waitForFunction(() => window.live.editor.latest().freeBlocks?.some((block) => block.kind === 'image'));
    const width = async () => (await it.paper()).freeBlocks.find((block) => block.kind === 'image').width;
    const first = await width();
    assert.ok(Number.isInteger(first) && first >= 10 && first <= 43, `${first}`);
    await it.page.locator('.ne-sheet .ne-image').click();
    await it.press('Alt+Shift+ArrowLeft');
    const next = await width();
    assert.ok(Number.isInteger(next) && next < first, `${first} then ${next}`);
    await it.status('saved');
  }],
  ['what the paper cannot hold is refused, said, and changes nothing', 'paper=mixed', async (it) => {
    const before = await it.paper();
    await it.page.evaluate(() => { const all = 'a'.repeat(200_000); return navigator.clipboard.writeText(all); });
    await it.end('Entre deux questions');
    await it.press('Control+v');
    await it.toast('plus que la copie');
    assert.deepEqual(await it.paper(), before);
    assert.deepEqual(await it.saves(), []);
    await it.type(' !');
    assert.ok(wordsOf(await it.paper()).includes('Entre deux questions. !'));
  }],
  ['written in Arabic, in an Arabic paper', 'paper=bilingual&lang=ar', async (it) => {
    await it.end(wordsOf(BASELINE.bilingual.paper)[0]);
    await it.type(' مرحبا');
    await it.status('saved');
    assert.ok(wordsOf((await it.saves()).at(-1).paper).some((words) => words.includes('مرحبا')));
  }],
  ['opened and left, nothing is saved', 'paper=mixed', async (it) => {
    await it.focus();
    await it.page.evaluate(() => window.live.show('exams:two', 'old'));
    await it.page.waitForTimeout(700);
    assert.deepEqual(await it.saves(), []);
  }],
  ['a reader writes nothing, and a pupils’ copy holds no answer even on the page', 'paper=old&read&key&nokey', async (it) => {
    const html = await it.page.locator('.ne-sheet').innerHTML();
    for (const secret of BASELINE.old.secrets) assert.ok(!html.includes(secret), secret);
    assert.equal(await it.page.locator('.ne-sheet [contenteditable="true"]').count(), 0);
    assert.equal(await it.page.evaluate(() => window.live.paper.print('key')), false);
    assert.equal(await it.page.evaluate(() => window.printed), undefined);
  }],
  ['printed, each copy is its own, as written when asked', 'paper=old', async (it) => {
    await it.focus();
    await it.type('ÉCRIT ');
    const printed = await it.page.evaluate(async () => {
      const pupil = window.live.paper.print('pupil');
      window.live.key(true);
      const sent = [await pupil, await window.live.paper.print('key')];
      return { sent, pages: window.printed };
    });
    assert.deepEqual(printed.sent, [true, true]);
    const [pupil, key] = printed.pages;
    for (const page of printed.pages) assert.ok(page.includes('ÉCRIT'), 'the words just written');
    for (const secret of BASELINE.old.secrets) { assert.ok(!pupil.includes(secret), secret); assert.ok(key.includes(secret), secret); }
  }],
];

const wanted = process.argv.slice(2).join(' ').toLowerCase();
const queue = CHECKS.filter(([name]) => name.toLowerCase().includes(wanted));
let failed = 0;
const worker = async () => {
  for (let check = queue.shift(); check; check = queue.shift()) {
    const [name, query, body] = check;
    let it;
    try {
      it = await open(query, name);
      await body(it);
      await it.close();
      console.log(`ok    ${name}`);
    } catch (error) {
      failed++;
      const said = it && await it.page.locator('[data-sonner-toast]').allInnerTexts().catch(() => []);
      console.log(`FAIL  ${name}\n${error.stack ?? error}\n${said?.length ? `said: ${said}` : ''}`);
      if (it && process.env.SHOTS) await it.page.screenshot({ path: `${process.env.SHOTS}/FAIL-${name.replace(/\W+/gu, '-')}.png` }).catch(() => {});
    }
  }
};
try { await Promise.all(Array.from({ length: 4 }, worker)); } finally { await browser.close(); }
console.log(failed ? `${failed} failed` : 'passed');
process.exit(failed ? 1 : 0);
