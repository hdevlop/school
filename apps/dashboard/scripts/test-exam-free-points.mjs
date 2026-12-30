// Run with bun apps/dashboard/scripts/test-exam-free-points.mjs
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const entry = fileURLToPath(new URL('../tests/features/Exams/freePoints.fixture.tsx', import.meta.url));
const bundle = await Bun.build({
  entrypoints: [entry], target: 'browser', define: { 'process.env.NODE_ENV': JSON.stringify('production') },
});
if (!bundle.success) throw new AggregateError(bundle.logs);
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  const requests = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(6000);
  await page.route('**/*', (route) => { requests.push(route.request().url()); return route.abort(); });
  await page.setContent('<div id="app"></div>');
  await page.addScriptTag({ type: 'module', content: await bundle.outputs[0].text() });
  const press = (name) => page.keyboard.press(name);
  const type = (text) => page.keyboard.type(text);
  const click = (name) => page.getByRole('button', { name, exact: true }).click();
  // What each surface shows beside a paragraph: its text, and the points drawn after it.
  const marks = (surface) => page.evaluate((selector) => [...document.querySelectorAll(selector + ' [data-paragraph]')]
    .map((p) => [p.textContent, getComputedStyle(p, '::after').content]), surface);
  const total = () => page.evaluate(() => window.total());

  await page.locator('.exam-pages [data-writing]').first().click();
  await type('Exercice 1');
  await press('Enter');
  await type('Calcule 345 + 278.');

  // + Points on the instruction with the caret: 1, then 2; beside it on screen, counted in the total.
  await click('add');
  await click('more');
  await click('more');
  assert.equal(await page.locator('[data-points-now]').getAttribute('data-points-now'), '2');
  assert.equal(await total(), 2);
  assert.deepEqual(await marks('.exam-pages [data-writing]'), [['Exercice 1', 'none'], ['Calcule 345 + 278.', '"(2p)"']]);

  // Typing goes on where the caret is: the points are drawn, not typed.
  await type(' Pose-la.');
  await press('Enter');
  await type('Bon courage');
  await page.locator('main').evaluate(() => document.activeElement.blur());
  assert.deepEqual(await marks('.exam-pages .free-copy'), [['Exercice 1', 'none'], ['Calcule 345 + 278. Pose-la.', '"(2p)"'], ['Bon courage', 'none']]);
  // Drawn past the words, inside the paper.
  const room = await page.locator('.exam-pages .free-copy [data-points]').evaluate((p) => {
    const box = p.getBoundingClientRect();
    const words = p.querySelector('span').getBoundingClientRect();
    const sheet = p.closest('.exam-paper').getBoundingClientRect();
    return { clear: words.right < box.right - 40, inside: box.right <= sheet.right };
  });
  assert.deepEqual(room, { clear: true, inside: true });

  // 1.5, then removed; one undo brings 1.5 back.
  await page.locator('.exam-pages .free-writing [data-writing]').first().click();
  await press('Control+End');
  await press('ArrowUp');
  await click('less');
  assert.equal(await total(), 1.5);
  await click('none');
  assert.equal(await total(), 0);
  assert.equal(await page.locator('.exam-pages [data-points]').count(), 0);
  await press('Control+z');
  assert.equal(await total(), 1.5);

  // « (2 pts) » typed stays text and counts nothing, until counted: it stays where it is written, the caret by it, one undo.
  const words = () => page.evaluate(() => document.querySelector('.exam-pages [data-writing]').textContent);
  await press('Control+End');
  await type(' (2 pts)');
  assert.equal(await total(), 1.5);
  assert.equal(await page.getByRole('button', { name: 'convert', exact: true }).isEnabled(), true);
  await click('convert');
  assert.equal(await total(), 3.5);
  await type('!');
  assert.match(await words(), /Bon courage \(2 pts\)!$/);
  assert.equal(await total(), 3.5);
  await press('Control+z');
  await press('Control+z');
  assert.equal(await total(), 1.5);
  assert.match(await words(), /Bon courage \(2 pts\)$/);

  // A paper that hides its points still counts them, and prints none beside the instruction.
  await page.evaluate(() => window.showPoints(false));
  await page.waitForFunction(() => !document.querySelector('.exam-pages [data-points]'));
  assert.equal(await total(), 1.5);
  await page.evaluate(() => window.showPoints(true));
  await page.locator('.exam-pages .free-copy [data-points]').waitFor();

  // Saved, reopened and printed with its French « (1,5p) ».
  await page.waitForSelector('main[data-status=saved]');
  assert.deepEqual(await page.evaluate(() => window.stored().freeBlocks[0].layout), [{ index: 1, points: 1.5 }]);
  await page.evaluate(() => window.reopen());
  await page.locator('.exam-pages .free-copy [data-points]').waitFor();
  const output = await page.evaluate(() => window.printed());
  const print = await browser.newPage();
  await print.route('**/*', (route) => route.abort());
  await print.setContent(output);
  assert.deepEqual(await print.evaluate(() => [...document.querySelectorAll('.free-copy [data-points]')].map((p) => getComputedStyle(p, '::after').content)), ['"(1,5p)"']);

  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
  console.log('Instruction points: add, change, type around, remove, undo, convert typed points, hidden points, reopen and print passed.');
} finally {
  await browser.close();
}
