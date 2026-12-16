// Run with bun apps/dashboard/scripts/test-exam-free-table.mjs
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const entry = fileURLToPath(new URL('../tests/features/Exams/freeTable.fixture.tsx', import.meta.url));
const bundle = await Bun.build({
  entrypoints: [entry], target: 'browser', define: { 'process.env.NODE_ENV': JSON.stringify('production') },
});
if (!bundle.success) throw new AggregateError(bundle.logs);
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(6000);
  await page.route('**/*', (route) => route.abort());
  await page.setContent('<div id="app"></div>');
  await page.addScriptTag({ type: 'module', content: await bundle.outputs[0].text() });
  const press = (name) => page.keyboard.press(name);
  const action = (name) => page.getByRole('button', { name, exact: true }).click();
  const cells = page.locator('.exam-pages .free-table textarea');
  const input = page.locator('.exam-pages [data-writing]:focus');
  const paste = (html) => input.evaluate((node, html) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/html', html);
    node.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  }, html);
  await input.waitFor();
  await page.keyboard.type('AvantApres');
  await press('Home');
  for (let i = 0; i < 5; i++) await press('ArrowRight');
  await action('Insert');
  await cells.first().waitFor();
  assert.deepEqual(await page.locator('.exam-pages .free-copy').allTextContents(), ['Avant', 'Apres']);
  assert.equal(await cells.count(), 9);
  assert(await cells.first().evaluate((el) => el === document.activeElement));
  await page.keyboard.type('Nombre');
  await press('Tab');
  await page.keyboard.insertText('مضاعف');
  await action('column');
  assert.equal(await cells.count(), 12);
  await action('deleteColumn');
  await action('row');
  await page.keyboard.type('42');
  assert.equal(await cells.nth(3).inputValue(), '42');
  await action('right');
  assert.equal(await cells.nth(3).evaluate((el) => el.parentElement.style.textAlign), 'right');
  await action('deleteRow');
  await press('Control+z');
  assert.equal(await cells.nth(3).inputValue(), '42');
  await page.waitForSelector('main[data-status=saved]');
  await page.evaluate(() => window.reopen());
  await cells.first().waitFor();
  assert.equal(await cells.nth(1).inputValue(), 'مضاعف');
  assert.equal(await cells.nth(3).inputValue(), '42');
  await cells.nth(3).click();
  await action('remove');
  assert.equal(await cells.count(), 0);

  await page.evaluate(() => window.arabic());
  // The remount is asynchronous: until the Arabic sheet exists, `input` still finds the old French field.
  await page.locator('.exam-pages .exam-paper[dir=rtl] [data-writing]').first().waitFor();
  const numbers = Array.from({ length: 65 }, (_, i) => String(i + 1));
  const rows = numbers.map((n) => '<tr><td>' + n + '</td><td><p>عدد</p></td></tr>').join('');
  await paste('<p>التمرين</p><table><tr><th>رقم</th><th>النص</th></tr>' + rows + '</table><p>بالتوفيق</p>');
  await cells.first().waitFor();
  const sheets = page.locator('.exam-pages .exam-paper');
  assert(await sheets.count() > 1);
  assert.equal(await sheets.first().getAttribute('dir'), 'rtl');
  const output = await page.evaluate(() => window.printed());
  const print = await browser.newPage();
  await print.route('**/*', (route) => route.abort());
  await print.setContent(output);
  assert.equal(await print.locator('textarea, [contenteditable]').count(), 0);
  const tables = print.locator('.free-table');
  assert(await tables.count() > 1);
  assert.equal(await tables.locator('thead').count(), await tables.count());
  assert.deepEqual(await tables.locator('tbody tr td:first-child').allTextContents(), numbers);
  assert.deepEqual(await print.locator('.free-copy').allTextContents(), ['التمرين', 'بالتوفيق']);
  const pdf = await print.pdf({ preferCSSPageSize: true });
  assert.equal(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length, await sheets.count());
  await cells.first().focus();
  await press('Control+z');
  await input.waitFor();
  assert.equal(await cells.count(), 0);
  const dialogs = [];
  page.on('dialog', async (dialog) => { dialogs.push(dialog.message()); await dialog.dismiss(); });
  await paste('<table><tr><td colspan="2">Merged</td></tr></table>');
  assert.deepEqual(dialogs, ['pasteTable']);
  assert.equal(await cells.count(), 0);
  assert.deepEqual(errors, []);
  console.log('Free table editing, autosave, Word paste, undo and Arabic print passed.');
} finally {
  await browser.close();
}
