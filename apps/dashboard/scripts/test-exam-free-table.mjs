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

  // A merged cell over three pages, pressed on a later one: typing goes on after its words, whatever had the focus before.
  await page.evaluate(() => window.place({
    align: ['left', 'left'], header: true, rows: [['H1', 'H2'], ...Array.from({ length: 8 }, (_, i) => [i ? '' : 'Heading', 'r' + (i + 1)])],
    heights: [null, ...Array(8).fill(64)], merges: [{ row: 1, column: 0, rows: 8, columns: 1 }],
  }));
  const rest = page.locator('.exam-pages [data-continued]');
  await rest.nth(1).waitFor();
  assert.equal(await rest.locator('textarea').count(), 0);
  const merged = page.locator('.exam-pages textarea[data-cell="1:0"]');
  assert.equal(await merged.count(), 1);
  await rest.first().click();
  await page.keyboard.type('X');
  assert.equal(await merged.inputValue(), 'HeadingX');
  // Already in that cell, its caret elsewhere; then from another cell.
  await press('Home');
  await rest.nth(1).click();
  await page.keyboard.type('Y');
  assert.equal(await merged.inputValue(), 'HeadingXY');
  await page.locator('.exam-pages textarea[data-cell="3:1"]').click();
  await rest.first().click();
  await page.keyboard.type('Z');
  assert.equal(await merged.inputValue(), 'HeadingXYZ');
  assert.equal(await page.locator('.exam-pages textarea[data-cell="3:1"]').inputValue(), 'r3');
  // A press inside the words themselves still puts the caret there.
  await merged.click({ position: { x: 2, y: 8 } });
  await press('Home');
  await page.keyboard.type('>');
  assert.equal(await merged.inputValue(), '>HeadingXYZ');
  assert.deepEqual(errors, []);
  console.log('Free table editing, autosave, Word paste, undo and Arabic print passed.');
} finally {
  await browser.close();
}
