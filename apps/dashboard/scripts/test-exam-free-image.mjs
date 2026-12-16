// Run with bun apps/dashboard/scripts/test-exam-free-image.mjs
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const entry = fileURLToPath(new URL('../tests/features/Exams/freeImage.fixture.tsx', import.meta.url));
const bundle = await Bun.build({
  entrypoints: [entry], target: 'browser', define: { 'process.env.NODE_ENV': JSON.stringify('production') },
});
if (!bundle.success) throw new AggregateError(bundle.logs);
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  const requests = [];
  const dialogs = [];
  let accept = false;
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('dialog', async (dialog) => { dialogs.push(dialog.message()); if (accept) await dialog.accept(); else await dialog.dismiss(); });
  page.setDefaultTimeout(6000);
  await page.route('**/*', (route) => { requests.push(route.request().url()); return route.abort(); });
  await page.setContent('<div id="app"></div>');
  await page.addScriptTag({ type: 'module', content: await bundle.outputs[0].text() });
  const press = (name) => page.keyboard.press(name);
  const action = (name) => page.getByRole('button', { name, exact: true }).click();
  const input = page.locator('.exam-pages [data-writing]:focus');
  const pictures = page.locator('.exam-pages .free-pic');
  const texts = () => page.locator('.exam-pages .free-copy').evaluateAll((els) => els.map((el) => [...el.querySelectorAll('[data-paragraph]')].map((p) => p.textContent).join('|')));
  const width = (index = 0) => pictures.nth(index).evaluate((el) => el.style.width);
  const insert = async (w, h) => { await page.evaluate(([w, h]) => window.insert(w, h), [w, h]); };

  // Inserted at the caret between two paragraphs: no blank line on either side; chosen, with the focus.
  await input.waitFor();
  await page.keyboard.type('Avant');
  await press('Enter');
  await page.keyboard.type('Apres');
  await press('ArrowUp');
  await press('End');
  await insert(400, 300);
  await pictures.first().waitFor();
  assert.deepEqual(await texts(), ['Avant', 'Apres']);
  assert.equal(await width(), '70%');
  assert(await pictures.first().evaluate((el) => el === document.activeElement && el.hasAttribute('data-selected')));
  assert.match(await page.locator('.exam-pages .free-pic img').getAttribute('src'), /^data:image\/(png|jpeg);base64,/);

  // Sized by keys, the toolbar and the corner; a drag is one undo step.
  await press('+');
  assert.equal(await width(), '80%');
  await action('smaller');
  assert.equal(await width(), '70%');
  const handle = page.locator('.free-pic-handle');
  const box = await handle.boundingBox();
  // The handle hangs below the picture: the writing gap after it must not cover any of it.
  assert(await handle.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return [[r.left + 1, r.top + 1], [r.right - 1, r.top + 1], [r.left + 1, r.bottom - 1], [r.right - 1, r.bottom - 1]]
      .every(([x, y]) => document.elementFromPoint(x, y) === el);
  }), 'the resize handle is covered');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  for (let step = 1; step <= 5; step++) await page.mouse.move(box.x - step * 30, box.y + box.height / 2);
  await page.mouse.up();
  const dragged = parseInt(await width(), 10);
  assert(dragged < 70 && dragged >= 20, 'dragged to ' + dragged);
  const ratio = await pictures.first().evaluate((el) => { const r = el.querySelector('img').getBoundingClientRect(); return r.width / r.height; });
  assert(Math.abs(ratio - 4 / 3) < 0.02, 'proportional ' + ratio);
  await pictures.first().focus();
  await press('Control+z');
  assert.equal(await width(), '70%');

  // Moved a paragraph at a time, the text joined again behind it; aligned to a side.
  await pictures.first().focus();
  await press('Alt+ArrowUp');
  assert.deepEqual(await texts(), ['Avant|Apres']);
  assert.equal(await page.locator('.exam-pages .free-image, .exam-pages .free-writing').first().getAttribute('class'), 'free-image');
  await press('Alt+ArrowDown');
  assert.deepEqual(await texts(), ['Avant', 'Apres']);
  await action('right');
  assert.equal(await page.locator('.exam-pages .free-image').evaluate((el) => el.style.textAlign), 'right');

  // Saved and reopened as it was.
  await page.waitForSelector('main[data-status=saved]');
  const stored = await page.evaluate(() => window.stored().freeBlocks.find((b) => b.kind === 'image'));
  assert.deepEqual({ width: stored.width, align: stored.align, ratio: Math.round(stored.ratio * 100) / 100 }, { width: 70, align: 'right', ratio: 1.33 });
  await page.evaluate(() => window.reopen());
  await pictures.first().waitFor();
  assert.equal(await width(), '70%');
  assert.deepEqual(await texts(), ['Avant', 'Apres']);

  // A picture taller than a page is explained first: cancelled, nothing changes; accepted, it fits a page.
  await page.locator('.exam-pages .free-writing [data-writing]').last().click();
  await press('End');
  await insert(100, 1000);
  assert.equal(dialogs.length, 1);
  assert.match(dialogs[0], /^reduced:20$/);
  assert.equal(await pictures.count(), 1);
  accept = true;
  await insert(100, 1000);
  await pictures.nth(1).waitFor();
  assert.equal(await width(1), '20%');
  const tall = await pictures.nth(1).locator('img').boundingBox();
  assert(tall.height <= (250 / 25.4) * 96 + 1, 'tall picture ' + tall.height);

  // Pasted on its own (a screenshot): inserted. Among copied text: explained, the text alone.
  await page.locator('.exam-pages .free-writing [data-writing]').first().click();
  await press('Home');
  const paste = (withText) => input.evaluate(async (node, withText) => {
    const data = new DataTransfer();
    if (withText) {
      data.setData('text/html', '<p>Texte</p><img src="file:///C:/Users/teacher/AppData/Local/Temp/clip_image001.png">');
      data.setData('text/plain', 'Texte');
    } else data.items.add(new File([await window.drawn(200, 100)], 'capture.png', { type: 'image/png' }));
    node.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, withText);
  await paste(false);
  await pictures.nth(2).waitFor();
  assert.deepEqual(await texts(), ['Avant', 'Apres']);
  await page.locator('.exam-pages .free-writing [data-writing]').first().click();
  dialogs.length = 0;
  accept = false;
  await paste(true);
  assert.deepEqual(dialogs, ['pasteObjects']);
  assert.equal(await pictures.count(), 3);

  // Printed: the pictures, never the outline's corner or an editable field; one PDF page per sheet.
  await page.waitForSelector('main[data-status=saved]');
  await pictures.first().click();
  const output = await page.evaluate(() => window.printed());
  const print = await browser.newPage();
  await print.route('**/*', (route) => route.abort());
  await print.setContent(output);
  assert.equal(await print.locator('.free-pic img').count(), 3);
  assert.equal(await print.locator('.free-pic-handle, [contenteditable], [tabindex]').count(), 0);
  const pdf = await print.pdf({ preferCSSPageSize: true });
  assert.equal(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length, await page.locator('.exam-pages .exam-paper').count());

  // Removed with Delete: the caret goes back to the text; one undo brings it back.
  await pictures.first().click();
  await press('Delete');
  assert.equal(await pictures.count(), 2);
  await input.waitFor();
  await page.locator('main').evaluate((el) => el.focus());
  await pictures.first().focus();
  await press('Control+z');
  assert.equal(await pictures.count(), 3);

  // One budget with question pictures: past twelve, refused.
  for (let i = 3; i < 12; i++) await insert(50, 50);
  assert.equal(await pictures.count(), 12);
  await insert(50, 50);
  assert.equal(await pictures.count(), 12);
  assert.deepEqual(await page.evaluate(() => window.refused), ['noRoom']);

  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
  console.log('Ordinary pictures: insert, resize, move, align, paste, reopen, tall pictures, print, delete, undo and budget passed.');
} finally {
  await browser.close();
}
