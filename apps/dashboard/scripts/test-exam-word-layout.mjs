// Run with bun apps/dashboard/scripts/test-exam-word-layout.mjs
// Word's layouts on the whole builder (Step 17): a file as the school's are, with an exercise in a box holding a table of
// pictures, text boxes side by side, a framed reading text, pictures floating by their names and columns, imported on a
// computer and a phone, in French and Arabic; and pictures put in a table's cells, changed, undone, printed and exported.
// SHOTS=<folder> also writes what the screens look like.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { fits, gap, open, paperOf, PIXEL, run, server } from './exam-builder-page.mjs';

const TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const PNG = Buffer.from(PIXEL.split(',')[1], 'base64');
const MM = 36000;

/** The same exam in both languages, its words of no one's. */
const SAY = {
  fr: {
    title: 'Exercice 1 : Je coche ce qui vole', story: ['Le vent se lève sur la plaine.', 'Les oiseaux rentrent au nid.'], read: 'Lis le texte :', order: 'Range dans l’ordre :',
    steps: ['semer', 'arroser', 'récolter'], pair: 'Relie chaque image au bon mot :', names: ['chat', 'lapin', 'souris'], columns: [['chaud', 'grand'], ['froid', 'petit']], end: 'Relis tes réponses avant de rendre ta copie.',
  },
  ar: {
    title: 'التمرين الأول : أضع علامة', story: ['هبت الريح على السهل.', 'عادت الطيور إلى أعشاشها.'], read: 'أقرأ النص :', order: 'أرتب المراحل :',
    steps: ['نزرع', 'نسقي', 'نحصد'], pair: 'أصل كل صورة باسمها :', names: ['قط', 'أرنب', 'فأر'], columns: [['حار', 'كبير'], ['بارد', 'صغير']], end: 'أراجع أجوبتي قبل تسليم ورقتي.',
  },
};

function wordFile(language) {
  const say = SAY[language];
  const bidi = language === 'ar' ? '<w:bidi/>' : '';
  const run = (text) => `<w:r>${language === 'ar' ? '<w:rPr><w:rtl/></w:rPr>' : ''}<w:t xml:space="preserve">${text}</w:t></w:r>`;
  const p = (runs, pPr = '') => `<w:p><w:pPr>${pPr}${bidi}</w:pPr>${runs}</w:p>`;
  const graphic = '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData><pic:pic xmlns:pic="p"><pic:blipFill><a:blip r:embed="rId1"/></pic:blipFill></pic:pic></a:graphicData></a:graphic>';
  const picture = (width) => `<w:r><w:drawing><wp:inline><wp:extent cx="${width * MM}" cy="${width * MM}"/>${graphic}</wp:inline></w:drawing></w:r>`;
  const place = (x, y, width, height) => `<wp:positionH relativeFrom="column"><wp:posOffset>${x * MM}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>${y * MM}</wp:posOffset></wp:positionV><wp:extent cx="${width * MM}" cy="${height * MM}"/>`;
  const floating = () => `<w:r><w:drawing><wp:anchor>${place(80, 2, 22, 22)}<wp:wrapNone/>${graphic}</wp:anchor></w:drawing></w:r>`;
  const box = (x, words) => `<w:r><w:drawing><wp:anchor>${place(x, 5, 40, 10)}<a:graphic xmlns:a="a"><a:graphicData><wps:wsp xmlns:wps="w"><wps:spPr><a:ln><a:solidFill/></a:ln></wps:spPr><wps:txbx><w:txbxContent>${p(run(words), '<w:jc w:val="center"/>')}</w:txbxContent></wps:txbx></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`;
  const lines = (value) => ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((side) => `<w:${side} w:val="${value}"/>`).join('');
  const table = (rows, value, grid) => `<w:tbl><w:tblPr>${bidi && '<w:bidiVisual/>'}<w:tblBorders>${lines(value)}</w:tblBorders></w:tblPr><w:tblGrid>${grid.map((width) => `<w:gridCol w:w="${width}"/>`).join('')}</w:tblGrid>${rows.map((cells) => `<w:tr>${cells.map((cell) => `<w:tc>${cell}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;
  const tick = p(run('☐'), '<w:jc w:val="center"/>');
  const exercise = table([
    ['<w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="DCE6F2"/></w:tcPr>' + p(run(say.title))],
    [table([[22, 28, 22].map((width) => p(picture(width), '<w:jc w:val="center"/>')), [tick, tick, tick]], 'none', [3000, 3000, 3000]) + p('')],
  ], 'single', [9000]);
  const frame = `<w:pBdr>${['top', 'left', 'bottom', 'right'].map((side) => `<w:${side} w:val="single" w:sz="12" w:color="auto"/>`).join('')}</w:pBdr>`;
  // The boxes as the page shows them: the first step at the side the reading begins.
  const steps = (language === 'ar' ? [120, 60, 5] : [5, 60, 120]).map((x, index) => box(x, say.steps[index]));
  const column = '<w:r><w:br w:type="column"/></w:r>';
  const section = (inside) => `<w:sectPr><w:type w:val="continuous"/>${inside}</w:sectPr>`;
  const body = [
    exercise, p(run(say.read)), ...say.story.map((line) => p(run(line), frame)), p(run(say.order) + steps[1] + steps[0] + steps[2]), p(''),
    p(run(say.pair)), ...say.names.flatMap((name) => [p(floating()), p(run(name))]), p(run(say.end), section('')),
    p(run(say.columns[0][0])), p(run(say.columns[0][1])), p(column + run(say.columns[1][0])),
    p(run(say.columns[1][1]), section(`<w:cols w:num="2"/>${bidi}`)), p(run(say.end)), section(''),
  ].join('');
  return Buffer.from(zipSync({
    '[Content_Types].xml': strToU8('<Types/>'),
    'word/_rels/document.xml.rels': strToU8('<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/></Relationships>'),
    'word/media/image1.png': new Uint8Array(PNG),
    'word/document.xml': strToU8(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`),
  }));
}

