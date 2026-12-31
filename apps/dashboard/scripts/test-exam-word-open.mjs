// Run with bun apps/dashboard/scripts/test-exam-word-open.mjs [words of a check's name]
// F9 of the continuous editing plan: a Word paper of framed exercises opened as a document, on the whole builder and
// without AI: edited as it is, then its exercises recognised and edited again; both undone apart; printed, exported and
// opened again; and nothing of the paper touched by a cancelled import, a file refused or a picture that cannot be read.
// The file is invented (tests/features/Exams/word/framedPaper.ts); real ones stay outside git. SHOTS=<folder>: the screens.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { FRAMED, framedPaper } from '../tests/features/Exams/word/framedPaper.ts';
import { browser, build, editorStyles, fits, gap, header, open, paperOf, PIXEL, question, server, styles } from './exam-builder-page.mjs';

const TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const FILE = Buffer.from(framedPaper());
const init = () => {
  if (window === window.top) return;
  window.print = () => { window.top.printed = '<!doctype html>' + document.documentElement.outerHTML; window.dispatchEvent(new Event('afterprint')); };
};
const blank = (kind = 'continuous') => paperOf({ header: { ...header(20), kind, numbering: undefined } });
const own = () => paperOf({ freeBlocks: [{ id: 'own', kind: 'text', ...gap, paragraphs: ['Mon texte à moi.'] }] });
const start = (app, school, id, lang = 'fr', options = {}) => open(app, school, `document&id=${id}&lang=${lang}`, { ready: '.ne-sheet', init, ...options });
const bare = (words) => words.replace(/[\s…]+/gu, '');
const everyWord = [...FRAMED.titles, ...FRAMED.sentences, ...FRAMED.choices, ...FRAMED.statements, ...FRAMED.ticks, FRAMED.after, FRAMED.drawing, FRAMED.observe, ...FRAMED.passage, ...FRAMED.asked, ...FRAMED.columns];
/** Every word of the file is there, those typed since left aside. */
const holds = (words, what) => { const said = bare(words).replace(/douce|claire/gu, ''); for (const each of everyWord) assert.ok(said.includes(bare(each)), `${what} lost « ${each} »`); };
const wordsOf = (paper) => [...paper.freeBlocks.flatMap((block) => block.paragraphs ?? block.rows?.flat() ?? []), ...paper.parts.flatMap((part) => [part.title, ...part.questions.flatMap((q) => [q.prompt, ...q.choices.map((choice) => choice.text)])])].join('\n').replaceAll('\n', '');
/** What leaves the page besides reads: with no AI anywhere, the paper's own saves alone. */
const sent = (it) => { const calls = []; it.page.on('request', (request) => { if (request.method() !== 'GET') calls.push(`${request.method()} ${new URL(request.url()).pathname}`); }); return calls; };

