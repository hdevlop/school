// Run with bun apps/dashboard/scripts/test-exam-suggestions.mjs [words of a check's name]
// F6 of the continuous editing plan: the exercises proposed by themselves while a paper is written, on the whole builder.
// SHOTS=<folder>: the screens. PART=1/2 and PART=2/2: half of the checks each, to run side by side.
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { browser, build, editorStyles, fits, gap, open, paperOf, question, server, styles } from './exam-builder-page.mjs';

const text = (id, paragraphs, more = {}) => ({ id, kind: 'text', ...gap, paragraphs, ...more });
const grid = { id: 'grid', kind: 'table', ...gap, rows: [['Mot', 'Sens'], ['', '']], align: ['left', 'left'], header: true };
const SAY = {
  fr: { intro: 'Lis bien les consignes.', one: ['Exercice 1 : Nombres (6 pts)', '1) Calcule : (2 pts)', '245 + 378 = ……', '2) Quelle est la capitale ?', 'a) Rabat', 'b) Paris'], two: ['Exercice 2 (4 pts)', '1) Observe la carte.', 'a) Cite deux villes.', 'b) Explique leur place.'], more: ' Encore', titles: ['Exercice 1 : Nombres', 'Exercice 2'] },
  ar: { intro: 'أقرأ التعليمات جيدا.', one: ['التمرين الأول : الأعداد (6 نقط)', '1- أحسب : (2 ن)', '245 + 378 = ……', '2- ما عاصمة المغرب ؟', 'أ) الرباط', 'ب) باريس'], two: ['التمرين الثاني (4 نقط)', '1- ألاحظ الخريطة.', 'أ) أذكر مدينتين.', 'ب) أفسر موقعهما.'], more: ' أيضا', titles: ['التمرين الأول : الأعداد', 'التمرين الثاني'] },
};
const written = (language) => paperOf({ freeBlocks: [text('one', [SAY[language].intro, '', ...SAY[language].one]), grid, text('two', SAY[language].two)] }, 10, language);

/** The builder on a paper of its own; `calls`: what leaves the page but its readings. */
async function start(app, paper, { language = 'fr', query = '', ...more } = {}) {
  const school = more.school ?? server({ papers: { c: paper }, marks: 10 });
  const it = await open(app, school, `id=c&document&lang=${language}${query}`, { ready: '.ne-sheet [data-block]', ...more });
  const calls = [];
  it.page.on('request', (request) => { if (request.method() !== 'GET') calls.push(`${request.method()} ${new URL(request.url()).pathname}`); });
  const words = it.t.suggestions;
  const chip = it.page.locator('[data-suggestions]');
  const card = it.page.getByRole('region', { name: words.title, exact: true });
  return Object.assign(it, {
    school, calls, words, chip, card, paper: () => school.papers.c, sheet: it.page.locator('.ne-sheet'),
    count: async (number) => { await it.page.waitForFunction((n) => (document.querySelector('[data-suggestions]')?.dataset.suggestions ?? '0') === String(n), number); },
    press: (name) => card.getByRole('button', { name, exact: true }),
    /** Long enough for a reading to have been made, had one been due. */
    rest: () => it.page.waitForTimeout(2600),
  });
}
const WAIT = 'paper-suggested-now';
const coloured = (it, name = WAIT) => it.page.evaluate((key) => [...(CSS.highlights.get(key) ?? [])].map(String), name);
const isColoured = (it, first) => it.page.waitForFunction(([key, words]) => String([...(CSS.highlights.get(key) ?? [])][0] ?? '') === words, [WAIT, first]);
/** Where the caret is: its paragraph's words and its place in them. */
const caret = (it) => it.page.evaluate(() => { const at = getSelection(); const node = at.focusNode; const line = (node?.nodeType === 1 ? node : node?.parentElement)?.closest('[data-paragraph]'); return line ? `${line.textContent}|${at.focusOffset}` : null; });
/** The caret at the end of a paragraph of the writing. */
async function writeAfter(it, words) {
  await it.sheet.locator('[data-paragraph]').filter({ hasText: words }).first().click();
  await it.page.keyboard.press('End');
}
const titles = (paper) => paper.parts.map(({ title }) => title);
const plain = (paper) => JSON.stringify(paper);

