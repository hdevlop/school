// Run with bun apps/dashboard/scripts/test-exam-native-prompts.mjs [words of a check's name]
// F4a of the continuous editing plan, a trial: the words of short answers as the editor's own text (`?words=native`, never
// in production) beside the same papers as they are today. SHOTS=<folder>: the screens, « today » and « native ».
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { BASELINE } from '../tests/features/Exams/baseline/papers.ts';
import { browser, build, open, paperOf, PIXEL, question, server, styles } from './exam-builder-page.mjs';

const css = `${await styles()}\n${readFileSync(createRequire(import.meta.url).resolve('najm-editor/styles.css'), 'utf8')}`;
const q = (id, prompt, more = {}) => ({ ...question, id, type: 'short_answer', prompt, points: 2, lines: 2, expected: `clé ${id}`, ...more });
const part = (title, ...questions) => [{ id: 'p', title, planned: 0, questions }];
const long = 'Le mouvement volontaire naît dans le cerveau, puis la commande passe par la moelle épinière et par le nerf avant d’arriver au muscle qui se contracte et tire sur les os.';
const papers = () => ({
  two: paperOf({ parts: part('Partie',
    q('a', `${long}\nExplique 3/4 de la réponse.`, { bold: [{ start: 3, end: 12 }], looks: [{ at: 'prompt', runs: [{ start: long.length + 1, end: long.length + 9, color: 'cc0000' }] }] }),
    q('b', 'Écris une phrase sur le nerf.', { points: 3 }), q('c', 'La dernière.')) }),
  subs: paperOf({ header: { ...paperOf({}).header, kind: 'continuous', showPoints: true, numberStyle: 'exercise' }, parts: part('',
    q('head', 'Le sol et ses constituants', { points: 0, lines: 0 }), q('s1', 'Cite deux constituants', { sub: true }), q('s2', `${long} Pourquoi ?`, { sub: true, points: 1 })) }),
  plain: paperOf({ header: { ...paperOf({}).header, kind: 'continuous', showPoints: false }, parts: part('', q('a', long), q('b', 'Une autre.', { spaceAfter: 3 })) }),
  rtl: { ...paperOf({}, 20, 'ar'), parts: part('الجزء', q('a', 'أين تنشأ الرسالة؟ اشرح كلمة école'), q('b', 'كيف تنتقل الرسالة ADN')) },
  picture: paperOf({ parts: part('P', q('a', 'Que montre la photo', { image: { src: PIXEL, width: 30 } }), q('b', 'Et ici ?')) }),
  sized: paperOf({ parts: part('P', q('a', 'Un texte plus grand', { textSize: 'large' }), q('b', 'Un texte usuel')) }),
  pages: paperOf({ parts: part('Partie', ...Array.from({ length: 14 }, (_, at) => q(`q${at}`, `Question numéro ${at + 1}\navec une seconde ligne`, { lines: 5 }))) }),
  mixed: structuredClone(BASELINE.mixed.paper),
});

async function start(app, id, words, options = {}) {
  const school = server({ papers: papers() });
  const it = await open(app, school, `document&id=${id}${words}${id === 'rtl' ? '&lang=ar' : ''}`, { ready: '.ne-sheet .ne-extension', ...options });
  await it.page.waitForTimeout(400);
  return Object.assign(it, { paper: () => school.papers[id], words: (question) => it.page.locator(`.ne-sheet [data-block="ask:${question}"] [data-paragraph]`) });
}
const NATIVE = '&words=native&most=99';
const both = async (run) => Promise.all([run('', 'today'), run(NATIVE, 'native')]);

/** Where each question begins and ends on the sheet, and where its words end, in millimetres of paper. */
const layout = ({ page }) => page.evaluate(() => {
  const sheet = document.querySelector('.ne-sheet');
  const box = sheet.getBoundingClientRect();
  const mm = (px) => px / (box.width / sheet.offsetWidth) / 96 * 25.4;
  return [...sheet.querySelectorAll('[data-block^="q:"].ne-extension')].map((rest) => {
    const id = rest.dataset.block.slice(2);
    const words = sheet.querySelector(`[data-block="ask:${id}"]`);
    const texts = document.createTreeWalker(words ?? rest.querySelector('.prompt'), NodeFilter.SHOW_TEXT, (node) => (node.parentElement.closest('.pts') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT));
    const range = document.createRange();
    let last = null;
    for (let node = texts.nextNode(); node; node = texts.nextNode()) if (node.textContent.trim()) last = node;
    range.selectNodeContents(last);
    const end = [...range.getClientRects()].at(-1);
    return { id, top: mm((words ?? rest.querySelector('.q')).getBoundingClientRect().top - box.top), bottom: mm(rest.getBoundingClientRect().bottom - box.top), endX: mm(end.right - box.left), endY: mm(end.bottom - box.top) };
  });
});

const caret = ({ page }) => page.evaluate(() => ({ block: document.activeElement?.closest('[data-block]')?.dataset.block ?? null, ribbon: document.querySelector('.ne-ribbon [role=tab][aria-selected=true]')?.textContent }));
const promptOf = (it, id) => it.paper().parts[0].questions.find((item) => item.id === id)?.prompt;

