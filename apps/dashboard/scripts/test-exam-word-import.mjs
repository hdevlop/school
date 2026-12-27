// bun apps/dashboard/scripts/test-exam-word-import.mjs [folder of Word files]
// On the whole builder, in the editor teachers have: what an import would leave out is shown before it is, the paper's own
// header goes unasked and nothing with it, an Arabic calculation keeps its numbers, and the preview has the pages of the
// print, with the school's header and with Word's. Given a folder, its pages are compared for each of its files too;
// private papers stay outside git. SHOTS=<folder> also writes what the dialog looks like.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fits, gap, header, open, paperOf, run, server } from './exam-builder-page.mjs';

const folder = process.argv[2];
const TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const LINE = 'Classe : 6B — Groupe B — Durée 45 min';
const text = (id, paragraphs) => ({ id, kind: 'text', ...gap, paragraphs });
const wordsOf = (paper) => paper.freeBlocks.flatMap((block) => block.paragraphs ?? []);
const init = () => {
  if (window === window.top) return;
  window.print = () => { window.top.printed = '<!doctype html>' + document.documentElement.outerHTML; window.dispatchEvent(new Event('afterprint')); };
};
const start = (app, school, id, options = {}) => open(app, school, `document&id=${id}&lang=${school.papers[id].language}`, { ready: '.ne-sheet', init, ...options });
const printMenu = async (it, entry) => {
  await it.page.locator('.ne-strip').getByRole('button', { name: it.t.preview.print, exact: true }).click();
  await it.page.getByRole('menuitem', { name: entry, exact: true }).click();
};
const exported = async (it) => {
  const [download] = await Promise.all([it.page.waitForEvent('download'), printMenu(it, it.t.export.word)]);
  return readFileSync(await download.path());
};
const choose = async (it, name, buffer) => {
  await it.page.getByRole('button', { name: it.t.ribbon.file, exact: true }).click();
  const [chooser] = await Promise.all([it.page.waitForEvent('filechooser'), it.page.getByRole('menuitem', { name: it.t.word.menu, exact: true }).click()]);
  await chooser.setFiles({ name, mimeType: TYPE, buffer });
};
const submit = (it) => it.dialog.getByRole('button', { name: new RegExp(`^(${it.t.word.submit}|${it.t.word.submitSimplified})`) }).click();
/** What each page says, spaces apart: the same words on the same page. */
const said = (pages) => pages.evaluateAll((all) => all.map((page) => page.textContent.replace(/\s+/gu, '')));

/** A copy printed without the school's header, whose first line looks like one: never dropped unasked. */
async function testLikely(app) {
  const school = server({ papers: { from: paperOf({ header: { ...header(20), showLetterhead: false }, freeBlocks: [text('w', [LINE, 'Calcule.'])] }), to: paperOf({}) } });
  const from = await start(app, school, 'from');
  const file = await exported(from);
  await from.close();
  const it = await start(app, school, 'to');
  await choose(it, 'copie.docx', file);
  const lines = it.dialog.locator('[data-word-header-lines] li');
  await lines.first().waitFor();
  assert.deepEqual(await lines.allInnerTexts(), [LINE]);
  await it.dialog.locator('[data-word-pages]').waitFor();
  await fits(it, 'the header choice');
  await it.shot('likely-header');
  await it.dialog.locator('input[value=wordHeader]').check();
  assert.equal(await lines.count(), 0);
  await it.dialog.locator('.ne-page', { hasText: LINE }).first().waitFor();
  await submit(it);
  await it.saved(() => school.papers.to.freeBlocks.length);
  assert.deepEqual(wordsOf(school.papers.to), [LINE, 'Calcule.']);
  await it.close();
  // On a phone, the whole page fits the preview's width.
  const phone = await start(app, server({ papers: { to: paperOf({}) } }), 'to', { width: 390, height: 844, touch: true });
  await choose(phone, 'copie.docx', file);
  await phone.dialog.locator('[data-word-pages]').waitFor();
  await phone.dialog.locator('.ne-page').first().scrollIntoViewIfNeeded();
  await fits(phone, 'the import on a phone');
  await phone.shot('phone');
  const side = await phone.dialog.locator('.ne-page').first().evaluate((page) => { let box = page.parentElement; while (getComputedStyle(box).overflowX !== 'auto') box = box.parentElement; return box.scrollWidth - box.clientWidth; });
  assert.ok(side <= 0, `the preview scrolls sideways by ${side}`);
  await phone.close();
}

/** The paper's own header goes unasked, and the line written under it stays. */
async function testOwn(app) {
  const school = server({ papers: { from: paperOf({ freeBlocks: [text('w', [LINE, 'Calcule.'])] }), to: paperOf({}) } });
  const from = await start(app, school, 'from');
  const file = await exported(from);
  await from.close();
  const it = await start(app, school, 'to');
  await choose(it, 'copie.docx', file);
  await it.saved(() => school.papers.to.freeBlocks.length);
  assert.equal(await it.dialog.count(), 0);
  assert.deepEqual(wordsOf(school.papers.to), [LINE, 'Calcule.']);
  await it.close();
}

