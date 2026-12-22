// Run with bun apps/dashboard/scripts/test-exam-print.mjs
// E11 of the reusable editor plan: one print is one copy. Asked for the pupils or for the key, with the other copy chosen right
// after, or while the preview is open, what reaches the printer is what was asked, word for word; and no answer is on a pupil's.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { BASELINE } from '../tests/features/Exams/baseline/papers.ts';
import { browser, build, styles } from './exam-builder-page.mjs';

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const css = `${await styles()}\n${readFileSync(createRequire(import.meta.url).resolve('najm-editor/styles.css'), 'utf8')}`;
const source = await build('production', { entrypoints: [path('../tests/features/Exams/adapter/pages.fixture.tsx')] });
const HTML = '<!doctype html><link rel="stylesheet" href="/app.css"><div id="app"></div><script type="module" src="/app.js"></script>';

/** What reached the printer, asked from a page of `name` for `copy`; `turned`: the other copy is chosen right after. */
async function printed(name, copy, { shown, turned }) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    // The printer window is the browser's own: what would go to it is kept instead.
    await page.addInitScript(() => { if (window !== window.top) window.print = () => { window.top.sent = { words: document.body.innerText.replace(/\s+/gu, ' ').trim(), html: document.body.innerHTML }; }; });
    await page.route('**/*', (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === '/app.js') return route.fulfill({ contentType: 'text/javascript', body: source });
      if (pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css });
      if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: HTML });
      return route.abort();
    });
    await page.goto(`http://paper.test/?paper=${name}&copy=${copy}${shown ? '&reader' : ''}`);
    await page.waitForFunction(() => window.laid && window.send, null, { timeout: 15000 });
    const other = copy === 'key' ? 'pupil' : 'key';
    if (shown) {
      await page.evaluate(() => window.send('shown'));
      const preview = page.locator('.ne-print-pages');
      await preview.locator('.ne-page').first().waitFor();
      if (turned) {
        await page.evaluate((to) => window.turn(to), other);
        await page.waitForTimeout(300);
      }
      await page.locator('.ne-print-preview .ne-main, .ne-dialog .ne-main').first().click({ timeout: 5000 });
    } else await page.evaluate(([to, turn]) => { window.send('at once'); if (turn) window.turn(to); }, [other, turned]);
    await page.waitForFunction(() => window.sent, null, { timeout: 15000 });
    assert.deepEqual(errors, []);
    return await page.evaluate(() => window.sent);
  } finally {
    await context.close();
  }
}

let failed = 0;
async function check(name, body) {
  try { await body(); console.log(`ok    ${name}`); } catch (error) { failed++; console.log(`FAIL  ${name}\n${error.message}`); }
}
try {
  await Promise.all(['old', 'bilingual'].flatMap((name) => [false, true].map((shown) => check(`${name}, ${shown ? 'from the preview' : 'at once'}: the copy asked for, whatever is chosen after`, async () => {
    const { secrets } = BASELINE[name];
    const [pupil, key, pupilTurned, keyTurned] = await Promise.all([['pupil', false], ['key', false], ['pupil', true], ['key', true]].map(([copy, turned]) => printed(name, copy, { shown, turned })));
    assert.notEqual(pupil.words, key.words);
    for (const secret of secrets) {
      assert.ok(key.words.includes(secret), `${secret} is not on the key`);
      for (const { html } of [pupil, pupilTurned]) assert.ok(!html.includes(secret), `${secret} is on the pupils' copy`);
    }
    assert.equal(pupilTurned.words, pupil.words);
    assert.equal(keyTurned.words, key.words);
  }))));
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
