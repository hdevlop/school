// Run with bun apps/dashboard/scripts/test-exam-writing-focus.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const entry = fileURLToPath(new URL('../tests/features/Exams/writingFocus.fixture.tsx', import.meta.url));
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', headless: true });
try {
  for (const mode of ['development', 'production']) {
    const result = await Bun.build({
      entrypoints: [entry], target: 'browser', define: { 'process.env.NODE_ENV': JSON.stringify(mode) },
    });
    if (!result.success) throw new AggregateError(result.logs, 'Could not build writing fixture');
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    await page.setContent('<div id="app"></div>');
    await page.addScriptTag({ type: 'module', content: await result.outputs[0].text() });
    await page.waitForSelector('main[data-ready=true]');
    const field = page.getByRole('textbox');
    const tools = page.locator('output');
    assert(await field.evaluate((element) => document.activeElement === element), mode + ' autofocus');
    assert.equal(await tools.count(), 1, mode + ' initial toolbar registration');
    await page.keyboard.type('Exercice 1');
    await page.keyboard.press('Control+a');
    for (const [key, styles] of [['b', 'bold'], ['i', 'bold italic'], ['u', 'bold italic underline']]) {
      await page.keyboard.press('Control+' + key);
      await page.waitForFunction((expected) => document.querySelector('output')?.textContent === expected, styles);
      assert.equal(await page.evaluate(() => window.getSelection().toString()), 'Exercice 1');
    }
    await page.getByRole('button', { name: 'Outside' }).click();
    await tools.waitFor({ state: 'detached' });
    await field.click();
    await tools.waitFor({ state: 'attached' });
    await testPaste(page, field);
    await page.close();
    console.log(mode + ' writing focus and paste passed');
  }
} finally {
  await browser.close();
}

async function testPaste(page, field) {
  const errors = [];
  const requests = [];
  const prompts = [];
  let accept = false;
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('dialog', async (dialog) => {
    prompts.push(dialog.message());
    if (accept) await dialog.accept();
    else await dialog.dismiss();
  });
  await page.route('**/*', (route) => { requests.push(route.request().url()); return route.abort(); });
  const paste = (html, plain = '', shift = false) => field.evaluate((element, args) => {
    const clipboardData = new DataTransfer();
    if (args.html) clipboardData.setData('text/html', args.html);
    if (args.plain) clipboardData.setData('text/plain', args.plain);
    if (args.shift) element.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', ctrlKey: true, shiftKey: true, bubbles: true }));
    return !element.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }));
  }, { html, plain, shift });
  const lines = field.locator('[data-paragraph]');
  const select = () => page.keyboard.press('Control+a');
  await select();
  const before = await field.innerHTML();
  assert(await paste(
    '<html><head><style>@import "https://example.invalid/s"; p{display:none}</style></head>' +
    '<body><!--StartFragment--><p>Lis les consignes.</p><h2 style="text-align:center"><b>Exercice 1</b></h2>' +
    '<p dir="rtl" align="right">أحسب <i><u>النتيجة</u></i></p>' +
    '<p class="MsoListParagraph" style="mso-list:l0 level1 lfo1"><!--[if !supportLists]-->' +
    '<span style="mso-list:Ignore">1.<span>&nbsp;&nbsp;</span></span><!--[endif]-->Calcule</p>' +
    '<p style="mso-list:l0 level1 lfo1"><span style="mso-list:Ignore">2.&nbsp;</span>Compare</p>' +
    '<p>3. Numéro saisi<br>à la main</p><p><span style="font-weight:700">Bon courage !</span></p>' +
    '<!--EndFragment--></body></html>'));
  assert.deepEqual(await lines.allTextContents(), [
    'Lis les consignes.', 'Exercice 1', 'أحسب النتيجة', 'Calcule', 'Compare', '3. Numéro saisi\nà la main', 'Bon courage !',
  ]);
  assert.equal(await lines.nth(1).evaluate((el) => el.style.fontSize), '1.35em');
  assert.equal(await lines.nth(2).getAttribute('dir'), 'rtl');
  assert.equal(await lines.nth(2).evaluate((el) => el.style.textAlign), 'right');
  assert.equal(await lines.nth(2).locator('span').last().evaluate((el) => el.style.fontStyle + el.style.textDecoration), 'italicunderline');
  assert.deepEqual(await lines.evaluateAll((els) => els.map((el) => el.dataset.marker || '')), ['', '', '', '1.', '2.', '', '']);
  assert.equal(await lines.last().locator('span').evaluate((el) => el.style.fontWeight), '700');
  await page.keyboard.press('Control+z');
  assert.equal(await field.innerHTML(), before);
  await select();
  await paste('<ol><li>Première</li><li>Deuxième</li></ol><ul><li>Suite</li></ul><ol start="7"><li>Fin</li></ol>');
  assert.deepEqual(await lines.allTextContents(), ['Première', 'Deuxième', 'Suite', '7. Fin']);
  assert.deepEqual(await lines.evaluateAll((els) => els.map((el) => el.dataset.marker || '')), ['1.', '2.', '•', '']);
  await select();
  await paste('<script>window.ran=true</script><p onclick="window.ran=true" style="background-image:url(https://example.invalid/bg)">' +
    '<a href="https://example.invalid/link">Visible</a><span hidden>secret</span><span style="mso-hide:all">secret</span></p>');
  assert.equal(await field.textContent(), 'Visible');
  assert.equal(await field.locator('a, script, [onclick], [style*="url"]').count(), 0);
  assert.deepEqual(prompts, []);
  await select();
  await paste('<p style="mso-list:l0 level1 lfo1"><b>Résous</b></p>', '1.\tRésous');
  assert.equal(await lines.first().getAttribute('data-marker'), '1.');
  assert.equal(await field.textContent(), 'Résous');
  await select();
  await paste('<p>Exercice</p>', 'Consigne\nExercice\nBon courage !');
  assert.deepEqual(prompts.splice(0), ['pasteTextOnly']);
  assert.equal(await field.textContent(), 'Résous');
  await select();
  await paste('<p>Visible</p>');
  await select();
  const table = '<table><tr><td>A</td><td>B</td></tr></table><img src="https://example.invalid/a" onerror="window.ran=true">';
  await paste(table, 'A\tB');
  assert.deepEqual(prompts.splice(0), ['pasteObjects']);
  assert.equal(await field.textContent(), 'Visible');
  assert.equal(await page.evaluate(() => getSelection().toString()), 'Visible');
  accept = true;
  await paste(table, 'A\tB');
  assert.equal(await field.textContent(), 'A\tB');
  await select();
  await paste('<img src="https://example.invalid/image">');
  assert.equal(await field.textContent(), 'A\tB');
  assert.deepEqual(prompts.splice(0), ['pasteObjects', 'pastePicture']);
  await paste('<p>H<sub>2</sub>O</p>', 'H2O');
  assert.deepEqual(prompts.splice(0), ['pasteSimplified']);
  await select();
  await paste('<h1>Formatted</h1>', 'Plain\r\ntext', true);
  assert.deepEqual(await lines.allTextContents(), ['Plain', 'text']);
  assert.equal(await lines.first().evaluate((el) => el.style.fontSize), '');
  await select();
  await paste('', 'Un\r\nDeux');
  assert.deepEqual(await lines.allTextContents(), ['Un', 'Deux']);
  await select();
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: { readText: async () => 'Clipboard' } }));
  await page.getByRole('button', { name: 'Plain' }).click();
  assert.equal(await field.textContent(), 'Clipboard');
  assert(await field.evaluate((el) => el === document.activeElement));
  await page.evaluate(() => { navigator.clipboard.readText = async () => { throw new Error('denied'); }; });
  await page.getByRole('button', { name: 'Plain' }).click();
  assert.deepEqual(prompts.splice(0), ['pasteDenied']);
  assert.equal(await field.textContent(), 'Clipboard');
  await page.evaluate(() => {
    navigator.clipboard.readText = () => new Promise((resolve) => { window.resolveRead = resolve; });
  });
  await select();
  await page.getByRole('button', { name: 'Plain' }).click();
  await page.keyboard.type('New text');
  await page.evaluate(() => window.resolveRead('Late clipboard read'));
  assert.equal(await field.textContent(), 'New text');
  await testWordPaste(field, paste, lines, select);
  assert.equal(await page.evaluate(() => window.ran), undefined);
  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
  assert.deepEqual(prompts, []);
}

