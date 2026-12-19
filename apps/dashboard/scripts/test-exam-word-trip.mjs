// Run with bun apps/dashboard/scripts/test-exam-word-trip.mjs
// On the whole builder: a paper exported, changed in Word (tests/features/Exams/word) and imported again without AI, in
// French and Arabic, on a computer and a phone; the key told apart; and words copied and pasted with their formatting.
// SHOTS=<folder> also writes what the screens look like.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fits, gap, open, paperOf, run, server } from './exam-builder-page.mjs';

const TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const edited = (language) => readFileSync(new URL(`../tests/features/Exams/word/${language}-word.docx`, import.meta.url));
const text = (id, paragraphs, rest = {}) => ({ id, kind: 'text', ...gap, paragraphs, ...rest });
const choose = async (it, name, buffer) => {
  await it.page.getByRole('button', { name: it.t.ribbon.file, exact: true }).click();
  const [chooser] = await Promise.all([it.page.waitForEvent('filechooser'), it.page.getByRole('menuitem').first().click()]);
  await chooser.setFiles({ name, mimeType: TYPE, buffer });
  await it.dialog.locator('.exam-paper').first().waitFor();
};
const submit = (it) => it.dialog.getByRole('button', { name: new RegExp(`^(${it.t.word.submit}|${it.t.word.submitSimplified})`) });

/** The owner's check: the file a teacher changed in Word, its changes, warnings, order and the paper's own answers. */
async function testEdited(app) {
  for (const [language, width, height, touch] of [['fr', 1366, 820, false], ['ar', 1366, 820, false], ['ar', 360, 640, true]]) {
    const school = server();
    const it = await open(app, school, `id=c&lang=${language}`, { width, height, touch });
    await choose(it, `${language}-word.docx`, edited(language));
    const say = language === 'fr'
      ? { changed: 'Lis puis calcule au crayon.', cell: '9 × 4', row: 'quinze', sum: 'Somme', maths: 'Calcule 3/4 + (x+1)/5 − x^3 en mots.' }
      : { changed: 'اقرأ ثم احسب بقلم الرصاص.', cell: '9 × 4', row: 'خمسة عشر', sum: 'المجموع', maths: 'احسب 3/4 + (x+1)/5 − x^3 في دفترك.' };
    // What the paper cannot draw is told with its place; nothing about formatting inside the header left out.
    const told = it.dialog.locator('section[aria-live]');
    assert.match(await told.innerText(), new RegExp(say.sum));
    assert.ok((await told.innerText()).includes(it.t.word.note.equation));
    assert.ok(!(await told.innerText()).includes(it.t.word.note.cellFormat));
    assert.ok(!(await told.innerText()).includes(it.t.word.note.answerKey));
    await fits(it, `import ${language} ${width}`);
    await it.shot(`import-${language}-${width}`);
    await submit(it).click();
    await it.dialog.waitFor({ state: 'detached' });
    await it.saved(() => school.papers.c.freeBlocks.length >= 7).catch(async () => assert.fail(`${language}: ${JSON.stringify(school.papers.c.freeBlocks.map((block) => block.kind))} ${await it.page.locator('[data-sonner-toast]').allInnerTexts()}`));
    const blocks = school.papers.c.freeBlocks;
    assert.deepEqual(blocks.slice(0, 7).map((block) => block.kind), ['text', 'table', 'image', 'text', 'lines', 'text', 'lines']);
    assert.equal(blocks[0].paragraphs[1], say.changed);
    assert.equal(blocks[0].paragraphs[2], say.maths);
    assert.equal(blocks[0].layout.find((item) => item.index === 1).points, 2);
    // An Arabic paper lays the columns from the right, and this one is French: the table is as Word showed it.
    assert.ok(blocks[1].rows[2].includes(say.cell) && blocks[1].rows[3].includes(say.row), JSON.stringify(blocks[1].rows));
    assert.equal(blocks[1].merges.length, 3);
    assert.equal(blocks[4].count, 5);
    await it.shot(`imported-${language}-${width}`);
    // Undone whole.
    if (!touch) {
      await it.page.locator('.exam-pages [data-writing]').first().click();
      await it.page.keyboard.press('Control+z');
      await it.saved(() => !school.papers.c.freeBlocks.some((block) => block.kind === 'table'));
    }
    await it.close();
  }
}

/** The key exported from a paper says so when it is imported into one; the pupils' copy does not. */
async function testKey(app) {
  const school = server();
  const it = await open(app, school, 'id=b');
  await it.page.getByRole('button', { name: it.t.preview.print, exact: true }).first().click();
  const [download] = await Promise.all([it.page.waitForEvent('download'), it.page.getByRole('menuitem', { name: it.t.export.key }).click()]);
  const key = readFileSync(await download.path());
  await it.close();
  const other = await open(app, school, 'id=c');
  await choose(other, 'corrige.docx', key);
  await other.dialog.getByText(other.t.word.note.answerKey).waitFor();
  await other.shot('import-key');
  await other.close();
}