const CHECKS = [
  ...['two', 'subs', 'plain', 'rtl', 'picture', 'sized', 'pages', 'mixed'].flatMap((id) => [false, true].map((key) => [`${id}${key ? ', with its key' : ''}: the same places on the same pages`, async (app) => {
    const [today, native] = await both(async (words, name) => {
      const it = await start(app, id, words);
      const before = JSON.stringify(it.paper());
      if (key) {
        await it.page.locator('.ne-ribbon .ne-panel').getByRole('button', { name: it.t.preview.answerKey, exact: true }).click();
        await it.page.waitForTimeout(500);
      }
      await it.shot(`${id}${key ? '-key' : ''}-${name}`);
      // As it prints: the places to write between blocks are the screen's, and shift what follows a part with no title.
      // Over several pages they are part of where a page turns: those are compared as shown.
      if (id !== 'pages') await it.page.addStyleTag({ content: '.ne-sheet .ne-gap{display:none!important}' });
      const found = await layout(it);
      assert.equal(JSON.stringify(it.paper()), before, 'opening it saves nothing');
      await it.close();
      return found;
    });
    assert.equal(native.length, today.length);
    const off = native.flatMap((one, at) => Object.entries(one).flatMap(([name, value]) => (typeof value === 'number' && Math.abs(value - today[at][name]) > 0.35 ? [`${one.id} ${name} ${today[at][name].toFixed(1)} → ${value.toFixed(1)}`] : [])));
    assert.deepEqual(off, []);
  }])),
  ...['', '&assessment'].map((owner) => [`the same words typed give the same paper${owner && ', of an assessment'}`, async (app) => {
    const saved = await both(async (words) => {
      const it = await start(app, 'two', words + owner);
      const target = words ? it.words('b').first() : it.page.locator('.ne-sheet [data-question=b] [data-find=prompt]');
      await target.click({ position: { x: 60, y: 8 } });
      await it.page.keyboard.press('Home');
      await it.page.keyboard.type('Bien ');
      await it.page.keyboard.press('End');
      await it.page.keyboard.type(' puis 1/2');
      await it.saved(() => promptOf(it, 'b') === 'Bien Écris une phrase sur le nerf. puis 1/2');
      const paper = it.paper();
      await it.close();
      return paper;
    });
    assert.deepEqual(saved[1], saved[0]);
  }]),
  ['the arrows, a selection, formatting and one undo go across two prompts', async (app) => {
    const it = await start(app, 'two', NATIVE);
    const before = JSON.stringify(it.paper());
    await it.words('a').nth(1).click({ position: { x: 20, y: 8 } });
    assert.deepEqual(await caret(it), { block: 'ask:a', ribbon: it.t.ribbon.home });
    await it.page.keyboard.press('ArrowDown');
    assert.equal((await caret(it)).block, 'ask:b');
    await it.page.keyboard.press('ArrowUp');
    assert.equal((await caret(it)).block, 'ask:a');
    await it.page.keyboard.press('Home');
    // Its line's end, the rest of its question, then some letters of the next.
    await it.page.keyboard.press('Shift+End');
    for (let step = 0; step < 6; step++) await it.page.keyboard.press('Shift+ArrowRight');
    await it.shot('across');
    await it.page.keyboard.press('Control+i');
    await it.saved(() => it.paper().parts[0].questions[1].italic?.length);
    const [a, b] = it.paper().parts[0].questions;
    assert.deepEqual(a.italic, [{ start: long.length + 1, end: a.prompt.length }]);
    assert.equal(b.italic[0].start, 0);
    await it.page.keyboard.press('Control+z');
    await it.saved(() => JSON.stringify(it.paper()) === before);
    await it.close();
  }],
  ['dragged from one prompt to the next and typed over, then undone', async (app) => {
    const it = await start(app, 'two', NATIVE);
    const before = JSON.stringify(it.paper());
    const [from, to] = [await it.words('a').nth(1).boundingBox(), await it.words('b').first().boundingBox()];
    await it.page.mouse.move(from.x + 80, from.y + 8);
    await it.page.mouse.down();
    await it.page.mouse.move(to.x + 60, to.y + 8, { steps: 8 });
    await it.page.mouse.up();
    await it.page.keyboard.type('X');
    await it.saved(() => it.paper().parts[0].questions.length === 2);
    const [kept] = it.paper().parts[0].questions;
    // The answer lines left are the second question's: its marks and its key stay, the first one's go.
    assert.deepEqual([kept.id, kept.points, kept.expected], ['b', 3, 'clé b']);
    assert.ok(kept.prompt.startsWith(long) && kept.prompt.includes('X'), kept.prompt);
    await it.page.keyboard.press('Control+z');
    await it.saved(() => JSON.stringify(it.paper()) === before);
    await it.close();
  }],
  ['on a phone, in Arabic', async (app) => {
    const it = await start(app, 'rtl', NATIVE, { width: 390, height: 780, touch: true });
    await it.words('b').first().tap();
    assert.equal((await caret(it)).block, 'ask:b');
    await it.shot('phone');
    assert.ok(await it.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await it.close();
  }],
  ['nothing of it in production', async (_app, production) => {
    const it = await start(production, 'two', NATIVE);
    assert.equal(await it.page.locator('.ne-sheet [data-block^="ask:"]').count(), 0);
    await it.close();
  }],
];

const asked = process.argv.slice(2).join(' ');
const chosen = CHECKS.filter(([name]) => name.includes(asked));
let failed = chosen.length ? 0 : 1;
if (failed) console.error(`No check is named « ${asked} »`);
try {
  const [app, production] = [{ css, source: await build('development') }, { css, source: await build('production') }];
  // Three at a time: with more at once a slow computer makes one time out.
  const left = [...chosen];
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let next = left.shift(); next; next = left.shift()) {
      const [name, run] = next;
      await run(app, production).then(() => console.log(`ok    ${name}`), (error) => { failed++; console.log(`FAIL  ${name}\n${String(error.stack ?? error).slice(0, 700)}`); });
    }
  }));
} finally { await browser.close(); }
console.log(failed ? `${failed} failed` : 'passed');
process.exitCode = failed ? 1 : 0;