const CHECKS = [
  ...[['fr', 1366, 820, false], ['ar', 1366, 820, false], ['fr', 360, 640, true], ['ar', 390, 800, true], ['fr', 1366, 820, false, '&assessment']].map(([language, width, height, touch, query = '']) => [
    `found after a pause, shown, taken and taken back (${language}, ${width} px${query && ', in an assessment'})`, async (app) => {
      const say = SAY[language];
      const before = written(language);
      const it = await start(app, before, { language, width, height, touch, query });
      const act = (locator) => (touch ? locator.tap() : locator.click());
      await it.count(2);
      assert.deepEqual(it.calls, [], 'reading sends nothing');
      assert.equal(await it.card.count(), 0, 'nothing opens by itself');
      await act(it.chip);
      await it.card.getByText(say.titles[0], { exact: true }).waitFor();
      await isColoured(it, say.one[0]);
      // Its exact words, and those of the other one apart.
      assert.deepEqual(await coloured(it), say.one);
      assert.deepEqual(await coloured(it, 'paper-suggested'), say.two);
      await fits(it, `suggestion ${language} ${width}`);
      const [card, view] = [await it.card.boundingBox(), it.page.viewportSize()];
      assert.ok(card.x >= 0 && card.x + card.width <= view.width && card.y + card.height <= view.height, 'the card is on the screen');
      await it.shot(`f6-${language}-${width}`);
      await act(it.press(it.words.next));
      await isColoured(it, say.two[0]);
      await act(it.press(it.words.previous));
      await isColoured(it, say.one[0]);
      assert.deepEqual(it.calls, [], 'looking sends nothing');

      await act(it.press(it.words.accept));
      await it.saved(() => it.paper().parts.length === 1);
      assert.deepEqual(titles(it.paper()), [say.titles[0]]);
      assert.deepEqual(it.paper().parts[0].questions.map(({ type, points }) => [type, points]), [['operations', 2], ['mcq', 4]]);
      // The other one is next, and all that was not taken is as written.
      await it.card.getByText(say.titles[1], { exact: true }).waitFor();
      assert.deepEqual(it.paper().freeBlocks.map(({ id }) => id).slice(-2), ['grid', 'two']);
      assert.deepEqual(it.paper().freeBlocks.at(-1).paragraphs, say.two);
      // The writing it came from is a version to go back to, as before any conversion.
      assert.deepEqual(it.school.versions.c.map(({ reason, paper }) => [reason, paper.parts.length]), [['convert', 0]]);
      assert.ok(it.calls.every((call) => call.startsWith(`PUT /api/${query ? 'assessments' : 'exams'}/`)), it.calls.join());
      await it.shot(`f6-${language}-${width}-taken`);
      // One step: the writing is back, and found again.
      await act(it.page.getByRole('button', { name: it.t.undo, exact: true }).last());
      await it.saved(() => it.paper().parts.length === 0);
      assert.deepEqual(it.paper().freeBlocks, before.freeBlocks);
      await it.count(2);
      // Both, one after the other: each begins at 1.
      for (const left of [1, 0]) { await act(it.press(it.words.accept)); await it.count(left); }
      assert.equal(await it.card.count(), 0);
      await it.saved(() => it.paper().parts.length === 2);
      assert.deepEqual(titles(it.paper()), say.titles);
      assert.equal(it.paper().header.numbering, 'part');
      await it.rest();
      assert.equal(await it.chip.count(), 0, 'nothing is found twice');
      await it.close();
    }]),

  ['typing: the caret stays, and only the typing is saved', async (app) => {
    const it = await start(app, paperOf({ freeBlocks: [text('t', ['Lis bien.', 'Exercice 1'])] }, 10));
    await writeAfter(it, 'Exercice 1');
    await it.rest();
    assert.equal(await it.chip.count(), 0, 'a title alone is no exercise yet');
    await it.page.keyboard.press('Enter');
    await it.page.keyboard.type('1) Explique pourquoi.');
    const at = await caret(it);
    await it.count(1);
    assert.equal(await caret(it), at);
    await it.saved(() => plain(it.paper()).includes('Explique pourquoi.'));
    const saves = it.calls.length;
    // Opened with the mouse: the next letters still go where the teacher was.
    await it.chip.click();
    await it.card.waitFor();
    assert.equal(await caret(it), at);
    await it.page.keyboard.type(' Donne un exemple.');
    await it.saved(() => plain(it.paper()).includes('Explique pourquoi. Donne un exemple.'));
    assert.ok(it.calls.length > saves && it.calls.every((call) => call.startsWith('PUT') && call.endsWith('/paper')), it.calls.join());
    // One Ctrl+Z takes the typing back, no step of the suggestions in between.
    await it.page.keyboard.press('Control+z');
    await it.saved(() => !plain(it.paper()).includes('Donne un exemple.'));
    await it.close();
  }],

  ['words changed since they were read are not taken', async (app) => {
    const it = await start(app, written('fr'));
    await it.count(2);
    await it.chip.click();
    await isColoured(it, SAY.fr.one[0]);
    // Typed, then taken at once, before it is read again.
    await writeAfter(it, 'Quelle est la capitale ?');
    await it.page.keyboard.type(' Écris-la.');
    await it.press(it.words.accept).click();
    await it.page.getByText(it.words.changed).waitFor();
    assert.equal(it.paper().parts.length, 0);
    await it.press(it.words.accept).click();
    await it.saved(() => it.paper().parts.length === 1);
    assert.ok(plain(it.paper().parts[0]).includes('Quelle est la capitale ? Écris-la.'));
    await it.close();
  }],

  ['put away: nothing is saved, not proposed again after a reload, until its words change', async (app) => {
    const before = written('fr');
    const school = server({ papers: { c: before }, marks: 10 });
    const it = await start(app, before, { school });
    await it.count(2);
    await it.chip.click();
    await it.press(it.words.ignore).click();
    await it.count(1);
    await it.card.getByText('Exercice 2', { exact: true }).waitFor();
    await it.press(it.words.keepAll).click();
    await it.count(0);
    assert.equal(await it.card.count(), 0);
    assert.deepEqual([it.calls, it.paper()], [[], before]);
    const kept = await it.page.evaluate(() => JSON.stringify(localStorage));
    assert.ok(kept.includes('suggestions') && !/Observe|capitale|Nombres/.test(kept), 'the words are not kept');
    const again = await start(app, before, { school, device: it.context });
    await again.rest();
    assert.equal(await again.chip.count(), 0);
    // More under it does not bring it back, its first question changed does.
    await writeAfter(again, 'Explique leur place.');
    await again.page.keyboard.press('Enter');
    await again.page.keyboard.type('2) Trace la route.');
    await again.rest();
    assert.equal(await again.chip.count(), 0);
    await writeAfter(again, 'Observe la carte.');
    await again.page.keyboard.type(' Regarde bien.');
    await again.count(1);
    await again.close();
  }],

  ['opened to change: that exercise alone is ticked', async (app) => {
    const it = await start(app, written('fr'));
    await it.count(2);
    await it.chip.click();
    await it.press(it.words.next).click();
    await isColoured(it, SAY.fr.two[0]);
    await it.press(it.words.change).click();
    const list = it.dialog.locator('li[data-written]');
    await list.first().waitFor();
    const ticked = await list.evaluateAll((all) => all.map((row) => row.querySelector('input[type=checkbox]').checked));
    assert.deepEqual(ticked, [false, false, false, true, true, true, true]);
    await it.shot('f6-change');
    // Its keys are its own: Ctrl+S saves nothing under it.
    await it.page.keyboard.press('Control+s');
    assert.deepEqual(it.calls, []);
    await list.last().locator('input[type=checkbox]').first().uncheck();
    await it.dialog.getByRole('button', { name: it.t.exercises.confirm, exact: true }).click();
    await it.saved(() => it.paper().parts.length === 1);
    assert.deepEqual([titles(it.paper()), it.paper().parts[0].questions.length], [['Exercice 2'], 2]);
    await it.close();
  }],

  ['turned off, and on again where exercises are recognised', async (app) => {
    const before = written('fr');
    const school = server({ papers: { c: before }, marks: 10 });
    const it = await start(app, before, { school });
    await it.count(2);
    await it.chip.click();
    await it.press(it.words.off).click();
    await it.count(0);
    const again = await start(app, before, { school, device: it.context });
    await again.rest();
    assert.equal(await again.chip.count(), 0);
    await again.page.locator('.ne-ribbon').getByRole('tab', { name: again.t.ribbon.assessment, exact: true }).click();
    await again.page.locator('.ne-ribbon .ne-panel').getByRole('button', { name: again.t.exercises.action, exact: true }).click();
    await again.dialog.getByRole('checkbox', { name: new RegExp(`^${again.words.on}`) }).check();
    await again.page.keyboard.press('Escape');
    await again.count(2);
    assert.deepEqual([it.calls, again.calls], [[], []]);
    await again.close();
  }],

  ['with the keyboard alone', async (app) => {
    const it = await start(app, written('fr'));
    await it.count(2);
    const focused = () => it.page.evaluate(() => document.activeElement?.textContent ?? '');
    await it.chip.focus();
    await it.page.keyboard.press('Enter');
    await it.card.waitFor();
    assert.equal(await focused(), it.words.accept);
    await it.page.keyboard.press('Escape');
    await it.card.waitFor({ state: 'detached' });
    await it.page.waitForFunction(() => document.activeElement?.closest('.ne-sheet'));
    assert.deepEqual(it.calls, []);
    await it.chip.focus();
    await it.page.keyboard.press('Enter');
    await it.page.keyboard.press('Enter');
    await it.saved(() => it.paper().parts.length === 1);
    await it.card.getByText('Exercice 2', { exact: true }).waitFor();
    assert.equal(await focused(), it.words.accept);
    await it.page.keyboard.press('Enter');
    await it.saved(() => it.paper().parts.length === 2);
    await it.page.waitForFunction(() => document.activeElement?.closest('.ne-sheet'));
    await it.close();
  }],

  ['a question made ordinary writing again is not proposed at once', async (app) => {
    const it = await start(app, paperOf({ parts: [{ id: 'p', title: 'Partie', planned: 0, questions: [{ ...question, id: 'a', prompt: 'Exercice 1 : Explique pourquoi.' }, { ...question, id: 'b', prompt: 'La suite.' }] }] }, 10));
    await it.sheet.locator('[data-block="ask:a"] [data-paragraph]').first().click();
    await it.page.keyboard.press('Escape');
    await it.page.locator('.ne-ribbon').getByRole('tab', { name: it.t.ribbon.assessment, exact: true }).click();
    const panel = it.page.locator('.ne-ribbon .ne-panel');
    const tool = panel.getByRole('button', { name: it.t.detach.action, exact: true });
    for (const folded of await panel.locator('.ne-group[data-folded] > button').all()) { if (await tool.count()) break; await folded.click(); }
    await tool.click();
    await it.saved(() => plain(it.paper().freeBlocks).includes('Explique pourquoi.'));
    await it.rest();
    assert.equal(await it.chip.count(), 0);
    // It could have been: on another computer, where nobody took it apart, it is.
    const other = await start(app, it.paper(), { school: it.school });
    await other.count(1);
    await other.close();
    await it.close();
  }],

  ['a Word file brought in: found without AI, taken or left', async (app) => {
    const it = await start(app, paperOf({}, 10));
    const body = [...SAY.fr.one, ...SAY.fr.two].map((words) => `<w:p><w:r><w:t>${words}</w:t></w:r></w:p>`).join('');
    const buffer = Buffer.from(zipSync({ '[Content_Types].xml': strToU8('<Types/>'), 'word/document.xml': strToU8(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`) }));
    await it.page.getByRole('button', { name: it.t.ribbon.file, exact: true }).click();
    const [chooser] = await Promise.all([it.page.waitForEvent('filechooser'), it.page.getByRole('menuitem', { name: it.t.word.menu, exact: true }).click()]);
    await chooser.setFiles({ name: 'essai.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer });
    await it.count(2);
    await it.saved(() => it.paper().freeBlocks.length > 0);
    assert.equal(it.paper().parts.length, 0);
    assert.ok(it.calls.every((call) => call.endsWith('/paper')), it.calls.join());
    await it.chip.click();
    await it.press(it.words.accept).click();
    await it.saved(() => it.paper().parts.length === 1);
    assert.ok(plain(it.paper().freeBlocks).includes('Explique leur place.'));
    await it.close();
  }],

  ['a long paper: reading it never stops the typing', async (app) => {
    const many = Array.from({ length: 12 }, (_, at) => [`Exercice ${at + 1} (4 pts)`, ...Array.from({ length: 6 }, (_, q) => [`${q + 1}) Explique pourquoi la réponse ${q} est juste.`, 'a) Cite un exemple.', 'b) Explique ton choix.']).flat()]).flat();
    const slowest = {};
    for (const on of [false, true]) {
      const it = await start(app, paperOf({ freeBlocks: [text('t', ['Lis bien.', ...many])] }, 48), { init: on ? undefined : () => localStorage.setItem('sms.examPaper.suggestions.off', '1') });
      if (on) await it.count(12); else await it.rest();
      await writeAfter(it, 'Lis bien.');
      await it.page.evaluate(() => { window.long = []; new PerformanceObserver((list) => window.long.push(...list.getEntries().map(({ duration }) => Math.round(duration)))).observe({ type: 'longtask' }); });
      await it.page.keyboard.type(' Ne te presse pas, relis ta copie avant de la rendre.', { delay: 60 });
      const typing = await it.page.evaluate(() => window.long.splice(0));
      await it.rest();
      slowest[on ? 'on' : 'off'] = [typing, await it.page.evaluate(() => window.long)].map((all) => Math.max(0, ...all));
      assert.equal(await it.chip.count(), on ? 1 : 0);
      assert.ok((await caret(it)).startsWith('Lis bien. Ne te presse pas, relis ta copie avant de la rendre.'));
      await it.close();
    }
    console.log(`      longest task while typing, then at rest (ms): off ${slowest.off.join(', ')}; on ${slowest.on.join(', ')}`);
  }],

  ['a paper only read, and an ordinary list, propose nothing', async (app) => {
    const read = await start(app, written('fr'), { query: '&read' });
    await read.rest();
    assert.equal(await read.chip.count(), 0);
    const list = await start(app, paperOf({ freeBlocks: [text('t', ['Matériel :', '1) une règle', '2) un compas', 'Date : 12/05/2026', 'x/2'])] }, 10));
    await list.rest();
    assert.equal(await list.chip.count(), 0);
    await read.close();
    await list.close();
  }],
];

const asked = process.argv.slice(2).join(' ');
const [share, shares] = (process.env.PART ?? '1/1').split('/').map(Number);
const chosen = CHECKS.filter(([name], index) => index % shares === share - 1 && asked.split('|').some((words) => name.includes(words)));
let failed = chosen.length ? 0 : 1;
if (failed) console.error(`No check is named « ${asked} »`);
try {
  const app = { css: `${await styles()}\n${editorStyles()}`, source: await build('production') };
  // Three at a time: with more at once a slow computer makes one time out.
  const left = [...chosen];
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let next = left.shift(); next; next = left.shift()) {
      const [name, run] = next;
      await run(app).then(() => console.log(`ok    ${name}`), (error) => { failed++; console.log(`FAIL  ${name}\n${String(error.stack ?? error).slice(0, 700)}`); });
    }
  }));
} finally { await browser.close(); }
console.log(failed ? `${failed} failed` : 'passed');
process.exitCode = failed ? 1 : 0;
