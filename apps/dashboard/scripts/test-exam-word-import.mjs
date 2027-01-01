// bun apps/dashboard/scripts/test-exam-word-import.mjs [folder of Word files]
// On the whole builder, in the editor teachers have: what an import would leave out is shown before it is, the paper's own
// header goes unasked and nothing with it, an Arabic calculation keeps its numbers, and the preview has the pages of the
// print, with the school's header and with Word's. Given a folder, its pages are compared for each of its files too;
// private papers stay outside git. SHOTS=<folder> also writes what the dialog looks like.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { fits, gap, header, insertWordFile, open, openWordFile, paperOf, question, run, server } from './exam-builder-page.mjs';
import { initialChoices, readWrittenExercises, withWrittenExercises } from '../src/features/Exams/paper/config/writtenExercises.ts';

const folder = process.argv[2];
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
/** From Insertion, its window open; `openWordFile`: from Fichier, on the paper at once. */
const choose = insertWordFile;
const submit = (it) => it.dialog.getByRole('button', { name: new RegExp(`^(${it.t.word.submit}|${it.t.word.submitSimplified})`) }).click();
/** What each page says, spaces apart: the same words on the same page. */
const said = (pages) => pages.evaluateAll((all) => all.map((page) => page.textContent.replace(/\s+/gu, '')));

