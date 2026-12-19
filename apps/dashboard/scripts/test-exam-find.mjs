// Run with bun apps/dashboard/scripts/test-exam-find.mjs
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const entry = fileURLToPath(new URL('../tests/features/Exams/paperRibbon.fixture.tsx', import.meta.url));
const plainLink = {
  name: 'plain-link',
  setup(build) {
    build.onResolve({ filter: /^next\/link$/ }, () => ({ path: 'link', namespace: 'plain-link' }));
    build.onLoad({ filter: /.*/, namespace: 'plain-link' }, () => ({ loader: 'js', contents: 'import { createElement } from "react"; export default (props) => createElement("a", props);' }));
  },
};
// Enough of the app's style sheet for the bar to float over sheets that scroll under it.
const STYLE = `body{margin:0}section{position:relative;display:flex;flex-direction:column;height:100%;overflow:hidden}.min-h-0{min-height:0}.flex-1{flex:1}.h-full{height:100%}
.relative{position:relative}.absolute{position:absolute}.top-2{top:8px}.z-20{z-index:20}.grid{display:grid}.flex{display:flex}.bg-card{background:#fff}
.sr-only{position:absolute;width:1px;height:1px;overflow:hidden}button:disabled{pointer-events:none}svg{width:16px;height:16px}`;

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', headless: true });

