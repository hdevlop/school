// F10 of the continuous editing plan: papers from before it, and papers with every piece the format gained, through
// saving, a save that fails, an answer lost, a newer copy, printing and publishing, for an exam and an assessment.
// Then a page too old for its paper, the newer writing paused by the server, and `?editor=old`.
// bun scripts/test-exam-rollout.mjs [part of a check's name]   SHOTS=<folder>: the screens.
import assert from 'node:assert/strict';
import { examPaperPieces } from '@sms/contracts';
import { BASELINE } from '../tests/features/Exams/baseline/papers.ts';
import { ANSWERED, NEWER, PIECES, SECRETS } from '../tests/features/Exams/rollout/papers.ts';
import { browser, build, editorStyles, open, server, styles } from './exam-builder-page.mjs';

const plain = PIECES.planned && { ...PIECES.planned, parts: [{ ...PIECES.planned.parts[0], questions: [{ ...PIECES.planned.parts[0].questions[1], sub: undefined, id: 'a', prompt: 'Cite deux fruits.' }] }] };
const copy = (value) => JSON.parse(JSON.stringify(value));
const ELSEWHERE = { id: 'ailleurs', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: ['Écrit ailleurs.'] };
const pieces = (paper) => [...examPaperPieces(paper)].sort();
const init = () => { if (window !== window.top) window.print = () => { (window.top.printed ??= []).push('<!doctype html>' + document.documentElement.outerHTML); window.dispatchEvent(new Event('afterprint')); }; };

const PATIENCE = 40_000;
/** A check that never ends has failed: a key sent to a tab that died waits for ever. */
const ended = (run) => { let timer; return Promise.race([run, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('not ended after four minutes')), 240_000); })]).finally(() => clearTimeout(timer)); };
async function start(app, paper, query = '', options = {}) {
  const school = options.school ?? server({ papers: { it: copy(paper) }, ...options.server });
  const it = await open(app, school, `document&id=it&lang=fr${query}`, { ready: query.includes('editor=old') ? '.exam-paper' : '.ne-sheet', init, ...options.open });
  const { page, t } = it;
  // What is saved is checked here, not how fast: a busy computer is given the time.
  page.setDefaultTimeout(PATIENCE);
  await page.waitForTimeout(400);
  const sheet = page.locator(query.includes('editor=old') ? '.exam-pages' : '.ne-sheet').first();
  return Object.assign(it, {
    saved: async (check) => {
      for (const end = Date.now() + PATIENCE; Date.now() < end; await page.waitForTimeout(100)) if (await check()) return;
      assert.fail(`not saved: ${check}`);
    },
    school, sheet, paper: () => school.papers.it,
    question: (id) => school.papers.it.parts.flatMap((part) => part.questions).find((each) => each.id === id),
    /** Words typed at the end of the line that says this. */
    typeAt: async (said, words) => {
      const spot = await sheet.evaluate((root, text) => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const at = walker.currentNode.data.indexOf(text);
          if (at < 0 || walker.currentNode.parentElement.closest('[aria-hidden=true]')) continue;
          walker.currentNode.parentElement.scrollIntoView({ block: 'center' });
          const range = document.createRange();
          range.setStart(walker.currentNode, at + text.length - 1);
          range.setEnd(walker.currentNode, at + text.length);
          const box = range.getBoundingClientRect();
          if (box.width) return { x: box.left + 1, y: box.top + box.height / 2 };
        }
        return null;
      }, said);
      assert.ok(spot, `« ${said} » is on the sheet`);
      await page.mouse.click(spot.x, spot.y);
      await page.keyboard.press('End');
      await page.keyboard.type(words);
    },
    status: (name) => page.getByRole('button', { name, exact: true }).first(),
    dialogOf: (name) => page.getByRole('dialog', { name, exact: true }),
    print: async () => {
      await page.keyboard.press('Control+p');
      const anyway = page.getByRole('button', { name: t.print?.anyway ?? 'Imprimer quand même', exact: true });
      await Promise.race([page.waitForFunction(() => window.printed?.length), anyway.waitFor().then(() => anyway.click())]);
      await page.waitForFunction(() => window.printed?.length);
      return page.evaluate(() => window.printed.at(-1));
    },
  });
}