const select = (it, words) => it.page.evaluate((words) => {
  const field = [...document.querySelectorAll('.exam-pages [data-writing]')].find((item) => item.textContent.includes(words));
  field.focus();
  const at = field.textContent.indexOf(words);
  const place = (offset) => {
    const walker = document.createTreeWalker(field, NodeFilter.SHOW_TEXT);
    let left = offset;
    for (let node = walker.nextNode(); node; left -= node.length, node = walker.nextNode()) if (left <= node.length) return [node, left];
    return [field, 0];
  };
  getSelection().setBaseAndExtent(...place(at), ...place(at + words.length));
}, words);
/** The editor's own copy and paste, through a clipboard kept here: the computer's is never read or written. */
const clipboard = (it, type, data = {}) => it.page.evaluate(({ type, data }) => {
  const clipboardData = new DataTransfer();
  for (const [kind, value] of Object.entries(data)) clipboardData.setData(kind, value);
  document.activeElement.dispatchEvent(new ClipboardEvent(type, { clipboardData, bubbles: true, cancelable: true }));
  return { 'text/plain': clipboardData.getData('text/plain'), 'text/html': clipboardData.getData('text/html') };
}, { type, data });

/** Copied and pasted on the paper, words keep their font, size, colour and highlight, and a whole text its paragraphs'. */
async function testCopy(app) {
  const look = { bold: true, pt: 18, font: 'arial', color: 'c00000', highlight: 'yellow' };
  const school = server({ papers: { c: paperOf({ freeBlocks: [text('w', ['Un mot important ici.', 'Fin : '], { runs: [{ start: 3, end: 16, ...look }], layout: [{ index: 0, align: 'center', points: 2 }] })] }) } });
  const it = await open(app, school, 'id=c');
  await it.field('Un mot').click();
  await select(it, 'mot important');
  const copied = await clipboard(it, 'copy');
  assert.equal(copied['text/plain'], 'mot important');
  assert.match(copied['text/html'], /color:#c00000/);
  await it.field('Un mot').press('Control+End');
  await clipboard(it, 'paste', copied);
  await it.saved(() => school.papers.c.freeBlocks[0].paragraphs[1] === 'Fin : mot important');
  assert.deepEqual(school.papers.c.freeBlocks[0].runs, [{ start: 3, end: 16, ...look }, { start: 28, end: 41, ...look }]);
  // Word's own HTML: its font, size, colour and highlight, without a warning that they go. The document's usual font,
  // which Word names on some words, is not a choice.
  await it.field('Un mot').press('Enter');
  await clipboard(it, 'paste', {
    'text/plain': 'Rouge et jaune',
    'text/html': '<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><style>p.MsoNormal, li.MsoNormal {font-size:12.0pt; font-family:"Calibri",sans-serif; mso-bidi-font-family:Arial;}</style></head><body><!--StartFragment--><p class=MsoNormal><span style=\'font-size:16.0pt;font-family:"Comic Sans MS";color:#C00000\'>Rouge</span><span style=\'font-family:"Calibri",sans-serif\'> et </span><span style=\'background:yellow;mso-highlight:yellow\'>jaune</span></p><!--EndFragment--></body></html>',
  });
  await it.saved(() => school.papers.c.freeBlocks[0].paragraphs[2] === 'Rouge et jaune');
  assert.deepEqual(school.papers.c.freeBlocks[0].runs.slice(2), [{ start: 42, end: 47, pt: 16, font: 'comic', color: 'c00000' }, { start: 51, end: 56, highlight: 'yellow' }]);
  // A web page's: its own font and near-black words are not the teacher's choice; its red is kept.
  await it.page.keyboard.press('Enter');
  await clipboard(it, 'paste', { 'text/plain': 'Du web rouge', 'text/html': '<p style="font-family:Arial;font-size:16px;color:rgb(32,33,36)">Du web <span style="color:rgb(200,0,0)">rouge</span></p>' });
  await it.saved(() => school.papers.c.freeBlocks[0].paragraphs[3] === 'Du web rouge');
  assert.deepEqual(school.papers.c.freeBlocks[0].runs.slice(4), [{ start: 64, end: 69, color: 'c80000' }]);
  // Copied whole, the paragraph's alignment goes along; its points stay where they were given.
  assert.equal(school.papers.c.freeBlocks[0].layout.filter((item) => item.points).length, 1);
  await it.shot('copied');
  await it.close();
}

await run([[testEdited, testKey, testCopy]]);
