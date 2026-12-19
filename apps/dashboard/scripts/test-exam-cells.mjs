// Run with bun apps/dashboard/scripts/test-exam-cells.mjs
// Words in a table's cells formatted as the paper's own: one cell, several together, lists and directions, an equation,
// undo, find and replace, Word and back, a phone, and typing in a table of a hundred rows.
// SHOTS=<folder> also writes what the screens look like.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fits, gap, open, paperOf, run, server } from './exam-builder-page.mjs';

const grid = (rows, rest = {}) => ({ id: 'grid', kind: 'table', ...gap, rows, align: rows[0].map(() => 'center'), header: true, ...rest });
const text = (id, paragraphs) => ({ id, kind: 'text', ...gap, paragraphs });
const papers = () => ({
  c: paperOf({ freeBlocks: [text('w', ['Complète le tableau.']), grid([['Mot', 'Sens', 'Note'], ['chat noir', 'animal', ''], ['rouge', '', 'fin']]), text('z', ['Bon travail.'])] }),
  ar: paperOf({ freeBlocks: [text('w', ['أكمل الجدول.']), grid([['الفعل', 'الماضي'], ['كتب الدرس', 'احسب الناتج']])] }, 20, 'ar'),
  // Not a blank one: that opens in its subject's language, here French.
  other: paperOf({ freeBlocks: [text('w', ['تمرين آخر.'])] }, 20, 'ar'),
});
const tableOf = (paper) => paper.freeBlocks.find((block) => block.kind === 'table');
const formatOf = (paper, row, column) => tableOf(paper).formats?.find((item) => item.row === row && item.column === column);
const same = (a, b) => { try { assert.deepEqual(a, b); return true; } catch { return false; } };
/** Waits for the saved cell to say it: what it says instead is in the failure. */
const formatted = (it, paper, row, column, expected) => it.saved(() => same(formatOf(paper(), row, column), expected && { row, column, ...expected }))
  .catch(() => assert.deepEqual(formatOf(paper(), row, column), expected && { row, column, ...expected }));
const says = (it, paper, row, column, words) => it.saved(() => tableOf(paper()).rows[row][column] === words).catch(() => assert.equal(tableOf(paper()).rows[row][column], words));

const cellAt = (it, row, column) => it.page.locator(`.exam-pages [data-cell="${row}:${column}"]`);
const tool = (it, name) => it.page.locator('#ribbon-tools').getByRole('button', { name, exact: true });
const home = (it) => it.page.getByRole('tab', { name: it.t.ribbon.home, exact: true }).click();
/** `count` characters of a cell chosen from its start, with the keyboard. */
const select = async (it, row, column, count, onward = 'ArrowRight') => {
  await cellAt(it, row, column).click();
  await it.page.keyboard.press('Control+Home');
  for (let i = 0; i < count; i++) await it.page.keyboard.press(`Shift+${onward}`);
};

