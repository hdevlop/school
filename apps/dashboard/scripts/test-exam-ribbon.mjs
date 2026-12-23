// Run with bun apps/dashboard/scripts/test-exam-ribbon.mjs
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const entry = fileURLToPath(new URL('../tests/features/Exams/paperRibbon.fixture.tsx', import.meta.url));
// The way back is a plain link here: there is no app to navigate in.
const plainLink = {
  name: 'plain-link',
  setup(build) {
    build.onResolve({ filter: /^next\/link$/ }, () => ({ path: 'link', namespace: 'plain-link' }));
    build.onLoad({ filter: /.*/, namespace: 'plain-link' }, () => ({ loader: 'js', contents: 'import { createElement } from "react"; export default (props) => createElement("a", props);' }));
  },
};
const ORIGIN = 'http://paper.test/';
// The sizes the panel gives its parts: enough of the app's style sheet for what floats, folds and scrolls.
const STYLE = 'body{margin:0}section{position:relative;height:100%;overflow:auto}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden}button:disabled{pointer-events:none}svg{width:16px;height:16px}';

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', headless: true });

async function open(source, query = '') {
  // A context of its own, kept through a reload, as a teacher's browser keeps the fold.
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/app.js') return route.fulfill({ contentType: 'text/javascript', body: source });
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html><style>${STYLE}</style><div id="app"></div><script type="module" src="/app.js"></script>` });
    return route.abort();
  });
  await page.goto(ORIGIN + query);
  // A page that cannot draw says why, rather than that nothing came.
  await page.locator('.exam-pages > .exam-paper').first().waitFor().catch((error) => { throw errors.length ? new Error(errors.join('\n')) : error; });
  const t = (key) => 'examPaper.' + key;
  const it = {
    context, page, errors,
    press: (key) => page.keyboard.press(key),
    tab: (name) => page.getByRole('tab', { name: t('ribbon.' + name), exact: true }),
    tool: (key, options = {}) => page.locator('#ribbon-tools').getByRole('button', { name: t(key), exact: true, ...options }),
    strip: (key) => page.locator('[data-writing-tools]').first().getByRole('button', { name: t(key), exact: true }),
    paper: () => page.evaluate(() => window.state.paper),
    block: async (id) => (await it.paper()).freeBlocks.find((item) => item.id === id),
    changes: () => page.evaluate(() => window.state.changes),
    log: () => page.evaluate(() => window.log.splice(0)),
    selection: () => page.evaluate(() => [window.getSelection().toString(), Boolean(document.activeElement?.closest('[data-writing]'))]),
    size: page.getByLabel('examPaper.writing.size'),
    until: (check, arg) => page.waitForFunction(check, arg),
  };
  return it;
}

/** The words of a paragraph of the writing `id` chosen with the keyboard: `count` characters from its start. */
async function select(it, id, paragraph, count) {
  const words = it.page.locator(`.exam-pages [data-writing="${id}"] [data-paragraph]`).nth(paragraph);
  await words.click({ position: { x: 3, y: 5 } });
  await it.press('Home');
  for (let i = 0; i < count; i++) await it.press('Shift+ArrowRight');
}

/** An open blank paper is typed on at once; formatting reaches the words chosen, each a step of its own. */
async function testBlank(source, mode) {
  const it = await open(source, '?blank');
  const { page } = it;
  await page.locator('.exam-pages [data-writing]:focus').waitFor();
  assert.equal(await it.tab('home').getAttribute('aria-selected'), 'true');
  await page.keyboard.type('Exercice un deux');
  await page.keyboard.press('Home');
  for (let i = 0; i < 11; i++) await it.press('Shift+ArrowRight');
  assert.deepEqual(await it.selection(), ['Exercice un', true]);

  const runs = async () => (await it.paper()).freeBlocks[0].runs;
  const wait = (count, key) => it.until(([count, key]) => {
    const runs = window.state.paper.freeBlocks?.[0]?.runs ?? [];
    return runs.length === count && (!key || runs[0][key] !== undefined);
  }, [count, key]);
  // The size typed, given once by Enter, the same words chosen again.
  const before = await it.changes();
  await it.size.click();
  await it.size.fill('14');
  await it.press('Enter');
  await wait(1, 'pt');
  assert.equal(await it.changes(), before + 1);
  assert.deepEqual(await it.selection(), ['Exercice un', true]);
  // Its menu leaves them chosen too.
  await it.tool('writing.color').click();
  await page.getByRole('button', { name: 'examPaper.writing.colors.c00000', exact: true }).click();
  await wait(1, 'color');
  assert.deepEqual(await it.selection(), ['Exercice un', true]);
  await it.tool('toolbar.underline').click();
  await wait(1, 'underline');
  assert.deepEqual(await runs(), [{ start: 0, end: 11, pt: 14, color: 'c00000', underline: true }]);
  assert.equal(await it.tool('toolbar.underline').getAttribute('aria-pressed'), 'true');
  await it.tool('menu.undo').click();
  await it.until(() => !window.state.paper.freeBlocks[0].runs[0].underline);
  assert.deepEqual(await runs(), [{ start: 0, end: 11, pt: 14, color: 'c00000' }]);

  // Escape gives nothing, and goes back to the words; nor does a size that is not one.
  await select(it, (await it.paper()).freeBlocks[0].id, 0, 8);
  const steady = await it.changes();
  for (const [typed, key] of [['30', 'Escape'], ['x', 'Enter']]) {
    await it.size.click();
    await it.size.fill(typed);
    await it.press(key);
    assert.deepEqual(await it.selection(), ['Exercice', true]);
    assert.equal(await it.size.inputValue(), '14');
  }
  assert.equal(await it.changes(), steady);
  // Words of several sizes: none is shown.
  await it.press('Control+a');
  await it.until(() => document.querySelector('[aria-label="examPaper.writing.size"]').value === '');
  // With the caret alone, bold is the next words'.
  await it.press('End');
  await it.tool('toolbar.bold').click();
  await page.keyboard.type('!');
  await it.until(() => window.state.paper.freeBlocks[0].runs.some((run) => run.bold));
  assert.deepEqual((await runs()).filter((run) => run.bold).map((run) => run.end - run.start), [1]);
  // The app's scrollbar, ready a moment after the paper, moves it into its own box: the caret stays where words are typed.
  await it.press('Home');
  for (let i = 0; i < 3; i++) await it.press('ArrowRight');
  const typed = (await it.paper()).freeBlocks[0].paragraphs[0];
  await page.evaluate(() => {
    const field = document.activeElement;
    const pages = document.querySelector('.exam-pages');
    const box = document.createElement('div');
    // As it does, it hides the focus lost and given back from the page.
    const hide = (event) => { event.stopImmediatePropagation(); event.preventDefault(); };
    const kinds = ['focusin', 'focusout', 'focus', 'blur'];
    for (const kind of kinds) document.documentElement.addEventListener(kind, hide, true);
    pages.before(box);
    box.append(pages);
    field.focus({ preventScroll: true });
    for (const kind of kinds) document.documentElement.removeEventListener(kind, hide, true);
  });
  await page.keyboard.type('ab');
  await it.until(() => window.state.paper.freeBlocks[0].paragraphs[0].includes('a') && window.state.paper.freeBlocks[0].paragraphs[0].includes('b'));
  assert.equal((await it.paper()).freeBlocks[0].paragraphs[0], typed.slice(0, 3) + 'ab' + typed.slice(3));
  assert.deepEqual(it.errors, []);
  await it.context.close();
  console.log(mode + ' blank paper, selection and undo passed');
}

async function testTabs(source, mode) {
  const it = await open(source);
  const { page } = it;
  // Paragraph tools reach the paragraph chosen alone, and a style is one step.
  await select(it, 'text', 1, 2);
  await it.tool('writing.right').click();
  await it.until(() => window.state.paper.freeBlocks[0].layout);
  assert.deepEqual((await it.block('text')).layout, [{ index: 1, align: 'right' }]);
  await select(it, 'text', 0, 3);
  for (const [name, layout] of [['title', { title: true }], ['subtitle', { before: 12, after: 6 }], ['instruction', { after: 6 }], ['normal', null]]) {
    const before = await it.changes();
    await it.tool('ribbon.presets.' + name).click();
    await it.until((name) => document.querySelector(`[aria-label="examPaper.ribbon.presets.${name}"]`).getAttribute('aria-pressed') === 'true', name);
    assert.equal(await it.changes(), before + 1);
    assert.deepEqual((await it.block('text')).layout.find((item) => item.index === 0) ?? null, layout && { index: 0, ...layout });
  }
  assert.deepEqual((await it.block('text')).layout, [{ index: 1, align: 'right' }]);

  // A tab, or a menu, changes nothing on the paper: the words stay chosen.
  const before = await it.changes();
  for (const name of ['insert', 'layout', 'review', 'home']) {
    await it.tab(name).click();
    assert.equal(await it.tab(name).getAttribute('aria-selected'), 'true');
    assert.deepEqual(await it.selection(), ['Lis', true], name);
  }
  // A size being typed is dropped with its tab, the words chosen again.
  await it.size.click();
  await it.size.fill('40');
  await it.tab('insert').click();
  assert.deepEqual(await it.selection(), ['Lis', true]);
  await it.tab('home').click();
  await it.strip('ribbon.file').click();
  await page.getByRole('menuitem', { name: 'examPaper.paste.menu' }).waitFor();
  assert.equal(await it.tab('home').getAttribute('aria-selected'), 'true');
  await it.press('Escape');
  await page.getByRole('menu').waitFor({ state: 'detached' });
  await it.until(() => Boolean(document.activeElement?.closest('[data-writing]')));
  assert.deepEqual(await it.selection(), ['Lis', true]);
  await it.strip('ribbon.file').click();
  await page.getByRole('menuitem', { name: 'examPaper.menu.printKey' }).click();
  await it.strip('preview.print').click();
  await page.getByRole('menuitem', { name: 'examPaper.menu.print', exact: true }).click();
  assert.deepEqual((await it.log()).filter((entry) => entry !== 'save'), ['print key', 'print pupil']);
  assert.equal(await it.changes(), before);

  // With the keyboard: arrows, Home and End, the other way round in Arabic. Once the menu has closed and given the focus back.
  await page.getByRole('menu').waitFor({ state: 'detached' });
  await it.until((label) => document.activeElement?.getAttribute('aria-label') === label, 'examPaper.preview.print');
  await it.tab('home').focus();
  const pressed = async (key, name) => { await it.press(key); await it.until((id) => document.activeElement?.id === id, 'ribbon-tab-' + name); };
  await pressed('ArrowRight', 'insert');
  await pressed('End', 'review');
  await pressed('ArrowRight', 'home');
  await page.evaluate(() => { document.documentElement.dir = 'rtl'; });
  await pressed('ArrowLeft', 'insert');
  await pressed('Home', 'home');
  await page.evaluate(() => { document.documentElement.dir = 'ltr'; });
  // A menu opened with the keyboard can be used with it, and gives the focus back.
  await select(it, 'text', 0, 3);
  await it.tool('writing.highlight').focus();
  await it.press('Enter');
  await it.until(() => Boolean(document.activeElement?.closest('[role=dialog]')));
  await it.press('Tab');
  await it.press('Enter');
  await it.until(() => Boolean(window.state.paper.freeBlocks[0].runs?.[0]?.highlight));
  assert.deepEqual(await it.selection(), ['Lis', true]);

  // A table chosen brings its tabs; another cell leaves the tab the teacher went to; undone, then left, they go.
  const cells = page.locator('.exam-pages .free-table [data-cell]');
  await cells.nth(2).click();
  assert.equal(await it.tab('tableLayout').getAttribute('aria-selected'), 'true');
  await cells.nth(3).click({ modifiers: ['Shift'] });
  await it.tool('grid.merge').click();
  await it.until(() => window.state.paper.freeBlocks[1].merges?.length === 1);
  await it.tab('tableDesign').click();
  await cells.nth(0).click();
  assert.equal(await it.tab('tableDesign').getAttribute('aria-selected'), 'true');
  await it.tool('grid.shades.dbeafe').click();
  await it.until(() => window.state.paper.freeBlocks[1].shading?.length === 1);
  assert.deepEqual((await it.block('table')).shading, [{ row: 0, column: 0, color: 'dbeafe' }]);
  await it.tool('menu.undo').click();
  await it.until(() => !window.state.paper.freeBlocks[1].shading);
  assert.equal((await it.block('table')).merges.length, 1);
  await it.tab('insert').click();
  assert.equal(await it.tab('tableLayout').count(), 1);
  assert.equal(await page.locator('[role=toolbar]').count(), 0, 'nothing floats over the paper');
  // The picture's, then the question's, each in place of the last.
  await page.locator('.exam-pages .free-pic').click();
  assert.equal(await it.tab('picture').getAttribute('aria-selected'), 'true');
  assert.equal(await it.tab('tableLayout').count(), 0);
  await page.locator('#ribbon-tools').getByRole('button', { name: 'examPaper.picture.wrap', exact: true }).click();
  await it.until(() => window.state.paper.freeBlocks.find((block) => block.id === 'picture').wrap);
  assert.equal(await it.tab('picture').getAttribute('aria-selected'), 'true');
  await page.locator('.exam-pages [data-question=q1]').click();
  assert.equal(await it.tab('question').getAttribute('aria-selected'), 'true');
  await it.tab('home').click();
  await page.locator('.exam-pages [data-question=q2]').click();
  assert.equal(await it.tab('home').getAttribute('aria-selected'), 'true');
  await it.tab('question').click();
  await it.log();
  await it.tool('actions.duplicate').click();
  assert.deepEqual((await it.log()).filter((entry) => entry !== 'save'), ['duplicate']);
  // Back to typing: the last regular tab, and the words take what is typed.
  await page.locator('.exam-pages [data-writing=after]').click();
  assert.equal(await it.tab('question').count(), 0);
  assert.equal(await it.tab('home').getAttribute('aria-selected'), 'true');
  await it.press('End');
  await page.keyboard.type('!');
  await it.until(() => window.state.paper.freeBlocks.find((block) => block.id === 'after').paragraphs[0] === 'Après!');
  assert.deepEqual(it.errors, []);
  await it.context.close();
  console.log(mode + ' tabs, menus, keyboard and objects passed');
}

async function testFold(source, mode) {
  const it = await open(source);
  const { page } = it;
  const tools = page.locator('#ribbon-tools');
  const isFolded = async (folded) => { await tools.waitFor({ state: folded ? 'detached' : 'attached' }); };
  const before = await it.changes();
  await isFolded(false);
  for (const fold of [() => it.tab('home').dblclick(), () => it.press('Control+F1'), () => it.strip('ribbon.fold').click(), () => it.strip('ribbon.unfold').click(), () => it.tab('insert').dblclick()]) {
    const folded = await tools.count() > 0;
    await fold();
    await isFolded(folded);
  }
  // Remembered by the browser, and by it alone.
  await page.reload();
  await page.locator('.exam-pages > .exam-paper').first().waitFor();
  await isFolded(true);
  // A tab opens its commands over the paper for a moment: Escape closes an open menu first, then them, and lets go of nothing.
  await select(it, 'text', 0, 3);
  await it.tab('home').click();
  await isFolded(false);
  await it.tool('writing.color').click();
  await page.getByRole('dialog').waitFor();
  await it.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  assert.equal(await tools.count(), 1);
  await it.press('Escape');
  await isFolded(true);
  assert.deepEqual(await it.selection(), ['Lis', true]);
  // A size being typed is given up first, the words chosen again; the next Escape puts the commands away.
  await it.tab('home').click();
  await isFolded(false);
  const size = await it.size.inputValue();
  await it.size.click();
  await it.size.fill('30');
  await it.press('Escape');
  assert.deepEqual(await it.selection(), ['Lis', true]);
  assert.equal(await tools.count(), 1);
  assert.equal(await it.size.inputValue(), size);
  await it.press('Escape');
  await isFolded(true);
  assert.deepEqual(await it.selection(), ['Lis', true]);
  // Folded from that field, or with the focus on a button, the words stay chosen too.
  await it.tab('home').click();
  await it.size.click();
  await it.size.fill('30');
  await it.press('Control+F1');
  await isFolded(false);
  await it.press('Control+F1');
  await isFolded(true);
  assert.deepEqual(await it.selection(), ['Lis', true]);
  await it.tab('home').click();
  await it.tool('toolbar.bold').focus();
  await it.press('Escape');
  await isFolded(true);
  assert.deepEqual(await it.selection(), ['Lis', true]);
  assert.equal(await it.changes(), before);
  // So does a click beside them, which reaches the paper; the same tab again puts them away.
  await it.tab('review').click();
  await isFolded(false);
  await page.locator('.exam-pages [data-question=q1]').click();
  await isFolded(true);
  assert.equal(await it.tab('question').getAttribute('aria-selected'), 'true');
  await it.tab('question').click();
  await isFolded(false);
  await it.tab('question').click();
  await isFolded(true);
  assert.equal(await it.changes(), before);
  await it.press('Control+F1');
  await isFolded(false);
  await page.reload();
  await page.locator('.exam-pages > .exam-paper').first().waitFor();
  await isFolded(false);
  // The focused view: Escape comes back, the paper the same one all along.
  await page.evaluate(() => { document.querySelector('.exam-pages').dataset.same = 'yes'; });
  await it.tab('review').click();
  await it.tool('ribbon.focus').click();
  await page.locator('[data-focus-view]').waitFor({ state: 'attached' });
  await it.press('Escape');
  await page.locator('[data-focus-view]').waitFor({ state: 'detached' });
  assert.equal(await page.locator('.exam-pages[data-same=yes]').count(), 1);
  assert.deepEqual(it.errors, []);
  await it.context.close();
  console.log(mode + ' folding and focused view passed');
}

async function testSaveAndReading(source, mode) {
  const it = await open(source);
  const { page } = it;
  await page.evaluate(() => { window.state.fail = true; });
  await page.locator('.exam-pages [data-writing=text]').click();
  await page.keyboard.type('x');
  const failed = page.getByRole('button', { name: 'examPaper.save.failed' });
  await failed.waitFor();
  // Said at every width, a phone's too, until a retry goes through.
  for (const width of [700, 390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    // The phone's bars and the ribbon each have it: the one for this width is drawn first.
    await it.until((phone) => Boolean(document.querySelector('nav')) === phone && Boolean(document.querySelector('#ribbon-tools')) !== phone, width < 640);
    await failed.waitFor();
    assert.equal(await failed.count(), 1);
  }
  await page.evaluate(() => { window.state.fail = false; });
  await failed.click();
  await page.getByText('examPaper.save.savedNow').waitFor();
  // A phone keeps the way back, the file and publishing.
  await page.setViewportSize({ width: 390, height: 900 });
  await page.getByRole('navigation').waitFor();
  assert.equal(await page.locator('#ribbon-tools').count(), 0);
  assert.equal(await page.locator('a[href="/exams"]').count(), 1);
  await it.log();
  await page.getByRole('button', { name: 'examPaper.ribbon.file' }).click();
  await page.getByRole('menuitem', { name: 'examPaper.paste.menu' }).click();
  await page.getByRole('button', { name: 'examPaper.actions.publish' }).click();
  assert.deepEqual(await it.log(), ['import', 'publish']);
  assert.deepEqual(it.errors, []);
  await it.context.close();

  const read = await open(source, '?read&assessment');
  assert.equal(await read.page.locator('a[href="/assessments"]').count(), 1);
  assert.equal(await read.page.getByRole('tab').count(), 0);
  assert.equal(await read.page.locator('[contenteditable]').count(), 0);
  assert.equal(await read.page.getByRole('button', { name: 'examPaper.actions.publish' }).count(), 0);
  await read.strip('ribbon.file').click();
  assert.deepEqual(await read.page.getByRole('menuitem').allTextContents(), ['examPaper.menu.print', 'examPaper.menu.printKey', 'examPaper.export.word', 'examPaper.menu.shortcuts']);
  await read.page.getByRole('menuitem', { name: 'examPaper.export.word' }).click();
  await read.strip('preview.answerKey').click();
  assert.equal(await read.strip('preview.answerKey').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await read.log(), ['export pupil']);
  assert.deepEqual(read.errors, []);
  await read.context.close();
  console.log(mode + ' failed save, phone and read-only paper passed');
}

/** The pointer crossing the tools shows no hint; resting on one shows its own. */
async function testHints(source, mode) {
  const it = await open(source);
  const { page } = it;
  const hint = page.locator('[data-slot="tooltip-content"]');
  await it.tab('insert').click();
  const tools = page.locator('#ribbon-tools').getByRole('button', { disabled: false });
  await page.evaluate(() => { window.hints = 0; new MutationObserver(() => { if (document.querySelector('[data-slot="tooltip-content"]')) window.hints += 1; }).observe(document.body, { childList: true, subtree: true }); });
  for (let at = 0; at < 4; at++) { await tools.nth(at).hover(); await page.waitForTimeout(450); }
  assert.equal(await page.evaluate(() => window.hints), 0);
  await hint.waitFor();
  assert.ok((await hint.innerText()).startsWith(await tools.nth(3).getAttribute('aria-label')));
  assert.deepEqual(it.errors, []);
  await it.context.close();
  console.log(mode + ' hints passed');
}

try {
  for (const mode of ['development', 'production']) {
    const result = await Bun.build({ entrypoints: [entry], target: 'browser', plugins: [plainLink], define: { 'process.env.NODE_ENV': JSON.stringify(mode) } });
    if (!result.success) throw new AggregateError(result.logs, 'Could not build the ribbon fixture');
    const source = await result.outputs[0].text();
    await Promise.all([testBlank, testTabs, testFold, testSaveAndReading, testHints].map((test) => test(source, mode)));
  }
} finally {
  await browser.close();
}