/** One paper's whole life, the question `id` corrected all along; nothing else of it may change. */
const life = (paper, id, query) => async (app) => {
  const it = await start(app, paper, query);
  const { page, school, t } = it;
  const words = paper.parts.flatMap((part) => part.questions).find((each) => each.id === id).prompt.split('\n').at(-1);
  const same = (now, prompt) => {
    const { freeBlocks = [], ...rest } = copy(now);
    const { freeBlocks: were = [], ...before } = copy(paper);
    for (const part of before.parts) for (const each of part.questions) if (each.id === id) each.prompt = prompt;
    assert.deepEqual(rest, before);
    assert.deepEqual(freeBlocks, were);
  };
  const whole = (added) => { const lines = paper.parts.flatMap((part) => part.questions).find((each) => each.id === id).prompt.split('\n'); return [...lines.slice(0, -1), lines.at(-1) + added].join('\n'); };
  const saved = (added) => it.saved(() => it.question(id).prompt === whole(added)).catch(async () => { assert.fail(`after «${added} »: ${JSON.stringify(it.question(id).prompt)} is stored, ${JSON.stringify(await page.locator('.ne-strip').innerText())} said, ${JSON.stringify(await page.evaluate((said) => [...document.querySelectorAll('.ne-sheet .ne-text')].map((each) => each.textContent).filter((each) => each.includes(said)), words.slice(0, 8)))} shown`); });

  // Opened and walked through, nothing is sent.
  await it.typeAt(words, '');
  for (let step = 0; step < 14; step++) await page.keyboard.press(step % 3 ? 'ArrowUp' : 'ArrowLeft');
  await page.waitForTimeout(900);
  assert.deepEqual([school.sent.length, school.papers.it], [0, copy(paper)]);

  await it.typeAt(words, ' un');
  await saved(' un');
  same(it.paper(), whole(' un'));

  // Saves that fail: said, tried again with what is typed next.
  school.refuseSaves(true);
  await page.keyboard.type(' deux');
  await it.status(t.save.failed).waitFor();
  assert.equal(it.question(id).prompt, whole(' un'));
  school.refuseSaves(false);
  await page.keyboard.type(' trois');
  await saved(' un deux trois');

  // Saved, its answer lost: the page knows its own save again.
  school.loseAnswer();
  await page.keyboard.type(' quatre');
  await it.saved(() => school.lost() === 1);
  await page.keyboard.type(' cinq');
  await saved(' un deux trois quatre cinq');
  assert.equal(await it.dialogOf(t.conflict.title).count(), 0);

  await page.reload();
  await it.sheet.getByText('un deux trois quatre cinq').first().waitFor();
  same(it.paper(), whole(' un deux trois quatre cinq'));

  // Saved elsewhere meanwhile: nothing is written over it before the teacher says so.
  school.saveElsewhere(['it'], (now) => ({ ...now, freeBlocks: [...(now.freeBlocks ?? []), ELSEWHERE] }));
  await it.typeAt('quatre cinq', ' six');
  await it.dialogOf(t.conflict.title).waitFor().catch(async () => { await it.shot('no-conflict'); assert.fail(`no conflict: ${JSON.stringify([it.question(id).prompt, school.sent.length])} ${JSON.stringify(await page.locator('.ne-strip').innerText())} ${await page.evaluate(() => [document.activeElement.className, String(getSelection()), [...document.querySelectorAll('.ne-sheet .ne-text')].map((each) => each.textContent).join(' / ')].join(' | '))}`); });
  assert.ok(it.paper().freeBlocks.some((block) => block.id === 'ailleurs'));
  await it.dialogOf(t.conflict.title).getByRole('button', { name: t.conflict.replace, exact: true }).click();
  await saved(' un deux trois quatre cinq six');
  same(it.paper(), whole(' un deux trois quatre cinq six'));
  assert.ok(school.versions.it.find(({ reason }) => reason === 'replace').paper.freeBlocks.some((block) => block.id === 'ailleurs'));

  const print = await it.print();
  assert.ok(print.replace(/<[^>]+>/gu, '').includes('quatre cinq six'));

  await page.keyboard.press('Escape');
  await page.locator('.ne-strip').getByRole('button', { name: t.actions.publish, exact: true }).click();
  await it.dialog.getByRole('button', { name: new RegExp(`^(${t.publish.anyway}|${t.publish.confirm.split(' {{')[0]}.*)$`) }).click();
  await it.saved(() => school.published.it);
  same(school.published.it, whole(' un deux trois quatre cinq six'));
  assert.deepEqual(pieces(school.published.it), pieces(paper));
  await it.close();
};

