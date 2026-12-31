// bun apps/dashboard/scripts/test-exam-word-import.mjs [folder of Word files]
// On the whole builder, in the editor teachers have: what an import would leave out is shown before it is, the paper's own
// header goes unasked and nothing with it, an Arabic calculation keeps its numbers, and the preview has the pages of the
// print, with the school's header and with Word's. Given a folder, its pages are compared for each of its files too;
// private papers stay outside git. SHOTS=<folder> also writes what the dialog looks like.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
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

/** A teacher's correction, its heading in the file's own header: the heading stays under the school's, and the pupils' copy is asked about first. */
async function testCorrection(app) {
  const cell = (words) => `<w:tc><w:p><w:r><w:t>${words}</w:t></w:r></w:p></w:tc>`;
  const line = (words) => `<w:p><w:r><w:rPr><w:color w:val="C00000"/></w:rPr><w:t>${words}</w:t></w:r></w:p>`;
  const word = Buffer.from(zipSync({
    '[Content_Types].xml': strToU8('<Types/>'),
    'word/document.xml': strToU8(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tr>${cell('Contrôle local')}${cell('عناصر الإجابة وسلم التنقيط')}</w:tr></w:tbl><w:tbl><w:tr>${cell('Nom et prénom : ……')}${cell('Note / 10')}</w:tr></w:tbl>${line('Le diazote')}</w:body></w:document>`),
  }));
  const label = 'عناصر الإجابة وسلم التنقيط';
  const school = server({ papers: { to: paperOf({}) } });
  const it = await start(app, school, 'to');
  await choose(it, 'sujet.docx', word);
  assert.equal(await it.dialog.locator('[data-word-correction]').innerText(), it.t.word.note.answerKey);
  await it.dialog.locator('.ne-page', { hasText: label }).first().waitFor();
  await it.shot('correction');
  await submit(it);
  await it.saved(() => school.papers.to.freeBlocks.length);
  assert.deepEqual(wordsOf(school.papers.to).filter((words) => words.trim()), [label, 'Le diazote']);
  await printMenu(it, it.t.menu.print);
  const told = it.t.publish.issues.correction.replace('{{text}}', `\u2068${label}\u2069`);
  await it.dialog.getByText(told).waitFor();
  await it.shot('correction-print');
  assert.equal(await it.page.evaluate(() => Boolean(window.printed)), false);
  await it.dialog.getByRole('button', { name: it.t.printCheck.anyway, exact: true }).click();
  await it.page.waitForFunction(() => window.printed);
  // The Word copy too, and refused it is not made.
  await it.page.evaluate(() => { window.asked = []; window.confirm = (words) => { window.asked.push(words); return false; }; });
  await printMenu(it, it.t.export.word);
  await it.page.waitForTimeout(300);
  assert.deepEqual(await it.page.evaluate(() => window.asked), [it.t.export.correctionConfirm]);
  assert.equal(await it.page.locator('[data-sonner-toast]', { hasText: it.t.export.preparing }).count(), 0);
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

/** What Word says of a paragraph's lines and indents, exactly: seen on the sheet, printed, and back from the paper's own copy. */
async function testSpacing(app) {
  const long = 'Calcule puis écris ta réponse en toutes lettres sur la ligne, sans oublier de la relire avant de rendre ta copie à la fin.';
  const cases = [
    ['Simple', ''], ['Large', '<w:spacing w:line="420" w:lineRule="auto"/>'], ['Exact', '<w:spacing w:line="360" w:lineRule="exact"/>'],
    ['Droite', '<w:ind w:right="2835"/>'], ['Première', '<w:ind w:left="502" w:firstLine="567"/>'], ['Suspendu', '<w:ind w:left="567" w:hanging="284"/>'],
  ];
  const body = cases.map(([name, props]) => `<w:p><w:pPr>${props}</w:pPr><w:r><w:rPr><w:sz w:val="24"/></w:rPr><w:t>${name} : ${long} ${long}</w:t></w:r></w:p>`).join('');
  const word = Buffer.from(zipSync({
    '[Content_Types].xml': strToU8('<Types/>'),
    'word/document.xml': strToU8(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`),
  }));
  const layout = [
    { index: 1, lineSpacing: { lines: 1.75 } }, { index: 2, lineSpacing: { pt: 18 } }, { index: 3, indentEnd: 141.75 },
    { index: 4, indentStart: 25.1, firstLine: 28.35 }, { index: 5, indentStart: 28.35, firstLine: -14.2 },
  ];
  const kept = (paper) => paper.freeBlocks.flatMap((block) => block.layout ?? []).map((item) => Object.fromEntries(Object.entries(item).filter(([key]) => ['index', 'lineSpacing', 'indent', 'indentStart', 'indentEnd', 'firstLine'].includes(key)))).filter((item) => Object.keys(item).length > 1);
  /** Each paragraph's lines, in points: how far apart, and where the first, the second and the longest begin or end beside the plain one's. */
  const measure = (root) => root.evaluate((box, names) => {
    const lines = names.map((name) => {
      const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      let node = walk.nextNode();
      while (node && !node.data.startsWith(`${name} :`)) node = walk.nextNode();
      const range = document.createRange();
      range.selectNodeContents(node);
      const rows = [];
      for (const rect of range.getClientRects()) if (rect.width > 1 && !rows.some((row) => Math.abs(row.top - rect.top) < 2)) rows.push(rect);
      return rows;
    });
    const pt = (px) => Math.round(px * 7.5) / 10;
    const [plain] = lines;
    return lines.map((rows) => ({ apart: pt(rows[1].top - rows[0].top), first: pt(rows[0].left - plain[0].left), next: pt(rows[1].left - plain[0].left), end: pt(Math.max(...plain.map((row) => row.right)) - Math.max(...rows.map((row) => row.right))) }));
  }, cases.map(([name]) => name));
  const near = (value, wanted, what) => assert.ok(Math.abs(value - wanted) < 1, `${what}: ${value}, not ${wanted}`);
  const check = (all, where) => {
    const [, large, exact, right, first, hanging] = all;
    near(large.apart, 12 * 1.75 * 1.15, `${where}, 1.75 lines`);
    near(exact.apart, 18, `${where}, 18 points`);
    // Its words end where they fit: within one of them of the indent.
    assert.ok(right.end > 141.75 - 40 && right.end < 141.75 + 60, `${where}, the right indent: ${right.end}`);
    near(first.first, 53.45, `${where}, the first line`);
    near(first.next, 25.1, `${where}, the lines after it`);
    near(hanging.first, 14.15, `${where}, the hanging line`);
    near(hanging.next, 28.35, `${where}, the lines under it`);
  };
  const school = server({ papers: { to: paperOf({}), again: paperOf({}) } });
  const it = await start(app, school, 'to');
  await choose(it, 'mise-en-page.docx', word);
  await it.saved(() => school.papers.to.freeBlocks.length);
  assert.deepEqual(kept(school.papers.to), layout);
  await it.page.locator('.ne-sheet', { hasText: 'Suspendu :' }).first().waitFor();
  check(await measure(it.page.locator('.ne-sheet').first()), 'the sheet');
  await it.shot('exact-layout');
  await printMenu(it, it.t.menu.print);
  await it.page.waitForFunction(() => window.printed);
  const print = await it.context.newPage();
  await print.route('**/*', (route) => (route.request().url() === 'http://paper.test/app.css' ? route.fulfill({ contentType: 'text/css', body: app.css }) : route.abort()));
  await print.setContent(await it.page.evaluate(() => window.printed));
  check(await measure(print.locator('body')), 'the print');
  // Last: it tells what the copy leaves out, over the sheet.
  const file = await exported(it);
  await it.close();
  const again = await start(app, school, 'again');
  await choose(again, 'copie.docx', file);
  await again.saved(() => school.papers.again.freeBlocks.length);
  assert.deepEqual(kept(school.papers.again), layout);
  await again.close();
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

/** A school year in a sentence is no fraction, on the sheet and in the Word copy alike; a real one still is. */
async function testYear(app) {
  const lines = ['Année scolaire 2026/2027 – CE2', 'Calcule 3/4 + 1.'];
  const it = await start(app, server({ papers: { from: paperOf({ freeBlocks: [text('w', lines)] }) } }), 'from');
  const sheet = it.page.locator('.ne-sheet').first();
  await sheet.locator('.ne-frac').first().waitFor();
  assert.equal(await sheet.locator('.ne-frac').count(), 1);
  assert.ok((await sheet.innerText()).includes(lines[0]));
  const xml = strFromU8(unzipSync(new Uint8Array(await exported(it)))['word/document.xml']);
  assert.equal(xml.match(/<m:f>/gu)?.length, 1);
  assert.ok(xml.replace(/<[^>]+>/gu, '').includes(lines[0]));
  await it.close();
}

/** The preview's pages are the print's, words and all, whichever header is kept. */
async function samePages(app, name, buffer, language, wordHeader) {
  const what = `${name}, ${wordHeader ? 'Word' : 'school'} header`;
  const school = server({ papers: { to: paperOf({}, 20, language) } });
  const it = await start(app, school, 'to');
  await choose(it, name, buffer);
  const radio = it.dialog.locator('input[value=wordHeader]');
  // The paper's own copy goes straight in: there is no preview to compare.
  await Promise.race([radio.waitFor(), it.saved(() => school.papers.to.freeBlocks.length)]);
  if (!(await radio.count())) { await it.close(); return 0; }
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
  // A correction is asked about first.
  const anyway = it.dialog.getByRole('button', { name: it.t.printCheck.anyway, exact: true });
  await Promise.race([it.page.waitForFunction(() => window.printed), anyway.waitFor()]);
  if (await anyway.count()) await anyway.click();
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

await run([[testLikely, testOwn], [testCalculation, testYear, testRunning('header', 'Contrôle n°2 — 45 min')], [testPages, testRunning('footer', 'Bon travail à tous')], [testMargins, testSpacing, testCorrection], ...files.map((name) => [testFile(name)])]);
