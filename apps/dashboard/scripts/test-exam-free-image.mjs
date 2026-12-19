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
  assert.deepEqual(await page.evaluate(() => window.refused.splice(0)), []);

  await page.waitForSelector('main[data-status=saved]');

  // Copied in Word: the HTML names a file the page may not open, the picture itself is in the RTF copied with it.
  const pasteWord = (body, rtf, text = '', shift = false) => page.locator('.exam-pages [data-writing]').first().evaluate(async (node, { body, rtf, text, shift }) => {
    const hex = async (w, h) => [...new Uint8Array(await (await window.drawn(w, h)).arrayBuffer())].map((byte) => byte.toString(16).padStart(2, '0')).join('').replace(/(.{128})/g, '$1\r\n');
    for (const [, w, h] of rtf.matchAll(/<(\d+)x(\d+)>/g)) rtf = rtf.replace('<' + w + 'x' + h + '>', await hex(Number(w), Number(h)));
    const data = new DataTransfer();
    data.setData('text/html', '<html><body>' + body + '</body></html>');
    data.setData('text/rtf', '{\\rtf1 ' + rtf + '}');
    data.setData('text/plain', text);
    node.focus();
    if (shift) node.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', ctrlKey: true, shiftKey: true, bubbles: true }));
    node.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, { body, rtf, text, shift });
  const inline = (id, kind, size, goal = '\\picwgoal3000\\pichgoal1500') => '{\\*\\shppict{\\pict{\\*\\picprop\\shplid' + id + '{\\sp{\\sn shapeType}{\\sv 75}}}\\picscalex100\\picscaley100\\piccropr0\\piccropt0\\piccropb0'
    + goal + '\\' + kind + '\\bliptag-12{\\*\\blipuid 00ff00ff}' + size + '}}{\\nonshppict{\\pict' + goal + '\\wmetafile8 0100}}';
  const file = (name, extra = '') => '<img width=200 height=100 src="file:///C:/Users/t/AppData/Local/Temp/' + name + '" v:shapes="_x0000_' + extra + '">';
  const blocks = () => page.evaluate(() => (window.latest().freeBlocks ?? []).map((block) => block.kind === 'text' ? block.paragraphs.join('|')
    : block.kind === 'image' ? [block.kind, Math.round(block.ratio * 100) / 100, block.align, block.wrap ? 'beside' : '', block.crop ? Object.values(block.crop).join(' ') : ''].join(':') : block.kind + ':' + block.rows.map((row) => row.join('/')).join('|') + (block.pictures ?? []).map((item) => `+${item.row},${item.column}${item.below ? ' below' : ''}`).join('')));
  const fresh = async () => { await page.evaluate(() => window.empty()); await page.waitForFunction(() => !window.latest().freeBlocks?.length); await input.waitFor(); };
  dialogs.length = 0;
  accept = true;

  // With its paragraph alone, no picture file on the clipboard: it is inserted, at the size and shape Word gives it.
  await fresh();
  await pasteWord('<p class=MsoNormal>' + file('clip_image001.png', 'i1030') + '<o:p></o:p></p>', inline(1030, 'pngblip', '<200x100>'), '\r\n');
  await pictures.first().waitFor();
  assert.deepEqual(await blocks(), ['image:2:left::']);
  assert.equal(await page.evaluate(() => window.latest().freeBlocks[0].width), 28);

  // Among words, in Word's own order on each side, matched by number: each where it stood, one change to undo.
  await fresh();
  await pasteWord('<p>Observe :</p><p align=center style="text-align:center">' + file('a.png', 'i1031') + '</p><p>puis ' + file('b.gif', 'i1032') + ' compare.</p>',
    inline(1032, 'jpegblip', '<100x100>', '\\picwgoal1500\\pichgoal1500') + inline(1031, 'pngblip', '<200x100>', '\\picwgoal3000\\pichgoal1500\\piccropl300'), 'Observe :\r\n\r\npuis  compare.');
  await pictures.nth(1).waitFor();
  assert.deepEqual(await blocks(), ['Observe :', 'image:2:center::10 0 0 0', 'puis', 'image:2:left::', 'compare.']);
  await press('Control+z');
  await page.waitForFunction(() => !window.latest().freeBlocks?.length);

  // Word's other way of writing one (no <img>), floating, its words beside it; a drawing it only describes is told.
  const vector = '<v:shapetype id="_x0000_t75"><v:stroke/></v:shapetype><v:shape id="Image_x0020_1" o:spid="_x0000_s1040" style="position:absolute;margin-left:300pt;width:150pt;height:75pt">'
    + '<v:imagedata src="file:///C:/c.png"/><w:wrap type="square"/></v:shape>';
  const floating = '{\\shp{\\*\\shpinst\\shpleft0\\shplid1040{\\sp{\\sn shapeType}{\\sv 75}}{\\sp{\\sn pib}{\\sv {\\pict\\picwgoal3000\\pichgoal1500\\pngblip\\bliptag5 <200x100>}}}}{\\shprslt{\\pict\\wmetafile8 0100}}}';
  await fresh();
  await pasteWord('<p>' + vector + 'Autour de la plante.</p>', floating, 'Autour de la plante.');
  await pictures.first().waitFor();
  assert.deepEqual(await blocks(), ['image:2:right:beside:', 'Autour de la plante.']);
  assert.deepEqual(dialogs, []);
  await fresh();
  await pasteWord('<p>Un ' + file('a.png', 'i1030') + '</p><p>Deux ' + file('arrow.gif', 's1050') + '</p>', inline(1030, 'pngblip', '<200x100>'), 'Un \r\nDeux ');
  await pictures.first().waitFor();
  assert.deepEqual(dialogs.splice(0), ['pastePartial']);
  assert.deepEqual(await blocks(), ['Un', 'image:2:left::', 'Deux']);

  // In a table's cell: it stays there, under the words it came after. Lists go on counting. Without formatting: the words alone.
  await fresh();
  await pasteWord('<p>Avant</p><table><tr><td><p>A' + file('a.png', 'i1030') + '</p></td><td><p>B</p></td></tr></table><p>Fin</p>', inline(1030, 'pngblip', '<200x100>'), 'Avant\r\nA\tB\r\nFin');
  await page.locator('.exam-pages .cell-pics img').first().waitFor();
  assert.deepEqual(await blocks(), ['Avant', 'table:A/B+0,0 below', 'Fin']);
  await fresh();
  await pasteWord('<p>Seul ' + file('a.png', 'i1030') + '</p>', inline(1030, 'pngblip', '<200x100>'), 'Seul ', true);
  await page.waitForFunction(() => window.latest().freeBlocks?.length);
  assert.deepEqual(await blocks(), ['Seul ']);
  assert.deepEqual(dialogs, []);

  // A picture no browser draws, alone: told, nothing changed.
  await fresh();
  await pasteWord('<p>' + file('old.wmz', 'i1030') + '</p>', '{\\pict\\wmetafile8 0100}');
  await page.waitForFunction(() => window.refused.length);
  assert.deepEqual(await page.evaluate(() => window.refused.splice(0)), ['pastePicture']);
  assert.deepEqual(await blocks(), []);
  await page.evaluate(() => window.restore());
  await pictures.nth(2).waitFor();

  // Printed: the pictures, never the outline's corner or an editable field; one PDF page per sheet.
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