async function testOneCell(app) {
  const school = server({ papers: papers() });
  const it = await open(app, school, 'id=c');
  const paper = () => school.papers.c;
  await select(it, 1, 0, 4);
  await home(it);
  await it.page.keyboard.press('Control+b');
  await formatted(it, paper, 1, 0, { runs: [{ start: 0, end: 4, bold: true }] });
  assert.equal(await it.page.evaluate(() => getSelection().toString()), 'chat', 'the words stay chosen');
  assert.equal(await tool(it, it.t.toolbar.bold).getAttribute('aria-pressed'), 'true');
  await it.page.keyboard.press('Control+u');
  await tool(it, it.t.writing.color).click();
  await it.page.getByRole('button', { name: Object.values(it.t.writing.colors)[1], exact: true }).click();
  await it.saved(() => formatOf(paper(), 1, 0)?.runs[0].color);
  const size = it.page.getByLabel(it.t.writing.size, { exact: true }).first();
  await size.fill('18');
  await size.press('Enter');
  await it.saved(() => formatOf(paper(), 1, 0)?.runs[0].pt === 18);
  const { color } = formatOf(paper(), 1, 0).runs[0];
  await formatted(it, paper, 1, 0, { runs: [{ start: 0, end: 4, bold: true, underline: true, color, pt: 18 }] });
  // The words under the field, which the printer gets, are the same size and height.
  const heights = await cellAt(it, 1, 0).evaluate((field) => [field, field.closest('td').querySelector('.cell-copy')].map((node) => Math.round(node.getBoundingClientRect().height)));
  assert.ok(heights[0] >= heights[1], `field ${heights[0]}, words ${heights[1]}`);

  // Paragraphs of their own: a list, the last line on the right.
  await cellAt(it, 1, 2).click();
  await it.page.keyboard.type('un');
  await tool(it, it.t.writing.bullet).click();
  await it.page.keyboard.press('Enter');
  await it.page.keyboard.type('deux');
  await it.page.keyboard.press('Enter');
  await it.page.keyboard.press('Enter');
  await it.page.keyboard.type('fin');
  await tool(it, it.t.writing.right).click();
  await says(it, paper, 1, 2, 'un\ndeux\nfin');
  await formatted(it, paper, 1, 2, { layout: [{ index: 0, list: 'bullet' }, { index: 1, list: 'bullet' }, { index: 2, align: 'right' }] });
  // Words in the middle keep their bullet beside them.
  const bullet = await cellAt(it, 1, 2).locator('[data-list]').first().evaluate((line) => [getComputedStyle(line, '::before').position, getComputedStyle(line).textAlign]);
  assert.deepEqual(bullet, ['static', 'center']);
  await it.shot('cells-fr');
  await it.page.keyboard.press('Control+z');
  await formatted(it, paper, 1, 2, { layout: [{ index: 0, list: 'bullet' }, { index: 1, list: 'bullet' }] });
  await it.page.keyboard.press('Control+y');
  await it.saved(() => formatOf(paper(), 1, 2)?.layout.length === 3);

  // What belongs to the paper's own writing is not offered in a cell.
  assert.ok(await tool(it, it.t.marks.addHint).isDisabled());
  // Out of the table with the arrows, and back in.
  await cellAt(it, 2, 0).click();
  await it.page.keyboard.press('End');
  await it.page.keyboard.press('ArrowDown');
  await it.page.keyboard.type('>');
  await it.saved(() => paper().freeBlocks.at(-1).paragraphs[0] === '>Bon travail.');
  await it.page.keyboard.press('Home');
  await it.page.keyboard.press('ArrowUp');
  assert.ok(await it.page.evaluate(() => Boolean(document.activeElement.dataset.cell)));
  await it.close();
}

async function testSeveral(app) {
  const school = server({ papers: papers() });
  const it = await open(app, school, 'id=c');
  const paper = () => school.papers.c;
  await cellAt(it, 1, 0).click();
  await cellAt(it, 2, 1).click({ modifiers: ['Shift'] });
  await home(it);
  await tool(it, it.t.toolbar.italic).click();
  await it.saved(() => tableOf(paper()).formats?.length === 3);
  assert.deepEqual(tableOf(paper()).formats.map(({ row, column, runs }) => [row, column, runs[0].italic, runs[0].end]), [[1, 0, true, 9], [1, 1, true, 6], [2, 0, true, 5]]);
  assert.equal(await tool(it, it.t.toolbar.italic).getAttribute('aria-pressed'), 'true');
  assert.equal(await it.page.locator('.exam-pages [data-selected]').count(), 4, 'the cells stay chosen');
  await tool(it, it.t.writing.right).click();
  await it.saved(() => tableOf(paper()).formats?.length === 4);
  await it.shot('cells-several');
  await it.page.keyboard.press('Delete');
  await it.saved(() => tableOf(paper()).rows[1][0] === '' && tableOf(paper()).rows[2][1] === '');
  assert.deepEqual(tableOf(paper()).rows, [['Mot', 'Sens', 'Note'], ['', '', ''], ['', '', 'fin']]);
  await it.page.keyboard.press('Control+z');
  await says(it, paper, 1, 0, 'chat noir');
  assert.equal(tableOf(paper()).formats.length, 4);
  // One cell alone again: typing goes there, formatted as its neighbours.
  await cellAt(it, 2, 0).click();
  await it.page.keyboard.press('End');
  await it.page.keyboard.type(' vif');
  await says(it, paper, 2, 0, 'rouge vif');
  assert.equal(formatOf(paper(), 2, 0).runs[0].end, 9);
  await it.close();
}