/** The running header or footer of the file's pages is told before the import, by its words, and kept with Word's page. */
const testRunning = (side, words) => async (app) => {
  const school = server({ papers: { from: paperOf({ header: { ...header(20), page: { [side]: words } }, freeBlocks: [text('w', ['Calcule.'])] }), to: paperOf({}) } });
  const from = await start(app, school, 'from');
  const file = await exported(from);
  await from.close();
  const it = await start(app, school, 'to');
  await choose(it, 'copie.docx', file);
  const told = it.dialog.locator('section[aria-live]', { hasText: words });
  await told.waitFor();
  await it.dialog.locator('[data-word-pages]').waitFor();
  await fits(it, `the running ${side}`);
  await told.scrollIntoViewIfNeeded();
  await it.shot(`running-${side}`);
  await it.dialog.getByRole('checkbox', { name: new RegExp(`^${it.t.word.pageTake}`) }).check();
  await told.waitFor({ state: 'detached' });
  await submit(it);
  await it.saved(() => school.papers.to.freeBlocks.length);
  assert.equal(school.papers.to.header.page[side], words);
  await it.close();
};

/** The paper's own copy with margins of its own: shown before the import, and kept with its page. */
async function testMargins(app) {
  const margins = { top: 25, right: 20, bottom: 25, left: 20 };
  const school = server({ papers: { from: paperOf({ header: { ...header(20), page: { margins } }, freeBlocks: [text('w', ['Calcule.'])] }), to: paperOf({}) } });
  const from = await start(app, school, 'from');
  const file = await exported(from);
  await from.close();
  const it = await start(app, school, 'to');
  await choose(it, 'copie.docx', file);
  await it.dialog.locator('[data-word-pages]').waitFor();
  assert.equal(school.papers.to.freeBlocks.length, 0);
  await it.dialog.getByRole('checkbox', { name: new RegExp(`^${it.t.word.pageTake}`) }).check();
  await submit(it);
  await it.saved(() => school.papers.to.freeBlocks.length);
  assert.deepEqual(school.papers.to.header.page.margins, margins);
  await it.close();
}

/** An Arabic calculation on two years’ numbers, out to Word and back. */
async function testCalculation(app) {
  const lines = ['احسب 2027/2026 + 1', 'السنة الدراسية : 2026/2027'];
  const school = server({ papers: { from: paperOf({ freeBlocks: [text('w', lines)] }, 20, 'ar'), to: paperOf({}, 20, 'ar') } });
  const from = await start(app, school, 'from');
  const file = await exported(from);
  await from.close();
  const it = await start(app, school, 'to');
  await choose(it, 'نسخة.docx', file);
  // Its fraction is an equation in Word: told in the dialog, where the paper's own header alone is left out.
  await it.dialog.locator('[data-word-pages]').waitFor();
  const left = await it.dialog.locator('[data-word-header-lines] li').allInnerTexts();
  assert.ok(left.length && !lines.some((line) => left.join().includes(line)), left.join());
  await submit(it);
  await it.saved(() => school.papers.to.freeBlocks.length);
  assert.deepEqual(wordsOf(school.papers.to), lines);
  await it.close();
}

/** The preview's pages are the print's, words and all, whichever header is kept. */
async function samePages(app, name, buffer, language, wordHeader) {
  const what = `${name}, ${wordHeader ? 'Word' : 'school'} header`;
  const school = server({ papers: { to: paperOf({}, 20, language) } });
  const it = await start(app, school, 'to');
  await choose(it, name, buffer);
  const radio = it.dialog.locator('input[value=wordHeader]');
  await radio.waitFor();
  if (wordHeader) await radio.check();
  const badge = it.dialog.locator('[data-word-pages]');
  await badge.waitFor();
  // Laid out again until its fonts and pictures are in: settled once it says the same twice.
  let before; let preview;
  for (let tries = 0; tries < 30; tries++) {
    preview = await said(it.dialog.locator('.ne-page'));
    if (preview.length && JSON.stringify(preview) === JSON.stringify(before)) break;
    before = preview;
    await it.page.waitForTimeout(300);
  }
  assert.equal(Number(await badge.getAttribute('data-word-pages')), preview.length, what);
  await it.shot(`pages-${name}-${wordHeader ? 'word' : 'school'}`);
  await submit(it);
  await it.saved(() => school.papers.to.freeBlocks.length);
  await printMenu(it, it.t.menu.print);
  await it.page.waitForFunction(() => window.printed);
  const print = await it.context.newPage();
  await print.route('**/*', (route) => (route.request().url() === 'http://paper.test/app.css' ? route.fulfill({ contentType: 'text/css', body: app.css }) : route.abort()));
  await print.setContent(await it.page.evaluate(() => window.printed));
  const printed = await said(print.locator('.ne-page'));
  console.log(`${what}: preview ${preview.length}, print ${printed.length}`);
  assert.deepEqual(preview, printed, what);
  await it.close();
  return printed.length;
}

async function testPages(app) {
  const long = Array.from({ length: 70 }, (_, index) => `Exercice ${index + 1} : calcule puis écris ta réponse en toutes lettres sur la ligne.`);
  const school = server({ papers: { from: paperOf({ header: { ...header(20), showLetterhead: false }, freeBlocks: [text('w', ['Royaume du Maroc', 'Nom et prénom : ……', ...long])] }) } });
  const from = await start(app, school, 'from');
  const file = await exported(from);
  await from.close();
  for (const word of [false, true]) assert.ok(await samePages(app, 'long.docx', file, 'fr', word) > 1);
}

const files = folder ? readdirSync(folder).filter((name) => name.endsWith('.docx') && !name.startsWith('~')) : [];
const testFile = (name) => async (app) => {
  const language = /[\u0600-\u06ff]|^ar/u.test(name) ? 'ar' : 'fr';
  for (const word of [false, true]) await samePages(app, name, readFileSync(join(folder, name)), language, word);
};

await run([[testLikely, testOwn], [testCalculation, testRunning('header', 'Contrôle n°2 — 45 min')], [testPages, testRunning('footer', 'Bon travail à tous')], [testMargins], ...files.map((name) => [testFile(name)])]);