/** A copy printed without the school's header, that opens with one of its own: told before it goes. A line under it that may be the exam's stays. */
async function testLikely(app) {
  const fields = 'Nom : …… Classe : 6B';
  const school = server({ papers: { from: paperOf({ header: { ...header(20), showLetterhead: false }, freeBlocks: [text('w', [fields, LINE, 'Calcule.'])] }), to: paperOf({}) } });
  const from = await start(app, school, 'from');
  const file = await exported(from);
  await from.close();
  const it = await start(app, school, 'to');
  await choose(it, 'copie.docx', file);
  const lines = it.dialog.locator('[data-word-header-lines] li');
  await lines.first().waitFor();
  assert.deepEqual(await lines.allInnerTexts(), [fields]);
  await it.dialog.locator('.ne-page', { hasText: LINE }).first().waitFor();
  assert.equal(await it.dialog.locator('.ne-page', { hasText: fields }).count(), 0);
  await it.dialog.locator('[data-word-pages]').waitFor();
  await fits(it, 'the header choice');
  await it.shot('likely-header');
  await it.dialog.locator('input[value=wordHeader]').check();
  assert.equal(await lines.count(), 0);
  await it.dialog.locator('.ne-page', { hasText: fields }).first().waitFor();
  await submit(it);
  await it.saved(() => school.papers.to.freeBlocks.length);
  assert.deepEqual(wordsOf(school.papers.to), [fields, LINE, 'Calcule.']);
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
  await openWordFile(it, 'copie.docx', file);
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
  await askedFirst(it, label);
  await it.close();
  // Its exercises recognised, « Corrigé » is an exercise's title: it says it all the same.
  const titled = await start(app, server({ papers: { to: paperOf({ parts: [{ id: 'p', title: 'Exercice 1 – Corrigé', planned: 1, questions: [{ ...question, prompt: 'Calcule 2 × 7. Réponse = 14' }] }] }) } }), 'to');
  await askedFirst(titled, 'Exercice 1 – Corrigé');
  await titled.close();
}
/** The pupils' copy of a correction, printed or in Word, is made only once the teacher said yes. */
async function askedFirst(it, label) {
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
  await openWordFile(it, 'mise-en-page.docx', word);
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
  await openWordFile(again, 'copie.docx', file);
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

/** The paper printed as teachers do: what each page says, and the sheets the printer gives, one for each page. */
async function printedPages(app, it, what) {
  await printMenu(it, it.t.menu.print);
  // Something to look at first: marks missing, or a correction.
  const anyway = it.dialog.getByRole('button', { name: it.t.printCheck.anyway, exact: true });
  await Promise.race([it.page.waitForFunction(() => window.printed), anyway.waitFor()]);
  if (await anyway.count()) await anyway.click();
  await it.page.waitForFunction(() => window.printed);
  const print = await it.context.newPage();
  await print.route('**/*', (route) => (route.request().url() === 'http://paper.test/app.css' ? route.fulfill({ contentType: 'text/css', body: app.css }) : route.abort()));
  await print.setContent(await it.page.evaluate(() => { const { printed } = window; window.printed = undefined; return printed; }));
  await print.evaluate(() => document.fonts.ready);
  const printed = await said(print.locator('.ne-page'));
  const pdf = (await print.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
  const sheets = Math.max(...[...pdf.matchAll(/\/Type\s*\/Pages[^>]*?\/Count (\d+)|\/Count (\d+)[^>]*?\/Type\s*\/Pages/gu)].map(([, one, two]) => Number(one ?? two)));
  assert.equal(sheets, printed.length, `${what}: sheets of paper for its pages`);
  await print.close();
  return printed;
}

/** Pictures on the paper, wherever they are kept: one that goes missing leaves room, and would pass for a page saved. */
const picturesOf = (paper) => JSON.stringify(paper).split('"data:image/').length - 1;

/** Its exercises recognised, a paper takes no more pages than the writing did; nor does its Word copy, imported again. */
async function sameRecognised(app, paper, pages, what) {
  const reading = readWrittenExercises(paper);
  if (!reading.items.length) return;
  const { paper: made } = withWrittenExercises(reading, initialChoices(reading));
  const school = server({ papers: { from: made, to: paperOf({}, 20, paper.language) } });
  const from = await start(app, school, 'from');
  const recognised = await printedPages(app, from, `${what}, recognised`);
  assert.equal(picturesOf(made), picturesOf(paper), `${what}: its pictures, recognised`);
  const file = await exported(from);
  await from.close();
  const to = await start(app, school, 'to');
  await openWordFile(to, 'copie.docx', file);
  await to.saved(() => school.papers.to.freeBlocks.length);
  // Printed without the school's header, the file's own was taken for one: put back.
  const restore = to.page.locator('[data-word-opened]').getByRole('button', { name: to.t.word.opened.restore, exact: true });
  if (made.header.showLetterhead === false && await restore.count()) {
    await restore.click();
    await to.saved(() => school.papers.to.header.showLetterhead === false);
  }
  assert.equal(picturesOf(school.papers.to), picturesOf(paper), `${what}: its pictures, in its copy`);
  const copied = await printedPages(app, to, `${what}, its copy`);
  await to.close();
  console.log(`${what}: written ${pages}, recognised ${recognised.length}, its Word copy ${copied.length}`);
  assert.ok(recognised.length <= pages && copied.length <= pages, `${what}: more pages than the writing took`);
}

/** The preview's pages are the print's, words and all, whichever header is kept. */
async function samePages(app, name, buffer, language, wordHeader, { pictures = 0, wordPage = false } = {}) {
  const what = `${name}, ${wordHeader ? 'Word' : 'school'} header${wordPage ? ', Word page' : ''}`;
  const school = server({ papers: { to: paperOf({}, 20, language) } });
  const it = await start(app, school, 'to');
  await choose(it, name, buffer);
  const badge = it.dialog.locator('[data-word-pages]');
  await badge.waitFor();
  const radio = it.dialog.locator('input[value=wordHeader]');
  // A file with no header leaves nothing to choose.
  if (wordHeader && await radio.count()) await radio.check();
  if (wordPage) await it.dialog.getByLabel(it.t.word.pageTake).check();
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
  assert.ok(picturesOf(school.papers.to) >= pictures, `${what}: its pictures`);
  const printed = await printedPages(app, it, what);
  console.log(`${what}: preview ${preview.length}, print ${printed.length}`);
  assert.deepEqual(preview, printed, what);
  await it.close();
  if (wordHeader) await sameRecognised(app, school.papers.to, printed.length, what);
  return printed.length;
}

/** The file opened as teachers open it: how many pages it prints, its pictures with it, and no more once recognised. */
async function openedPages(app, name, buffer, language, { pictures = 0 } = {}) {
  const what = `${name}, opened`;
  const school = server({ papers: { to: paperOf({}, 20, language) } });
  const it = await start(app, school, 'to');
  await openWordFile(it, name, buffer);
  await it.saved(() => school.papers.to.freeBlocks.length);
  assert.equal(await it.dialog.count(), 0, what);
  assert.ok(picturesOf(school.papers.to) >= pictures, `${what}: its pictures`);
  const printed = await printedPages(app, it, what);
  console.log(`${what}: print ${printed.length}`);
  await it.close();
  await sameRecognised(app, school.papers.to, printed.length, what);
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

/** An exam as teachers type one in Word: its exercises, pictures with a row to answer under them, dots to the end of the line, three pages of it. All invented. */
function wordExam(headed = true) {
  const words = (value) => `<w:r><w:t xml:space="preserve">${value}</w:t></w:r>`;
  const line = (inside, props = '') => `<w:p><w:pPr>${props}<w:spacing w:before="40" w:after="60" w:line="276" w:lineRule="auto"/></w:pPr>${inside}</w:p>`;
  const bold = (value, props = '') => line(`<w:r><w:rPr><w:b/><w:u w:val="single"/></w:rPr><w:t>${value}</w:t></w:r>`, `<w:keepNext/>${props}`);
  const TAB = '<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="10200"/></w:tabs>';
  const asked = (value) => line(`${words(value)}<w:r><w:tab/></w:r>`, TAB);
  const dots = () => line('<w:r><w:tab/></w:r>', TAB);
  const cell = (value) => `<w:tc><w:p>${words(value)}</w:p></w:tc>`;
  const [wide, tall] = [150 * 36000, 42 * 36000];
  const picture = (id) => line(`<w:r><w:drawing><wp:inline><wp:extent cx="${wide}" cy="${tall}"/><wp:docPr id="${id}" name="p${id}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:blipFill><a:blip r:embed="rId9"/></pic:blipFill><pic:spPr><a:xfrm><a:ext cx="${wide}" cy="${tall}"/></a:xfrm></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`, '<w:keepNext/><w:jc w:val="center"/>');
  // The grey line teachers draw between two exercises: an empty line with a border under it.
  const rule = '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="1" w:color="BFBFBF"/></w:pBdr><w:spacing w:before="0" w:after="60" w:line="240" w:lineRule="auto"/></w:pPr></w:p>';
  const page = (first, from) => [
    bold(`Exercice ${from} (2 pts)`, first ? '' : '<w:pageBreakBefore/>'),
    asked('1) Pourquoi le glaçon fond-il au soleil ? (1 pt) '), asked('2) Donne deux conseils pour économiser l’eau : (1 pt) '), dots(), dots(),
    rule, bold(`Exercice ${from + 1} (2 pts)`), line(words('Observe les images, puis écris le nom de chaque état de l’eau.'), '<w:keepNext/>'), picture(from), line(words('① ……………………… ② ……………………… ③ ………………………')),
    rule, bold(`Exercice ${from + 2} (3 pts)`), ...['Comment appelle-t-on ce changement ?', 'Quel gaz trouve-t-on dans l’air ?', 'Que devient la flaque ?'].map((value, at) => asked(`${at + 1}) ${value} (1 pt) `)), dots(),
    ...(first ? [] : [rule, bold(`Exercice ${from + 3} (1 pt)`), line(words('Dessine le trajet de l’eau, puis complète la légende.'), '<w:keepNext/>'), picture(from + 1), asked('1) La légende : ')]),
  ].join('');
  return Buffer.from(zipSync({
    '[Content_Types].xml': strToU8('<Types/>'),
    'word/_rels/document.xml.rels': strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/></Relationships>'),
    'word/media/image1.png': new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAJYAAAAqCAAAAAB0Yv0wAAAARklEQVR42u3WIREAMAwDwPpXVi8zMdY62AI+MOhRLnUmPfnfFRYWVgIrCbMdFhZWBMucYmFheRBYWFgeBBYWlgeBhYX1oLv0+em3v8akYgAAAABJRU5ErkJggg==', 'base64')),
    'word/document.xml': strToU8(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${headed ? `<w:tbl><w:tr>${cell('Contrôle local')}${cell('Nom et prénom : ……………')}</w:tr></w:tbl>` : ''}${page(true, 1)}${page(false, 4)}${page(false, 8)}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="567" w:right="567" w:bottom="567" w:left="567"/></w:sectPr></w:body></w:document>`),
  }));
}
const testExam = async (app) => {
  assert.equal(await samePages(app, 'examen.docx', wordExam(), 'fr', false, { pictures: 5 }), 3);
  assert.equal(await openedPages(app, 'examen.docx', wordExam(), 'fr', { pictures: 5 }), 3);
};
/** And with no header of its own: its pages are kept all the same. */
const testExamBare = async (app) => { assert.equal(await openedPages(app, 'sans-en-tete.docx', wordExam(false), 'fr', { pictures: 5 }), 3); };

/** Pages filled a little more each, to the last millimetre and past it: each is one sheet of paper. */
async function testFilled(app) {
  const pages = Array.from({ length: 10 }, (_, index) => index);
  const words = text('w', pages.flatMap((index) => [`Page ${index + 1}`, 'Au milieu', 'En bas']));
  words.layout = pages.flatMap((index) => [
    { index: index * 3, ...(index ? { pageBreak: true } : {}) }, { index: index * 3 + 1, before: 400 }, { index: index * 3 + 2, before: 320 + index * 1.5 },
  ]);
  const it = await start(app, server({ papers: { to: paperOf({ header: { ...header(20), showLetterhead: false }, freeBlocks: [words] }) } }), 'to');
  const printed = await printedPages(app, it, 'filled pages');
  assert.ok(printed.length > pages.length, 'one of them is past the edge');
  await it.close();
}

const files = folder ? readdirSync(folder).filter((name) => name.endsWith('.docx') && !name.startsWith('~')) : [];
const testFile = (name) => async function testFile(app) {
  const language = /[\u0600-\u06ff]|^ar/u.test(name) ? 'ar' : 'fr';
  const pages = [await openedPages(app, name, readFileSync(join(folder, name)), language)];
  for (const [word, wordPage] of [[false, false], [true, false], [false, true], [true, true]]) pages.push(await samePages(app, name, readFileSync(join(folder, name)), language, word, { wordPage }));
  assert.ok(pages.every((count) => count === pages[0]), `${name}: ${pages} pages, with each header, then on Word's page`);
};

/** Inserted from Insertion, a file keeps what opening it keeps: what its header asks, and the figure in Word's page header. */
async function testAsked(app) {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const p = (words, look = '', more = '') => `<w:p><w:r>${look && `<w:rPr>${look}</w:rPr>`}<w:t xml:space="preserve">${words}</w:t></w:r>${more}</w:p>`;
  const table = (...rows) => `<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="4500"/><w:gridCol w:w="4500"/></w:tblGrid>${rows.map((cells) => `<w:tr>${cells.map((cell) => `<w:tc>${cell}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;
  const picture = '<w:r><w:drawing><wp:inline><wp:extent cx="900000" cy="900000"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:blipFill><a:blip r:embed="rId1"/></pic:blipFill><pic:spPr><a:xfrm><a:ext cx="900000" cy="900000"/></a:xfrm></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
  const rel = (id, kind, target) => strToU8(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${kind}" Target="${target}"/></Relationships>`);
  const ask = 'Réponds sur la feuille.', question = 'Quelle est la capitale du Maroc ?', figure = 'Observe la figure.';
  const mixed = Buffer.from(zipSync({ 'word/document.xml': strToU8(`<w:document ${W}><w:body>${table([p('Nom : …………'), p('Classe : CE6') + p(ask, '<w:b/>')])}${p(question)}</w:body></w:document>`) }));
  const running = Buffer.from(zipSync({
    'word/document.xml': strToU8(`<w:document ${W}><w:body>${p(question)}<w:sectPr><w:headerReference w:type="default" r:id="rId9"/></w:sectPr></w:body></w:document>`),
    'word/_rels/document.xml.rels': rel('rId9', 'header', 'header1.xml'),
    'word/header1.xml': strToU8(`<w:hdr ${W}>${table([p('Nom : …………'), p('Classe : CE6')], [p(figure, '', picture), p('Note : …… / 20')])}</w:hdr>`),
    'word/_rels/header1.xml.rels': rel('rId1', 'image', 'media/image1.png'),
    'word/media/image1.png': new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FAAhKDveksOjmAAAAAElFTkSuQmCC', 'base64')),
  }));
  const all = (paper) => (paper.freeBlocks ?? []).flatMap((block) => block.paragraphs ?? block.rows?.flat() ?? []).map((line) => line.trim()).filter(Boolean);
  const figures = (paper) => (paper.freeBlocks ?? []).reduce((sum, block) => sum + (block.kind === 'image' ? 1 : block.pictures?.length ?? 0), 0);
  const draft = () => paperOf({ header: header(10), freeBlocks: [text('own', ['Mon brouillon.'])] }, 10);
  for (const [name, file, paper, before] of [['mixed', mixed, paperOf({}), []], ['mixed-draft', mixed, draft(), ['Mon brouillon.']], ['running', running, paperOf({}), []], ['running-draft', running, draft(), ['Mon brouillon.']]]) {
    const pictured = name.startsWith('running'), kept = pictured ? figure : ask;
    const school = server({ marks: before.length ? 10 : 20, papers: { to: paper } });
    const it = await start(app, school, 'to');
    await choose(it, 'copie.docx', file);
    await it.dialog.locator('.ne-page', { hasText: kept }).first().waitFor();
    const gone = await it.dialog.locator('[data-word-header-lines] li').allInnerTexts();
    // A page header is never put into a draft, so nothing is said to go from it there.
    assert.equal(gone.some((line) => line.includes('Classe : CE6')), name !== 'running-draft', `${name}: left out ${gone}`);
    assert.ok(!gone.some((line) => line.includes(kept)), `${name}: left out ${gone}`);
    assert.equal(await it.dialog.getByText(new RegExp(`« [^»]*${kept}`)).count(), 0, `${name}: what stays is told as lost`);
    // Out of 20 in Word, and the draft's exam out of 10.
    assert.equal(await it.dialog.locator('[data-word-scale]').count(), pictured && before.length ? 1 : 0, name);
    await it.shot(`asked-${name}`);
    await submit(it);
    await it.saved(() => all(school.papers.to).includes(question));
    assert.deepEqual(all(school.papers.to).sort(), [...before, kept, question].sort(), name);
    assert.equal(figures(school.papers.to), pictured ? 1 : 0, name);
    if (!pictured) assert.ok(school.papers.to.freeBlocks.some((block) => block.runs?.some((run) => run.bold)), `${name}: the instruction is no longer bold`);
    await it.close();
  }
}

/** Inserted into a draft, an exercise keeps its mark, and the one of the whole exam goes with the file's header. */
async function testMarks(app) {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const p = (words) => `<w:p><w:r><w:t xml:space="preserve">${words}</w:t></w:r></w:p>`;
  const file = (rows, more = '') => Buffer.from(zipSync({ 'word/document.xml': strToU8(`<w:document ${W}><w:body><w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="4500"/><w:gridCol w:w="4500"/></w:tblGrid>${rows.map((cells) => `<w:tr>${cells.map((cell) => `<w:tc>${p(cell)}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>${more}</w:body></w:document>`) }));
  const fields = ['Nom : …………', 'Classe : CE6'];
  for (const [name, bytes, kept, told] of [
    ['two', file([fields, ['Exercice 1. Calcule 7 + 5.', 'Note : …… / 10'], ['Exercice 2. Calcule 13 + 5.', 'Note : …… / 10']]), ['Exercice 1. Calcule 7 + 5.', 'Note : …… / 10', 'Exercice 2. Calcule 13 + 5.', 'Note : …… / 10'], 0],
    ['four', file([fields, ['1) Complète.', 'Note : …… / 4']], p('Le Maroc.') + p('Note : …… / 16')), ['1) Complète.', 'Note : …… / 4', 'Le Maroc.', 'Note : …… / 16'], 0],
    ['bare', file([fields, ['1) Calcule 3 × 4.', '…… / 10']], p('2) Écris.')), ['1) Calcule 3 × 4.', '…… / 10', '2) Écris.'], 1],
    ['whole', file([fields, ['1) Calcule 3 × 4.', 'Note : …… / ٢٠']], p('2) Écris.')), ['1) Calcule 3 × 4.', '2) Écris.'], 0],
    ['fraction', file([fields, ['1) Écris un demi en vingtièmes.', '…… / 20']], p('2) Justifie.')), ['1) Écris un demi en vingtièmes.', '…… / 20', '2) Justifie.'], 0],
    ['siblings', file([fields, ['Exercice 1. Calcule 2 + 6.', 'Note : …… / 20'], ['Exercice 2. Calcule 3 + 6.', 'Note : …… / 10'], ['Exercice 3. Calcule 4 + 6.', 'Note : …… / 10']]), ['Exercice 1. Calcule 2 + 6.', 'Note : …… / 20', 'Exercice 2. Calcule 3 + 6.', 'Note : …… / 10', 'Exercice 3. Calcule 4 + 6.', 'Note : …… / 10'], 1],
    ['only', file([fields, ['Calcule le produit de 3 et 5.', 'Note : …… / 20']]), ['Calcule le produit de 3 et 5.'], 0],
  ]) {
    const school = server({ marks: 20, papers: { to: paperOf({ header: header(20), freeBlocks: [text('own', ['Mon brouillon.'])] }, 20) } });
    const it = await start(app, school, 'to');
    await choose(it, 'copie.docx', bytes);
    await it.dialog.locator('.ne-page', { hasText: kept[0] }).first().waitFor();
    assert.equal(await it.dialog.locator('[data-word-scale]').count(), told, name);
    await submit(it);
    const all = () => (school.papers.to.freeBlocks ?? []).flatMap((block) => block.paragraphs ?? block.rows?.flat() ?? []).map((line) => line.trim()).filter(Boolean);
    await it.saved(() => all().includes(kept[0]));
    assert.deepEqual(all().sort(), ['Mon brouillon.', ...kept].sort(), name);
    await it.close();
  }
}

const groups = [[testAsked, testMarks], [testLikely, testOwn], [testCalculation, testYear, testRunning('header', 'Contrôle n°2 — 45 min')], [testPages, testRunning('footer', 'Bon travail à tous')], [testMargins, testSpacing, testCorrection], [testExam, testExamBare, testFilled], ...files.map((name) => [testFile(name)])];
// ONLY=testExam runs the checks of that name alone, while they are worked on.
await run(process.env.ONLY ? groups.map((tests) => tests.filter((test) => test.name.includes(process.env.ONLY))) : groups);
