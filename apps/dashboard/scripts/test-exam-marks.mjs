// Run with bun apps/dashboard/scripts/test-exam-marks.mjs [words of a check's name]
// F7 of the continuous editing plan: marks changed where they stand on the sheet, sections with a score each, marks
// rescaled only once seen, and several right answers. SHOTS=<folder>: the screens.
import assert from 'node:assert/strict';
import { browser, build, editorStyles, gap, open, paperOf, question, server, styles } from './exam-builder-page.mjs';

const app = { css: `${await styles()}\n${editorStyles()}`, source: await build(process.env.MODE ?? 'production') };
const q = (id, prompt, points, more = {}) => ({ ...question, id, prompt, points, ...more });
const header = (more) => ({ ...paperOf({}).header, kind: 'continuous', showPoints: true, ...more });
const text = (id, place, paragraphs, more = {}) => ({ id, kind: 'text', ...place, paragraphs, ...more });
const papers = () => ({
  // Five French exercises, then two Arabic ones, the first with its marks on three sub-questions.
  svt: paperOf({
    header: header({ numbering: 'part', scoring: 'part' }),
    parts: [
      { id: 'fr', title: '', planned: 0, questions: [3, 3, 3, 3, 8].map((points, at) => q(`f${at + 1}`, `Exercice de sciences ${at + 1}`, points)) },
      { id: 'ar', title: 'النشاط العلمي', planned: 10, questions: [
        q('a1', 'ألاحظ الوثيقة', 0, { lines: 0 }), q('a1a', 'أذكر عضوا', 1, { sub: true }), q('a1b', 'أفسر دوره', 1, { sub: true }), q('a1c', 'أستنتج', 2, { sub: true }), q('a2', 'أكمل النص', 6),
      ] },
    ],
  }),
  written: paperOf({ header: header(), freeBlocks: [
    text('w', gap, ['Exercice 1', 'Calcule 3 + 4. (2 pts)', 'Bon courage'], { runs: [{ start: 26, end: 33, bold: true, color: 'c00000' }] }),
    { id: 'framed', kind: 'table', ...gap, rows: [['Exercice 2 : Relie (3 points)'], ['……………']], align: ['left'], header: false },
  ] }),
  choice: paperOf({ header: header(), parts: [{ id: 'p', title: '', planned: 0, questions: [
    { ...q('all', 'Je coche les bonnes réponses', 1), type: 'mcq', choices: ['Le cœur', 'La table', 'Le foie'].map((words, at) => ({ id: `c${at}`, text: words })) },
  ] }] }),
  // Marks still to give: a question in the document's own text, one that fills its line, one in School's fields, and a head's, which its sub-questions give.
  missing: paperOf({ header: header(), parts: [{ id: 'p', title: '', planned: 0, questions: [
    q('a', 'Cite un organe', 0), q('b', 'Explique en une phrase le rôle du cerveau dans le mouvement volontaire, puis celui des muscles', 0),
    { ...q('m', 'Souligne le verbe\nIl {mange} une pomme', 0), type: 'mark' }, q('c', 'Conclus', 2),
  ] }] }),
  plain: paperOf({ header: header({ showPoints: false }), freeBlocks: [text('w', gap, ['Un texte libre.'])] }),
});

