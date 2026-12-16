// Run with bun apps/dashboard/scripts/test-exam-click-write.mjs
// A click on the paper's empty space writes there, as in Word: no « Texte libre » first.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const entry = fileURLToPath(new URL('../tests/features/Exams/clickWrite.fixture.tsx', import.meta.url));
const bundle = await Bun.build({
  entrypoints: [entry], target: 'browser', define: { 'process.env.NODE_ENV': JSON.stringify('production') },
});
if (!bundle.success) throw new AggregateError(bundle.logs);
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 1300 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(6000);
  await page.route('**/*', (route) => route.abort());
  await page.setContent('<div id="app"></div>');
  await page.addScriptTag({ type: 'module', content: await bundle.outputs[0].text() });
  await page.locator('.exam-pages [data-question="q2"]').waitFor();
  const box = (selector) => page.locator(selector).first().boundingBox();
  const sheet = await box('.exam-pages > .exam-paper');
  // Where each text stands: the opening, before a question, or at the part's end; and its words.
  const texts = () => page.evaluate(() => window.latest().freeBlocks.filter((b) => b.kind === 'text')
    .map((b) => [b.beforeQuestionId ?? (b.partId ? 'end' : 'opening'), b.paragraphs.join('|')]));
  const focused = () => page.evaluate(() => document.activeElement?.matches('[data-writing]') ?? false);
  const blur = () => page.evaluate(() => document.activeElement?.blur());

  assert.equal(await page.locator('.exam-pages > .exam-paper').evaluate((p) => getComputedStyle(p).cursor), 'text');

  // Low on the empty sheet, under everything: at the end of the paper.
  await page.mouse.click(sheet.x + sheet.width / 2, sheet.y + sheet.height - 100);
  assert.equal(await focused(), true);
  await page.keyboard.type('Fin du devoir');
  await blur();

  // In the margin between the two questions: before the second.
  const q1 = await box('.exam-pages [data-question="q1"]');
  const q2 = await box('.exam-pages [data-question="q2"]');
  await page.mouse.click(sheet.x + 20, (q1.y + q1.height + q2.y) / 2);
  await page.keyboard.type('Entre les deux');
  await blur();

  // Beside the second line of the opening text, on its right: that line's end.
  const text = await box('.exam-pages .free-writing');
  await page.mouse.click(sheet.x + sheet.width - 20, text.y + text.height - 6);
  await page.keyboard.type(' Fin.');
  await blur();
  // Just above the text, in the sheet's margin: its start.
  await page.mouse.click(sheet.x + 20, text.y + 4);
  await page.keyboard.type('→ ');
  await blur();

  // Stored in the order typed; where each stands is what counts.
  assert.deepEqual((await texts()).sort(), [
    ['end', 'Fin du devoir'],
    ['opening', '→ Consigne A : lis bien.|Deuxième ligne. Fin.'],
    ['q2', 'Entre les deux'],
  ]);

  // The paper's content keeps its own click: a question opens, nothing is written.
  await page.locator('.exam-pages [data-question="q1"] .num').click();
  assert.equal(await page.locator('main').getAttribute('data-opened'), 'q1');
  assert.equal(await focused(), false);

  // With a modifier key a click is left to the browser.
  await page.keyboard.down('Shift');
  await page.mouse.click(sheet.x + sheet.width / 2, sheet.y + sheet.height - 100);
  await page.keyboard.up('Shift');
  assert.equal(await focused(), false);

  // Saved like any typing.
  await page.waitForSelector('main[data-status=saved]');
  assert.equal((await page.evaluate(() => window.stored().freeBlocks.length)), 3);

  // Under the last question of a page, the next one starting the page after: writes on that page, before the next question.
  await page.evaluate(() => window.tallSecond());
  await page.locator('.exam-pages > .exam-paper:nth-child(2) [data-question="q2"]').waitFor();
  const first = await box('.exam-pages > .exam-paper');
  const end = await box('.exam-pages > .exam-paper [data-question="q1"]');
  assert.ok(first.y + first.height - 100 > end.y + end.height + 200, 'room under the first question');
  await page.mouse.click(first.x + first.width / 2, first.y + first.height - 100);
  assert.equal(await page.evaluate(() => document.activeElement?.closest('.exam-paper') === document.querySelector('.exam-pages > .exam-paper')), true);
  await page.keyboard.type('Après la question 1');
  assert.ok((await page.locator('.exam-pages > .exam-paper').first().textContent()).includes('Après la question 1'));
  assert.equal(await focused(), true);
  assert.deepEqual(await texts(), [['q2', 'Après la question 1']]);
  assert.deepEqual(errors, []);
  console.log('Click to write: under everything, between questions, beside a line, above a text, under a page\'s last question, questions still open, saved passed.');
} finally {
  await browser.close();
}
