// Run with bun apps/dashboard/scripts/test-exam-document.mjs [words of a check's name]
// E11 of the reusable editor plan, step 3: the whole builder with the paper in najm-editor. A question is chosen, typed
// and set where it stands, in its panel and from the ribbon; what is put on the paper goes where the teacher is; each
// is one step to undo. SHOTS=<folder>: the screens. PART=1/2 and PART=2/2: half of the checks each, to run side by side.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { strToU8, zipSync } from 'fflate';
import { BASELINE } from '../tests/features/Exams/baseline/papers.ts';
import { browser, build, fits, gap, open, paperOf, question, server, styles } from './exam-builder-page.mjs';

const css = `${await styles()}\n${readFileSync(createRequire(import.meta.url).resolve('najm-editor/styles.css'), 'utf8')}`;
const app = { css, source: await build(process.env.MODE ?? 'production') };

const text = (id, place, ...paragraphs) => ({ id, kind: 'text', ...place, paragraphs });
const q = (id, type, prompt, more = {}) => ({ ...question, id, type, prompt, ...more });
const papers = () => ({
  ...Object.fromEntries(['mixed', 'old', 'bilingual'].map((name) => [name, structuredClone(BASELINE[name].paper)])),
  twin: (() => { const paper = structuredClone(BASELINE.mixed.paper); paper.parts[0].questions[0].prompt = 'Autre copie'; return paper; })(),
  blank: paperOf({}),
  words: paperOf({
    freeBlocks: [{ ...text('all', { partId: 'p', beforeQuestionId: 'one' }, 'Avant', 'Cite deux fruits.', 'Après'), runs: [{ start: 0, end: 5, bold: true }, { start: 24, end: 29, italic: true }] }],
    parts: [{ id: 'p', title: 'Partie', planned: 0, questions: [q('one', 'short_answer', 'Première question')] }],
  }),
  sums: paperOf({
    freeBlocks: [
      text('sum', { partId: 'p', beforeQuestionId: 'one' }, 'Calcule 1/2 + 3.', 'Montre ton travail'),
      { id: 'area', kind: 'lines', partId: 'p', beforeQuestionId: 'one', count: 4, ruling: 'dotted' },
      text('after', { partId: 'p', beforeQuestionId: 'one' }, 'Puis relis.'),
      { id: 'grid', kind: 'table', partId: 'p', beforeQuestionId: 'one', rows: [['aire', '3/4 + 1'], ['', '']], align: ['left', 'left'], header: false },
    ],
    parts: [{ id: 'p', title: 'Partie', planned: 0, questions: [q('one', 'short_answer', 'Première question')] }],
  }),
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

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const edited = (language) => readFileSync(new URL(`../tests/features/Exams/word/${language}-word.docx`, import.meta.url));
/** A Word file of these lines, its page set by `section`. */
const wordOf = (lines, section = '') => Buffer.from(zipSync({
  '[Content_Types].xml': strToU8('<Types/>'),
  'word/document.xml': strToU8(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${lines.map((line) => `<w:p><w:r><w:t>${line}</w:t></w:r></w:p>`).join('')}${section}</w:body></w:document>`),
}));
/** What the AI is said to have read. */
const READ = { text: { title: '', body: 'Le chat dort.' }, parts: [{ title: 'Compréhension', questions: [{
  type: 'short_answer', prompt: 'Que fait le chat ?', points: 2, choices: [], expected: 'Il dort.', lines: 0, sentences: [], pairs: [], table: { columns: [], rows: [] }, example: false,
  mark: 'underline', match: 'line', chart: 'read', figure: null, picture: null, shape: null, underline: [], order: [], review: null,
}] }] };
/** A paper as it reads: its ids named by where they come first, so that two papers made apart compare. */
const read = (paper) => {
  const ids = new Map();
  for (const item of [...paper.parts, ...paper.parts.flatMap((part) => part.questions), ...paper.freeBlocks]) ids.set(item.id, `#${ids.size}`);
  return JSON.parse(JSON.stringify(paper, (key, value) => (['id', 'partId', 'beforeQuestionId'].includes(key) ? ids.get(value) ?? value : value)));
};

async function start(query, options) {
  const school = server({ papers: papers(), marks: query.startsWith('id=kinds') ? 5 : 20, ai: options.ai ? READ : null, spelling: options.spelling ?? null });
  const it = await open(app, school, `document&${query}`, { ready: '.ne-sheet .ne-extension', ...options });
  const { page, t } = it;
  const id = new URLSearchParams(query).get('id');
  const sheet = page.locator('.ne-sheet');
  await page.waitForTimeout(200);
  return Object.assign(it, {
    school, sheet,
    /** Fichier › its import, a Word file given: read on this device, its preview open. */
    word: async (name, buffer) => {
      await page.getByRole('button', { name: t.ribbon.file, exact: true }).click();
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('menuitem', { name: t.word.menu, exact: true }).click()]);
      await chooser.setFiles({ name, mimeType: DOCX, buffer });
      await it.dialog.locator('.exam-paper').first().waitFor();
    },
    /** The exercises proposed, turned into questions. */
    turn: () => it.dialog.getByRole('button', { name: t.exercises.confirm, exact: true }).click(),
    submit: async () => {
      await it.dialog.getByRole('button', { name: new RegExp(`^(${t.word.submit}|${t.word.submitSimplified})`) }).click();
      await it.dialog.locator('input[name=word-placement], section[aria-live]').first().waitFor({ state: 'detached' });
    },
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
const free = (it, id) => it.paper().freeBlocks.find((block) => block.id === id);
const board = (it) => it.dialog.locator('[data-equation]');
const put = async (it) => { await it.page.keyboard.press('Enter'); await board(it).waitFor({ state: 'detached' }); };
const area = (it) => it.sheet.locator('.ne-extension[data-type="school.answerArea"]');
const kindsOf = (it) => it.paper().freeBlocks.map((block) => (block.kind === 'text' ? block.paragraphs.join('|') : block.kind));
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
    await it.tab(it.t.ribbon.home);
    await it.tool(it.t.preview.answerKey);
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
    await it.tool(it.t.panel.plan);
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
  ['a Word file changed in Word gives the paper it gives on the builder’s own sheet, drawn whole, in one step', 'id=blank', async (it) => {
    await sameWord(it, 'fr', 'blank');
    // The teacher is taken to the end of what came in, where writing goes on.
    await it.page.waitForFunction(() => { const [box, view] = [document.activeElement, document.querySelector('.ne-desk')].map((item) => item.getBoundingClientRect()); return document.querySelector('.ne-desk').scrollTop > 200 && box.top >= view.top && box.bottom <= view.bottom; });
    // Each page has the paper's border, 5 mm from its edges.
    const edges = await it.page.evaluate(() => [...document.querySelectorAll('.ne-edge')].map((page) => { const [own, frame] = [page, page.querySelector('.exam-page-frame')].map((item) => item.getBoundingClientRect()); return [frame.left - own.left, own.right - frame.right, frame.top - own.top, own.bottom - frame.bottom].map((px) => Math.round((px * 25.4) / 96)); }));
    assert.deepEqual(edges, [[5, 5, 5, 5], [5, 5, 5, 5]]);
    await it.shot('word');
    await it.page.keyboard.type('Suite. ');
    await it.until(() => JSON.stringify(it.paper().freeBlocks).includes('Suite. '), 'writing goes on');
    await it.page.keyboard.press('Control+z');
    await it.until(() => !JSON.stringify(it.paper().freeBlocks).includes('Suite. '));
    await it.page.keyboard.press('Control+z');
    await it.until(() => it.paper().freeBlocks.length === 0);
  }],
  ['a Word file in Arabic, on a phone', 'id=blank&lang=ar', async (it) => {
    await sameWord(it, 'ar', 'blank');
    await fits(it, 'word');
    await it.shot('word-phone');
  }, { width: 360, height: 740, touch: true }],
  ['a Word file goes in the middle of the words where the teacher is, both sides kept', 'id=kinds', async (it) => {
    const before = structuredClone(it.paper().freeBlocks);
    await it.words('Un mot').click();
    await it.page.keyboard.press('Home');
    for (let at = 0; at < 6; at++) await it.page.keyboard.press('ArrowRight');
    await it.word('deux.docx', wordOf(['Première ligne', 'Seconde ligne']));
    assert.equal(await it.dialog.locator('input[value=caret]').isChecked(), true);
    await it.submit();
    const lines = () => it.paper().freeBlocks.filter((block) => block.partId === 'p').flatMap((block) => { assert.equal(block.beforeQuestionId, 'two'); return block.paragraphs; });
    await it.until(() => lines().length > 1);
    // As words pasted there: the first line goes on with those before, the last with those after.
    assert.deepEqual(lines(), ['Un motPremière ligne', 'Seconde ligne entre deux']);
    await it.sheet.locator('.ne-text', { hasText: 'Seconde ligne' }).waitFor();
    assert.equal(prompts(it).length, 5);
    await it.page.keyboard.press('Control+z');
    await it.until(() => lines().length === 1);
    assert.deepEqual(it.paper().freeBlocks, before);
  }],
  ['with a question chosen, a Word file goes after it; cancelled, it changes nothing', 'id=kinds', async (it) => {
    const before = JSON.stringify(it.paper());
    await it.choose('Deuxième');
    await it.word('un.docx', wordOf(['Une consigne']));
    await it.page.keyboard.press('Escape');
    await it.dialog.waitFor({ state: 'detached' });
    await it.page.waitForTimeout(700);
    assert.equal(JSON.stringify(it.paper()), before);
    await it.choose('Deuxième');
    await it.word('un.docx', wordOf(['Une consigne']));
    await it.submit();
    await it.until(() => it.paper().freeBlocks.some((block) => block.beforeQuestionId === 'sort' && block.paragraphs?.join() === 'Une consigne'));
  }],
  ['Word’s page is taken when asked, and the sheet turns', 'id=blank', async (it) => {
    await it.word('page.docx', wordOf(['Une ligne'], '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr>'));
    await it.dialog.getByRole('checkbox', { name: new RegExp(it.t.word.pageTake) }).check();
    await it.submit();
    await it.until(() => it.paper().header.page?.orientation === 'landscape');
    const box = await it.sheet.boundingBox();
    assert.ok(box.width > 1000, `a landscape sheet, ${box.width} wide`);
  }],
  ['a Word file’s exercises are proposed after it, and become questions', 'id=blank', async (it) => {
    await it.word('essai.docx', wordOf(['1) Cite deux fruits. (2 pts)', '2) Écris ton nom.']));
    await it.dialog.getByRole('checkbox', { name: new RegExp(it.t.exercises.afterImport) }).check();
    await it.submit();
    await it.dialog.locator('li[data-written]').first().waitFor();
    await it.shot('recognised');
    await it.turn();
    await it.until(() => it.paper().parts.length === 1);
    assert.deepEqual(it.questions().map((each) => [each.prompt, each.points]), [['Cite deux fruits.', 2], ['Écris ton nom.', 1]]);
    await it.block('Cite deux fruits').waitFor();
    // Undone once, the writing; twice, the paper before it.
    await it.page.keyboard.press('Control+z');
    await it.until(() => !it.paper().parts.length && it.paper().freeBlocks.length === 1);
    await it.page.keyboard.press('Control+z');
    await it.until(() => !it.paper().freeBlocks.length);
  }],
  ['exercises typed on the sheet are read from the ribbon; with none, it says so', 'id=blank', async (it) => {
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.exercises.action);
    await it.page.getByText(it.t.exercises.none).waitFor();
    await it.sheet.click({ position: { x: 300, y: 500 } });
    await it.page.keyboard.type('1) Cite deux fruits. (2 pts)');
    await it.page.keyboard.press('Enter');
    await it.page.keyboard.type('2) Nomme un arbre.');
    await it.tool(it.t.exercises.action);
    await it.dialog.locator('li[data-written]').first().waitFor();
    await it.turn();
    await it.until(() => prompts(it).join() === 'Cite deux fruits.,Nomme un arbre.');
  }],
  ['a paper the AI read is added, the writing already there kept', 'id=kinds', async (it) => {
    await it.page.getByRole('button', { name: it.t.ribbon.file, exact: true }).click();
    await it.page.getByRole('menuitem', { name: it.t.paste.menu, exact: true }).click();
    await it.dialog.getByRole('tab', { name: it.t.paste.modes.text }).click();
    await it.dialog.locator('textarea').fill('Le chat dort. Que fait le chat ?');
    await it.dialog.getByRole('button', { name: it.t.paste.import, exact: true }).click();
    await it.dialog.waitFor({ state: 'detached' });
    await it.until(() => it.questions().some((each) => each.prompt === 'Que fait le chat ?'));
    assert.equal(it.paper().text.body, 'Le chat dort.');
    assert.equal(it.paper().freeBlocks.length, 2);
    await it.block('Que fait le chat').waitFor();
    // Its answer is the key's: not on the sheet until the key is shown.
    assert.ok(!(await it.sheet.innerText()).includes('Il dort.'));
    await it.page.keyboard.press('Control+z');
    await it.until(() => it.questions().length === 5 && !it.paper().text.body);
  }, { ai: true }],
  ['words selected become a question where they stand, both sides kept with their look, in one step', 'id=words', async (it) => {
    const before = structuredClone(it.paper());
    await it.words('Avant').click();
    await it.page.keyboard.press('Control+Home');
    await it.page.keyboard.press('ArrowDown');
    await it.page.keyboard.press('Home');
    await it.page.keyboard.press('Shift+End');
    await it.tab(it.t.ribbon.home);
    await it.shot('convert-tools');
    await it.tool(it.t.ribbon.convert);
    await it.dialog.getByText('Cite deux fruits', { exact: false }).first().waitFor();
    // Cancelled: nothing changes, and the keyboard is back in the words.
    await it.page.keyboard.press('Escape');
    await it.dialog.waitFor({ state: 'detached' });
    assert.equal(await it.page.evaluate(() => Boolean(document.activeElement.closest('.ne-desk'))), true);
    await it.tool(it.t.ribbon.convert);
    await it.shot('convert');
    await it.dialog.getByRole('button', { name: it.t.convert.confirm, exact: true }).click();
    await it.until(() => it.questions().length === 2);
    assert.deepEqual(prompts(it), ['Cite deux fruits.', 'Première question']);
    const texts = it.paper().freeBlocks.filter((block) => block.kind === 'text');
    assert.deepEqual(texts.map((block) => [block.paragraphs, block.beforeQuestionId === 'one', block.runs?.map(({ start: _start, end: _end, ...style }) => style)]), [[['Avant'], false, [{ bold: true }]], [['Après'], true, [{ italic: true }]]]);
    // The question made is the one chosen, its form open.
    await it.panel.waitFor();
    await it.page.waitForFunction(() => document.querySelector('.ne-extension[data-selected]')?.textContent.includes('Cite deux fruits'));
    await it.words('Avant').click();
    await it.page.keyboard.press('Control+z');
    await it.until(() => it.questions().length === 1);
    assert.deepEqual(it.paper(), before);
  }],
  ['with nothing to turn into a question, it says so', 'id=blank', async (it) => {
    await it.sheet.click({ position: { x: 300, y: 500 } });
    await it.page.keyboard.type('a');
    await it.page.keyboard.press('Backspace');
    await it.tab(it.t.ribbon.home);
    await it.tool(it.t.ribbon.convert);
    await it.page.getByText(it.t.convert.noSelection).waitFor();
  }],
  ['what is selected is kept for another paper, and put back under other words', 'id=kinds', async (it) => {
    // From the middle of the words to the question after them.
    await it.words('Un mot').click();
    await it.page.keyboard.press('End');
    await it.page.keyboard.press('Shift+ArrowDown');
    await it.page.keyboard.press('Shift+ArrowDown');
    await it.page.waitForFunction(() => document.querySelector('.ne-extension[data-selected]')?.textContent.includes('Deuxième'));
    await it.tab(it.t.ribbon.home);
    await it.tool(it.t.reuse.short);
    await it.dialog.getByRole('button', { name: it.t.reuse.scope.selection, exact: true, pressed: true }).waitFor();
    await it.shot('keep');
    await it.page.keyboard.press('Escape');
    await it.dialog.waitFor({ state: 'detached' });
    // The words alone, saved.
    await it.words('Un mot').click();
    await it.page.keyboard.press('Home');
    await it.page.keyboard.press('Shift+End');
    const before = JSON.stringify(it.paper());
    await it.tool(it.t.reuse.short);
    await it.dialog.getByRole('button', { name: it.t.bank.confirmSave, exact: true }).click();
    await it.dialog.waitFor({ state: 'detached' });
    assert.deepEqual(it.school.bank.map((row) => row.selection.blocks.map((block) => block.paragraphs)), [[['Un mot entre deux']]]);
    assert.equal(JSON.stringify(it.paper()), before);
    // Still selected: typing takes its place.
    assert.equal(await it.page.evaluate(() => window.getSelection().toString()), 'Un mot entre deux');
    // Put back where the caret is: after its paragraph, never inside it.
    await it.words('Bonjour').click();
    await it.page.keyboard.press('Home');
    for (let at = 0; at < 8; at++) await it.page.keyboard.press('ArrowRight');
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.toolbar.question);
    await it.dialog.getByText(it.t.bank.tabBank, { exact: true }).click();
    await it.dialog.getByRole('button', { name: /Un mot entre deux/u }).first().click();
    await it.dialog.getByRole('button', { name: it.t.bank.insert, exact: true }).click();
    await it.page.getByText(it.t.reuse.inserted).waitFor();
    const opening = () => it.paper().freeBlocks.filter((block) => block.partId === null).flatMap((block) => block.paragraphs).join('|');
    await it.until(() => opening().includes('Un mot entre deux'));
    assert.equal(opening(), 'Bonjour à tous|Un mot entre deux');
    await it.page.keyboard.press('Control+z');
    await it.until(() => opening() === 'Bonjour à tous');
  }],
  ['a table is kept from any of its cells, a question from the question chosen', 'id=mixed', async (it) => {
    await it.sheet.locator('.ne-table td, .ne-table th').first().click();
    await it.tab(it.t.ribbon.home);
    await it.tool(it.t.reuse.short);
    await it.dialog.getByRole('button', { name: it.t.reuse.scope.selection, exact: true, pressed: true }).waitFor();
    assert.equal(await it.dialog.locator('li [role=checkbox][data-state=checked]').count(), 1);
    await it.page.keyboard.press('Escape');
    await it.dialog.waitFor({ state: 'detached' });
    await it.choose('Le chat');
    await it.tab(it.t.ribbon.home);
    await it.tool(it.t.reuse.short);
    await it.dialog.locator('li', { hasText: 'Le chat' }).locator('[role=checkbox][data-state=checked]').waitFor();
    assert.equal(await it.dialog.locator('li [role=checkbox][data-state=checked]').count(), 1);
  }],
  ['where all the words were deleted, what is inserted goes there', 'id=kinds', async (it) => {
    await it.words('Un mot').click();
    await it.page.keyboard.press('Home');
    await it.page.keyboard.press('Shift+End');
    await it.page.keyboard.press('Delete');
    await it.until(() => it.paper().freeBlocks.length === 1);
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.toolbar.question);
    await it.dialog.getByRole('button', { name: it.t.types.short_answer }).first().click();
    await it.until(() => it.questions().length === 6);
    assert.deepEqual(it.questions().map((each) => each.id).indexOf('two'), 2);
  }],
  ['on a phone, words are turned into a question from the tools at the foot', 'id=words', async (it) => {
    await it.words('Avant').getByText('Cite deux').tap();
    await it.page.locator('.ne-dock .ne-insert').tap();
    await it.shot('phone-insert');
    await it.page.locator('.ne-dock').getByRole('button', { name: it.t.ribbon.convert, exact: true }).tap();
    await it.dialog.getByRole('button', { name: it.t.convert.confirm, exact: true }).waitFor();
    await fits(it, 'convert');
    await it.shot('convert-phone');
    await it.dialog.getByRole('button', { name: it.t.convert.confirm, exact: true }).click();
    await it.until(() => prompts(it)[0] === 'Cite deux fruits.');
  }, { width: 412, height: 915, touch: true }],
  ['an equation is written where the teacher is, from the keys and the ribbon, one step', 'id=sums', async (it) => {
    await it.words('Montre').getByText('Montre').click();
    await it.page.keyboard.press('End');
    await it.page.keyboard.press('Alt+=');
    await board(it).waitFor();
    await it.page.keyboard.type('7/8');
    await put(it);
    await it.until(() => /^Montre ton travail 7\/8$/u.test(free(it, 'sum').paragraphs[1]));
    // The caret goes on right after it.
    await it.page.keyboard.type(' fin');
    await it.until(() => free(it, 'sum').paragraphs[1] === 'Montre ton travail 7/8 fin');
    for (let at = 0; at < 2; at++) await it.page.keyboard.press('Control+z');
    await it.until(() => free(it, 'sum').paragraphs[1] === 'Montre ton travail');
    // From the ribbon, then given up: nothing changed, and writing goes on where it was.
    await it.words('Puis').click();
    await it.page.keyboard.press('Home');
    await it.tab(it.t.ribbon.insert);
    await it.shot('equation-tools');
    await it.tool(it.t.math.equation);
    await board(it).waitFor();
    await it.page.keyboard.type('5');
    await it.dialog.getByRole('button', { name: it.t.grid.cancel, exact: true }).click();
    await board(it).waitFor({ state: 'detached' });
    await it.page.keyboard.type('Et ');
    await it.until(() => free(it, 'after').paragraphs[0] === 'Et Puis relis.');
  }],
  ['an equation clicked twice is changed, in the writing and in a table’s cell', 'id=sums', async (it) => {
    const change = async (within, digit) => {
      await within.locator('.ne-frac').first().dblclick();
      await board(it).waitFor();
      const field = board(it).getByRole('textbox', { name: it.t.math.slots.den, exact: true });
      await field.click();
      await field.press('End');
      await it.page.keyboard.type(digit);
      await it.shot(`equation-${digit}`);
      await put(it);
    };
    await change(it.words('Calcule'), '5');
    await it.until(() => free(it, 'sum').paragraphs[0] === 'Calcule 1/25 + 3.');
    await change(it.sheet.locator('.ne-table'), '6');
    await it.until(() => free(it, 'grid').rows[0][1] === '3/46 + 1');
    assert.equal(kindsOf(it).length, 4);
    await it.page.keyboard.press('Control+z');
    await it.until(() => free(it, 'grid').rows[0][1] === '3/4 + 1');
    // A new one in an empty cell.
    await it.sheet.locator('.ne-table td, .ne-table th').nth(3).click();
    await it.page.keyboard.press('Alt+=');
    await board(it).waitFor();
    await it.page.keyboard.type('x^2');
    await put(it);
    await it.until(() => free(it, 'grid').rows[1][1] === 'x^2');
  }],
  ['answer lines chosen are set from the ribbon and the keys, each one step', 'id=sums', async (it) => {
    await area(it).click();
    await it.shot('lines-tools');
    const selected = () => it.page.locator('.ne-ribbon').getByRole('tab', { name: it.t.editorBlocks.answerArea, exact: true });
    await selected().waitFor();
    await selected().click();
    await it.tool(it.t.answer.more);
    await it.until(() => free(it, 'area').count === 5);
    await it.tool(it.t.answer.box);
    await it.until(() => free(it, 'area').ruling === 'box');
    await it.tool(it.t.question.rulings.seyes);
    await it.tool(it.t.answer.keep);
    await it.until(() => free(it, 'area').ruling === 'seyes' && free(it, 'area').keep === true);
    await it.shot('lines-set');
    await area(it).click();
    await it.page.keyboard.press('-');
    await it.page.keyboard.press('-');
    await it.page.keyboard.press('+');
    await it.until(() => free(it, 'area').count === 4);
    for (let at = 0; at < 3; at++) await it.page.keyboard.press('Control+z');
    await it.until(() => free(it, 'area').count === 5);
    await area(it).click();
    // Up with its instruction, still chosen; then down again.
    await it.page.keyboard.press('Alt+ArrowUp');
    await it.until(() => kindsOf(it).slice(0, 3).join('/') === 'Montre ton travail/lines/Calcule 1/2 + 3.|Puis relis.');
    await it.page.keyboard.press('Alt+ArrowDown');
    await it.until(() => kindsOf(it).slice(0, 3).join('/') === 'Calcule 1/2 + 3.|Montre ton travail/lines/Puis relis.');
    // Enter writes after it.
    await it.page.keyboard.press('Enter');
    await it.page.keyboard.type('Enfin, ');
    await it.until(() => kindsOf(it)[2] === 'Enfin, Puis relis.');
    await area(it).click();
    await selected().click();
    await it.tool(it.t.answer.remove);
    await it.until(() => !kindsOf(it).includes('lines'));
    await it.page.keyboard.press('Control+z');
    await it.until(() => kindsOf(it).includes('lines'));
  }],
  ['the lower edge of answer lines is pulled for more of them, one drag one step', 'id=sums', async (it) => {
    await area(it).click();
    const grip = area(it).locator('.lines-grip');
    const [box, all] = [await grip.boundingBox(), await area(it).locator('[data-lines]').boundingBox()];
    const x = box.x + box.width / 2; const y = box.y + box.height / 2;
    await it.page.mouse.move(x, y);
    await it.page.mouse.down();
    await it.page.mouse.move(x, y + all.height / 2, { steps: 6 });
    await it.page.mouse.move(x, y + all.height * 0.75, { steps: 6 });
    await it.page.mouse.up();
    await it.until(() => free(it, 'area').count === 7);
    // Still chosen: its keys go on.
    await it.page.keyboard.press('+');
    await it.until(() => free(it, 'area').count === 8);
    await it.page.keyboard.press('Control+z');
    await it.page.keyboard.press('Control+z');
    await it.until(() => free(it, 'area').count === 4);
  }],
  ['on a phone, an equation and the answer lines are set from the tools at the foot', 'id=sums', async (it) => {
    await area(it).tap();
    await it.page.waitForTimeout(300);
    await it.shot('phone-lines');
    await it.page.locator('.ne-dock').getByRole('button', { name: it.t.answer.more, exact: true }).first().tap();
    await it.until(() => free(it, 'area').count === 5);
    await it.words('Puis').tap();
    await it.page.locator('.ne-dock .ne-insert').tap();
    await it.page.locator('.ne-dock').getByRole('button', { name: it.t.math.equation, exact: true }).tap();
    await board(it).waitFor();
    await fits(it, 'equation');
    await it.shot('phone-equation');
    await it.page.keyboard.type('2/3');
    await it.dialog.getByRole('button', { name: it.t.math.put, exact: true }).tap();
    await it.until(() => free(it, 'after').paragraphs[0].includes('2/3'));
  }, { width: 412, height: 915, touch: true }],
  ['a question cut is pasted elsewhere, whole, and never lost', 'id=mixed', async (it) => {
    const END = 'À la fin de la première partie';
    const paste = async () => { await it.words(END).click(); await it.page.keyboard.press('End'); await it.page.keyboard.press('Control+v'); };
    const order = () => prompts(it).join('/');
    const [cat, match, sums] = prompts(it);
    await it.choose('Le chat');
    await it.page.keyboard.press('Control+x');
    await it.until(() => order() === [match, sums].join('/'));
    await paste();
    await it.until(() => order() === [match, cat, sums].join('/'));
    assert.equal(it.questions()[1].expected, 'secret-mange');
    assert.notEqual(it.questions()[1].id, 'm-q1');
    // Pasted again: another one. Then each step back, to the paper as it was.
    await it.page.keyboard.press('Control+v');
    await it.until(() => order() === [match, cat, cat, sums].join('/'));
    assert.equal(new Set(it.questions().map((question) => question.id)).size, 4);
    for (let at = 0; at < 3; at++) await it.page.keyboard.press('Control+z');
    await it.until(() => order() === [cat, match, sums].join('/') && it.questions()[0].id === 'm-q1');
    // Copied, then deleted.
    await it.choose('Le chat');
    await it.page.keyboard.press('Control+c');
    await it.page.keyboard.press('Delete');
    await it.until(() => order() === [match, sums].join('/'));
    await paste();
    await it.until(() => order() === [match, cat, sums].join('/'));
  }, { clipboard: true }],
  ['a question copied is pasted as it was then, and an edited copy as it is', 'id=mixed', async (it) => {
    const paste = async () => { await it.words('À la fin de la première partie').click(); await it.page.keyboard.press('End'); await it.page.keyboard.press('Control+v'); };
    const field = it.panel.locator('textarea').first();
    await it.choose('Le chat');
    await it.page.keyboard.press('Control+c');
    await field.fill('Le loup ____ la lune.');
    await it.until(() => prompts(it)[0].startsWith('Le loup'));
    await paste();
    await it.until(() => prompts(it)[2] === 'Le chat ____ la souris.');
    // The copy changed in turn, then copied: its own words.
    await it.choose('Le chat');
    await field.fill('Le renard ____ la poule.');
    await it.until(() => prompts(it)[2].startsWith('Le renard'));
    await it.choose('Le renard');
    await it.page.keyboard.press('Control+c');
    await paste();
    await it.until(() => prompts(it).filter((words) => words === 'Le renard ____ la poule.').length === 2);
  }, { clipboard: true }],
  ['the ribbon’s cut and paste do the same', 'id=mixed', async (it) => {
    await it.choose('Le chat');
    await it.tab(it.t.ribbon.home);
    const tool = (name) => it.page.locator('.ne-ribbon .ne-panel').getByRole('button', { name }).first().click();
    await tool(/^Couper/u);
    await it.until(() => prompts(it).length === 2);
    const clip = await it.page.evaluate(() => JSON.stringify(window.clip));
    assert.ok(clip.includes('Le chat ____ la souris.'), 'its words are there for other programs');
    assert.ok(!clip.includes('secret-mange'), 'its answer is not');
    await it.words('À la fin de la première partie').click();
    await it.page.keyboard.press('End');
    await tool(/^Coller/u);
    await it.until(() => prompts(it)[1] === 'Le chat ____ la souris.' && it.questions()[1].expected === 'secret-mange');
    // Wide enough for the clipboard's group to be open.
  }, { width: 1720, clipboard: true, init: () => {
    // This page is not served over https, where a browser lets a button read the clipboard: what was copied, as it gives it.
    window.addEventListener('copy', ({ clipboardData }) => { window.clip = Object.fromEntries([...clipboardData.types].map((type) => [type, clipboardData.getData(type)])); });
    Object.defineProperty(navigator, 'clipboard', { value: { read: async () => [{ types: Object.keys(window.clip), getType: async (type) => new Blob([window.clip[type]], { type }) }] } });
  } }],
  ['a part cut with its questions is pasted whole, and what is selected gives its place', 'id=mixed', async (it) => {
    const titles = () => it.paper().parts.map((part) => part.title).join('/');
    await it.sheet.locator('.ne-extension[data-type="school.part"]').first().click({ position: { x: 4, y: 4 } });
    await it.words('À la fin de la première partie').click({ modifiers: ['Shift'], position: { x: 2, y: 4 } });
    // Not all of it: its title stays.
    await it.page.keyboard.press('Control+x');
    await it.until(() => titles() === 'Première partie/' && it.questions().length === 1);
    await it.page.keyboard.press('Control+z');
    await it.until(() => it.questions().length === 3);
    await it.sheet.locator('.ne-extension[data-type="school.part"]').first().click({ position: { x: 4, y: 4 } });
    const last = it.words('À la fin de la première partie');
    await last.click({ modifiers: ['Shift'], position: { x: (await last.boundingBox()).width - 4, y: 4 } });
    await it.page.keyboard.press('Control+x');
    await it.until(() => it.paper().parts.length === 1 && it.questions().length === 1);
    await it.choose('Pose et effectue');
    await it.page.keyboard.press('ArrowRight');
    await it.page.keyboard.press('Control+v');
    await it.until(() => it.paper().parts.length === 2 && titles() === '/Première partie');
    assert.deepEqual(prompts(it), ['Pose et effectue.', 'Le chat ____ la souris.', 'Relie.']);
    assert.equal(it.questions()[1].expected, 'secret-mange');
    // Everything, then back.
    await it.words('Exercice 1').click();
    for (let at = 0; at < 2; at++) await it.page.keyboard.press('Control+a');
    await it.page.keyboard.press('Control+x');
    await it.until(() => it.questions().length === 0 && it.paper().parts.length === 0);
    await it.page.keyboard.press('Control+v');
    await it.until(() => it.questions().length === 3 && titles() === '/Première partie');
    // Over a question selected: it goes, said with a way back.
    await it.choose('Relie');
    await it.page.keyboard.press('Control+c');
    await it.choose('Le chat');
    await it.page.keyboard.press('Control+v');
    await it.until(() => prompts(it).filter((words) => words === 'Relie.').length === 2 && !prompts(it).some((words) => words.startsWith('Le chat')));
    await it.page.locator('[data-sonner-toast]').first().waitFor();
    await it.page.keyboard.press('Control+z');
    await it.until(() => prompts(it).some((words) => words.startsWith('Le chat')));
  }, { clipboard: true }],
  ['a question is pasted in another paper, in another tab', 'id=mixed', async (it) => {
    await it.choose('Le chat');
    await it.page.keyboard.press('Control+c');
    const other = await open(app, it.school, 'document&id=twin', { ready: '.ne-sheet .ne-extension', device: it.context });
    const twin = () => it.school.papers.twin.parts[0].questions;
    await other.page.bringToFront();
    await other.page.locator('.ne-sheet .ne-text', { hasText: 'À la fin de la première partie' }).first().click();
    await other.page.keyboard.press('End');
    await other.page.keyboard.press('Control+v');
    // Its ids are the same as the first paper's: the question copied, not the one there.
    await other.saved(() => twin().length === 3 && twin()[2].prompt === 'Le chat ____ la souris.' && twin()[2].expected === 'secret-mange');
    assert.equal(twin()[0].prompt, 'Autre copie');
    await other.page.close();
  }, { clipboard: true }],
  ['an instruction is given points from Accueil, changed and taken away, each one step', 'id=words', async (it) => {
    const points = () => free(it, 'all').layout?.find((item) => item.index === 1)?.points;
    const mark = async (value) => {
      await it.tool(it.t.marks.add);
      const field = it.dialog.getByRole('textbox', { name: it.t.marks.value });
      await field.fill(value);
      await field.press('Enter');
      await it.dialog.waitFor({ state: 'detached' });
    };
    await it.words('Cite deux').getByText('Cite deux').click();
    await mark('2,5');
    await it.until(() => points() === 2.5);
    await it.sheet.locator('[data-note="(2,5p)"]').waitFor();
    // The keyboard is back in the words.
    await it.page.waitForFunction(() => document.activeElement?.closest('.ne-desk'));
    await mark('3');
    await it.until(() => points() === 3);
    await it.page.keyboard.press('Control+z');
    await it.until(() => points() === 2.5);
    await it.tool(it.t.marks.add);
    await it.dialog.getByRole('button', { name: it.t.marks.remove }).click();
    await it.until(() => points() === undefined);
    assert.deepEqual(free(it, 'all').paragraphs, ['Avant', 'Cite deux fruits.', 'Après']);
  }],
  ['points typed in an instruction become its points, their text gone, in one step', 'id=words', async (it) => {
    await it.words('Cite deux').getByText('Cite deux').click();
    await it.page.keyboard.press('End');
    await it.page.keyboard.type(' (4 pts)');
    await it.until(() => free(it, 'all').paragraphs[1].endsWith('(4 pts)'));
    await it.tool(it.t.marks.add);
    const field = it.dialog.getByRole('textbox', { name: it.t.marks.value });
    assert.equal(await field.inputValue(), '4');
    await field.press('Enter');
    await it.until(() => free(it, 'all').layout?.find((item) => item.index === 1)?.points === 4);
    assert.equal(free(it, 'all').paragraphs[1], 'Cite deux fruits.');
    await it.page.keyboard.press('Control+z');
    await it.until(() => free(it, 'all').paragraphs[1].endsWith('(4 pts)') && !free(it, 'all').layout?.some((item) => item.points));
  }],
  ['the styles Sous-titre and Consigne are the paper’s, one step each', 'id=words', async (it) => {
    const layout = () => free(it, 'all').layout?.find((item) => item.index === 2);
    const run = (look) => free(it, 'all').runs?.some((item) => item[look] && item.start === 24 && item.end === 29);
    await it.words('Après').getByText('Après').click();
    await it.tool(it.t.ribbon.presets.subtitle);
    await it.until(() => layout()?.before === 12 && layout()?.after === 6 && run('bold'));
    await it.tool(it.t.ribbon.presets.instruction);
    await it.until(() => layout()?.before === undefined && layout()?.after === 6 && run('italic') && !run('bold'));
    await it.page.keyboard.press('Control+z');
    await it.until(() => layout()?.before === 12 && run('bold'));
  }, { width: 1720 }],
  ['Accueil puts a question, and the strip prints the pupils’ copy', 'id=kinds', async (it) => {
    await it.words('Un mot').click();
    await it.tab(it.t.ribbon.home);
    await it.tool(it.t.toolbar.question);
    await it.dialog.or(it.panel).first().waitFor();
    await it.page.keyboard.press('Escape');
    await it.page.evaluate(() => { window.printed = []; });
    await it.page.locator('.ne-strip').getByRole('button', { name: it.t.preview.print, exact: true }).click();
    await it.page.getByRole('menuitem', { name: it.t.menu.print, exact: true }).click();
    const sent = it.page.waitForFunction(() => window.printed.length > 0);
    await Promise.race([sent, it.dialog.getByRole('button', { name: /imprimer/iu }).last().click().catch(() => {})]);
    await sent;
  }],
  ['the spelling check opens from Révision, and a correction is on the sheet, one step', 'id=kinds', async (it) => {
    await it.words('Un mot').click();
    await it.tab(it.t.ribbon.review);
    await it.tool(it.t.spelling.open);
    await it.dialog.getByRole('button', { name: 'Dernière', exact: true }).click();
    await it.until(() => prompts(it)[1] === 'Dernière question');
    await it.dialog.getByRole('button', { name: it.t.spelling.close, exact: true }).first().click();
    await it.block('Dernière question').waitFor();
    await it.words('Un mot').click();
    await it.page.keyboard.press('Control+z');
    await it.until(() => prompts(it)[1] === 'Deuxième question');
  }, { spelling: (texts) => texts.flatMap(({ text }, index) => (text.startsWith('Deuxième') ? [{ index, offset: 0, length: 8, issue: 'spelling', message: 'Un autre mot', replacements: ['Dernière'] }] : [])) }],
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
    for (const copy of [pupil, key]) assert.ok(copy.includes('exam-page-frame'), 'the border is printed');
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

/** A file imported at the end of a paper on both sheets: the same paper, and all its words on najm-editor's. */
async function sameWord(it, language, id) {
  const { width, height } = it.page.viewportSize();
  const school = server({ papers: papers() });
  const own = await open(app, school, `id=${id}&lang=${language}`, { width, height, touch: width < 600 });
  await own.page.getByRole('button', { name: own.t.ribbon.file, exact: true }).click();
  const [chooser] = await Promise.all([own.page.waitForEvent('filechooser'), own.page.getByRole('menuitem').first().click()]);
  await chooser.setFiles({ name: 'a.docx', mimeType: DOCX, buffer: edited(language) });
  await own.dialog.getByRole('button', { name: new RegExp(`^(${own.t.word.submit}|${own.t.word.submitSimplified})`) }).click();
  await own.saved(() => school.papers[id].freeBlocks.length >= 7);
  await own.close();
  await it.word(`${language}.docx`, edited(language));
  await it.submit();
  await it.until(() => it.paper().freeBlocks.length >= 7);
  assert.deepEqual(read(it.paper()), read(school.papers[id]));
  const kinds = it.paper().freeBlocks.map((block) => block.kind);
  const drawn = await it.sheet.evaluate((sheet) => ({ tables: sheet.querySelectorAll('.ne-table').length, pictures: sheet.querySelectorAll('.ne-frame img, .ne-image img').length, words: sheet.textContent }));
  assert.equal(drawn.tables, kinds.filter((kind) => kind === 'table').length);
  for (const block of it.paper().freeBlocks) for (const cell of (block.rows ?? []).flat()) for (const word of cell.match(/\p{L}{3,}/gu) ?? []) assert.ok(drawn.words.includes(word), word);
}

const wanted = process.argv.slice(2).join(' ').toLowerCase();
const [part, parts] = (process.env.PART ?? '1/1').split('/').map(Number);
// The checks that use the clipboard stay together, in the first part.
const queue = CHECKS.filter(([name, , , options], index) => name.toLowerCase().includes(wanted) && (options?.clipboard ? part === 1 : index % parts === part - 1));
let failed = 0;
const init = () => { if (window !== window.top) window.print = () => { (window.top.printed ??= []).push(document.body.innerHTML); window.dispatchEvent(new Event('afterprint')); }; };
// One browser has one clipboard: the checks that use it go one after the other.
let turn = Promise.resolve();
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let check = queue.shift(); check; check = queue.shift()) {
    const [name, query, body, options] = check;
    let it;
    let free = () => {};
    if (options?.clipboard) { const before = turn; turn = new Promise((resolve) => { free = resolve; }); await before; }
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
    free();
  }
}));
await browser.close();
console.log(failed ? `${failed} failed` : 'passed');
process.exit(failed ? 1 : 0);