async function choose(it, buffer = FILE, name = 'evaluation.docx') {
  await it.page.getByRole('button', { name: it.t.ribbon.file, exact: true }).click();
  const [chooser] = await Promise.all([it.page.waitForEvent('filechooser'), it.page.getByRole('menuitem', { name: it.t.word.menu, exact: true }).click()]);
  await chooser.setFiles({ name, mimeType: TYPE, buffer });
}
const pagesShown = async (it) => { const pages = it.dialog.locator('[data-word-pages]'); await pages.waitFor(); await it.page.waitForTimeout(300); return Number(await pages.getAttribute('data-word-pages')); };
const submit = (it) => it.dialog.getByRole('button', { name: new RegExp(`^(${it.t.word.submit}|${it.t.word.submitSimplified})`) }).click();
const closed = (it) => it.dialog.waitFor({ state: 'detached' });
const step = (it, name) => it.page.getByRole('button', { name, exact: true }).first().click();
/** The words where the keyboard is: a paragraph of the document, else a field of School's. */
const under = (it) => it.page.evaluate(() => {
  const at = getSelection().anchorNode;
  const box = (at?.nodeType === 1 ? at : at?.parentElement)?.closest('[data-paragraph]') ?? document.activeElement;
  return box?.textContent ?? '';
});
/** Clicks inside words, types a word there, then goes down with the arrows alone until the first choice of exercise 2. */
async function walk(it, saved, typed) {
  const line = it.page.locator('.ne-sheet').getByText('est captée', { exact: false }).first();
  await line.scrollIntoViewIfNeeded();
  const spot = await line.evaluate((box, word) => {
    const nodes = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
      const from = node.data.indexOf(word);
      if (from < 0) continue;
      const range = document.createRange();
      range.setStart(node, from + word.length);
      range.setEnd(node, from + word.length + 1);
      const { left, top, height } = range.getBoundingClientRect();
      return { x: left + 0.5, y: top + height / 2 };
    }
    return null;
  }, 'captée');
  await it.page.mouse.click(spot.x, spot.y);
  await it.page.keyboard.type(` ${typed}`);
  await it.saved(() => wordsOf(saved()).includes(`est captée ${typed} `));
  const seen = [];
  for (let press = 0; press < 12 && !seen.at(-1)?.includes(FRAMED.choices[0]); press++) {
    await it.page.keyboard.press('ArrowDown');
    await it.page.waitForTimeout(60);
    seen.push(await under(it));
  }
  assert.ok(seen.at(-1)?.includes(FRAMED.choices[0]), `the arrows reach the first choice of exercise 2: ${JSON.stringify(seen)}`);
}
/** One word of a text typed over, wherever it stands on the sheet. */
async function retype(it, words, typed, saved) {
  const line = it.page.locator('.ne-sheet').getByText(words, { exact: false }).filter({ visible: true }).last();
  await line.scrollIntoViewIfNeeded();
  await line.click();
  await it.page.keyboard.press('End');
  await it.page.keyboard.type(typed);
  await it.saved(() => wordsOf(saved()).includes(typed.trim()));
}
const recognise = async (it) => {
  await it.page.getByRole('tab', { name: it.t.ribbon.assessment, exact: true }).click();
  await it.page.getByRole('button', { name: new RegExp(`^(${it.t.exercises.short}|${it.t.exercises.action})`) }).first().click();
  await it.dialog.locator('li[data-written]').first().waitFor();
};
const confirm = (it) => it.dialog.getByRole('button', { name: it.t.exercises.confirm, exact: true }).click();
const printMenu = async (it, entry) => {
  await it.page.locator('.ne-strip').getByRole('button', { name: it.t.preview.print, exact: true }).click();
  await it.page.getByRole('menuitem', { name: entry, exact: true }).click();
  // A paper with something to check says so first: this one is printed as it is.
  const anyway = it.page.getByRole('button', { name: it.t.printCheck.anyway });
  await anyway.click({ timeout: 1500 }).catch(() => {});
};
/** The pupils' pages as they print, each one's words. */
const printed = async (it) => {
  await it.page.evaluate(() => { window.printed = undefined; });
  await printMenu(it, it.t.menu.print);
  await it.page.waitForFunction(() => window.printed);
  return it.page.evaluate(() => [...new DOMParser().parseFromString(window.printed, 'text/html').querySelectorAll('.ne-page')].map((page) => page.textContent));
};
const exported = async (it) => {
  const [download] = await Promise.all([it.page.waitForEvent('download'), printMenu(it, it.t.export.word)]);
  // What the copy changes is told over the sheet: read, and closed.
  await it.dialog.waitFor({ timeout: 1500 }).then(async () => { await it.page.keyboard.press('Escape'); await closed(it); }, () => {});
  return strFromU8(unzipSync(readFileSync(await download.path()))['word/document.xml']);
};
const marks = (paper) => paper.parts.map((part) => part.questions.map((q) => q.points));