async function start(id, options = {}) {
  const school = server({ papers: papers() });
  const init = () => { if (window !== window.top) window.print = () => { (window.top.printed ??= []).push('<!doctype html>' + document.documentElement.outerHTML); window.dispatchEvent(new Event('afterprint')); }; };
  const it = await open(app, school, `document&id=${id}${options.query ?? ''}`, { ready: '.ne-sheet [data-block]', init, ...options });
  const { page, t } = it;
  await page.waitForTimeout(300);
  const sheet = page.locator('.ne-sheet');
  const control = page.locator('[data-mark-control]');
  return Object.assign(it, {
    sheet, control, field: control.locator('input'), paper: () => school.papers[id], questions: () => school.papers[id].parts.flatMap((part) => part.questions),
    points: (question) => school.papers[id].parts.flatMap((part) => part.questions).find((each) => each.id === question)?.points,
    tab: (name) => page.locator('.ne-ribbon').getByRole('tab', { name, exact: true }).click(),
    tool: (name) => page.locator('.ne-ribbon .ne-panel').getByRole('button', { name, exact: true }).click(),
    until: async (check) => { try { await it.saved(check); } catch { throw new Error(`not saved: ${check}\n${JSON.stringify(school.papers[id]).slice(0, 1500)}`); } },
    t,
  });
}
/** Where the mark drawn after a question's words, or after a paragraph, stands on the screen. */
const drawn = (it, selector) => it.sheet.locator(selector).first().evaluate((element) => {
  element.scrollIntoView({ block: 'center' });
  const style = getComputedStyle(element, '::after');
  const box = element.getBoundingClientRect();
  const scale = box.width / element.offsetWidth || 1;
  const rtl = getComputedStyle(element).direction === 'rtl';
  const [wide, gap] = [parseFloat(style.width) * scale, (parseFloat(style.marginInlineStart) || 0) * scale];
  if (style.position === 'absolute') return { x: rtl ? box.left + wide / 2 : box.right - wide / 2, y: box.top + 9 * scale };
  // Right after its last word.
  const range = document.createRange();
  range.selectNodeContents(element);
  const words = [...range.getClientRects()].filter((each) => each.width).at(-1);
  return { x: rtl ? words.left - gap - wide / 2 : words.right + gap + wide / 2, y: (words.top + words.bottom) / 2 };
});
async function clickMark(it, id, tap = false) {
  const { x, y } = await drawn(it, `[data-block="ask:${id}"] [data-note]`);
  if (tap) await it.page.touchscreen.tap(x, y); else await it.page.mouse.click(x, y);
  await it.control.waitFor().catch(async (error) => { await it.shot('FAIL-control'); throw new Error(`${id} at ${x},${y}: ${await it.page.evaluate(([left, top]) => document.elementFromPoint(left, top)?.outerHTML.slice(0, 300), [x, y])}\n${error.message}`); });
}
const caret = ({ page }) => page.evaluate(() => {
  const block = document.activeElement?.closest('[data-block]')?.dataset.block ?? null;
  const at = getSelection();
  return [block, at.rangeCount ? at.anchorNode.textContent.slice(0, at.anchorOffset) : null];
});
/** The caret put after some words of a text, with the mouse. */
async function put(it, block, words) {
  const at = await it.sheet.locator(`[data-block="${block}"]`).evaluate((element, wanted) => {
    element.scrollIntoView({ block: 'center' });
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const found = node.data.indexOf(wanted);
      if (found < 0) continue;
      const range = document.createRange();
      range.setStart(node, found + wanted.length - 1); range.setEnd(node, found + wanted.length);
      const box = range.getBoundingClientRect();
      return { x: getComputedStyle(element).direction === 'rtl' ? box.left + 0.5 : box.right - 0.5, y: (box.top + box.bottom) / 2 };
    }
    throw new Error(`no ${wanted}`);
  }, words);
  await it.page.mouse.click(at.x, at.y);
}
/** The marks a copy prints, in order. */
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
  return page.evaluate(() => {
    const copy = new DOMParser().parseFromString(window.printed.at(-1), 'text/html');
    return [...copy.querySelectorAll('.pts')].map((mark) => mark.textContent.replace(/[.٫]/gu, ',').replace(/[^\d,]/gu, '')).join(' ');
  });
}
/** The parts' scores everywhere they are told: the ribbon, the Plan, a print and its key. */
async function told(it) {
  const { page, t } = it;
  await it.tab(t.ribbon.assessment);
  const total = () => page.evaluate(() => [...document.querySelectorAll('button, [role=menuitem]')].map((each) => `${each.getAttribute('aria-label') ?? ''} ${each.title} ${each.textContent}`).find((words) => /\d\/\d+ ·/u.test(words)) ?? '');
  let ribbon = await total();
  // Without room for its group, the total is in the group's menu.
  for (const folded of await page.locator('.ne-ribbon .ne-panel .ne-group[data-folded] > button').all()) {
    if (ribbon) break;
    await folded.click();
    ribbon = await total();
    await page.keyboard.press('Escape');
  }
  await it.tab(t.ribbon.home);
  if (!await page.locator('[data-section-scores]').count()) await it.tool(t.panel.plan);
  const plan = await page.locator('[data-section-scores]').innerText();
  // Away again: it stands over the end of the lines.
  await it.tool(t.panel.plan);
  await page.locator('[data-section-scores]').waitFor({ state: 'detached' });
  const scores = (words) => (words.match(/[\d,]+\/\d+/gu) ?? []).slice(0, 2).join(' ');
  const copies = [];
  for (const name of [t.menu.print, t.menu.printKey]) copies.push(await printed(it, name));
  assert.equal(copies[0], copies[1], 'the key prints the same marks');
  return { ribbon: scores(ribbon), plan: scores(plan), print: copies[0] };
}

