// Run with bun apps/dashboard/scripts/test-exam-document.mjs [words of a check's name]
// E11 of the reusable editor plan, step 3: the whole builder with the paper in najm-editor. A question is chosen, typed
// and set where it stands, in its panel and from the ribbon; what is put on the paper goes where the teacher is; each
// is one step to undo. SHOTS=<folder>: the screens.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { BASELINE } from '../tests/features/Exams/baseline/papers.ts';
import { browser, build, fits, gap, open, paperOf, question, server, styles } from './exam-builder-page.mjs';

const css = `${await styles()}\n${readFileSync(createRequire(import.meta.url).resolve('najm-editor/styles.css'), 'utf8')}`;
const app = { css, source: await build(process.env.MODE ?? 'production') };

const text = (id, place, ...paragraphs) => ({ id, kind: 'text', ...place, paragraphs });
const q = (id, type, prompt, more = {}) => ({ ...question, id, type, prompt, ...more });
const papers = () => ({
  ...Object.fromEntries(['mixed', 'old', 'bilingual'].map((name) => [name, structuredClone(BASELINE[name].paper)])),
  blank: paperOf({}),
  kinds: paperOf({
    freeBlocks: [text('intro', gap, 'Bonjour à tous'), text('mid', { partId: 'p', beforeQuestionId: 'two' }, 'Un mot entre deux')],
    parts: [{ id: 'p', title: 'Partie', planned: 0, questions: [
      q('one', 'short_answer', 'Première question'), q('two', 'short_answer', 'Deuxième question'),
      q('sort', 'classify', 'Classe les mots', { table: { columns: ['Fruits', 'Légumes'], rows: [['pomme', 'navet']] } }),
      q('draw', 'figure', 'Trace un carré'),
      q('prob', 'problem', 'Un problème', { pairs: [{ id: 'r1', left: 'Combien ?', right: '' }, { id: 'r2', left: '', right: '', box: true }] }),
    ] }],
  }),
});

async function start(query, options) {
  const school = server({ papers: papers(), marks: query.startsWith('id=kinds') ? 5 : 20 });
  const it = await open(app, school, `document&${query}`, { ready: '.ne-sheet .ne-extension', ...options });
  const { page, t } = it;
  const id = new URLSearchParams(query).get('id');
  const sheet = page.locator('.ne-sheet');
  await page.waitForTimeout(200);
  return Object.assign(it, {
    school, sheet,
    panel: page.locator('[data-builder-panel]'),
    paper: () => school.papers[id],
    questions: () => school.papers[id].parts.flatMap((part) => part.questions),
    block: (words) => sheet.locator('.ne-extension[data-type="school.question"]', { hasText: words }),
    words: (words) => sheet.locator('.ne-text', { hasText: words }).first(),
    /** Clicks a question beside its words: chosen, nothing typed in it. */
    choose: async (words) => { await it.block(words).locator('.num').first().click(); },
    tab: (name) => page.locator('.ne-ribbon').getByRole('tab', { name, exact: true }).click(),
    tool: (name) => page.locator('.ne-ribbon .ne-panel').getByRole('button', { name, exact: true }).click(),
    until: async (check, said) => { try { await it.saved(check); } catch { throw new Error(`not saved: ${said ?? check}\n${JSON.stringify(school.papers[id]).slice(0, 1500)}`); } },
    t,
  });
}
const prompts = (it) => it.questions().map((each) => each.prompt.split('\n')[0]);