const CHECKS = [
  ...['', '&assessment'].flatMap((query) => [
    [`a paper from before: opened, corrected, saved through failures, printed and published${query}`, life(BASELINE.old.paper, 'o-short', query)],
    [`a paper with every newer piece: the same, each piece kept${query}`, life(NEWER, 'pictureLine-a', query)],
  ]),
  ['the pupils’ side holds no answer: the page, a search, what is copied and the print', async (app) => {
    const it = await start(app, ANSWERED);
    const { page } = it;
    const free = (what, said) => assert.deepEqual(SECRETS.filter((secret) => said.includes(secret)), [], what);
    free('the page', await page.evaluate(() => document.body.outerHTML));
    await page.evaluate(() => {
      window.copied = [];
      window.addEventListener('copy', (event) => { for (const type of event.clipboardData.types) window.copied.push([type, event.clipboardData.getData(type)]); });
    });
    await it.typeAt('Lis chaque consigne.', '');
    for (let once = 0; once < 3; once++) await page.keyboard.press('Control+a');
    await page.keyboard.press('Control+c');
    const copied = await page.evaluate(() => window.copied);
    assert.ok(copied.some(([, said]) => said.includes('Consigne short_answer.')), JSON.stringify(copied).slice(0, 300));
    for (const [type, said] of copied) free(`copied as ${type}`, said);
    const print = await it.print();
    assert.ok(print.includes('Consigne'));
    free('the print', print);
    await it.close();
  }],
  ['a page too old for its paper writes nothing, and its text comes back once loaded again', async (app) => {
    const it = await start(app, NEWER);
    const { page, school, t } = it;
    school.needMore(true);
    await it.typeAt('Lis chaque consigne.', ' Relis.');
    const said = page.locator('[data-sonner-toast]').filter({ hasText: t.outdated.said });
    await said.waitFor();
    await it.shot('outdated');
    await page.keyboard.type(' Encore.');
    await page.waitForTimeout(900);
    assert.deepEqual(school.papers.it, copy(NEWER));
    assert.equal(await it.dialogOf(t.conflict.title).count(), 0);
    // The page of the newer build reads it, and offers the text back.
    school.needMore(false);
    await Promise.all([page.waitForEvent('load'), said.getByRole('button', { name: t.outdated.reload, exact: true }).click()]);
    // Offered once: two notices would hide one another.
    await page.getByRole('button', { name: t.conflict.asideTake, exact: true }).click();
    await it.saved(() => it.paper().freeBlocks[0].paragraphs[0] === 'Lis chaque consigne. Relis. Encore.');
    assert.deepEqual(pieces(it.paper()), pieces(NEWER));
    await it.close();
  }],
  ['storage full: reload keeps the page open and the latest unsaved writing available', async (app) => {
    const it = await start(app, NEWER);
    const { page, school, t } = it;
    await page.evaluate(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key.startsWith('sms.examPaper.aside.')) throw new DOMException('Full', 'QuotaExceededError');
        return write.call(this, key, value);
      };
    });
    school.needMore(true);
    await it.typeAt('Lis chaque consigne.', ' Relis.');
    const said = page.locator('[data-sonner-toast]').filter({ hasText: t.outdated.said });
    await said.getByRole('button', { name: t.outdated.reload, exact: true }).click();
    await page.getByText(t.outdated.recoveryFailed, { exact: true }).waitFor();
    assert.ok((await it.sheet.innerText()).includes('Lis chaque consigne. Relis.'));
    assert.deepEqual(school.papers.it, copy(NEWER));
    await it.close();
  }],
  ['a page too old does not publish either', async (app) => {
    const it = await start(app, NEWER);
    const { page, school, t } = it;
    school.needMore(true);
    await page.locator('.ne-strip').getByRole('button', { name: t.actions.publish, exact: true }).click();
    await it.dialog.getByRole('button', { name: new RegExp(`^(${t.publish.anyway}|${t.publish.confirm.split(' {{')[0]}.*)$`) }).click();
    await page.locator('[data-sonner-toast]').filter({ hasText: t.outdated.said }).waitFor();
    assert.equal(school.published.it, undefined);
    await it.close();
  }],
  ['paused: a paper without the newer pieces takes none, and is written on as before', async (app) => {
    const it = await start(app, plain, '', { server: { newEditing: false } });
    const { page, school, t } = it;
    assert.equal(await it.sheet.locator('.ne-text[data-block^="ask:"]').count(), 0, 'questions are School’s fields');
    await it.typeAt('Cite deux fruits.', ' Vite.');
    await it.saved(() => it.question('a').prompt === 'Cite deux fruits. Vite.');
    // Marks typed among the words are words.
    await it.typeAt('Lis chaque consigne.', ' (2 pts)');
    await it.saved(() => it.paper().freeBlocks[0].paragraphs[0].endsWith('(2 pts)'));
    // To look at again: a newer piece.
    await it.sheet.getByText('Cite deux').first().click();
    const sent = school.sent.length;
    await page.locator('.ne-ribbon').getByRole('tab', { name: t.ribbon.assessment, exact: true }).click();
    await page.locator('.ne-ribbon .ne-panel').getByRole('button', { name: t.review.badge, exact: true }).click();
    await page.getByText(t.paused, { exact: true }).waitFor();
    await it.shot('paused');
    await page.waitForTimeout(900);
    assert.deepEqual([pieces(it.paper()), school.sent.length], [[], sent]);
    await it.close();
  }],
  ['paused: written exercises are still recognised, in the look there was before', async (app) => {
    const paper = { ...plain, parts: [], freeBlocks: [{ id: 'w', kind: 'text', partId: null, beforeQuestionId: null,
      paragraphs: ['Exercice 1 (2 pts)', '1) Pourquoi pleut-il ? (1 pt) \t', '2) Cite un nuage. (1 pt) \t'], layout: [1, 2].map((index) => ({ index, tabs: [{ at: 180, kind: 'end', leader: 'dot' }] })) }] };
    const it = await start(app, paper, '', { server: { newEditing: false } });
    const { page, t } = it;
    await page.locator('.ne-ribbon').getByRole('tab', { name: t.ribbon.assessment, exact: true }).click();
    await page.locator('.ne-ribbon .ne-panel').getByRole('button', { name: new RegExp(`^${t.exercises.action}`) }).click();
    await it.dialog.getByRole('button', { name: t.exercises.confirm, exact: true }).click();
    await it.saved(() => it.paper().parts[0]?.questions.length === 2);
    assert.deepEqual([pieces(it.paper()), it.paper().parts[0].questions.map(({ lines }) => lines)], [[], [1, 1]]);
    assert.equal(await page.locator('[data-sonner-toast]').filter({ hasText: t.paused }).count(), 0);
    await it.close();
  }],
  ['paused: removing the last review flag still allows putting it back', async (app) => {
    const it = await start(app, PIECES.marked, '', { server: { newEditing: false } });
    const { page, t } = it;
    await it.sheet.getByText('Cite deux villes.').first().click();
    await page.locator('.ne-ribbon').getByRole('tab', { name: t.ribbon.assessment, exact: true }).click();
    const flag = page.locator('.ne-ribbon .ne-panel').getByRole('button', { name: t.review.badge, exact: true });
    await flag.click();
    await it.saved(() => !it.question('a').review);
    await flag.click();
    await it.saved(() => it.question('a').review === 'marked');
    await it.close();
  }],
  ['paused: a paper with two scores is written in as before, and a heading changed moves no marks', async (app) => {
    const each = (id, title, points) => ({ ...plain.parts[0], id, title, planned: 0, questions: [{ ...plain.parts[0].questions[0], id: `q-${id}`, prompt: `Consigne ${id}.`, points }] });
    const paper = { ...plain, header: { ...plain.header, totalPoints: 20, scoring: 'part' }, parts: [each('a', 'Exercice 1', 8), each('b', 'Exercice 2', 12), each('c', 'تمرين 1', 10)] };
    const it = await start(app, paper, '', { server: { newEditing: false } });
    const { page, t } = it;
    await it.typeAt('Consigne a.', ' Relis.');
    await page.evaluate(() => document.activeElement.blur());
    await it.saved(() => it.question('q-a').prompt === 'Consigne a. Relis.');
    assert.deepEqual(pieces(it.paper()), []);
    await it.typeAt('Exercice 2', ' bis');
    await page.keyboard.press('Control+Shift+ArrowLeft');
    await page.keyboard.press('Control+Shift+ArrowLeft');
    await page.keyboard.press('Control+Shift+ArrowLeft');
    await page.keyboard.type('Le sol');
    await page.evaluate(() => document.activeElement.blur());
    await it.saved(() => it.paper().parts[1].title === 'Le sol').catch(() => assert.fail(`the title is « ${it.paper().parts[1].title} »`));
    assert.deepEqual(it.paper().parts.map((part) => part.scoreGroup), [0, 0, 1]);
    assert.equal(await page.locator('[data-sonner-toast]').filter({ hasText: t.paused }).count(), 0);
    await it.close();
  }],
  ['paused: a paper that has the pieces keeps them, takes more, and a version of it comes back', async (app) => {
    const school = server({ papers: { it: copy(NEWER) }, newEditing: false });
    school.keepNow('it');
    school.saveElsewhere(['it'], () => copy(plain));
    const it = await start(app, plain, '', { school });
    const { page, t } = it;
    await page.getByRole('button', { name: t.ribbon.file, exact: true }).click();
    await page.getByRole('menuitem', { name: t.versions.title, exact: true }).click();
    await it.dialog.getByRole('button', { name: t.versions.restore, exact: true }).click();
    await it.saved(() => pieces(it.paper()).length === pieces(NEWER).length);
    await it.typeAt('Lis chaque consigne.', ' Relis.');
    await it.saved(() => it.paper().freeBlocks[0].paragraphs[0] === 'Lis chaque consigne. Relis.');
    assert.deepEqual(it.paper().parts, copy(NEWER).parts);
    await it.close();
  }],
  ['?editor=old draws, keeps and saves every newer piece', async (app) => {
    const it = await start(app, NEWER, '&editor=old');
    await it.page.waitForTimeout(900);
    assert.equal(it.school.sent.length, 0);
    const lines = ['Cite deux animaux.', 'Cite deux fruits.', 'Cite deux villes.', 'Coche les couleurs.', 'Un exemple pour commencer.', 'Observe la figure.', 'Nomme-la.'];
    for (const [at, line] of ['Lis chaque consigne.', ...lines].entries()) {
      await it.typeAt(line, ` z${at}`);
      // These sheets take a question's words once it is left.
      await it.page.evaluate(() => document.activeElement.blur());
      await it.saved(() => JSON.stringify(it.paper()).includes(`${line} z${at}`)).catch(async () => { await it.shot('old-editor'); assert.fail(`« ${line} » is typed in: ${it.paper().parts[0].questions.map((each) => each.prompt).join(' | ')}`); });
    }
    const back = JSON.parse(JSON.stringify(it.paper()).replace(/ z\d/gu, ''));
    assert.deepEqual(back.parts, copy(NEWER).parts);
    assert.deepEqual(back.freeBlocks, copy(NEWER).freeBlocks);
    await it.close();
  }],
];

const asked = process.argv.slice(2).join(' ');
const chosen = CHECKS.filter(([name]) => name.includes(asked));
let failed = chosen.length ? 0 : 1;
if (failed) console.error(`No check is named « ${asked} »`);
try {
  const css = `${await styles()}\n${editorStyles()}`;
  const [development, production] = await Promise.all(['development', 'production'].map(async (mode) => ({ css, source: await build(mode) })));
  const left = chosen.flatMap(([name, run]) => [[name, run, development], [`${name} (production)`, run, production]]);
  await Promise.all(Array.from({ length: 2 }, async () => {
    for (let next = left.shift(); next; next = left.shift()) {
      const [name, run, app] = next;
      await ended(run(app)).then(() => console.log(`ok    ${name}`), (error) => { failed++; console.log(`FAIL  ${name}\n${String(error.stack ?? error).slice(0, 1200)}`); });
    }
  }));
} finally { await browser.close(); }
console.log(failed ? `${failed} failed` : 'passed');
process.exitCode = failed ? 1 : 0;