const CHECKS = [
  ['a mark typed, a sub-question moved, one deleted and an undo give the same totals everywhere', async () => {
    const it = await start('svt');
    const { page, t } = it;
    const all = async (scores, print) => assert.deepEqual(await told(it), { ribbon: scores, plan: scores, print });
    await all('20/20 10/10', '3 3 3 3 8 4 1 1 2 6');
    await it.shot('svt');
    await clickMark(it, 'a1a');
    assert.equal(await it.field.inputValue(), '1');
    await it.shot('mark-control');
    await page.keyboard.type('1,5');
    await page.keyboard.press('Enter');
    await it.control.waitFor({ state: 'detached' });
    await it.until(() => it.points('a1a') === 1.5);
    await all('20/20 10,5/10', '3 3 3 3 8 4,5 1,5 1 2 6');
    await put(it, 'ask:a1a', 'أذكر');
    await it.sheet.locator('[data-question=a1a].is-active').waitFor();
    await page.keyboard.press('Alt+ArrowDown');
    await it.until(() => it.questions().map(({ id }) => id).join() === 'f1,f2,f3,f4,f5,a1,a1b,a1a,a1c,a2');
    await all('20/20 10,5/10', '3 3 3 3 8 4,5 1 1,5 2 6');
    await put(it, 'ask:f5', 'Exercice');
    await it.sheet.locator('[data-question=f5].is-active').waitFor();
    await it.tab(t.ribbon.assessment);
    const remove = page.getByRole('button', { name: t.actions.deleteQuestion, exact: true });
    for (const folded of await page.locator('.ne-ribbon .ne-panel .ne-group[data-folded] > button').all()) {
      if (await remove.count()) break;
      await folded.click();
    }
    await remove.first().click();
    await it.until(() => it.points('f5') === undefined);
    await all('12/20 10,5/10', '3 3 3 3 4,5 1 1,5 2 6');
    await page.keyboard.press('Control+z');
    await it.until(() => it.points('f5') === 8);
    await all('20/20 10,5/10', '3 3 3 3 8 4,5 1 1,5 2 6');
    // Opened again, as it was saved.
    await page.reload();
    await it.sheet.locator('[data-block="ask:f1"]').waitFor();
    await page.waitForTimeout(300);
    await all('20/20 10,5/10', '3 3 3 3 8 4,5 1 1,5 2 6');
    await it.close();
  }],
  ['Enter keeps a mark and Escape leaves it, and the caret goes back where it was', async () => {
    const it = await start('svt');
    const { page } = it;
    await put(it, 'ask:f2', 'Exercice de');
    const was = await caret(it);
    assert.equal(was[1], 'Exercice de');
    for (const [typed, key, points] of [['5', 'Escape', 3], ['٢٫٥', 'Enter', 2.5], ['', 'Enter', 0], ['0', 'Enter', 0], ['3', 'Enter', 3]]) {
      await clickMark(it, 'f1').catch(async () => { throw new Error(`no control for « ${typed} »`); });
      await it.field.fill(typed);
      await page.keyboard.press(key);
      await it.control.waitFor({ state: 'detached' });
      await it.until(() => it.points('f1') === points);
      await page.waitForTimeout(100);
      assert.deepEqual(await caret(it), was, `after « ${typed} »`);
      if (typed === '' || typed === '0') { assert.equal(it.questions()[0].ungraded, typed === '0' ? true : undefined); }
      if (typed === '') break;
    }
    await it.close();
  }],
  ['an incomplete mark stays in its control, and is dropped by a press elsewhere', async () => {
    const it = await start('svt');
    const { page, t } = it;
    await clickMark(it, 'f1');
    await it.field.fill('1,');
    await page.keyboard.press('Enter');
    assert.equal(await it.control.getByRole('alert').innerText(), t.marks.refused.number);
    await it.field.fill('0,3');
    await page.keyboard.press('Enter');
    assert.equal(await it.control.getByRole('alert').innerText(), t.marks.refused.step);
    assert.equal(it.points('f1'), 3);
    await it.shot('mark-refused');
    await put(it, 'ask:f2', 'Exercice');
    await it.control.waitFor({ state: 'detached' });
    await clickMark(it, 'f1');
    assert.equal(await it.field.inputValue(), '3');
    // One that is a mark is kept.
    await it.field.fill('4,5');
    await put(it, 'ask:f2', 'Exercice');
    await it.control.waitFor({ state: 'detached' });
    await it.until(() => it.points('f1') === 4.5);
    await it.close();
  }],
  ['an exercise’s target and a part’s are set beside what their questions add up to', async () => {
    const it = await start('svt');
    const { page, t } = it;
    await clickMark(it, 'a1');
    assert.equal(await it.field.inputValue(), '');
    assert.ok((await it.control.innerText()).includes(t.marks.sum.replace('{{points}}', '4')), await it.control.innerText());
    await it.field.fill('5');
    await page.keyboard.press('Enter');
    await it.until(() => it.questions().find(({ id }) => id === 'a1').planned === 5);
    assert.equal(it.points('a1'), 0);
    // It warns, and leads to the exercise.
    await page.waitForTimeout(200);
    await it.shot('exercise-target');
    await it.sheet.locator('[data-part-points]').first().click();
    await it.control.waitFor();
    assert.equal(await it.field.inputValue(), '10');
    await it.field.fill('12');
    await page.keyboard.press('Enter');
    await it.until(() => it.paper().parts[1].planned === 12);
    await it.close();
  }],
  ['marks typed in the writing count once linked, and change there in their look', async () => {
    const it = await start('written');
    const { page, t } = it;
    const [block] = [() => it.paper().freeBlocks[0]];
    await put(it, 'free:w', '(2');
    await page.waitForTimeout(200);
    assert.equal(await it.control.count(), 0, 'words are words until they are counted');
    await it.tab(t.ribbon.home);
    await it.tool(t.marks.add);
    assert.ok((await it.dialog.innerText()).includes(t.marks.convertHint.replace('{{text}}', '(2 pts)')), await it.dialog.innerText());
    assert.equal(await it.dialog.locator('input').inputValue(), '2');
    await it.shot('link-mark');
    await it.dialog.getByRole('button', { name: t.marks.apply, exact: true }).click();
    await it.until(() => block().layout?.[0]?.points === 2);
    assert.deepEqual([block().paragraphs[1], block().layout], ['Calcule 3 + 4. (2 pts)', [{ index: 1, points: 2, pointsWritten: true }]]);
    assert.equal(await it.sheet.locator('[data-block="free:w"] [data-note]').count(), 0, 'printed once, by the words');
    await put(it, 'free:w', 'Calcule');
    await put(it, 'free:w', '(2');
    await it.control.waitFor();
    await it.shot('written-mark');
    await it.field.fill('1,5');
    await page.keyboard.press('Enter');
    await it.until(() => block().paragraphs[1] === 'Calcule 3 + 4. (1,5 pts)');
    assert.deepEqual([block().layout, block().runs], [[{ index: 1, points: 1.5, pointsWritten: true }], [{ start: 26, end: 35, bold: true, color: 'c00000' }]]);
    // Typed over in the words, the points follow; undone, they come back.
    await put(it, 'free:w', 'Bon');
    await page.keyboard.press('Control+z');
    await it.until(() => block().paragraphs[1] === 'Calcule 3 + 4. (2 pts)' && block().layout[0].points === 2);
    // An exercise a table frames has its marks in its heading already.
    // The undo leaves the caret in the mark, whose field may open over the line below.
    await put(it, 'free:w', 'Bon');
    await it.control.waitFor({ state: 'detached' });
    await put(it, 'free:framed', '(3 po');
    await it.control.waitFor();
    await it.field.fill('4');
    await page.keyboard.press('Enter');
    await it.until(() => it.paper().freeBlocks[1].rows[0][0] === 'Exercice 2 : Relie (4 points)');
    await it.close();
  }],
  ['parts become one score only from what is shown first', async () => {
    const it = await start('svt');
    const { page, t } = it;
    await it.tab(t.ribbon.home);
    await it.tool(t.panel.plan);
    const setting = page.getByRole('radiogroup', { name: t.part.scoring.replace('{{total}}', '20') });
    const combine = () => setting.getByRole('radio', { name: t.part.scoringPaper }).click();
    await combine();
    await it.dialog.waitFor();
    assert.match(await it.dialog.locator('[data-rescale-total]').innerText(), /30\s*20 \/ 20/u);
    assert.deepEqual(await it.dialog.evaluate((box) => [...box.querySelectorAll('li, button')].filter((each) => { const [a, b] = [each, box].map((one) => one.getBoundingClientRect()); return a.right > b.right || a.left < b.left; }).map((each) => each.textContent)), [], 'nothing leaves the window');
    await it.shot('rescale');
    await it.dialog.getByRole('button', { name: t.grid.cancel, exact: true }).click();
    await it.dialog.waitFor({ state: 'detached' });
    assert.equal(it.paper().header.scoring, 'part');
    await combine();
    await it.dialog.getByRole('button', { name: t.rescale.keep, exact: true }).click();
    await it.until(() => it.paper().header.scoring === undefined);
    assert.deepEqual(it.questions().map(({ points }) => points), [3, 3, 3, 3, 8, 0, 1, 1, 2, 6]);
    await it.close();
  }],
  ['several right answers are ticked on the sheet, and shown on the key alone', async () => {
    const it = await start('choice');
    const { page, t } = it;
    await page.locator('.ne-strip').getByRole('button', { name: t.preview.answerKey, exact: true }).click().catch(async () => { await it.tab(t.ribbon.home); await it.tool(t.preview.answerKey); });
    const ticks = it.sheet.locator('[data-question=all]').getByRole('checkbox');
    for (const at of [0, 2]) { await ticks.nth(at).click(); await page.waitForTimeout(150); }
    await it.until(() => it.questions()[0].correctChoiceIds?.join() === 'c0,c2');
    assert.equal(it.questions()[0].correctChoiceId, null);
    await it.shot('several-answers');
    await it.close();
  }],
  ['an exercise whose title is erased keeps its mark to click, after the place of the title', async () => {
    const it = await start('svt');
    const { page, t } = it;
    await put(it, 'ask:a1', 'ألاحظ');
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Delete');
    await it.until(() => it.questions()[5].prompt === '');
    await it.sheet.locator('[data-question=a1].is-active').waitFor();
    const { hint, mark, y } = await it.sheet.locator('[data-block="ask:a1"] [data-paragraph]').evaluate((element, wanted) => {
      element.scrollIntoView({ block: 'center' });
      const [before, after] = ['::before', '::after'].map((name) => getComputedStyle(element, name));
      if (before.content !== JSON.stringify(wanted)) throw new Error(`no hint: ${before.content}`);
      const box = element.getBoundingClientRect();
      const [scale, side] = [box.width / element.offsetWidth, getComputedStyle(element).direction === 'rtl' ? -1 : 1];
      const [start, wide] = [side < 0 ? box.right : box.left, parseFloat(before.width) * scale];
      return { hint: start + side * wide / 2, mark: start + side * (wide + (parseFloat(after.marginInlineStart) + parseFloat(after.width) / 2) * scale), y: box.top + 10 * scale };
    }, t.onPaper.titleHere);
    await page.mouse.click(hint, y);
    await page.waitForTimeout(150);
    assert.equal(await it.control.count(), 0, 'its place is for typing');
    await page.mouse.click(mark, y);
    await it.control.waitFor();
    await it.close();
  }],
  ['a mark still to give is clicked where it goes on the sheet, takes no room and is never printed', async () => {
    const it = await start('missing');
    const { page } = it;
    const tops = () => it.sheet.evaluate((sheet) => [...sheet.querySelectorAll('[data-block^="q:"]')].map((each) => Math.round(each.getBoundingClientRect().top - sheet.getBoundingClientRect().top)));
    const drawnAs = (id) => it.sheet.locator(`[data-block="ask:${id}"] [data-paragraph="0"]`).evaluate((element) => getComputedStyle(element, '::after').content);
    assert.deepEqual([await drawnAs('a'), await drawnAs('b'), await it.sheet.locator('[data-question=m] .pts').innerText()], ['"(…p)"', '"(…p)"', '(…p)']);
    await it.shot('mark-missing');
    const before = await tops();
    const copy = await printed(it, it.t.menu.print);
    assert.equal(copy, '2', 'printed with no mark, and no place for one');
    for (const [id, value, points, ungraded] of [['a', '0', 0, true], ['a', '1,5', 1.5, undefined], ['b', '3', 3, undefined]]) {
      const { x, y } = await drawn(it, `[data-block="ask:${id}"] [data-paragraph="0"]`);
      await page.mouse.click(x, y);
      await it.control.waitFor();
      await it.field.fill(value);
      await page.keyboard.press('Enter');
      await it.until(() => it.points(id) === points && it.questions().find((each) => each.id === id).ungraded === ungraded);
      await page.waitForTimeout(100);
    }
    await it.sheet.locator('[data-question=m] .pts').click();
    await it.control.waitFor();
    await it.field.fill('2');
    await page.keyboard.press('Enter');
    await it.until(() => it.points('m') === 2);
    assert.deepEqual((await tops()).slice(0, 2), before.slice(0, 2), 'the place of a mark takes the room of none');
    await it.close();
  }],
  ['a mark typed in Plan is kept by Enter in one step, and left by Escape', async () => {
    const it = await start('svt');
    const { page, t } = it;
    await it.tab(t.ribbon.home);
    await it.tool(t.panel.plan);
    const badge = page.locator('[data-builder-panel]').getByRole('button', { name: t.pointsShort.replace('{{count}}', '3'), exact: true }).first();
    const field = page.locator('[data-builder-panel]').getByRole('textbox', { name: t.question.points, exact: true });
    await badge.click();
    await field.fill('5');
    await page.keyboard.press('Escape');
    await field.waitFor({ state: 'detached' });
    await badge.click();
    await field.fill('1,3');
    await page.keyboard.press('Enter');
    assert.equal(await field.getAttribute('aria-invalid'), 'true');
    assert.equal(it.points('f1'), 3);
    await field.fill('٢٫٢٥');
    await page.keyboard.press('Enter');
    await it.until(() => it.points('f1') === 2.25);
    await page.keyboard.press('Control+z');
    await it.until(() => it.points('f1') === 3);
    await it.close();
  }],
  ['a paper of writing alone, with no marks, is typed in and saved as before', async () => {
    const it = await start('plain');
    await put(it, 'free:w', 'libre');
    await it.page.keyboard.type(' écrit');
    await it.until(() => it.paper().freeBlocks[0].paragraphs[0] === 'Un texte libre écrit.');
    assert.equal(it.paper().freeBlocks[0].layout, undefined);
    await it.close();
  }],
  ['a finger opens a mark on a phone, and nothing leaves the screen', async () => {
    const it = await start('svt', { width: 390, height: 780, touch: true });
    await clickMark(it, 'f1', true);
    await it.shot('phone');
    const [wide, box] = await it.page.evaluate(() => { const { left, right, height } = document.querySelector('[data-mark-control]').getBoundingClientRect(); return [document.documentElement.scrollWidth - innerWidth, [left >= 0, right <= innerWidth, height > 0]]; });
    assert.ok(wide <= 0); assert.deepEqual(box, [true, true, true]);
    await it.field.fill('2');
    await it.page.keyboard.press('Enter');
    await it.until(() => it.points('f1') === 2);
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