const CHECKS = [
  ['a click opens the question beside the paper and types in it where it stands', 'id=kinds', async (it) => {
    await it.block('Première').getByText('Première question').click();
    await it.panel.waitFor();
    await it.page.keyboard.press('End');
    await it.page.keyboard.type(' bis');
    await it.words('Bonjour').click();
    await it.until(() => prompts(it)[0] === 'Première question bis');
    // The words clicked: the question is let go, its panel with it.
    await it.panel.waitFor({ state: 'detached' });
    await it.page.keyboard.press('Control+z');
    await it.until(() => prompts(it)[0] === 'Première question');
  }],
  ['its form changes the paper as it is typed in, and keeps the keyboard', 'id=kinds', async (it) => {
    await it.choose('Première');
    const field = it.panel.locator('textarea').first();
    await field.fill('Une autre question');
    await it.block('Une autre question').waitFor();
    await field.press('End');
    await it.page.keyboard.type(' ?', { delay: 60 });
    await it.until(() => prompts(it)[0] === 'Une autre question ?');
    assert.equal(await field.evaluate((element) => element === document.activeElement), true);
    // Another question: the same panel, on that one.
    await it.choose('Deuxième');
    await it.page.waitForFunction(() => document.querySelector('[data-builder-panel] textarea')?.value.startsWith('Deuxième'));
    // Closed, then opened again by a click on the question still chosen.
    await it.panel.getByRole('button', { name: it.t.panel.close }).click();
    await it.panel.waitFor({ state: 'detached' });
    await it.choose('Deuxième');
    await it.panel.waitFor();
  }],
  ['a new question goes where the teacher writes, its instruction ready to replace', 'id=kinds', async (it) => {
    await it.words('Un mot').click();
    await it.page.keyboard.press('Home');
    for (let at = 0; at < 6; at++) await it.page.keyboard.press('ArrowRight');
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.toolbar.question);
    await it.shot('types');
    await it.dialog.getByRole('button', { name: it.t.types.short_answer }).first().click();
    await it.panel.waitFor();
    await it.page.waitForTimeout(150);
    await it.page.keyboard.type('Nouvelle');
    await it.until(() => prompts(it)[1] === 'Nouvelle', 'between the two');
    const written = it.paper().freeBlocks.filter((block) => block.partId === 'p');
    assert.deepEqual(written.map(({ beforeQuestionId, paragraphs }) => [beforeQuestionId === 'two' ? 'two' : 'new', paragraphs]), [['new', ['Un mot']], ['two', [' entre deux']]]);
    await it.shot('inserted');
  }],
  ['with a question chosen, a new one goes after it, and a sub-question under it', 'id=kinds', async (it) => {
    await it.choose('Deuxième');
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.toolbar.question);
    await it.dialog.getByRole('button', { name: it.t.types.true_false }).first().click();
    await it.until(() => it.questions()[2]?.type === 'true_false');
    await it.choose('Deuxième');
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.ribbon.addSub);
    await it.dialog.getByRole('button', { name: it.t.types.short_answer }).first().click();
    await it.until(() => it.questions()[2]?.sub === true && it.questions()[3].type === 'true_false');
  }],
  ['the ribbon moves, copies and deletes the question chosen, each one step', 'id=kinds', async (it) => {
    const first = prompts(it);
    await it.choose('Première');
    await it.tool(it.t.onPaper.moveDown);
    await it.until(() => prompts(it)[1] === 'Première question');
    // Still the one chosen: moved again, back up.
    await it.tool(it.t.onPaper.moveUp);
    await it.until(() => prompts(it)[0] === 'Première question');
    await it.tool(it.t.actions.duplicate);
    await it.until(() => prompts(it).filter((prompt) => prompt === 'Première question').length === 2);
    await it.tab(it.t.toolbar.question);
    await it.tool(it.t.actions.deleteQuestion);
    await it.until(() => prompts(it).length === first.length);
    await it.words('Bonjour').click();
    await it.page.keyboard.press('Control+z');
    await it.until(() => prompts(it).length === first.length + 1);
    await it.page.keyboard.press('Control+z');
    await it.until(() => prompts(it).length === first.length);
    await it.page.keyboard.press('Control+y');
    await it.until(() => prompts(it).length === first.length + 1);
  }],
  ['a figure, a table and a problem are set on the paper itself', 'id=kinds', async (it) => {
    // The table chosen first, as on the builder's own paper; then its words.
    await it.choose('Classe');
    await it.block('Classe').locator('table .ed').first().click();
    await it.page.keyboard.press('Control+a');
    await it.page.keyboard.type('Baies');
    await it.page.keyboard.press('Enter');
    await it.until(() => it.questions()[2].table.columns[0] === 'Baies');
    await it.shot('table');
    await it.choose('Trace');
    const canvas = it.block('Trace').getByRole('application');
    await canvas.waitFor();
    await it.shot('figure');
    const before = JSON.stringify(it.questions()[3].figure);
    const board = await canvas.boundingBox();
    await it.page.mouse.click(board.x + 80, board.y + 50);
    await it.page.mouse.click(board.x + 160, board.y + 90);
    await it.page.waitForTimeout(700);
    const drawn = JSON.stringify(it.questions()[3].figure);
    assert.notEqual(drawn, before, 'drawn on the paper');
    // The drawing keeps its keys: Delete takes back its last point, never the question.
    assert.equal(await canvas.evaluate((element) => element === document.activeElement), true);
    await it.page.keyboard.press('Delete');
    await it.until(() => JSON.stringify(it.questions()[3]?.figure) !== drawn);
    assert.equal(it.questions().length, 5);
    await it.page.getByRole('button', { name: it.t.preview.answerKey, exact: true }).click();
    await it.block('Un problème').locator('.ed').last().click();
    await it.page.keyboard.type('12 billes');
    await it.words('Bonjour').click();
    await it.until(() => JSON.stringify(it.questions()[4]).includes('12 billes'));
  }],
  ['a new part and a reading text are typed on the paper at once', 'id=blank', async (it) => {
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.part.addPart);
    await it.page.waitForTimeout(250);
    await it.page.keyboard.type('Lecture');
    await it.page.keyboard.press('Enter');
    await it.until(() => it.paper().parts[0]?.title === 'Lecture');
    await it.tool(it.t.toolbar.addText);
    await it.page.waitForTimeout(250);
    await it.page.keyboard.type('Il était une fois');
    await it.sheet.locator('[data-block="header"]').first().click();
    await it.until(() => it.paper().text.body === 'Il était une fois');
    await it.shot('part');
  }],
  ['answer lines go under the words being written, and writing goes on', 'id=kinds', async (it) => {
    await it.words('Bonjour').click();
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.answer.label);
    await it.until(() => it.paper().freeBlocks.filter((block) => block.partId === null).map((block) => block.kind).join() === 'text,lines');
    // A click on them chooses them; Delete takes them away, and one undo brings them back.
    const kinds = () => it.paper().freeBlocks.filter((block) => block.partId === null).map((block) => block.kind).join();
    const area = it.sheet.locator('.ne-extension[data-type="school.answerArea"]');
    await area.click();
    await it.page.waitForFunction(() => document.querySelector('.ne-extension[data-type="school.answerArea"]')?.hasAttribute('data-selected'));
    await it.shot('answer');
    await it.page.keyboard.press('Delete');
    await it.until(() => kinds() === 'text');
    await it.page.keyboard.press('Control+z');
    await it.until(() => kinds() === 'text,lines');
  }],
  ['the outline goes to a question, and to a page', 'id=mixed', async (it) => {
    await it.page.getByRole('button', { name: it.t.panel.plan, exact: true }).click();
    await it.panel.waitFor();
    await it.shot('plan');
    assert.doesNotMatch(await it.panel.innerText(), /\{\{/u);
    await it.panel.getByRole('button', { name: it.t.outline.goTo.replace('{{page}}', '2') }).click();
    await it.page.waitForFunction(() => document.querySelector('.ne-desk').scrollTop > 300);
    await it.panel.getByRole('button', { name: /Le chat/u }).first().click();
    await it.page.waitForFunction(() => document.querySelector('.ne-ribbon [role=tab][aria-selected=true]')?.textContent.trim() === 'Question');
    await it.block('Le chat').waitFor();
  }],
  ['a question is saved to the bank, and one of the bank put where the teacher writes', 'id=kinds', async (it) => {
    await it.choose('Première');
    await it.tool(it.t.bank.save);
    await it.dialog.getByRole('button', { name: it.t.bank.confirmSave, exact: true }).click();
    await it.dialog.waitFor({ state: 'detached' });
    assert.equal(it.school.bank.length, 1);
    await it.words('Un mot').click();
    await it.page.keyboard.press('End');
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.toolbar.question);
    await it.dialog.getByText(it.t.bank.tabBank, { exact: true }).click();
    await it.dialog.getByRole('button', { name: /Première question/u }).first().click();
    await it.dialog.getByRole('button', { name: it.t.bank.insert, exact: true }).click();
    await it.until(() => prompts(it)[1] === 'Première question' && it.questions()[1].id !== 'one');
  }],
  ['the checks open the question at what is missing', 'id=kinds', async (it) => {
    await it.choose('Première');
    await it.panel.locator('textarea').first().fill('');
    await it.panel.getByRole('button', { name: it.t.panel.close }).click();
    await it.page.locator('.ne-status').getByRole('button', { name: /vérifier/u }).click();
    await it.panel.waitFor();
    assert.equal(await it.page.evaluate(() => Boolean(document.activeElement.closest('[data-builder-panel]'))), true);
  }],
  ['Ctrl+P prints the pupils’ copy alone, the key only from its own entry', 'id=old', async (it) => {
    await it.page.evaluate(() => { window.printed = []; });
    await it.sheet.locator('[data-block="header"]').first().click();
    const print = async (run) => {
      const before = await it.page.evaluate(() => window.printed.length);
      await run();
      const anyway = it.dialog.getByRole('button', { name: it.t.check?.printAnyway ?? /imprimer/iu });
      await Promise.race([anyway.first().waitFor().then(() => anyway.last().click()).catch(() => {}), it.page.waitForFunction((n) => window.printed.length > n, before)]);
      await it.page.waitForFunction((n) => window.printed.length > n, before);
      return it.page.evaluate(() => window.printed.at(-1));
    };
    const pupil = await print(() => it.page.keyboard.press('Control+p'));
    const key = await print(async () => {
      await it.page.getByRole('button', { name: it.t.ribbon.file, exact: true }).click();
      await it.page.getByRole('menuitem', { name: it.t.menu.printKey, exact: true }).click();
    });
    for (const secret of BASELINE.old.secrets) { assert.ok(!pupil.includes(secret), secret); assert.ok(key.includes(secret), secret); }
  }],
  ['on a phone, a tap chooses; the form opens from the tools, over the paper', 'id=kinds', async (it) => {
    await it.block('Première').locator('.num').first().tap();
    await it.page.waitForTimeout(300);
    assert.equal(await it.dialog.count(), 0);
    await it.shot('phone-chosen');
    await it.page.locator('.najm-editor').getByRole('button', { name: it.t.onPaper.edit, exact: true }).first().click();
    await it.dialog.waitFor();
    await it.dialog.locator('textarea').first().fill('Au téléphone');
    await it.until(() => prompts(it)[0] === 'Au téléphone');
    await it.shot('phone-form');
    await fits(it, 'phone');
  }, { width: 412, height: 915, touch: true }],
  ['in Arabic', 'id=bilingual&lang=ar', async (it) => {
    await it.sheet.locator('.ne-extension[data-type="school.question"] .num').first().click();
    await it.panel.waitFor();
    const box = await it.panel.boundingBox();
    assert.ok(box.x < 5, 'the panel is on the left');
    await fits(it, 'arabic');
    await it.shot('arabic');
  }],
  ['a reader has the paper and its prints, and nothing to change', 'id=old&read', async (it) => {
    await it.sheet.locator('.num').first().click();
    assert.equal(await it.panel.count(), 0);
    assert.equal(await it.page.locator('.ne-ribbon').count(), 0);
    assert.equal(await it.sheet.locator('[contenteditable="true"], .ed').count(), 0);
  }],
];

const wanted = process.argv.slice(2).join(' ').toLowerCase();
const queue = CHECKS.filter(([name]) => name.toLowerCase().includes(wanted));
let failed = 0;
const init = () => { if (window !== window.top) window.print = () => { (window.top.printed ??= []).push(document.body.innerHTML); window.dispatchEvent(new Event('afterprint')); }; };
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let check = queue.shift(); check; check = queue.shift()) {
    const [name, query, body, options] = check;
    let it;
    try {
      it = await start(query, { init, ...options });
      await body(it);
      await it.close();
      console.log(`ok    ${name}`);
    } catch (error) {
      failed++;
      console.log(`FAIL  ${name}\n${error.stack ?? error}\n${it?.errors.join('\n') ?? ''}`);
      if (it) await it.shot(`FAIL-${name.replace(/\W+/gu, '-')}`).catch(() => {});
    }
  }
}));
await browser.close();
console.log(failed ? `${failed} failed` : 'passed');
process.exit(failed ? 1 : 0);