const submit = (it) => it.dialog.getByRole('button', { name: new RegExp(`^(${it.t.word.submit}|${it.t.word.submitSimplified})`) }).click();
/** `direct`: a whole file on a blank paper, which goes in without a preview. */
const choose = async (it, name, buffer, { direct = false } = {}) => {
  await it.page.getByRole('button', { name: it.t.ribbon.file, exact: true }).click();
  const [chooser] = await Promise.all([it.page.waitForEvent('filechooser'), it.page.getByRole('menuitem').first().click()]);
  await chooser.setFiles({ name, mimeType: TYPE, buffer });
  if (!direct) await it.dialog.locator('.exam-paper').first().waitFor();
};

async function testImport(app) {
  for (const [language, width, height, touch] of [['fr', 1366, 820, false], ['ar', 1366, 820, false], ['ar', 360, 640, true]]) {
    const say = SAY[language];
    // Not a blank one: that opens in its subject's language, here French.
    const school = server({ papers: { c: paperOf({ freeBlocks: [{ id: 'own', kind: 'text', ...gap, paragraphs: ['—'] }] }, 20, language) } });
    const it = await open(app, school, `id=c&lang=${language}`, { width, height, touch });
    await choose(it, `${language}.docx`, wordFile(language));
    const told = await it.dialog.locator('section[aria-live]').innerText();
    for (const kind of ['nestedTable', 'boxTable', 'floatingBeside', 'columnsTable']) assert.ok(told.includes(it.t.word.note[kind]), `${language}: ${kind} is not told: ${told}`);
    assert.ok(!told.includes(it.t.word.note.floatingPicture), told);
    await fits(it, `import ${language} ${width}`);
    await it.shot(`layout-import-${language}-${width}`);
    await submit(it);
    await it.dialog.waitFor({ state: 'detached' });
    await it.saved(() => school.papers.c.freeBlocks.length >= 8);
    const blocks = school.papers.c.freeBlocks;
    const [exercise, story, steps, pairs, columns] = blocks.filter((block) => block.kind === 'table');
    // An Arabic paper lays its columns from the right, as Word showed them.
    assert.deepEqual(exercise.rows, [[say.title, '', ''], ['', '', ''], ['☐', '☐', '☐']]);
    assert.deepEqual([exercise.borders, exercise.pictures.map(({ row, column, width: wide }) => [row, column, wide])], ['outside', [[1, 0, 22], [1, 1, 28], [1, 2, 22]]]);
    assert.deepEqual(story.rows, [[say.story.join('\n')]]);
    assert.deepEqual(steps.rows, [say.steps]);
    assert.deepEqual(pairs.rows, say.names.map((name) => [name, '']));
    assert.deepEqual(pairs.pictures.map(({ row, column }) => [row, column]), [[0, 1], [1, 1], [2, 1]]);
    assert.deepEqual(columns.rows, [[say.columns[0][0], say.columns[1][0]], [say.columns[0][1], say.columns[1][1]]]);
    assert.ok(!JSON.stringify(blocks).includes('"layout":true'), 'what only the import needs is not kept');
    // Seen at their size, inside their cells, on the paper.
    const seen = await it.page.locator('.exam-pages .free-table .cell-pics img').evaluateAll((all) => all.map((img) => {
      const [own, cell] = [img.getBoundingClientRect(), img.closest('td, th').getBoundingClientRect()];
      return own.width > 10 && own.left >= cell.left - 1 && own.right <= cell.right + 1 && own.top >= cell.top - 1 && own.bottom <= cell.bottom + 1;
    }));
    assert.deepEqual(seen, Array(6).fill(true));
    await it.page.locator('.exam-pages .free-table').first().scrollIntoViewIfNeeded();
    await it.shot(`layout-imported-${language}-${width}`);
    if (!touch) {
      await it.page.locator('.exam-pages [data-writing]').first().click();
      await it.page.keyboard.press('Control+z');
      await it.saved(() => school.papers.c.freeBlocks.length === 1);
    }
    await it.close();
  }
}

