// bun apps/dashboard/scripts/test-exam-word-files.mjs <source directory> <output directory>
// Private fixtures stay outside git. Use the four Word originals and, optionally,
// a Najm document with one editable rectangle exported as control.docx.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { browser, build, open, paperOf, server, styles } from './exam-builder-page.mjs';

const [source, output] = process.argv.slice(2);
const init = () => {
  if (window === window.top) return;
  window.print = () => {
    window.top.printed = '<!doctype html>' + document.documentElement.outerHTML;
    window.dispatchEvent(new Event('afterprint'));
  };
};

async function check(app, id, original = false) {
  const language = id === 'ar' ? 'ar' : 'fr';
  const name = id + (original ? '-original' : '');
  const school = server({ papers: { blank: paperOf({}, 20, language) } });
  const it = await open(app, school, 'document&id=blank&lang=' + language, { ready: '.ne-sheet .ne-extension', init });
  const { page, t, dialog } = it;
  try {
    await page.getByRole('button', { name: t.ribbon.file, exact: true }).click();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('menuitem', { name: t.word.menu, exact: true }).click()]);
    await chooser.setFiles(join(source, id + '.docx'));
    if (id !== 'control') {
      const radio = dialog.locator('input[value=wordHeader]');
      await radio.waitFor();
      await dialog.locator('.ne-page').first().waitFor();
      if (original) await radio.check();
      assert.equal(await dialog.locator('.ne-page .paper-head').count(), original ? 0 : 1);
      await dialog.getByRole('button', { name: new RegExp('^(' + t.word.submit + '|' + t.word.submitSimplified + ')') }).click();
    }
    await it.saved(() => school.papers.blank.freeBlocks.length);
    const saved = school.papers.blank;
    assert.equal(saved.header.showLetterhead !== false, !original);
    if (original) {
      assert.equal(saved.freeBlocks[0].kind, 'table');
      assert.ok(saved.freeBlocks[0].pictures?.length, 'the logo must survive');
      await page.keyboard.press('Control+z');
      await it.saved(() => !school.papers.blank.freeBlocks.length && school.papers.blank.header.showLetterhead !== false);
      await page.keyboard.press('Control+y');
      await it.saved(() => school.papers.blank.header.showLetterhead === false);
    }
    await page.reload();
    await page.locator('.ne-sheet .ne-extension').first().waitFor({ state: 'attached' });
    assert.equal(await page.locator('.ne-sheet .paper-head').count(), original ? 0 : 1);
    await page.locator('.ne-strip').getByRole('button', { name: t.preview.print, exact: true }).click();
    await page.getByRole('menuitem', { name: t.menu.print, exact: true }).click();
    await page.waitForFunction(() => window.printed);
    const print = await it.context.newPage();
    await print.route('**/*', (route) => route.request().url() === 'http://paper.test/app.css'
      ? route.fulfill({ contentType: 'text/css', body: app.css }) : route.abort());
    await print.setContent(await page.evaluate(() => window.printed));
    await print.emulateMedia({ media: 'print' });
    await print.evaluate(() => document.fonts.ready);
    const sheets = print.locator('.ne-page');
    const texts = await sheets.allInnerTexts();
    const pdf = await print.pdf({ path: join(output, name + '-school.pdf'), preferCSSPageSize: true, printBackground: true });
    // Counted on paper: a page a little too tall is still one page on the screen, and two sheets once printed.
    assert.equal(pdf.toString('latin1').match(/\/Type \/Page\b/gu)?.length, texts.length, name + ' prints on more sheets than it has pages');
    assert.equal(await print.locator('.paper-head').count(), original ? 0 : 1);
    assert.equal(await print.locator('.ne-missing').count(), 0);
    assert.ok(!texts.join('').includes(t.word.gap.shapes));
    // CE2 is written in 16 pt with the line spacing of its file: two pages as in Word, under the school's header too.
    if (!original) assert.equal(texts.length, { ar: 1, control: 1, ce2: 2 }[id] ?? 2);
    if (id === 'ce2') {
      // Its exercise 6 is whole on the second, as in Word: its title and its two instructions with what is drawn for it.
      assert.doesNotMatch(texts[0], /Je trace|La droite/u);
      assert.match(texts[1], /^\s*6\)\s*Je trace[^]*\(d1\)[^]*\(d2\)[^]*\(d\)/u);
      // The drawn line and the closing picture: together as in Word, no page after them.
      assert.equal(texts.length, 2);
      assert.equal(await sheets.nth(1).locator('.ne-frame img').count(), 2);
      // « Bonne chance » is where Word keeps it: at the foot of the last page, at the right, in its black frame.
      const closing = saved.freeBlocks.at(-1);
      assert.deepEqual([closing.kind, closing.align, closing.foot, closing.border], ['image', 'right', true, { width: 3, color: '000000', shadow: true }]);
      const under = await sheets.nth(1).evaluate((sheet) => {
        const picture = [...sheet.querySelectorAll('.ne-frame')].at(-1).getBoundingClientRect();
        const box = sheet.getBoundingClientRect();
        return (box.bottom - parseFloat(getComputedStyle(sheet).paddingBottom) - picture.bottom) * 25.4 / 96;
      });
      assert.ok(under >= 0 && under < 5, 'The closing picture ends ' + under + ' mm over the foot of its page');
      await sheets.nth(1).screenshot({ path: join(output, name + '-page2.png') });
    }
    if (id === '6eme' || id === 'cm2') {
      assert.match(texts[1], /النسب/u);
      assert.match(texts[1], /تمرين/u);
      assert.doesNotMatch(texts[0], /النسب/u);
    }
    if (id === 'ar') {
      assert.match(texts.join(''), /صحيح/u);
      assert.match(texts.join(''), /خطأ/u);
    }
    if (id === 'ce2' || id === 'control') {
      const image = saved.freeBlocks.find((block) => block.kind === 'image');
      assert.ok(Buffer.from(image.src.split(',')[1], 'base64').includes('njSD'));
      await page.locator('.ne-sheet .ne-frame img').first().click();
      const grip = id === 'ce2' ? 'end' : 'turn';
      await page.locator('.ne-shape-box [data-grip=' + grip + ']').waitFor();
    }
    console.log(name, texts.length, 'pages checked');
  } finally {
    await it.close();
  }
}

try {
  assert.ok(source && output, 'Expected a source folder and an output folder');
  mkdirSync(output, { recursive: true });
  const css = await styles() + '\n' + readFileSync(new URL(import.meta.resolve('najm-editor/styles.css')), 'utf8');
  const app = { css, source: await build('production') };
  for (const id of ['ce2', '6eme', 'cm2', 'ar', 'control']) {
    if (id === 'control' && !existsSync(join(source, 'control.docx'))) continue;
    await check(app, id);
  }
  for (const id of ['ce2', 'ar']) await check(app, id, true);
} finally {
  await browser.close();
}