const checks = {
  'a heading goes with its question and the tall diagram below': async (app) => {
    const paper = paperOf({
      parts: [{ id: 'science', title: 'La circulation', planned: 20, questions: [{ ...question, points: 20, lines: 0, prompt: 'Trace les flèches.' }] }],
      freeBlocks: [
        { id: 'before', ...gap, kind: 'text', paragraphs: Array.from({ length: 26 }, (_, n) => 'Phrase ' + n) },
        { id: 'heart', ...gap, partId: 'science', kind: 'image', src: PIXEL, width: 65, ratio: 1, align: 'center' },
      ],
    });
    const it = await start(app, server({ papers: { to: paper } }), 'to');
    try {
      const pages = await printed(it);
      assert.equal(pages.length, 2);
      assert.ok(pages[0].includes('Phrase 25'));
      assert.ok(pages[1].includes('La circulation') && pages[1].includes('Trace les flèches.'));
      const images = await it.page.evaluate(() => [...new DOMParser().parseFromString(window.printed, 'text/html')
        .querySelectorAll('.ne-page')].map((page) => page.querySelectorAll('img').length));
      assert.ok(images[1] > 0);
    } finally { await it.close(); }
  },
  /** Kept as a document: nothing becomes a question, and every exercise is edited where it is printed. */
  'the document kept, then its exercises': async (app) => {
    const school = server({ papers: { to: blank() } });
    const it = await start(app, school, 'to');
    const calls = sent(it);
    const to = () => school.papers.to;
    await choose(it);
    assert.equal(await pagesShown(it), 2);
    // The document is what a teacher gets unless they ask for more; nothing is saved while it is only shown.
    assert.ok(await it.dialog.locator('input[value=keepDocument]').isChecked());
    await fits(it, 'the import');
    await it.shot('word-open-import');
    assert.deepEqual([calls, to().freeBlocks], [[], []]);
    await submit(it);
    await it.saved(() => to().freeBlocks.length);
    assert.deepEqual(to().parts.flatMap((part) => part.questions), []);
    holds(wordsOf(to()), 'the import');
    const imported = structuredClone(to());

    await walk(it, to, 'douce');
    // Down to the last exercise, in Arabic, in a cell of its frame.
    await retype(it, FRAMED.asked[2], ' اشرح', to);
    const direct = await printed(it);
    assert.equal(direct.length, 2);
    holds(direct.join(''), 'the print');
    const copy = await exported(it);
    holds(copy.replace(/<[^>]+>/g, ''), 'the Word copy');
    assert.equal(copy.split('<a:blip ').length - 1, 2, 'the pictures of the Word copy');
    await it.shot('word-open-document');

    const before = structuredClone(to());
    await recognise(it);
    assert.equal(await it.dialog.locator('li[data-written]').count(), 10);
    const scoring = it.dialog.locator('[data-scoring]');
    await scoring.scrollIntoViewIfNeeded();
    assert.ok(await scoring.locator('input[name=paper-scores]').first().isChecked());
    assert.equal(await it.dialog.locator('[data-written-pages]').getAttribute('data-written-pages'), '2');
    await fits(it, 'the exercises');
    await it.shot('word-open-exercises');
    await confirm(it);
    await it.saved(() => to().parts.length === 2);
    assert.deepEqual(marks(to()), [[3, 3, 3, 3, 8], [0, 1, 1, 2, 6]]);
    assert.equal(to().header.scoring, 'part');
    holds(wordsOf(to()), 'the recognition');
    await closed(it);
    await it.shot('word-open-questions');

    // An Arabic question of a French paper: its letter at its own side, its marks in its own words, as on the printed copy.
    const asked = await it.page.locator('.ne-sheet [data-block^="ask:"], .ne-sheet [data-block]').filter({ hasText: FRAMED.asked[0] }).filter({ has: it.page.locator('[data-note]') }).first()
      .evaluate((words) => ({ direction: getComputedStyle(words).direction, letter: getComputedStyle(words, '::before').content, note: words.querySelector('[data-note]').dataset.note }));
    assert.deepEqual([asked.direction, asked.letter, asked.note], ['rtl', '"أ)"', '(1 ن)']);
    await walk(it, to, 'claire');
    await retype(it, FRAMED.asked[1], ' علل', to);
    const after = await printed(it);
    assert.equal(after.length, 2);
    holds(after.join(''), 'the print of the exercises');
    // Each name once, no second heading over it.
    assert.ok(!after.join('').includes('I. '), 'a heading of dots');
    assert.equal(after.join('').split(FRAMED.titles[0]).length, 2);
    const word = await exported(it);
    holds(word.replace(/<[^>]+>/g, ''), 'the Word copy of the exercises');
    assert.equal(word.split('<a:blip ').length - 1, 2, 'the pictures of the Word copy of the exercises');
    assert.ok(word.indexOf(FRAMED.columns[1]) < word.indexOf(FRAMED.columns[0]), 'the table to sort into is turned');

    // Apart: the exercises undone give back the document as it was, then the import the blank paper.
    const back = async (undone) => {
      for (let press = 0; press < 40 && !undone(await it.page.locator('.ne-sheet').first().innerText()); press++) { await step(it, it.t.undo); await it.page.waitForTimeout(100); }
    };
    await back((sheet) => sheet.includes('(3 points)'));
    await it.saved(() => !to().parts.length);
    assert.deepEqual(to().freeBlocks, before.freeBlocks);
    await back((sheet) => !sheet.includes('douce'));
    await it.saved(() => !wordsOf(to()).includes('douce'));
    assert.deepEqual(to().freeBlocks, imported.freeBlocks);
    await step(it, it.t.undo);
    await it.saved(() => !to().freeBlocks.length);
    assert.ok(calls.every((call) => call.startsWith('PUT /api/exams/to/paper')), calls.join());
    await it.close();
  },

  /** Asked for with the import: the same review, a change of its own; saved, and opened again as it was. */
  'its exercises found with the import': async (app) => {
    const school = server({ papers: { to: blank('local') } });
    const it = await start(app, school, 'to');
    const to = () => school.papers.to;
    await choose(it);
    await pagesShown(it);
    await it.dialog.locator('input[value=findExercises]').check();
    await submit(it);
    await it.dialog.locator('li[data-written]').first().waitFor();
    // One left as written, one worth more: it is the teacher's to say.
    const row = it.dialog.locator('li[data-written]').filter({ hasText: FRAMED.titles[2] }).first();
    await row.locator('input[inputmode=decimal]').fill('4');
    await it.dialog.locator('li[data-written]').filter({ hasText: FRAMED.titles[1] }).first().locator('input[type=checkbox]').first().uncheck();
    await confirm(it);
    await it.saved(() => to().parts.length === 2);
    assert.deepEqual(marks(to())[0], [3, 4, 3, 8]);
    holds(wordsOf(to()), 'the review');
    const shown = await printed(it);
    await it.close();
    const again = await start(app, school, 'to');
    assert.deepEqual(await printed(again), shown);
    await again.close();
  },

  /** Nothing of the paper changes unless the teacher says so. */
  'the paper kept when nothing is imported': async (app) => {
    const school = server({ papers: { to: own() } });
    const it = await start(app, school, 'to');
    const calls = sent(it);
    const before = structuredClone(school.papers.to);
    const untouched = async (what) => { await it.page.waitForTimeout(1200); assert.deepEqual([school.papers.to, calls], [before, []], what); assert.equal(await it.page.locator('.ne-sheet').getByText('Mon texte à moi.').count() > 0, true, what); };
    await choose(it);
    await pagesShown(it);
    await it.dialog.getByRole('button', { name: it.t.word.cancel, exact: true }).click();
    await closed(it);
    await untouched('cancelled');
    for (const [name, bytes, said] of [['texte.docx', Buffer.from('bonjour'), it.t.word.refused.notDocx], ['coupe.docx', FILE.subarray(0, FILE.length - 400), null]]) {
      await choose(it, bytes, name);
      const toast = said ? it.page.getByText(said).first() : it.page.getByText(new RegExp(`^(${Object.values(it.t.word.refused).map((each) => each.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})$`)).last();
      await toast.waitFor();
      assert.equal(await it.dialog.count(), 0);
      await untouched(name);
    }
    // Replacing asks first: refused, nothing is replaced.
    it.page.removeAllListeners('dialog');
    it.page.once('dialog', (dialog) => dialog.dismiss());
    await choose(it);
    await pagesShown(it);
    await it.dialog.locator('input[value=replace]').check();
    await submit(it);
    await untouched('not replaced');
    await it.close();
  },

  /** A picture the browser cannot read is told before the import, and the rest of the file still comes. */
  'a picture that cannot be read': async (app) => {
    const school = server({ papers: { to: blank() } });
    const it = await start(app, school, 'to');
    await choose(it, Buffer.from(framedPaper({ picture: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]) })));
    await it.dialog.locator('section[aria-live]').filter({ hasText: new RegExp(`${it.t.word.note.picture}|${it.t.word.note.pictureFormat}`.replace(/[()]/g, '\\$&')) }).waitFor();
    assert.deepEqual(school.papers.to.freeBlocks, []);
    await it.shot('word-open-picture');
    await submit(it);
    await it.saved(() => school.papers.to.freeBlocks.length);
    holds(wordsOf(school.papers.to), 'the import without its pictures');
    await it.close();
  },

  /** The import and the review on a phone, in both languages. */
  'on a phone': async (app) => {
    for (const lang of ['fr', 'ar']) {
      const school = server({ papers: { to: blank() } });
      const it = await start(app, school, 'to', lang, { width: 390, height: 844, touch: true });
      await choose(it);
      await pagesShown(it);
      await fits(it, `the import, ${lang}`);
      await it.dialog.locator('input[value=findExercises]').scrollIntoViewIfNeeded();
      await it.shot(`word-open-phone-${lang}`);
      await it.dialog.locator('input[value=findExercises]').check();
      await submit(it);
      await it.dialog.locator('li[data-written]').first().waitFor();
      await fits(it, `the exercises, ${lang}`);
      await it.shot(`word-open-phone-exercises-${lang}`);
      await confirm(it);
      await it.saved(() => school.papers.to.parts.length === 2);
      await it.close();
    }
  },
};

const asked = process.argv[2];
const chosen = Object.entries(checks).filter(([name]) => !asked || name.includes(asked));
try {
  const css = `${await styles()}\n${editorStyles()}`;
  for (const mode of ['development', 'production']) {
    const app = { css, source: await build(mode) };
    const results = await Promise.allSettled(chosen.map(([, check]) => check(app)));
    results.forEach((result, at) => { if (result.status === 'rejected') console.error(`✗ ${chosen[at][0]}\n`, result.reason); });
    const failed = results.filter((result) => result.status === 'rejected').length;
    if (failed) throw new Error(`${mode}: ${failed} failed`);
    console.log(`${mode}: passed`);
  }
} finally {
  await browser.close();
}
