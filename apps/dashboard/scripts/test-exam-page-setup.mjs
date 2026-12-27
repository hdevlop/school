// Run with bun apps/dashboard/scripts/test-exam-page-setup.mjs [a folder to keep the PDFs and the sheets' pictures in]
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { chromium } from 'playwright';

const keep = process.argv[2];
if (keep) await mkdir(keep, { recursive: true });
const entry = fileURLToPath(new URL('../tests/features/Exams/paperRibbon.fixture.tsx', import.meta.url));
const plainLink = {
  name: 'plain-link',
  setup(build) {
    build.onResolve({ filter: /^next\/link$/ }, () => ({ path: 'link', namespace: 'plain-link' }));
    build.onLoad({ filter: /.*/, namespace: 'plain-link' }, () => ({ loader: 'js', contents: 'import { createElement } from "react"; export default (props) => createElement("a", props);' }));
  },
};
const bundle = await Bun.build({ entrypoints: [entry], target: 'browser', plugins: [plainLink], define: { 'process.env.NODE_ENV': JSON.stringify('production') } });
if (!bundle.success) throw new AggregateError(bundle.logs, 'Could not build the ribbon fixture');
const source = await bundle.outputs[0].text();
const STYLE = 'body{margin:0}section{position:relative;height:100%;overflow:auto}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden}svg{width:16px;height:16px}';
const ORIGIN = 'http://paper.test/';
const PT_MM = 72 / 25.4;
const HEADER = 'RUNNINGHEAD';
const FOOTER = 'RUNNINGFOOT';
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', headless: true });