const grid = { id: 'grid', kind: 'table', ...gap, rows: [['Image', 'Mot'], ['', 'chat'], ['', 'chien']], align: ['center', 'left'], header: true };
const tableOf = (school) => school.papers.c.freeBlocks.find((block) => block.kind === 'table');

/** A picture put in a cell with the table's tools, made larger, put under the words, let go by typing, taken away with Delete. */
async function testCellPicture(app) {
  const school = server({ papers: { c: paperOf({ freeBlocks: [grid] }) } });
  const it = await open(app, school, 'id=c');
  const { page, t } = it;
  const cell = (row, column) => page.locator(`.exam-pages [data-cell="${row}:${column}"]`);
  const tool = (name) => page.locator('#ribbon-tools').getByRole('button', { name, exact: true });
  const shown = () => page.locator('.exam-pages .cell-pics img');
  const add = async () => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), tool(t.grid.picture).click()]);
    await chooser.setFiles({ name: 'chat.png', mimeType: 'image/png', buffer: PNG });
  };
  await cell(1, 1).click();
  await add();
  await it.saved(() => tableOf(school).pictures?.length === 1);
  assert.deepEqual({ ...tableOf(school).pictures[0], src: '' }, { row: 1, column: 1, src: '', width: 30, ratio: 1 });
  await page.locator('.exam-pages .cell-pics img[data-chosen]').waitFor();
  await tool(t.picture.larger).click();
  await it.saved(() => tableOf(school).pictures[0].width === 35);
  await tool(t.grid.pictureBelow).click();
  await it.saved(() => tableOf(school).pictures[0].below);
  // Under the words: they come first.
  const order = await page.locator('.exam-pages .free-table td').filter({ has: page.locator('img') }).evaluate((td) => td.querySelector('img').getBoundingClientRect().top >= td.querySelector('[data-writing]').getBoundingClientRect().bottom - 2);
  assert.ok(order, 'the picture is under the words');
  await it.shot('cell-picture');
  // Its cell's words are still written beside it.
  await cell(1, 1).click({ position: { x: 5, y: 6 } });
  await page.keyboard.press('End');
  await page.keyboard.type(' noir');
  await it.saved(() => tableOf(school).rows[1][1] === 'chat noir');
  assert.equal(tableOf(school).pictures.length, 1);
  // In a cell without words: they can be written there all the same.
  await cell(2, 0).click();
  await add();
  await it.saved(() => tableOf(school).pictures.length === 2);
  await page.keyboard.type('ami');
  await it.saved(() => tableOf(school).rows[2][0] === 'ami');
  // Chosen with a press, Delete takes it away; undone, it comes back.
  await shown().last().click();
  await page.locator('.exam-pages .cell-pics img[data-chosen]').waitFor();
  await page.keyboard.press('Delete');
  await it.saved(() => tableOf(school).pictures.length === 1);
  assert.equal(tableOf(school).rows[2][0], 'ami');
  await page.keyboard.press('Control+z');
  await it.saved(() => tableOf(school).pictures.length === 2);

  // In Word's file, each in its cell.
  await page.getByRole('button', { name: t.preview.print, exact: true }).first().click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: t.export.word }).click()]);
  const again = server();
  const other = await open(app, again, 'id=c');
  await choose(other, 'copie.docx', readFileSync(await download.path()), { direct: true });
  await other.saved(() => tableOf(again));
  assert.deepEqual(tableOf(again).rows, tableOf(school).rows);
  assert.deepEqual(tableOf(again).pictures.map(({ row, column, below }) => [row, column, Boolean(below)]), [[1, 1, true], [2, 0, false]]);
  await other.close();
  await it.close();
}

/** On a phone, from the table's own tools. */
async function testPhone(app) {
  const school = server({ papers: { c: paperOf({ freeBlocks: [grid] }) } });
  const it = await open(app, school, 'id=c', { width: 390, height: 800, touch: true });
  await it.page.locator('.exam-pages [data-cell="1:0"]').tap();
  await it.page.getByRole('button', { name: it.t.picture.label, exact: true }).first().tap();
  const entry = it.page.getByRole('button', { name: it.t.grid.picture, exact: true });
  const [chooser] = await Promise.all([it.page.waitForEvent('filechooser'), entry.tap()]);
  await chooser.setFiles({ name: 'chat.png', mimeType: 'image/png', buffer: PNG });
  await it.saved(() => tableOf(school).pictures?.length === 1);
  await fits(it, 'phone');
  await it.shot('cell-picture-phone');
  await it.close();
}

await run([[testImport, testCellPicture, testPhone]]);
