// Run with bun apps/dashboard/scripts/test-exam-free-lines.mjs
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const entry = fileURLToPath(new URL('../tests/features/Exams/freeLines.fixture.tsx', import.meta.url));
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
  const action = (name) => page.getByRole('button', { name, exact: true }).click();
  const addLines = () => page.click('[data-add-lines]');
  const areas = page.locator('.exam-pages .free-lines');
  const flow = () => page.evaluate(() => {
    // The paper's blocks in reading order, a block cut by a page break read once.
    const out = [];
    let last = null;
    for (const node of document.querySelectorAll('.exam-pages [data-block]')) {
      const key = node.dataset.block;
      if (node.classList.contains('free-writing')) {
        const text = [...node.querySelectorAll('.free-copy [data-paragraph]')].map((p) => p.textContent).join('|');
        if (key === last) out[out.length - 1] += '|' + text; else out.push(text);
      } else if (node.classList.contains('free-lines')) {
        const ruling = node.querySelector('.free-box') ? 'box' : node.querySelector('.seyes.large') ? 'seyes_large' : node.querySelector('.seyes') ? 'seyes' : 'dotted';
        const rows = node.querySelector('.free-box') ? Math.round(node.querySelector('.free-box').getBoundingClientRect().height / (7.5 * 96 / 25.4)) : node.querySelectorAll('[data-row]').length;
        if (key === last) out[out.length - 1] = out[out.length - 1].replace(/\d+/, (n) => String(Number(n) + rows));
        else out.push(`[${rows} ${ruling}]`);
      } else continue;
      last = key;
    }
    return out;
  });
  // The field under a new area exists once the pages are measured again, a frame later.
  const focusedAfterLastArea = () => page.waitForFunction(() => {
    const field = document.activeElement;
    const all = [...document.querySelectorAll('.exam-pages .free-lines')];
    return field?.matches('[data-writing]') && all.length > 0 && Boolean(all.at(-1).compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING);
  }, null, { timeout: 2000 }).then(() => true, () => false);

  // An instruction, then « Lignes de réponse »: three dotted lines under it, the caret under them.
  await page.locator('.exam-pages [data-writing]').first().click();
  await type('Exercice 1');
  await press('Enter');
  await type('Range les nombres.');
  await press('Home');
  await addLines();
  assert.deepEqual(await flow(), ['Exercice 1|Range les nombres.', '[3 dotted]']);
  assert(await focusedAfterLastArea(), 'the caret goes under the answer lines');

  // The next instruction typed below, with its own lines.
  await type('Exercice 2');
  await press('Enter');
  await type('Calcule.');
  await addLines();
  assert.deepEqual(await flow(), ['Exercice 1|Range les nombres.', '[3 dotted]', 'Exercice 2|Calcule.', '[3 dotted]']);
  assert(await focusedAfterLastArea());

  // Three lines become six, by keys; a ruling is chosen, undone and chosen again.
  await areas.first().click();
  assert(await areas.first().evaluate((el) => el.hasAttribute('data-selected') && el === document.activeElement));
  for (let i = 0; i < 3; i++) await press('+');
  await action('seyes');
  assert.equal((await flow())[1], '[6 seyes]');
  await areas.first().focus();
  await press('Control+z');
  assert.equal((await flow())[1], '[6 dotted]');
  await action('seyes');
  assert.equal((await flow())[1], '[6 seyes]');

  // The first exercise moved below the second, Word's Alt+Shift+↓: its lines go with it, the selection stays on it.
  await page.locator('.exam-pages .free-writing [data-writing]').first().click();
  await press('Control+a');
  await press('Alt+Shift+ArrowDown');
  assert.deepEqual(await flow(), ['Exercice 2|Exercice 1|Range les nombres.', '[6 seyes]', 'Calcule.', '[3 dotted]']);
  await press('Alt+Shift+ArrowDown');
  assert.deepEqual(await flow(), ['Exercice 2|Calcule.', '[3 dotted]', 'Exercice 1|Range les nombres.', '[6 seyes]']);
  assert.match(await page.evaluate(() => window.getSelection().toString()), /^Exercice 1\s+Range les nombres\.$/);
  // One undo per move.
  await press('Control+z');
  assert.deepEqual(await flow(), ['Exercice 2|Exercice 1|Range les nombres.', '[6 seyes]', 'Calcule.', '[3 dotted]']);
  await page.locator('main').evaluate((el) => el.focus());
  await page.locator('.exam-pages .free-writing [data-writing]').first().click();
  await press('Control+y');
  assert.deepEqual(await flow(), ['Exercice 2|Calcule.', '[3 dotted]', 'Exercice 1|Range les nombres.', '[6 seyes]']);

  // Long answer areas: the lines break between pages, never apart from their instruction's last line.
  await areas.last().click();
  await action('exit');
  assert(await focusedAfterLastArea());
  for (const n of [3, 4, 5]) {
    await type(`Exercice ${n}`);
    await press('Enter');
    await type('Écris un texte.');
    await addLines();
    await areas.last().click();
    for (let i = 0; i < 27; i++) await press('+');
    await action('exit');
  }
  assert.deepEqual((await flow()).slice(4), ['Exercice 3|Écris un texte.', '[30 dotted]', 'Exercice 4|Écris un texte.', '[30 dotted]', 'Exercice 5|Écris un texte.', '[30 dotted]']);
  const layout = await page.evaluate(() => {
    const seen = new Set();
    const alone = [];
    const sheets = [...document.querySelectorAll('.exam-pages > .exam-paper')];
    sheets.forEach((sheet, index) => {
      const blocks = [...sheet.querySelectorAll('[data-block]')];
      blocks.forEach((node, at) => {
        if (!node.classList.contains('free-lines') || seen.has(node.dataset.block)) return;
        seen.add(node.dataset.block);
        if (!blocks[at - 1]?.classList.contains('free-writing')) alone.push(`${node.dataset.block} on sheet ${index + 1}`);
      });
    });
    return { sheets: sheets.length, alone };
  });
  assert(layout.sheets >= 3, 'three long areas need three sheets, got ' + layout.sheets);
  assert.deepEqual(layout.alone, [], 'an area starts on the sheet of its instruction');

  // Saved, reopened as it was.
  await page.waitForSelector('main[data-status=saved]');
  const before = await flow();
  const stored = await page.evaluate(() => window.stored().freeBlocks.filter((b) => b.kind === 'lines').map((b) => `${b.count} ${b.ruling}`));
  assert.deepEqual(stored, ['3 dotted', '6 seyes', '30 dotted', '30 dotted', '30 dotted']);
  await page.evaluate(() => window.reopen());
  await areas.first().waitFor();
  assert.deepEqual(await flow(), before);

  // A box instead of lines, as tall as its lines would be.
  await areas.first().click();
  await action('box');
  assert.equal((await flow())[1], '[3 box]');

  // Printed: room to write, no control left; one PDF page per sheet.
  const output = await page.evaluate(() => window.printed());
  const print = await browser.newPage();
  await print.route('**/*', (route) => route.abort());
  await print.setContent(output);
  assert.equal(await print.locator('.free-lines').count(), await areas.count());
  assert.equal(await print.locator('.free-lines[tabindex], .free-lines[role], .free-lines[data-selected], [contenteditable]').count(), 0);
  const lineHeight = await print.locator('.free-lines .line').first().evaluate((el) => el.getBoundingClientRect().height);
  assert(lineHeight >= 7 * 96 / 25.4, 'a line has room for handwriting: ' + lineHeight);
  const pdf = await print.pdf({ preferCSSPageSize: true });
  assert.equal(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length, await page.locator('.exam-pages .exam-paper').count());

  // Removed with Delete: the instruction and the text after it join; one undo brings the area back.
  await areas.first().click();
  await press('Delete');
  assert.deepEqual((await flow()).slice(0, 2), ['Exercice 2|Calcule.|Exercice 1|Range les nombres.', '[6 seyes]']);
  await page.locator('main').evaluate((el) => el.focus());
  await areas.first().focus();
  await press('Control+z');
  assert.deepEqual((await flow()).slice(0, 2), ['Exercice 2|Calcule.', '[3 box]']);

  // An Arabic paper mirrors the Seyès ruling, its margin on the right.
  await page.evaluate(() => window.arabic());
  await page.locator('.exam-pages .exam-paper[dir=rtl] [data-writing]').first().click();
  await type('التمرين الأول');
  await addLines();
  await areas.first().click();
  await action('seyes');
  assert.match(await page.locator('.exam-pages .free-lines .srow-lines').first().evaluate((el) => getComputedStyle(el).transform), /matrix\(-1/);

  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
  console.log('Answer lines: add under the instruction, resize, rule, undo, move with the exercise, page breaks, reopen, print, delete and Arabic passed.');
} finally {
  await browser.close();
}