async function open(query) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/app.js') return route.fulfill({ contentType: 'text/javascript', body: source });
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta charset="utf-8"><style>${STYLE}</style><div id="app"></div><script type="module" src="/app.js"></script>` });
    return route.abort();
  });
  await page.goto(ORIGIN + query);
  await page.locator('.exam-pages > .exam-paper').first().waitFor().catch((error) => { throw errors.length ? new Error(errors.join('\n')) : error; });
  const t = (key) => 'examPaper.' + key;
  return {
    context, page, errors,
    tool: (key) => page.locator('#ribbon-tools').getByRole('button', { name: t(key), exact: true }),
    strip: (key) => page.locator('[data-writing-tools]').first().getByRole('button', { name: t(key), exact: true }),
    tab: (name) => page.getByRole('tab', { name: t('ribbon.' + name), exact: true }),
    choice: (key) => page.getByRole('dialog').getByRole('radio', { name: t(key) }),
    field: (key) => page.getByRole('dialog').getByLabel(t(key)),
    setup: () => page.evaluate(() => window.state.paper.header.page),
    until: (check, arg) => page.waitForFunction(check, arg),
    /** Opens a tool's choices, does what is asked, and puts them away. */
    async within(key, act) {
      await this.tool(key).click();
      await page.getByRole('dialog').waitFor();
      await act();
      await page.keyboard.press('Escape');
      await page.getByRole('dialog').waitFor({ state: 'detached' });
    },
  };
}

/** Prints what the builder prints, and reads the PDF back: each page's size and words with their places, in millimetres. */
async function print(it, name) {
  const html = await it.page.evaluate(() => window.printHtml());
  const sheet = await it.context.newPage();
  // Its fonts are the app's own: not served here, the browser's stand in for them.
  await sheet.route('**/*', (route) => route.abort());
  await sheet.setContent(html);
  await sheet.emulateMedia({ media: 'print' });
  const drawn = await sheet.evaluate(() => [...document.querySelectorAll('.exam-paper')].map((paper) => {
    const box = paper.getBoundingClientRect();
    const style = getComputedStyle(paper);
    // A question's own box reaches 1.5 mm past its words on both sides, for its colour under the pointer: its contents are what prints.
    const inside = [...paper.querySelectorAll('table, img, .q > *, .free-copy')].map((node) => node.getBoundingClientRect()).filter((rect) => rect.width);
    return {
      width: box.width, height: box.height, heads: paper.querySelectorAll('.paper-head').length,
      over: Math.max(...inside.map((rect) => Math.max(rect.right - (box.right - parseFloat(style.paddingRight)), box.left + parseFloat(style.paddingLeft) - rect.left, rect.bottom - (box.bottom - parseFloat(style.paddingBottom))))),
    };
  }));
  const bytes = await sheet.pdf({ preferCSSPageSize: true, printBackground: true });
  if (keep) {
    await writeFile(join(keep, name + '.pdf'), bytes);
    await sheet.locator('.exam-paper').first().screenshot({ path: join(keep, name + '-1.png') });
    await sheet.locator('.exam-paper').nth(1).screenshot({ path: join(keep, name + '-2.png') });
  }
  await sheet.close();
  const pdf = await getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  const pages = [];
  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number);
    const [, , width, height] = page.view;
    const { items } = await page.getTextContent();
    const words = items.filter((item) => item.str?.trim()).map((item) => ({ text: item.str, left: item.transform[4] / PT_MM, right: (item.transform[4] + item.width) / PT_MM, bottom: item.transform[5] / PT_MM }));
    pages.push({ width: width / PT_MM, height: height / PT_MM, words, text: words.map((word) => word.text).join(' ') });
  }
  return { drawn, pages };
}

const near = (a, b, message) => assert(Math.abs(a - b) < 1, `${message}: ${a} for ${b}`);
/** Nothing is cut, nothing is missing, one school header, and the running lines where they belong. */
function check({ drawn, pages }, { turned, margins, key, name }) {
  const [width, height] = turned ? [297, 210] : [210, 297];
  assert.equal(pages.length, drawn.length, `${name}: a sheet took more than its page`);
  assert(pages.length > 2, name);
  pages.forEach((page, index) => {
    near(page.width, width, name + ' width');
    near(page.height, height, name + ' height');
    near(drawn[index].height * 25.4 / 96, height, `${name} sheet ${index + 1}`);
    assert(drawn[index].over < 1.5, `${name}: page ${index + 1} is past its margins by ${drawn[index].over}px`);
    assert.equal(drawn[index].heads, index ? 0 : 1, `${name}: the school's header on page ${index + 1}`);
    for (const word of page.words) assert(word.left > margins.left - 1 && word.right < width - margins.right + 1, `${name}: « ${word.text} » is in the margin of page ${index + 1}`);
    assert.equal(page.text.split(HEADER).length - 1, index ? 1 : 0, `${name}: running header on page ${index + 1}`);
    assert.equal(page.text.split(FOOTER).length - 1, 1, `${name}: footer on page ${index + 1}`);
    assert(page.text.includes(`${index + 1} / ${pages.length}`), `${name}: number of page ${index + 1}`);
    // The running lines stand clear of the writing.
    const at = (text) => page.words.find((word) => word.text.includes(text))?.bottom;
    const writing = page.words.filter((word) => !word.text.includes(HEADER) && !word.text.includes(FOOTER) && !/^\d+ \/ \d+$/.test(word.text.trim()));
    if (index) assert(writing.every((word) => word.bottom < at(HEADER) - 2), `${name}: writing under the running header`);
    assert(writing.every((word) => word.bottom > at(FOOTER) + 2), `${name}: writing over the footer`);
  });
  const all = pages.map((page) => page.text).join(' ');
  // A word is cut over two lines in a very narrow column: its letters are all there.
  const letters = all.replace(/\s+/g, '');
  for (let row = 0; row < 3; row++) for (let column = 0; column < 10; column++) assert.equal(letters.split(`Colonne${row}${column}`).length - 1, 1, `${name}: cell ${row}${column}`);
  for (let index = 1; index <= 16; index++) assert.equal(new RegExp(`REPONSE${index}(?!\\d)`).test(all), key, `${name}: answer ${index}`);
}