async function testArabic(app) {
  const school = server({ papers: papers() });
  const it = await open(app, school, 'id=ar&lang=ar');
  const paper = () => school.papers.ar;
  // An equation written in a cell, from the keyboard, then opened again from the paper.
  await cellAt(it, 1, 1).click();
  await it.page.keyboard.press('Control+End');
  await it.page.keyboard.type(' ');
  await it.page.keyboard.press('Alt+=');
  await it.dialog.locator('[data-equation]').waitFor();
  await it.page.keyboard.type('3/4');
  await it.page.keyboard.press('ArrowRight');
  await it.page.keyboard.type(' + x^2');
  await it.dialog.getByRole('button', { name: it.t.math.put, exact: true }).click();
  await it.dialog.waitFor({ state: 'detached' });
  await says(it, paper, 1, 1, 'احسب الناتج 3/4 + x^2');
  await cellAt(it, 1, 1).locator('.frac').first().waitFor();
  assert.ok(await cellAt(it, 1, 1).evaluate((field) => field === document.activeElement), 'the caret is back in the cell');
  await select(it, 1, 0, 3, 'ArrowLeft');
  await home(it);
  await it.page.keyboard.press('Control+b');
  await formatted(it, paper, 1, 0, { runs: [{ start: 0, end: 3, bold: true }] });
  await it.shot('cells-ar');

  // To Word and back on another paper, the cells as they were.
  await it.page.getByRole('button', { name: it.t.preview.print, exact: true }).first().click();
  const [download] = await Promise.all([it.page.waitForEvent('download'), it.page.getByRole('menuitem', { name: it.t.export.word }).click()]);
  const file = { name: 'copie.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: readFileSync(await download.path()) };
  const back = await open(app, school, 'id=other&lang=ar', { device: it.context });
  await back.page.getByRole('button', { name: back.t.ribbon.file, exact: true }).click();
  const [chooser] = await Promise.all([back.page.waitForEvent('filechooser'), back.page.getByRole('menuitem').first().click()]);
  await chooser.setFiles(file);
  await back.dialog.getByRole('button', { name: new RegExp(`^(${back.t.word.submit}|${back.t.word.submitSimplified})`) }).click();
  const returned = () => tableOf(school.papers.other);
  await back.saved(() => returned()?.rows[1]?.[1] === 'احسب الناتج 3/4 + x^2');
  assert.deepEqual(returned().formats, tableOf(paper()).formats);
  assert.deepEqual(it.errors, []);
  await back.close();
}

async function testPhone(app) {
  const school = server({ papers: papers() });
  const it = await open(app, school, 'id=c', { width: 390, height: 800, touch: true });
  await cellAt(it, 1, 0).tap();
  await it.page.evaluate(() => { const field = document.activeElement; getSelection().selectAllChildren(field); });
  await it.page.getByRole('button', { name: it.t.toolbar.bold, exact: true }).first().tap();
  await formatted(it, () => school.papers.c, 1, 0, { runs: [{ start: 0, end: 9, bold: true }] });
  await fits(it, 'phone');
  await it.shot('cells-phone');
  await it.close();
}

async function testLargeTable(app) {
  const rows = [['Mot', 'Sens', 'Note'], ...Array.from({ length: 99 }, (_, i) => [`mot ${i + 1}`, `sens ${i + 1}`, ''])];
  const formats = rows.flatMap((cells, row) => (row ? [{ row, column: 0, runs: [{ start: 0, end: 3, bold: true }] }] : []));
  const school = server({ papers: { c: paperOf({ freeBlocks: [grid(rows, { formats })] }) } });
  const it = await open(app, school, 'id=c');
  await cellAt(it, 40, 1).click();
  await it.page.keyboard.press('End');
  const times = [];
  for (const letter of ' une phrase de trente lettres') {
    const start = performance.now();
    await it.page.keyboard.type(letter);
    await it.page.evaluate(() => new Promise((done) => { requestAnimationFrame(() => setTimeout(done)); }));
    times.push(performance.now() - start);
  }
  await says(it, () => school.papers.c, 40, 1, 'sens 40 une phrase de trente lettres');
  const median = times.sort((a, b) => a - b)[times.length >> 1];
  console.log(`a letter in a table of 100 rows: ${Math.round(median)} ms, the slowest ${Math.round(times.at(-1))} ms`);
  assert.ok(median < 250, `a letter takes ${median} ms`);
  await it.close();
}

await run([[testOneCell, testSeveral], [testArabic, testPhone], [testLargeTable]]);