async function open(source, query, { width = 1280, touch = false, plain = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 800 }, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // An older browser, without the highlights.
  if (plain) await page.addInitScript(() => { delete CSS.constructor.prototype.highlights; delete CSS.highlights; });
  await page.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/app.js') return route.fulfill({ contentType: 'text/javascript', body: source });
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta name="viewport" content="width=device-width"><style>${STYLE}</style><div id="app"></div><script type="module" src="/app.js"></script>` });
    return route.abort();
  });
  await page.goto('http://paper.test/' + query);
  await page.locator('.exam-pages > .exam-paper').first().waitFor().catch((error) => { throw errors.length ? new Error(errors.join('\n')) : error; });
  const bar = page.locator('[data-paper-find]');
  const button = (key) => bar.getByRole('button', { name: 'examPaper.' + key, exact: true });
  const it = {
    context, page, errors, bar, button,
    query: bar.getByRole('textbox', { name: 'examPaper.find.title', exact: true }),
    inserted: bar.getByRole('textbox', { name: 'examPaper.find.with', exact: true }),
    scope: (name) => bar.getByRole('radio', { name: new RegExp('^examPaper\\.find\\.scope\\.' + name) }),
    /** The scope's count, said a moment after the words are typed. */
    count: (scope, count) => it.scope(scope).filter({ hasText: new RegExp(` · ${count}$`) }).waitFor(),
    press: (key) => page.keyboard.press(key),
    until: (check, arg) => page.waitForFunction(check, arg),
    paper: () => page.evaluate(() => window.state.paper),
    changes: () => page.evaluate(() => window.state.changes),
    /** « 2 / 6 », as the bar says it. */
    at: (text) => page.waitForFunction((text) => document.querySelector('[data-paper-find] [role=status]')?.textContent.includes(text + ' · '), text),
    /** The words coloured as the current ones, and how many others are. */
    coloured: () => page.evaluate(() => {
      const [now] = CSS.highlights.get('paper-find-now') ?? [];
      return [now?.toString() ?? null, CSS.highlights.get('paper-find')?.size ?? 0, now?.startContainer.parentElement.closest('[data-block]')?.dataset.block ?? null];
    }),
    colouredIn: (block) => page.waitForFunction((block) => {
      const [now] = CSS.highlights.get('paper-find-now') ?? [];
      return now?.startContainer.parentElement.closest('[data-block]')?.dataset.block === block;
    }, block),
  };
  return it;
}

const text = (paper, id = 'text') => paper.freeBlocks.find((block) => block.id === id);
const questions = (paper) => paper.parts[0].questions;

/** Found across free writing, a table and questions, in order and round again, the paper untouched. */
async function testFind(source, mode) {
  const it = await open(source, '?find');
  const { page } = it;
  const sheet = () => page.locator('.exam-pages').boundingBox();
  const placed = await sheet();
  await it.press('Control+f');
  await it.until(() => document.activeElement?.getAttribute('aria-label') === 'examPaper.find.title');
  assert.deepEqual(await sheet(), placed, 'the bar does not move the paper');
  await page.keyboard.type('chat');
  await it.at('1 / 6');
  await it.until(() => [...CSS.highlights.get('paper-find-now') ?? []][0]?.toString() === 'chat');
  assert.deepEqual(await it.coloured(), ['chat', 5, 'free:text']);
  await it.count('copy', 6);
  await it.count('key', 2);
  const order = ['free:text', 'grid:table', 'free:long', 'q:q1', 'q:q2', 'free:text'];
  for (const [index, block] of order.entries()) {
    await it.press(index % 2 ? 'F3' : 'Enter');
    await it.at(`${((index + 1) % 6) + 1} / 6`);
    await it.colouredIn(block);
    const [words] = await it.coloured();
    assert.equal(words.toLowerCase(), 'chat');
    // In sight, and not under the bar.
    await it.until(() => {
      const [now] = CSS.highlights.get('paper-find-now') ?? [];
      const box = now?.getBoundingClientRect(), bar = document.querySelector('[data-paper-find]').getBoundingClientRect();
      const under = box && box.right > bar.left && box.left < bar.right && box.top < bar.bottom && box.bottom > bar.top;
      return box && !under && box.top > 0 && box.bottom < innerHeight;
    });
  }
  await it.press('Shift+F3');
  await it.at('6 / 6');
  await it.press('Shift+Enter');
  await it.at('5 / 6');
  // Case and whole words narrow it.
  await it.button('find.matchCase').click();
  await it.count('copy', 5);
  await it.button('find.matchCase').click();
  await it.query.fill('cha');
  await it.button('find.wholeWord').click();
  await page.getByText('examPaper.find.none').waitFor();
  assert.equal(await it.button('find.next').isDisabled(), true);
  await it.button('find.wholeWord').click();
  // A cell's answer is hidden on the copy: the bar does not show it either, until the key is asked for.
  await it.query.fill('Réponse');
  await it.at('1 / 1');
  const said = () => it.bar.getByRole('status').textContent();
  assert.match(await said(), /Réponse : ……/);
  assert.doesNotMatch(await it.page.locator('#app').textContent(), /Rabat/);
  await it.query.fill('Rabat');
  await it.count('copy', 0);
  await it.scope('key').click();
  await it.at('1 / 1');
  assert.match(await said(), /Réponse : \{Rabat\}/);
  await it.scope('copy').click();
  // Arabic, with its vowel marks and without.
  await it.query.fill('القط');
  await it.at('1 / 2');
  await it.until(() => [...CSS.highlights.get('paper-find-now') ?? []][0]?.toString() === 'القِطُّ');
  // The answer key is searched apart, shown meanwhile, then hidden again.
  await it.query.fill('chat');
  await it.scope('key').click();
  await it.at('1 / 2');
  await it.colouredIn('q:q1');
  await it.button('find.next').click();
  await it.at('2 / 2');
  await it.colouredIn('q:q2');
  assert.equal(await page.evaluate(() => Boolean([...CSS.highlights.get('paper-find-now')][0].startContainer.parentElement.closest('.blank'))), true);
  await it.scope('copy').click();
  await it.until(() => !document.querySelector('.exam-pages .blank.filled'));
  assert.equal(await it.changes(), 0);
  // Escape gives the words found back to the text, selected; the colours go.
  await it.query.fill('mange');
  await it.at('1 / 1');
  await it.press('Escape');
  await it.bar.waitFor({ state: 'detached' });
  await it.until(() => window.getSelection().toString() === 'mange' && document.activeElement?.closest('[data-writing]'));
  assert.equal(await page.evaluate(() => CSS.highlights.has('paper-find-now')), false);
  // With the Arabic layout on, the same key; the words selected are the ones looked for.
  await page.evaluate(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ب', code: 'KeyF', keyCode: 70, ctrlKey: true, bubbles: true, cancelable: true })));
  await it.at('1 / 1');
  assert.equal(await it.query.inputValue(), 'mange');
  // A table's cell is entered, the word found chosen in it.
  await it.query.fill('miaule');
  await it.at('1 / 1');
  await it.button('find.close').click();
  await it.until(() => document.activeElement?.dataset.cell && document.activeElement.textContent === 'miaule' && getSelection().toString() === 'miaule');
  assert.equal(await it.changes(), 0);
  assert.deepEqual(it.errors, []);
  await it.context.close();
  console.log(mode + ' find passed');
}

/** One, then all: counted, formatting and answer key kept, one undo. */
async function testReplace(source, mode) {
  const it = await open(source, '?find');
  const { page } = it;
  const before = await it.paper();
  await page.locator('.exam-pages [data-writing=text] [data-paragraph]').first().click({ position: { x: 3, y: 5 } });
  await it.press('Home');
  await it.press('Control+h');
  await it.query.fill('chat');
  await it.inserted.fill('petit chaton');
  await it.inserted.press('Enter');
  await it.until(() => window.state.paper.freeBlocks[0].paragraphs[0] === 'Le petit chaton dort. Le Chat mange.');
  assert.deepEqual(text(await it.paper()).runs, [{ start: 3, end: 15, bold: true, color: 'c00000' }]);
  // On to the next one, never the new words; Ctrl+Z in the field takes back the paper's change.
  await it.at('2 / 6');
  await it.until(() => [...CSS.highlights.get('paper-find-now') ?? []][0]?.toString() === 'Chat');
  await it.press('Control+z');
  await it.until(() => window.state.paper.freeBlocks[0].paragraphs[0] === 'Le chat dort. Le Chat mange.');
  assert.equal(await it.inserted.inputValue(), 'petit chaton');

  // Several, one at a time, are taken back one at a time.
  await it.button('find.replace').click();
  await it.button('find.replace').click();
  await it.until(() => window.state.paper.freeBlocks[1].rows[1][0] === 'un petit chaton');
  await it.press('Control+z');
  await it.until(() => window.state.paper.freeBlocks[1].rows[1][0] === 'un chat');
  assert.equal(text(await it.paper()).paragraphs[0], 'Le chat dort. Le petit chaton mange.');
  await it.press('Control+z');
  await it.until((want) => JSON.stringify(window.state.paper) === want, JSON.stringify(before));

  const changes = await it.changes();
  await it.button('find.replaceAll').click();
  await it.until(() => window.state.paper.parts[0].questions[0].prompt === 'Décris le petit chaton');
  const after = await it.paper();
  assert.equal(await it.changes(), changes + 1, 'all of them are one change');
  assert.equal(text(after).paragraphs[0], 'Le petit chaton dort. Le petit chaton mange.');
  assert.equal(text(after).paragraphs[1], text(before).paragraphs[1]);
  assert.deepEqual(text(after).runs, [{ start: 3, end: 15, bold: true, color: 'c00000' }]);
  assert.equal(after.freeBlocks[1].rows[1][0], 'un petit chaton');
  assert.equal(text(after, 'long').paragraphs.at(-1), 'Un dernier petit chaton');
  assert.equal(questions(after)[1].prompt, 'Le petit chaton boit du ____ et le ____ dort.');
  assert.deepEqual(questions(after).map((question) => question.expected), questions(before).map((question) => question.expected), 'the answer key is unchanged');
  assert.match(await it.bar.getByRole('status').textContent(), /examPaper\.find\.replaced/);
  assert.equal((await page.evaluate(() => window.log.filter((entry) => entry.startsWith('replaced')))).length, 1);
  await it.press('Control+z');
  await it.until((want) => JSON.stringify(window.state.paper) === want, JSON.stringify(before));
  // The key alone.
  await it.scope('key').click();
  await it.button('find.replaceAll').click();
  await it.until(() => window.state.paper.parts[0].questions[0].expected === 'Le petit chaton est gris');
  const keyed = await it.paper();
  assert.deepEqual(keyed.freeBlocks, before.freeBlocks);
  assert.deepEqual(questions(keyed).map((question) => question.prompt), questions(before).map((question) => question.prompt));
  assert.match(questions(keyed)[1].expected, /^lait\s*[;\n]\s*petit chaton$/);
  // Letters typed in the field since are the field's to undo.
  await it.query.press('End');
  await page.keyboard.type('s');
  await it.press('Control+z');
  assert.match(questions(await it.paper())[1].expected, /petit chaton/);
  // Opened again, the search is in the pupils' copy, the key hidden.
  await it.press('Escape');
  await it.bar.waitFor({ state: 'detached' });
  await it.press('Control+f');
  await it.until(() => !document.querySelector('.exam-pages .key'));
  assert.equal(await it.scope('copy').getAttribute('aria-checked'), 'true');
  assert.deepEqual(it.errors, []);
  await it.context.close();
  console.log(mode + ' replace and undo passed');
}

/** A phone has it in its menu, its field ready, its bar within the screen; a reader finds and replaces nothing. */
async function testPhoneAndReading(source, mode) {
  const phone = await open(source, '?find', { width: 390, touch: true });
  await phone.page.getByRole('button', { name: 'examPaper.menu.settings' }).tap();
  await phone.page.getByRole('menuitem', { name: 'examPaper.find.replaceTitle' }).tap();
  await phone.page.getByRole('menu').waitFor({ state: 'detached' });
  await phone.until(() => document.activeElement?.getAttribute('aria-label') === 'examPaper.find.title');
  await phone.query.fill('chat');
  await phone.at('1 / 6');
  // The paper's first lines come out from under the bar.
  await phone.until(() => {
    const box = [...CSS.highlights.get('paper-find-now') ?? []][0]?.getBoundingClientRect();
    return box && box.top >= document.querySelector('[data-paper-find]').getBoundingClientRect().bottom;
  });
  await phone.button('find.next').tap();
  await phone.at('2 / 6');
  await phone.inserted.fill('chien');
  await phone.button('find.replaceAll').tap();
  await phone.until(() => window.state.paper.parts[0].questions[0].prompt === 'Décris le chien');
  await phone.button('find.close').tap();
  await phone.bar.waitFor({ state: 'detached' });
  assert.equal(await phone.page.evaluate(() => document.querySelector('.exam-pages').parentElement.style.marginTop), '');
  assert.equal(await phone.page.evaluate(() => Boolean(document.activeElement?.closest('[data-writing]'))), false, 'no keyboard brought up');
  // A line break without Shift.
  await phone.page.locator('.exam-pages [data-writing=text] [data-paragraph]').first().tap();
  await phone.press('End');
  await phone.page.getByRole('button', { name: 'examPaper.writing.more', exact: true }).tap();
  await phone.page.getByRole('button', { name: 'examPaper.writing.softBreak', exact: true }).tap();
  await phone.until(() => window.state.paper.freeBlocks[0].paragraphs.some((line) => line.includes('\n')));
  assert.deepEqual(phone.errors, []);
  await phone.context.close();

  const read = await open(source, '?find&read');
  await read.page.getByRole('button', { name: /^examPaper\.find\.title/ }).click();
  await read.query.fill('chat');
  await read.at('1 / 6');
  for (const block of ['free:text', 'grid:table', 'free:long', 'q:q1', 'q:q2']) { await read.press('F3'); await read.colouredIn(block); }
  await read.press('Control+h');
  assert.equal(await read.inserted.count(), 0);
  assert.equal(await read.button('find.replaceTitle').count(), 0);
  assert.equal(await read.changes(), 0);
  assert.deepEqual(read.errors, []);
  await read.context.close();

  // Without the browser's highlights, what holds the words is framed.
  const old = await open(source, '?find', { plain: true });
  assert.equal(await old.page.evaluate(() => 'highlights' in CSS), false);
  await old.press('Control+f');
  await old.query.fill('Décris');
  await old.page.locator('[data-question=q1] [data-found], [data-question=q1][data-found]').first().waitFor();
  await old.press('Escape');
  await old.page.locator('[data-found]').waitFor({ state: 'detached' });
  assert.deepEqual(old.errors, []);
  await old.context.close();
  console.log(mode + ' phone, reading and older browser passed');
}

try {
  for (const mode of ['development', 'production']) {
    const result = await Bun.build({ entrypoints: [entry], target: 'browser', plugins: [plainLink], define: { 'process.env.NODE_ENV': JSON.stringify(mode) } });
    if (!result.success) throw new AggregateError(result.logs, 'Could not build the fixture');
    const source = await result.outputs[0].text();
    await Promise.all([testFind, testReplace, testPhoneAndReading].map((test) => test(source, mode)));
  }
} finally {
  await browser.close();
}
