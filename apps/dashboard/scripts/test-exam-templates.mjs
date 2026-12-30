// Run with bun apps/dashboard/scripts/test-exam-templates.mjs [words of a check's name]
// F8 of the continuous editing plan: a template put in the middle of a styled paragraph, or given the words selected,
// and saved writing or a saved exercise put on another paper. SHOTS=<folder>: the screens.
import assert from 'node:assert/strict';
import { browser, build, editorStyles, fits, gap, open, paperOf, PIXEL, question, server, styles } from './exam-builder-page.mjs';

const app = { css: `${await styles()}\n${editorStyles()}`, source: await build(process.env.MODE ?? 'production') };
const header = { ...paperOf({}).header, kind: 'continuous', showPoints: true };
const text = (id, paragraphs, more = {}) => ({ id, kind: 'text', ...gap, paragraphs, ...more });
const papers = () => ({
  styled: paperOf({ header, freeBlocks: [
    text('w', ['Avant', 'Lis bien le texte', 'Fin'], { runs: [{ start: 6, end: 23, bold: true, color: 'c00000' }], layout: [{ index: 1, align: 'center' }] }),
    { id: 'l', kind: 'lines', ...gap, count: 3, ruling: 'dotted' },
  ] }),
  arabic: paperOf({ header, freeBlocks: [text('w', ['اقرأ النص جيدا'])] }, 20, 'ar'),
});
const entry = (id, title, content) => ({ id, title, shared: true, mine: false, kind: content.exercise ? 'exercise' : 'selection', type: null, subjectId: null, level: '', language: 'fr', points: 2, question: null, exercise: null, selection: null, template: null, ...content });

async function start(id, options = {}) {
  const school = server({ papers: papers(), bank: options.bank });
  const init = () => { if (window !== window.top) window.print = () => { (window.top.printed ??= []).push(document.body.innerText); window.dispatchEvent(new Event('afterprint')); }; };
  const it = await open(app, school, `document&id=${id}${options.query ?? ''}`, { ready: '.ne-sheet [data-block]', init, ...options });
  await it.page.waitForTimeout(300);
  const sheet = it.page.locator('.ne-sheet');
  return Object.assign(it, {
    school, sheet, paper: () => school.papers[id], questions: () => school.papers[id].parts.flatMap((part) => part.questions),
    texts: () => school.papers[id].freeBlocks.filter((block) => block.kind === 'text').map((block) => block.paragraphs),
    tab: (name) => it.page.locator('.ne-ribbon').getByRole('tab', { name, exact: true }).click(),
    tool: (name) => it.page.locator('.ne-ribbon .ne-panel').getByRole('button', { name, exact: true }).click(),
    card: (type) => it.dialog.getByRole('button', { name: it.t.typePicker.descriptions[type] }).click(),
    until: async (check) => { try { await it.saved(check); } catch { await it.shot('FAIL'); throw new Error(`not saved: ${check}\n${JSON.stringify(school.papers[id]).slice(0, 1800)}`); } },
  });
}
/** Words of a text selected, or the caret put after them. */
async function choose(it, words, caret = false) {
  const box = await it.sheet.evaluate((sheet, wanted) => {
    const walker = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const from = node.data.indexOf(wanted);
      if (from < 0) continue;
      node.parentElement.scrollIntoView({ block: 'center' });
      const range = document.createRange();
      const edge = (offset) => { range.setStart(node, offset - (offset ? 1 : 0)); range.setEnd(node, offset + (offset ? 0 : 1)); const at = range.getBoundingClientRect(); return { x: offset ? at.right - 0.5 : at.left + 0.5, y: (at.top + at.bottom) / 2 }; };
      return [edge(from), edge(from + wanted.length)];
    }
    throw new Error(`no ${wanted}`);
  }, words);
  if (caret) { await it.page.mouse.click(box[1].x, box[1].y); return; }
  await it.page.mouse.move(box[0].x, box[0].y);
  await it.page.mouse.down();
  await it.page.mouse.move(box[1].x, box[1].y, { steps: 6 });
  await it.page.mouse.up();
}
async function printed(it, name) {
  const { page, t } = it;
  await page.waitForFunction(() => !document.querySelector('[role=menu], [role=dialog]'));
  const before = await page.evaluate(() => window.printed?.length ?? 0);
  await page.locator('.ne-strip').getByRole('button', { name: t.preview.print, exact: true }).click();
  await page.getByRole('menuitem', { name, exact: true }).click();
  const sent = page.waitForFunction((n) => (window.printed?.length ?? 0) > n, before);
  const anyway = it.dialog.getByRole('button', { name: t.printCheck.anyway, exact: true }).or(it.dialog.getByRole('button', { name: t.printCheck.anywayKey, exact: true }));
  if (await Promise.race([anyway.waitFor().then(() => true, () => false), sent.then(() => false)])) await anyway.click();
  await sent;
  return page.evaluate(() => window.printed.at(-1));
}