async function testSetup(query, label) {
  const it = await open(query);
  const { page } = it;
  const sheet = () => page.locator('.exam-pages > .exam-paper').first().evaluate((node) => [node.offsetWidth, node.offsetHeight]);
  assert.deepEqual(await sheet(), [794, 1123]);
  assert.equal(await it.setup(), undefined);
  await it.tab('layout').click();
  // On its side in one click, undone in one.
  assert.equal(await it.tool('page.portrait').getAttribute('aria-pressed'), 'true');
  await it.tool('page.landscape').click();
  await it.until(() => window.state.paper.header.page?.orientation === 'landscape');
  assert.deepEqual(await sheet(), [1123, 794]);
  assert.equal(await it.tool('page.landscape').getAttribute('aria-pressed'), 'true');
  await it.strip('menu.undo').or(it.tool('menu.undo')).first().click();
  await it.until(() => !window.state.paper.header.page);
  assert.deepEqual(await sheet(), [794, 1123]);
  await it.tool('page.landscape').click();
  // A picture shown narrower here keeps the width asked for when it goes to another side.
  const picture = () => page.evaluate(() => { const { width, align } = window.state.paper.freeBlocks[1]; return { width, align }; });
  const { align } = await picture();
  for (const side of ['right', align]) {
    await page.locator('.exam-pages .free-pic').first().click();
    await it.tool('writing.' + side).click();
    await it.until((side) => window.state.paper.freeBlocks[1].align === side, side);
    assert.deepEqual(await picture(), { width: 60, align: side });
  }
  await it.tab('layout').click();

  // Margins by name, then one side typed; a margin too small is brought to what prints.
  await it.within('page.margins', async () => {
    await it.choice('page.marginPresets.wide').click();
    await it.until(() => window.state.paper.header.page.margins?.left === 25);
    assert.equal(await it.choice('page.marginPresets.wide').getAttribute('aria-checked'), 'true');
    const left = it.field('page.sides.left');
    await left.fill('1.8');
    await left.press('Tab');
    await it.until(() => window.state.paper.header.page.margins.left === 18);
    await it.field('page.sides.top').fill('0.1');
    await it.field('page.sides.top').press('Tab');
    await it.until(() => window.state.paper.header.page.margins.top === 8);
  });
  const margins = { top: 8, right: 25, bottom: 25, left: 18 };
  assert.deepEqual((await it.setup()).margins, margins);

  // The running lines, typed as one step each, then the numbers.
  await it.within('page.lines', async () => {
    const typed = await page.evaluate(() => window.state.changes);
    await it.field('page.header').pressSequentially(HEADER);
    await it.field('page.footer').pressSequentially(FOOTER);
    assert((await page.evaluate(() => window.state.changes)) > typed);
    assert.equal(await it.field('page.footer').inputValue(), FOOTER);
  });
  await it.within('page.numbers', () => it.choice('page.numberChoices.total').click());
  // The frame around the pages, drawn as chosen; the usual one is not kept.
  const frame = () => page.locator('.exam-pages .frame').first().evaluate((node) => { const { display, borderTopStyle } = getComputedStyle(node); return display === 'none' ? 'none' : borderTopStyle; });
  assert.equal(await frame(), 'double');
  for (const [name, kept, drawn] of [['thick', 'thick', 'solid'], ['none', 'none', 'none'], ['usual', undefined, 'double']]) {
    await it.within('page.frame', () => it.choice('page.frameChoices.' + name).click());
    await it.until((kept) => window.state.paper.header.page.frame === kept, kept);
    assert.equal(await frame(), drawn);
  }
  assert.deepEqual(await it.setup(), { orientation: 'landscape', margins, header: HEADER, footer: FOOTER, numbers: 'total' });
  assert.equal(await page.locator('.exam-pages .paper-head').count(), 1);
  assert.equal(await page.locator('.exam-pages > .exam-paper').first().locator('.run-head').count(), 0);

  const showKey = async () => { await it.tab('review').click(); await it.tool('preview.answerKey').click(); await it.tab('layout').click(); };
  for (const key of [false, true]) {
    if (key) await showKey();
    const name = `${label}-landscape-${key ? 'key' : 'pupil'}`;
    check(await print(it, name), { turned: true, margins, key, name });
  }
  await showKey();
  // Back upright with the widest margins: the same checks; the picture its own width again.
  await it.tool('page.portrait').click();
  const widest = { top: 40, right: 40, bottom: 40, left: 40 };
  await it.within('page.margins', async () => {
    for (const side of ['top', 'bottom', 'left', 'right']) { await it.field('page.sides.' + side).fill('4'); await it.field('page.sides.' + side).press('Tab'); }
    await it.until(() => Object.values(window.state.paper.header.page.margins).every((value) => value === 40));
  });
  assert.equal((await it.setup()).orientation, undefined);
  check(await print(it, `${label}-portrait-widest`), { turned: false, margins: widest, key: false, name: `${label}-portrait-widest` });
  assert.equal(await page.evaluate(() => window.state.paper.freeBlocks[1].width), 60);

  // No number, then all of it taken back, a step at a time: the typed lines are one each.
  await it.within('page.numbers', () => it.choice('page.numberChoices.none').click());
  assert.equal(await page.locator('.exam-pages :is(.run-no, .page-no)').count(), 0);
  let steps = 0;
  while (await it.setup()) { assert(steps < 14, 'undo takes back ' + JSON.stringify(await it.setup())); await it.strip('menu.undo').or(it.tool('menu.undo')).first().click(); steps += 1; await page.waitForTimeout(30); }
  assert.deepEqual(await sheet(), [794, 1123]);
  assert.deepEqual(it.errors, []);
  await it.context.close();
  console.log(`${label}: orientation, margins, running lines, numbers, pupil and key PDFs, undo (${steps} steps) passed`);
}

try {
  await Promise.all([testSetup('?long', 'fr'), testSetup('?long&ar', 'ar')]);
} finally {
  await browser.close();
}