/** The clipboard Microsoft Word 16 wrote when the sample exercise was copied
 * up to "Bon courage !", as Chrome handed it to the paste event. */
async function testWordPaste(field, paste, lines, select) {
  const fixture = (name) => readFileSync(fileURLToPath(new URL('../tests/features/Exams/fixtures/' + name, import.meta.url)), 'utf8');
  await select();
  await paste(fixture('word-exercise.html'), fixture('word-exercise.txt'));
  const pasted = await lines.evaluateAll((els) => els.map((el) => ({
    marker: el.dataset.marker || '', dir: el.getAttribute('dir'), align: el.style.textAlign, size: el.style.fontSize,
    spans: [...el.querySelectorAll('span')].map((s) => [s.textContent, s.getAttribute('style') || '']),
  })));
  const plain = (text) => [[text, '']];
  assert.deepEqual(pasted, [
    { marker: '', dir: 'auto', align: '', size: '', spans: plain('Lis les consignes. Écris tes réponses sur ta copie.') },
    // Heading 1, centred.
    { marker: '', dir: 'auto', align: 'center', size: '1.35em', spans: plain('Exercice 1') },
    // Word sizes Arabic separately (15 pt here, in its usual font) and keeps this paragraph left-aligned.
    { marker: '', dir: 'rtl', align: 'left', size: '', spans: [['احسب النتيجة ثم تحقّق من إجابتك.', 'font-size: 15pt;']] },
    { marker: '1.', dir: 'auto', align: '', size: '', spans: [['Calcule ', 'font-weight: 700;'], ['48,37 × 6,45.', 'font-size: 15pt;']] },
    // The space before the underlined words keeps the style of the words before it.
    { marker: '2.', dir: 'auto', align: '', size: '', spans: [
      ['Range ces nombres par ', ''], ['ordre décroissant', 'text-decoration: underline;'], [' : 55,43 – 55,34 – 55,055.', ''],
    ] },
    // Typed by hand, not a Word list: it stays text.
    { marker: '', dir: 'auto', align: '', size: '', spans: plain('3. Explique ta méthode en une phrase.') },
    // Copied in part, Word names its usual font here: it was not chosen.
    { marker: '', dir: 'auto', align: '', size: '', spans: [['Bon courage !', 'font-style: italic;']] },
  ]);
  await field.page().keyboard.press('Control+z');
  assert.equal(await field.textContent(), 'New text');
}