const CHECKS = [
  ['a template in the middle of a styled paragraph: edited, undone and done again, both halves kept', async () => {
    const it = await start('styled');
    const before = structuredClone(it.paper());
    await choose(it, 'Lis bien', true);
    await it.tool(it.t.toolbar.question);
    assert.equal(await it.dialog.getByRole('status').count(), 0);
    // The common ones, then the others: every type once.
    const names = await it.dialog.locator('h4').evaluate((title) => [title.previousElementSibling, title.nextElementSibling].map((grid) => grid.querySelectorAll('button').length));
    assert.deepEqual(names, [10, 7], 'nine templates and the reading text, then seven');
    await it.dialog.getByText(it.t.part.otherTypes, { exact: true }).waitFor();
    await fits(it, 'picker');
    await it.shot('picker');
    await it.card('mcq');
    // Its instruction is selected: what is typed takes its place.
    await it.page.waitForFunction(() => getSelection().toString().length > 3);
    await it.page.keyboard.type('Coche la capitale');
    await it.until(() => it.questions()[0]?.prompt === 'Coche la capitale');
    const blocks = it.paper().freeBlocks;
    assert.deepEqual(it.texts(), [['Avant', 'Lis bien'], [' le texte', 'Fin']]);
    assert.deepEqual(blocks[0].runs, [{ start: 6, end: 14, bold: true, color: 'c00000' }]);
    assert.deepEqual(blocks[1].runs, [{ start: 0, end: 9, bold: true, color: 'c00000' }]);
    assert.deepEqual([blocks[0].layout, blocks[1].layout], [[{ index: 1, align: 'center' }], [{ index: 0, align: 'center' }]]);
    assert.deepEqual([blocks[2].id, blocks[2].count], ['l', 3]);
    await it.shot('inserted');
    // What is not filled in prints no hint.
    const copy = await printed(it, it.t.menu.print);
    assert.ok(copy.includes('Coche la capitale') && !copy.includes(it.t.onPaper.titleHere) && !copy.includes(it.t.onPaper.answerHere), copy);
    const edited = structuredClone(it.paper());
    for (let step = 0; step < 6 && it.questions().length; step++) { await it.page.keyboard.press('Control+z'); await it.page.waitForTimeout(900); }
    await it.until(() => !it.questions().length);
    assert.deepEqual(it.paper().freeBlocks, before.freeBlocks);
    for (let step = 0; step < 6 && it.questions()[0]?.prompt !== 'Coche la capitale'; step++) { await it.page.keyboard.press('Control+y'); await it.page.waitForTimeout(900); }
    await it.until(() => it.questions()[0]?.prompt === 'Coche la capitale');
    assert.deepEqual(it.paper().freeBlocks, edited.freeBlocks);
    await it.close();
  }],
  ['words selected go into the template, seen first; cancelled, nothing changes', async () => {
    const it = await start('styled');
    const before = structuredClone(it.paper());
    await choose(it, 'le texte');
    await it.tool(it.t.toolbar.question);
    await it.dialog.getByText(it.t.typePicker.selected).waitFor();
    await it.shot('picker-selected');
    await it.card('matching');
    await it.dialog.getByRole('radio', { name: it.t.types.matching, checked: true }).waitFor();
    await fits(it, 'convert');
    await it.shot('selected-preview');
    await it.dialog.getByRole('button', { name: it.t.convert.cancel, exact: true }).click();
    await it.page.waitForTimeout(1200);
    assert.deepEqual(it.paper(), before);
    await choose(it, 'le texte');
    await it.tool(it.t.toolbar.question);
    await it.card('matching');
    await it.dialog.getByRole('button', { name: it.t.convert.confirm, exact: true }).click();
    await it.until(() => it.questions()[0]?.type === 'matching');
    assert.equal(it.questions()[0].prompt, 'le texte');
    assert.equal(it.questions()[0].pairs.length, 3);
    assert.deepEqual(it.texts().flat().map((each) => each.trim()), ['Avant', 'Lis bien', 'Fin']);
    await it.page.keyboard.press('Control+z');
    await it.until(() => !it.questions().length);
    assert.deepEqual(it.paper().freeBlocks, before.freeBlocks);
    await it.close();
  }],
  ['saved writing with a picture and answer lines goes after the paragraph selected in, none replaced, and an exercise brings its correction', async () => {
    const image = { kind: 'image', src: PIXEL, width: 60, ratio: 1, align: 'center' };
    const selection = { blocks: [text('s1', ['Observe la photo']), { id: 's2', ...gap, ...image }, { id: 's3', kind: 'lines', ...gap, count: 4, ruling: 'dotted' }] };
    const exercise = { part: { id: 'e', title: 'La cellule', planned: 0, questions: [{ ...question, id: 'eq', prompt: 'Nomme la partie', points: 2, expected: 'Le noyau' }] },
      text: null, blocks: [{ id: 'ei', ...image, partId: 'e', beforeQuestionId: 'eq' }, { id: 'el', kind: 'lines', partId: 'e', beforeQuestionId: null, count: 2, ruling: 'dotted' }] };
    const bank = [entry('bank1', 'La photo', { selection }), entry('bank2', 'La cellule', { exercise })];
    const it = await start('styled', { bank });
    const kept = structuredClone(bank);
    await choose(it, 'Lis bien');
    await it.tool(it.t.toolbar.question);
    await it.dialog.getByText(it.t.bank.tabBank, { exact: true }).click();
    await it.dialog.getByRole('button', { name: /La photo/ }).click();
    await it.dialog.getByRole('button', { name: it.t.bank.insert, exact: true }).click();
    await it.until(() => it.paper().freeBlocks.length === 5);
    assert.deepEqual(it.paper().freeBlocks.map((block) => block.kind), ['text', 'image', 'lines', 'text', 'lines']);
    assert.deepEqual(it.texts(), [['Avant', 'Lis bien le texte', 'Observe la photo'], ['Fin']]);
    await it.page.keyboard.press('Control+z');
    await it.until(() => it.paper().freeBlocks.length === 2);
    await it.page.keyboard.press('Control+y');
    await it.until(() => it.paper().freeBlocks.length === 5);
    await it.tool(it.t.toolbar.question);
    await it.dialog.getByText(it.t.bank.tabBank, { exact: true }).click();
    await it.dialog.getByRole('button', { name: /La cellule/ }).click();
    await it.dialog.getByRole('button', { name: it.t.bank.insertExercise, exact: true }).click();
    await it.until(() => it.questions()[0]?.expected === 'Le noyau');
    const ids = JSON.stringify(it.paper());
    for (const id of ['s1', 's2', 's3', 'eq', 'ei', 'el']) assert.ok(!ids.includes(`"id":"${id}"`), id);
    assert.deepEqual(it.paper().freeBlocks.filter((block) => block.partId === it.paper().parts[0].id).map((block) => block.kind), ['image', 'lines']);
    assert.ok(!(await printed(it, it.t.menu.print)).includes('Le noyau'));
    assert.deepEqual(it.school.bank, kept, 'what is saved is unchanged');
    await it.close();
  }],
  ['the picker on a phone and in Arabic stays on the screen', async () => {
    const it = await start('arabic', { width: 390, height: 780, touch: true, query: '&lang=ar' });
    await it.sheet.locator('[data-block]').filter({ hasText: 'اقرأ' }).first().tap();
    const button = it.page.getByRole('button', { name: it.t.toolbar.question, exact: true }).first();
    if (!await button.isVisible()) await it.page.getByRole('button', { name: it.t.ribbon.insert ?? '', exact: true }).first().click();
    await button.click();
    await it.dialog.getByText(it.t.part.otherTypes, { exact: true }).waitFor();
    assert.equal(await it.dialog.evaluate((box) => getComputedStyle(box).direction), 'rtl');
    await fits(it, 'phone');
    await it.shot('phone-ar');
    await it.card('short_answer');
    await it.until(() => it.questions().length === 1);
    await it.close();
  }],
];

const wanted = process.argv.slice(2).join(' ');
const queue = CHECKS.filter(([name]) => wanted.split('|').some((words) => name.includes(words)));
let failed = queue.length ? 0 : 1;
if (failed) console.error(`No check is named « ${wanted} »`);
try {
  // Three at a time: with more at once a slow computer makes one time out.
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [name, run] = next;
      await run().then(() => console.log(`ok    ${name}`), (error) => { failed++; console.log(`FAIL  ${name}\n${String(error.stack ?? error).slice(0, 900)}`); });
    }
  }));
} finally { await browser.close(); }
console.log(failed ? `${failed} failed` : 'passed');
process.exitCode = failed ? 1 : 0;
