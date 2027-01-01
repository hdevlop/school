// Run with bun apps/dashboard/scripts/test-exam-native-prompts.mjs [words of a check's name]
// F3 of the continuous editing plan: the words of short answers as the editor's own text, beside the same papers in
// School's fields (`?words=school`), then a selection over several questions. SHOTS=<folder>: the screens.
// NAJM_EDITOR=<folder of najm-editor, built>: with one not published yet.
import assert from 'node:assert/strict';
import { BASELINE, PICTURE } from '../tests/features/Exams/baseline/papers.ts';
import { browser, build, editorStyles, open, paperOf, PIXEL, question, server, styles } from './exam-builder-page.mjs';

const css = `${await styles()}\n${editorStyles()}`;
const q = (id, prompt, more = {}) => ({ ...question, id, type: 'short_answer', prompt, points: 2, lines: 2, expected: `clé ${id}`, ...more });
const part = (title, ...questions) => [{ id: 'p', title, planned: 0, questions }];
const long = 'Le mouvement volontaire naît dans le cerveau, puis la commande passe par la moelle épinière et par le nerf avant d’arriver au muscle qui se contracte et tire sur les os.';
const mcq = (id, prompt, more = {}) => ({ ...question, id, type: 'mcq', prompt, points: 1, choices: ['Rabat', 'Fès', 'Oujda'].map((text, at) => ({ id: `${id}${at}`, text })), correctChoiceId: `${id}0`, ...more });
const rows = (...list) => list.map(([left, right], at) => ({ id: `r${at}`, left, right }));
/** The kinds of F4c, family by family: a question of each, then one with what else a question of its kind can have. */
const kinds = {
  writing: ['writing', { lines: 3 }],
  true_false: ['true_false', { pairs: rows(['Le soleil brille', 'true'], ['La lune chauffe', 'false']) }],
  reorder: ['reorder', { sentences: ['Il se lève.', 'Il mange.', 'Il part.'], order: [2, 0, 1] }],
  matching: ['matching', { pairs: rows(['chat', 'miaule'], ['chien', 'aboie'], ['coq', 'chante']), order: [1, 2, 0] }],
  transform: ['transform', { example: true, pairs: rows(['un mot', 'des mots'], ['un chat', 'des chats']) }],
  table: ['table', { table: { columns: ['Singulier', 'Pluriel'], rows: [['cheval', '{chevaux}'], ['nez', 'nez']] } }],
  classify: ['classify', { table: { columns: ['Fruits', 'Légumes'], rows: [['pomme', 'navet'], ['', 'chou']] }, order: [2, 0, 1] }],
  operations: ['operations', { pairs: rows(['45 + 23', '68'], ['31 + 8', '39']) }],
  figure: ['figure', {}],
  chart: ['chart', { pairs: rows(['Lundi', '4'], ['Mardi', '8']), lines: 1 }],
  problem: ['problem', { pairs: rows(['Combien paie-t-il ?', '3'], ['Que reste-t-il ?', '2']) }],
  label: ['label', { image: { src: PIXEL, width: 40 }, labels: [{ id: 'l1', x: 20, y: 30, text: 'fleur' }], lines: 1 }],
};
const kind = (id, prompt, more = {}) => q(id, prompt, { type: kinds[id.replace(/\d$/u, '')][0], ...kinds[id.replace(/\d$/u, '')][1], ...more });
const family = (...ids) => paperOf({ parts: part('Partie', ...ids.flatMap((id) => [kind(id, 'Fais ce qui suit'), kind(`${id}1`, `${long}\nPuis 3/4 de la page.`, { bold: [{ start: 3, end: 12 }], textSize: 'large', points: 1.5, ...(id === 'label' ? {} : { image: { src: PIXEL, width: 20 }, mediaPlace: 'after' }) }), kind(`${id}2`, 'Et ceci', { sub: true })])) });
const papers = () => ({
  lines: family('writing', 'true_false', 'reorder'),
  rows: family('matching', 'transform', 'table', 'classify'),
  drawn: family('operations', 'figure', 'chart', 'problem', 'label'),
  // F4d: a picture between two paragraphs: under the first, with its points, under an equation and over one, in larger words, over a multiple choice, and over a page's end.
  between: paperOf({ parts: part('Partie',
    q('a', `${long}\nPuis explique.\nEnfin conclus.`, { image: { src: PICTURE, width: 45 }, pictureLine: 0 }),
    q('b', 'Calcule\n345 – (24,56 + 7) =\npuis vérifie', { image: { src: PICTURE, width: 60 }, pictureLine: 1 }),
    q('f', 'Regarde\n12 + 3 =', { image: { src: PICTURE, width: 20 }, pictureLine: 0 }),
    mcq('c', 'Observe la carte\nQuelle est la capitale ?', { textSize: 'large', image: { src: PICTURE, width: 30 }, pictureLine: 0 }),
    q('d', 'Regarde\net écris', { lines: 6, image: { src: PICTURE, width: 100 }, pictureLine: 0 }), q('e', 'La fin')) }),
  betweenAr: { ...paperOf({}, 20, 'ar'), parts: part('الجزء', q('a', 'لاحظ الصورة\nثم اشرح\nوأجب', { image: { src: PICTURE, width: 45 }, pictureLine: 1 }), q('b', 'أكمل')) },
  // The two kinds typed in School's own fields.
  fields: paperOf({ parts: part('Partie',
    { ...question, id: 'g', type: 'fill_blank', prompt: 'Observe puis complète\nLe chat ____ sur le mur\nIl dort', expected: 'saute', image: { src: PICTURE, width: 40 }, pictureLine: 0 },
    { ...question, id: 'm', type: 'mark', prompt: 'Souligne le verbe\nIl {mange} une pomme', image: { src: PICTURE, width: 40 }, pictureLine: 0 }) }),
  // One statement, its two boxes under it, and the same kinds from right to left.
  autres: { ...paperOf({}, 20, 'ar'), parts: part('الجزء', kind('true_false', 'الشمس كبيرة', { pairs: [], answer: true }), kind('writing', 'اكتب جملة'), kind('matching', 'صل'), kind('transform', 'حول'), kind('operations', 'احسب'), kind('problem', '')) },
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
  sums: paperOf({ parts: part('Calcul', q('a', 'Calcule\n345 – (24,56 + 7) =\npuis vérifie'), q('b', '12 + 5 ='), q('c', '')) }),
  mixed: structuredClone(BASELINE.mixed.paper),
  // Multiple choices: on one line, two to a line, as a sub-question, larger, with pictures, over two lines.
  choices: paperOf({ parts: part('Choix', mcq('a', 'Quelle est la capitale ?\nCoche une case.'), mcq('b', `${long} Laquelle ?`, { perLine: 2, points: 1.5 }), q('h', 'Observe', { points: 0, lines: 0 }),
    mcq('s', 'La bonne', { sub: true }), mcq('l', 'En grand', { textSize: 'large' }), mcq('i', 'Colorie', { choices: ['x', 'y'].map((id) => ({ id: `i${id}`, text: id, picture: PIXEL })), correctChoiceId: 'iy' }), mcq('e', '')) }),
  answers: { ...paperOf({}, 20, 'ar'), parts: part('الجزء', mcq('a', 'ما هي العاصمة؟'), q('b', 'اشرح')) },
  // Ordinary writing alone in its part, to make questions of.
  written: {
    ...paperOf({ parts: part('Partie', q('n', 'La suite.')) }),
    freeBlocks: [
      { id: 't', kind: 'text', partId: 'p', beforeQuestionId: 'n', paragraphs: ['Lis bien.', 'Observe le volcan.', 'Que vois-tu ?', 'Quelle est la capitale ?', '☐ Fès', '☐ Rabat *', 'Une photo :'], layout: [{ index: 1, points: 2 }] },
      { id: 'pic', kind: 'image', partId: 'p', beforeQuestionId: 'n', src: PIXEL, width: 20, ratio: 1, align: 'center' },
      { id: 'u', kind: 'text', partId: 'p', beforeQuestionId: 'n', paragraphs: ['Que montre-t-elle ?', 'Fin.'] },
    ],
  },
  // Free writing before the first question, a picture and free writing between the two, a question of School's own after.
  around: {
    ...paperOf({
      text: { none: false, title: 'Le texte', body: 'Un texte à lire.' },
      parts: part('Partie', q('a', 'Explique la première phrase.', { bold: [{ start: 0, end: 8 }] }), q('b', 'Décris la deuxième image.', { points: 3 }),
        { ...question, id: 'm', type: 'mark', prompt: 'Choisis.', points: 1 }, q('c', 'La dernière question.')),
    }),
    freeBlocks: [
      { id: 'f', kind: 'text', partId: 'p', beforeQuestionId: 'a', paragraphs: ['Lis bien avant.'] },
      { id: 'pic', kind: 'image', partId: 'p', beforeQuestionId: 'b', src: PIXEL, width: 10, ratio: 1, align: 'center' },
      { id: 'g', kind: 'text', partId: 'p', beforeQuestionId: 'b', paragraphs: ['Entre les deux.'] },
    ],
  },
});

async function start(app, id, words, options = {}) {
  const school = server({ papers: { ...papers(), ...(options.paper ? { [id]: options.paper } : {}) } });
  const it = await open(app, school, `document&id=${id}${words}${id === 'rtl' ? '&lang=ar' : ''}`, { ready: '.ne-sheet .ne-extension', ...(['around', 'written'].includes(id) ? { height: 1250 } : {}), ...options });
  await it.page.waitForTimeout(400);
  // What the page asked before doing it, and what it is answered.
  const own = { said: [], answer: true };
  it.page.removeAllListeners('dialog');
  it.page.on('dialog', (dialog) => { it.said.push(dialog.message()); return it.answer ? dialog.accept() : dialog.dismiss(); });
  return Object.assign(it, own, { sheet: it.page.locator('.ne-sheet'), paper: () => school.papers[id], words: (question) => it.page.locator(`.ne-sheet [data-block="ask:${question}"] [data-paragraph]`) });
}
const NATIVE = '', FIELDS = '&words=school';
const both = async (run) => Promise.all([run(FIELDS, 'today'), run(NATIVE, 'native')]);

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
    let last = words ?? rest.querySelector('.prompt');
    for (let node = texts.nextNode(); node; node = texts.nextNode()) if (node.textContent.trim()) last = node;
    range.selectNodeContents(last);
    const end = [...range.getClientRects()].at(-1);
    return { id, top: mm((words ?? rest.querySelector('.q')).getBoundingClientRect().top - box.top), bottom: mm(rest.getBoundingClientRect().bottom - box.top), endX: mm(end.right - box.left), endY: mm(end.bottom - box.top) };
  });
});

const caret = ({ page }) => page.evaluate(() => ({ block: document.activeElement?.closest('[data-block]')?.dataset.block ?? null, ribbon: document.querySelector('.ne-ribbon [role=tab][aria-selected=true]')?.textContent }));
const questionsOf = (it) => it.paper().parts[0].questions;
const prompt = (it, id) => questionsOf(it).find((item) => item.id === id)?.prompt;
/** Where some words of a question end on the screen. */
const point = (it, id, words) => it.page.locator(`.ne-sheet [data-block="ask:${id}"]`).evaluate((block, count) => {
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let left = count;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (left > node.length) { left -= node.length; continue; }
    const range = document.createRange();
    range.setStart(node, left);
    const box = range.getClientRects()[0] ?? node.parentElement.getBoundingClientRect();
    return { x: box.left, y: (box.top + box.bottom) / 2 };
  }
  throw new Error('not so many words');
}, words.length);
/** The caret put after some words of a question, with the mouse. */
async function put(it, id, words) {
  // In the middle of the window: at its top, the ruler may stand over the first line.
  await it.page.locator(`.ne-sheet [data-block="ask:${id}"]`).evaluate((block) => block.scrollIntoView({ block: 'center' }));
  await it.page.waitForTimeout(60);
  const { x, y } = await point(it, id, words);
  await it.page.mouse.click(x + (words ? 0 : 1), y);
  assert.equal((await caret(it)).block, `ask:${id}`);
}
/** Dragged from after some words of a question to after some of another. */
async function over(it, [from, before], [to, after]) {
  await it.page.locator(`.ne-sheet [data-block="ask:${from}"]`).scrollIntoViewIfNeeded();
  const [one, two] = [await point(it, from, before), await point(it, to, after)];
  await it.page.mouse.move(one.x, one.y);
  await it.page.mouse.down();
  await it.page.mouse.move((one.x + two.x) / 2, (one.y + two.y) / 2, { steps: 4 });
  await it.page.mouse.move(two.x, two.y, { steps: 6 });
  await it.page.mouse.up();
  await it.page.waitForTimeout(100);
}
/** What the sheet shows as selected: the words, then the things. */
const selected = (it) => it.page.evaluate(() => [[...(CSS.highlights.get('ne-range') ?? [])].map(String).join(''), [...document.querySelectorAll('.ne-sheet [data-selected]')].map((node) => node.dataset.block)]);
/** Copied with the keys: the words another program is given. */
async function copy(it) {
  await it.page.evaluate(() => window.addEventListener('copy', (event) => { window.copied = event.clipboardData.getData('text/plain'); }, { once: true }));
  await it.page.keyboard.press('Control+c');
  return it.page.evaluate(() => window.copied);
}
const capital = (words) => words.charAt(0).toUpperCase() + words.slice(1);
const questionTab = async ({ page, t }) => { await page.locator('.ne-ribbon').getByRole('tab', { name: t.ribbon.assessment, exact: true }).click(); };
/** One of the ribbon's tools, none where it is not offered: in the menu of its group, opened, when there is no room for the group. */
async function ribbonTool({ page }, name) {
  const panel = page.locator('.ne-ribbon .ne-panel');
  const tool = panel.getByRole('button', { name, exact: true });
  for (const folded of await panel.locator('.ne-group[data-folded] > button').all()) {
    if (await tool.count()) break;
    await folded.click();
  }
  return tool;
}
/** The marks of a paper, its questions' and its writing's. */
const scored = ({ parts, freeBlocks }) => parts.flatMap(({ questions }) => questions).reduce((sum, { points }) => sum + points, 0)
  + freeBlocks.flatMap(({ layout = [] }) => layout).reduce((sum, { points = 0 }) => sum + points, 0);
/** Ordinary writing selected with the mouse, from before some words to the end of others. */
async function selectWriting(it, from, to) {
  const places = await it.sheet.evaluate((sheet, [first, last]) => [first, last].map((words, at) => {
    const walker = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const found = node.data.indexOf(words);
      if (found < 0) continue;
      node.parentElement.scrollIntoView({ block: 'nearest' });
      const range = document.createRange();
      range.setStart(node, at ? found + words.length - 1 : found); range.setEnd(node, at ? found + words.length : found + 1);
      const box = range.getBoundingClientRect();
      return { x: at ? box.right - 0.5 : box.left + 0.5, y: (box.top + box.bottom) / 2 };
    }
    throw new Error(`no ${words}`);
  }), [from, to]);
  await it.page.mouse.move(places[0].x, places[0].y);
  await it.page.mouse.down();
  await it.page.mouse.move(places[1].x - 20, places[1].y, { steps: 6 });
  await it.page.mouse.move(places[1].x + 2, places[1].y, { steps: 4 });
  await it.page.mouse.up();
  await it.page.waitForTimeout(150);
}
/** A picture pasted where the caret is. */
const pastePicture = ({ page }) => page.evaluate(async (src) => {
  const data = new DataTransfer();
  data.items.add(new File([await (await fetch(src)).blob()], 'photo.png', { type: 'image/png' }));
  document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
}, PIXEL);
/** Letters typed more than a second apart, as on a slow computer, are steps of their own: as many presses as were typed. */
const TYPED = 20;
/** Taken back or done again, until the paper is this one, in `most` presses at the most. */
async function travel(it, keys, paper, most) {
  const there = () => JSON.stringify(it.paper()) === paper;
  const seen = [it.paper().parts[0].questions.map((q) => [q.id, q.prompt])];
  for (let press = 0; press < most && !there(); press++) {
    const was = JSON.stringify(it.paper());
    await it.page.keyboard.press(keys);
    await it.saved(() => JSON.stringify(it.paper()) !== was).catch((error) => { throw new Error(`${keys} ${press + 1} did nothing: ${JSON.stringify(seen)}\n${error.message}`); });
    seen.push(it.paper().parts[0].questions.map((q) => [q.id, q.prompt]));
  }
  assert.ok(there(), `${keys} ${most}: ${JSON.stringify(seen)}\n${paper.slice(0, 1200)}\n${JSON.stringify(it.paper()).slice(0, 1200)}`);
}
const promptOf = (it, id) => it.paper().parts[0].questions.find((item) => item.id === id)?.prompt;

const CHECKS = [
  ...['two', 'subs', 'plain', 'rtl', 'picture', 'sized', 'pages', 'sums', 'mixed', 'choices', 'lines', 'rows', 'drawn', 'autres', 'between', 'betweenAr'].flatMap((id) => [false, true].map((key) => [`${id}${key ? ', with its key' : ''}: the same places on the same pages`, async (app) => {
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
      if (!['pages', 'lines', 'rows', 'drawn', 'autres', 'between'].includes(id)) await it.page.addStyleTag({ content: '.ne-sheet .ne-gap{display:none!important}' });
      const found = await layout(it);
      assert.equal(JSON.stringify(it.paper()), before, 'opening it saves nothing');
      await it.close();
      return found;
    });
    assert.equal(native.length, today.length);
    // With no words, nothing ends on the line but the dots.
    for (const list of [today, native]) for (const one of list) if ((id === 'sums' && one.id === 'c') || (id === 'choices' && one.id === 'e') || (id === 'autres' && one.id === 'problem')) { delete one.endX; delete one.endY; }
    const off = native.flatMap((one, at) => Object.entries(one).flatMap(([name, value]) => (typeof value === 'number' && Math.abs(value - today[at][name]) > 0.35 ? [`${one.id} ${name} ${today[at][name].toFixed(1)} → ${value.toFixed(1)}`] : [])));
    assert.deepEqual(off, []);
  }])),
  ...['two', 'subs', 'rtl', 'picture', 'pages', 'mixed', 'choices', 'lines', 'rows', 'drawn', 'autres', 'between', 'betweenAr'].map((id) => [`${id}: the pupils’ copy printed is the same, words and pages`, async (app) => {
    const [today, native] = await both(async (words) => {
      const it = await start(app, id, words, { init: () => { if (window !== window.top) window.print = () => { window.top.printed = '<!doctype html>' + document.documentElement.outerHTML; window.dispatchEvent(new Event('afterprint')); }; } });
      await it.page.keyboard.press('Control+p');
      const anyway = it.page.getByRole('dialog').getByRole('button', { name: it.t.printCheck.anyway, exact: true });
      const sent = it.page.waitForFunction(() => window.printed);
      if (await Promise.race([anyway.waitFor().then(() => true, () => false), sent.then(() => false)])) await anyway.click();
      await sent;
      const copy = await it.context.newPage();
      await copy.setContent(await it.page.evaluate(() => window.printed));
      const pages = await copy.locator('.ne-page').allInnerTexts();
      await it.close();
      return pages;
    });
    assert.ok(native.join('').length > 100);
    assert.deepEqual(native, today);
  }]),
  ...['', '&assessment'].map((owner) => [`the same words typed give the same paper${owner && ', of an assessment'}`, async (app) => {
    const saved = await both(async (words) => {
      const it = await start(app, 'two', words + owner);
      const target = words === NATIVE ? it.words('b').first() : it.page.locator('.ne-sheet [data-question=b] [data-find=prompt]');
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
    // Up into a line with a fraction: beside it, wherever the caret comes from, and out again by one arrow.
    const { x, width } = await it.words('b').first().boundingBox();
    // The last one past its points, which open when they are clicked.
    for (const across of [5, 14, 18, 22, 45]) {
      await it.words('b').first().click({ position: { x: width * across / 100, y: 8 } });
      await it.page.keyboard.press('ArrowUp');
      assert.deepEqual([(await caret(it)).block, await it.page.evaluate(() => Boolean(getSelection().focusNode.parentElement.closest('.ne-frac')))], ['ask:a', false], `from ${x} + ${across}%`);
      await it.page.keyboard.press('ArrowDown');
      assert.equal((await caret(it)).block, 'ask:b');
    }
    await it.page.keyboard.press('ArrowUp');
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
  ...['', '&assessment'].map((owner) => [`over two questions: bold, copy, write over and undo, from either end${owner && ', in an assessment'}`, async (app) => {
    const it = await start(app, 'around', NATIVE + owner);
    const before = JSON.stringify(it.paper());
    const same = () => it.saved(() => JSON.stringify(it.paper()) === before);
    for (const [from, to] of [[['a', 'Explique '], ['b', 'Décris ']], [['b', 'Décris '], ['a', 'Explique ']]]) {
      await over(it, from, to);
      const chosen = await selected(it);
      await it.shot(`over-${from[0]}${owner && '-assessment'}`);
      await it.page.keyboard.press('Control+b');
      await it.saved(() => questionsOf(it).find(({ id }) => id === 'b').bold?.length);
      assert.deepEqual(questionsOf(it).slice(0, 2).map(({ bold }) => bold), [[{ start: 0, end: 8 }, { start: 9, end: 28 }], [{ start: 0, end: 7 }]]);
      assert.deepEqual(await selected(it), chosen, 'the same words stay selected');
      await it.page.keyboard.press('Control+z');
      await same();
      assert.deepEqual(await selected(it), chosen, 'taken back, they are selected again');
      const text = await copy(it);
      assert.deepEqual(text.split('\n').filter(Boolean), ['la première phrase.', 'Entre les deux.', 'Décris ']);
      await it.page.keyboard.type('XYZ');
      await it.saved(() => prompt(it, 'a') === 'Explique XYZ');
      assert.deepEqual(questionsOf(it).map(({ id, prompt, points, expected }) => [id, prompt, points, expected]),
        [['a', 'Explique XYZ', 2, 'clé a'], ['b', 'la deuxième image.', 3, 'clé b'], ['m', 'Choisis.', 1, ''], ['c', 'La dernière question.', 2, 'clé c']]);
      assert.deepEqual(it.paper().freeBlocks.map(({ id }) => id), ['f']);
      // The letters after the first, then what the first one took the place of: as in ordinary writing.
      await it.page.keyboard.press('Control+z');
      await it.page.keyboard.press('Control+z');
      await same();
      assert.deepEqual(await selected(it), chosen);
      await it.page.keyboard.press('Control+y');
      await it.page.keyboard.press('Control+y');
      await it.saved(() => prompt(it, 'a') === 'Explique XYZ');
      assert.deepEqual(await caret(it), { block: 'ask:a', ribbon: it.t.ribbon.home });
      await it.page.keyboard.press('Control+z');
      await it.page.keyboard.press('Control+z');
      await same();
    }
    assert.deepEqual(it.said, []);
    await it.close();
  }]),
  ...[['pages', 'q4', 'Question', 'q7', 'Question numéro'], ['rtl', 'a', 'أين تنشأ', 'b', 'كيف']].map(([id, from, before, to, after]) => [`${id}: from a click to Shift and a click, over what is between, then back`, async (app) => {
    const it = await start(app, id, NATIVE);
    const kept = JSON.stringify(it.paper());
    const shifted = async (question, words) => {
      await it.page.locator(`.ne-sheet [data-block="ask:${question}"]`).scrollIntoViewIfNeeded();
      const { x, y } = await point(it, question, words);
      await it.page.keyboard.down('Shift');
      await it.page.mouse.click(x, y);
      await it.page.keyboard.up('Shift');
    };
    for (const [one, two] of [[[from, before], [to, after]], [[to, after], [from, before]]]) {
      await put(it, ...one);
      await shifted(...two);
      await it.shot(`shift-${id}`);
      await it.page.keyboard.press('Control+u');
      await it.saved(() => questionsOf(it).find((item) => item.id === to).underline?.length);
      const [first, last] = [from, to].map((question) => questionsOf(it).find((item) => item.id === question));
      assert.deepEqual([first.underline, last.underline], [[{ start: before.length, end: first.prompt.length }], [{ start: 0, end: after.length }]]);
      await it.page.keyboard.press('Control+z');
      await it.saved(() => JSON.stringify(it.paper()) === kept);
    }
    await it.close();
  }]),
  ['a question held whole goes only once its name is said, and all of it comes back', async (app) => {
    const it = await start(app, 'around', NATIVE);
    const before = JSON.stringify(it.paper());
    await over(it, ['a', 'Explique '], ['c', 'La ']);
    it.answer = false;
    for (const key of ['X', 'Delete', 'Enter']) await it.page.keyboard.press(key);
    await it.page.waitForTimeout(1500);
    assert.equal(JSON.stringify(it.paper()), before);
    assert.equal(it.said.length, 3);
    assert.ok(it.said.every((words) => words === it.t.editorLoss.replace('{{names}}', '2, 3')), it.said[0]);
    it.answer = true;
    await it.page.keyboard.press('Delete');
    await it.saved(() => questionsOf(it).length === 2);
    assert.deepEqual(questionsOf(it).map(({ id, prompt }) => [id, prompt]), [['a', 'Explique '], ['c', 'dernière question.']]);
    await it.page.keyboard.press('Control+z');
    await it.saved(() => JSON.stringify(it.paper()) === before);
    await it.close();
  }],
  ['a key at the edge of a question chooses it first, then takes it away with a way back', async (app) => {
    const it = await start(app, 'around', NATIVE);
    const before = JSON.stringify(it.paper());
    await put(it, 'b', '');
    await it.page.keyboard.press('Backspace');
    await it.sheet.locator('[data-question=b].is-active').waitFor();
    await it.page.waitForTimeout(1200);
    assert.equal(JSON.stringify(it.paper()), before);
    await it.page.keyboard.press('Backspace');
    await it.saved(() => questionsOf(it).length === 3);
    assert.ok(!it.paper().freeBlocks.some((block) => JSON.stringify(block).includes('Décris')), 'its words go with it');
    assert.deepEqual(it.said, []);
    await it.page.locator('[data-sonner-toast] button', { hasText: it.t.undo }).first().click();
    await it.saved(() => JSON.stringify(it.paper()) === before);
    await it.close();
  }],
  ['its question is chosen by the caret, and its tools and keys are there', async (app) => {
    const it = await start(app, 'around', NATIVE);
    await put(it, 'a', 'Explique');
    await it.sheet.locator('[data-question=a].is-active').waitFor();
    await it.shot('caret');
    await it.page.keyboard.type(' bien');
    await it.page.locator('.ne-ribbon').getByRole('tab', { name: it.t.ribbon.assessment, exact: true }).click();
    await it.page.locator('.ne-ribbon .ne-panel').getByRole('button', { name: it.t.onPaper.morePoints, exact: true }).click();
    await it.saved(() => questionsOf(it)[0].points === 2.5 && prompt(it, 'a').startsWith('Explique bien'));
    await put(it, 'a', 'Explique');
    await it.page.keyboard.press('Alt+ArrowDown');
    await it.saved(() => questionsOf(it)[1].id === 'a');
    await it.page.keyboard.press('Alt+ArrowUp');
    await it.saved(() => questionsOf(it)[0].id === 'a');
    await put(it, 'b', 'Décris');
    await it.sheet.locator('[data-question=b].is-active').waitFor();
    await it.page.keyboard.press('Control+Enter');
    await it.page.waitForFunction(() => document.getSelection().toString().length > 5);
    await it.page.keyboard.type('Une nouvelle.');
    await it.saved(() => questionsOf(it).length === 5 && questionsOf(it)[2].prompt === 'Une nouvelle.').catch((error) => { throw new Error(error.message + JSON.stringify(questionsOf(it).map(({ id, prompt }) => [id, prompt]))); });
    assert.equal(questionsOf(it)[2].type, 'short_answer');
    await it.close();
  }],
  ['Tab goes from its words to its answer and back, and leaves them', async (app) => {
    const it = await start(app, 'around', NATIVE);
    const before = JSON.stringify(it.paper());
    await it.page.locator('.ne-ribbon .ne-panel').getByRole('button', { name: it.t.preview.answerKey, exact: true }).click();
    await put(it, 'a', 'Explique');
    await it.page.keyboard.press('Tab');
    await it.page.waitForFunction(() => document.activeElement.dataset.field === 'q:a:expected');
    await it.page.keyboard.press('Shift+Tab');
    await it.page.waitForFunction(() => document.activeElement.dataset.block === 'ask:a');
    await it.page.keyboard.press('Shift+Tab');
    assert.notEqual((await caret(it)).block, 'ask:a');
    await it.page.waitForTimeout(1000);
    assert.equal(JSON.stringify(it.paper()), before);
    await it.close();
  }],
  ['what is put in from a question’s words stands after it', async (app) => {
    const it = await start(app, 'around', NATIVE);
    await put(it, 'a', 'Explique');
    await it.page.locator('.ne-ribbon').getByRole('tab', { name: it.t.ribbon.insert, exact: true }).click();
    const tool = (name) => it.page.locator('.ne-ribbon .ne-panel').getByRole('button', { name, exact: true });
    await tool(it.t.answer.label).click();
    await it.saved(() => it.paper().freeBlocks.some(({ kind }) => kind === 'lines'));
    assert.deepEqual(it.paper().freeBlocks.map(({ kind, beforeQuestionId }) => [kind, beforeQuestionId]), [['lines', 'b'], ['image', 'b'], ['text', 'b'], ['text', 'a']]);
    assert.equal(prompt(it, 'a'), 'Explique la première phrase.');
    await it.close();
  }],
  ['pasted in a question: words with their looks, never too many, and a part of another one as words', async (app) => {
    const it = await start(app, 'around', NATIVE);
    const paste = (html, plain) => it.page.evaluate(([one, two]) => {
      const data = new DataTransfer();
      if (one) data.setData('text/html', one);
      data.setData('text/plain', two);
      document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    }, [html, plain]);
    await put(it, 'b', 'Décris la deuxième image.');
    await paste('<p align="center" style="text-align:center"><b>En gras</b> et non.</p>', 'En gras et non.');
    await it.saved(() => prompt(it, 'b').includes('En gras et non.'));
    const { bold, prompt: words } = questionsOf(it)[1];
    assert.deepEqual(bold.map(({ start, end }) => words.slice(start, end)), ['En gras']);
    const kept = JSON.stringify(it.paper());
    await over(it, ['a', 'Explique '], ['b', 'Décris ']);
    await paste('', 'mot '.repeat(600));
    await it.page.getByText(it.t.editorRefused.limit).waitFor();
    assert.equal(JSON.stringify(it.paper()), kept);
    // Some words of two questions, put at the end of a third.
    await over(it, ['a', 'Explique la '], ['b', 'Décris']);
    await it.page.keyboard.press('Control+c');
    await put(it, 'c', 'La dernière question.');
    await it.page.keyboard.press('Control+v');
    await it.saved(() => prompt(it, 'c').includes('première phrase.'));
    assert.equal(questionsOf(it).length, 4);
    assert.ok(JSON.stringify(it.paper()).includes('Décris'), 'the last words too');
    await it.close();
  }],
  ['found, and what is undone from a field of School’s goes back to a question’s words', async (app) => {
    const it = await start(app, 'around', NATIVE);
    await put(it, 'b', 'Décris');
    await it.page.keyboard.type(' vite');
    await it.saved(() => prompt(it, 'b').startsWith('Décris vite'));
    await it.sheet.locator('[data-question=m] [data-find=prompt]').click();
    await it.page.waitForFunction(() => document.activeElement.dataset.field === 'q:m:prompt');
    await it.page.keyboard.press('Control+z');
    await it.saved(() => prompt(it, 'b').startsWith('Décris la'));
    await it.page.waitForFunction(() => document.activeElement.dataset.block === 'ask:b');
    await it.page.keyboard.press('Control+f');
    await it.page.locator('[data-paper-find] input').first().fill('deuxième');
    await it.page.waitForFunction(() => [...(CSS.highlights.get('paper-find-now') ?? [])].some((range) => range.toString() === 'deuxième' && range.getBoundingClientRect().width > 0));
    await it.close();
  }],
  ['the header and the text to read stay, whatever is selected', async (app) => {
    const it = await start(app, 'around', NATIVE);
    await put(it, 'a', 'Explique');
    await it.page.keyboard.press('Control+a');
    await it.page.keyboard.press('Control+a');
    await it.page.keyboard.press('Delete');
    await it.saved(() => it.paper().parts.length === 0);
    assert.ok(it.said.length <= 1);
    assert.equal(it.paper().text.body, 'Un texte à lire.');
    assert.equal(await it.sheet.locator('[data-block="header:"], .ne-extension[data-type="school.header"]').first().isVisible(), true);
    await it.page.keyboard.press('Control+z');
    await it.saved(() => it.paper().parts[0]?.questions.length === 4);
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
  ...['around', 'rtl'].map((id) => [`${id}: its number chooses a question, Escape goes back to its words, and Ctrl+Enter adds one after it`, async (app) => {
    const it = await start(app, id, NATIVE);
    const { page } = it;
    const chosen = () => page.evaluate(() => [...document.querySelectorAll('.ne-sheet [data-selected]')].map((block) => block.dataset.block));
    const words = it.sheet.locator('[data-block="ask:a"]');
    const number = async () => {
      await words.scrollIntoViewIfNeeded();
      const box = await words.boundingBox();
      await page.mouse.click(id === 'rtl' ? box.x + box.width - 7 : box.x + 7, box.y + 14);
      await page.waitForTimeout(150);
    };
    await number();
    assert.deepEqual(await chosen(), ['q:a']);
    await it.shot(`number-${id}`);
    await page.keyboard.press('Escape');
    assert.deepEqual([(await caret(it)).block, await chosen()], ['ask:a', []]);
    await number();
    await page.keyboard.press('Control+Enter');
    await it.saved(() => questionsOf(it).length === (id === 'rtl' ? 3 : 5) && questionsOf(it)[0].id === 'a' && questionsOf(it)[1].id !== 'b');
    await it.close();
  }]),
  ['Ctrl+A takes the words of the question, and the paper once they are taken', async (app) => {
    const it = await start(app, 'around', NATIVE);
    const { page } = it;
    await put(it, 'b', 'Décris');
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Delete');
    await it.saved(() => prompt(it, 'b') === '' && questionsOf(it).length === 4);
    assert.deepEqual(it.said, [], 'nothing else goes');
    await page.keyboard.press('Control+z');
    await it.saved(() => prompt(it, 'b') === 'Décris la deuxième image.');
    await put(it, 'b', 'Décris');
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Control+a');
    assert.ok((await copy(it)).includes('Lis bien avant.'), 'the whole paper');
    await it.close();
  }],
  ['an undo of a School text goes back to it from a question’s words', async (app) => {
    const it = await start(app, 'around', NATIVE);
    const { page } = it;
    await it.sheet.locator('[data-field="q:m:prompt"]').click();
    await page.keyboard.press('End');
    await page.keyboard.type(' Bien');
    await put(it, 'a', 'Explique');
    await it.saved(() => prompt(it, 'm') === 'Choisis. Bien');
    await page.keyboard.press('Control+z');
    await it.saved(() => prompt(it, 'm') === 'Choisis.');
    await page.waitForFunction(() => document.activeElement.dataset.field === 'q:m:prompt');
    await it.close();
  }],
  // F4d: a picture between two paragraphs of one question.
  ...['', '&assessment'].map((owner) => [`a picture goes between two paragraphs, follows them, is made wider, and is taken back${owner && ', in an assessment'}`, async (app) => {
    const paper = paperOf({ parts: part('Partie', q('a', 'Observe la carte.\nDécris ce que tu vois.\nConclus.'), q('b', 'La suite.')) });
    const it = await start(app, 'two', NATIVE + owner, { paper });
    const { page, t } = it;
    const own = () => questionsOf(it)[0];
    const tool = (name) => page.locator('.ne-ribbon .ne-panel').getByRole('button', { name, exact: true }).click();
    const steps = [JSON.stringify(it.paper())];
    const step = async (what, act, check) => {
      await act();
      await it.saved(check).catch((error) => { throw new Error(`${what}: ${error.message}\n${JSON.stringify(own()).slice(0, 700)}`); });
      steps.push(JSON.stringify(it.paper()));
    };
    /** Where the picture is drawn on the sheet: under which words, and over which. */
    const drawn = () => page.evaluate(() => [...document.querySelectorAll('.ne-sheet [data-block="ask:a"] > [data-paragraph]')].map((line) => {
      const { paddingBottom, backgroundImage } = getComputedStyle(line);
      return parseFloat(paddingBottom) > 20 && backgroundImage.startsWith('url(') ? 'pictured' : line.textContent;
    }));
    await step('pasted at a paragraph’s end', async () => { await put(it, 'a', 'Observe la carte.'); await pastePicture(it); }, () => own().image && own().pictureLine === 0);
    assert.deepEqual([own().prompt, it.paper().freeBlocks], [paper.parts[0].questions[0].prompt, []]);
    assert.deepEqual(await drawn(), ['pictured', 'Décris ce que tu vois.', 'Conclus.']);
    // It stays between the same words: a paragraph typed at the end of the one over it is over it, one before it moves it down.
    await step('a paragraph over it', async () => { await put(it, 'a', 'Observe la carte.'); await page.keyboard.press('Enter'); await page.keyboard.type('Avec soin.'); },
      () => own().prompt.startsWith('Observe la carte.\nAvec soin.\nDécris') && own().pictureLine === 1);
    await it.shot(`between${owner && '-assessment'}`);
    await questionTab(it);
    await step('down', () => tool(t.question.pictureDown), () => own().pictureLine === 2);
    await step('up', () => tool(t.question.pictureUp), () => own().pictureLine === 1);
    // Its corner is over the picture the sheet draws, and pulled as any other.
    const grip = page.locator('.ne-sheet .w-among .w-size');
    await grip.scrollIntoViewIfNeeded();
    await page.waitForTimeout(100);
    const place = async () => { const box = await grip.boundingBox(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; };
    const at = await place();
    const corner = await page.evaluate(() => {
      const line = document.querySelectorAll('.ne-sheet [data-block="ask:a"] > [data-paragraph]')[1];
      const box = line.getBoundingClientRect();
      const height = parseFloat(getComputedStyle(line).paddingBottom) - 3 * 96 / 25.4;
      return { x: box.left + (box.width + height) / 2, y: box.bottom - 96 / 25.4 };
    });
    assert.ok(Math.hypot(at.x - corner.x, at.y - corner.y) < 3, `${JSON.stringify(at)} ${JSON.stringify(corner)}`);
    const { width } = own().image;
    await step('wider', async () => { await page.mouse.move(at.x, at.y); await page.mouse.down(); await page.mouse.move(at.x + 30, at.y + 10, { steps: 5 }); await page.mouse.up(); }, () => own().image.width > width + 5);
    assert.equal(own().pictureLine, 1);
    await page.waitForTimeout(100);
    assert.ok((await place()).x > at.x + 20, 'its corner follows the pointer');
    await step('copied', () => tool(t.actions.duplicate), () => questionsOf(it).length === 3);
    assert.deepEqual([questionsOf(it)[1].image, questionsOf(it)[1].pictureLine], [own().image, 1]);
    await step('detached', async () => { await put(it, 'a', 'Observe'); await questionTab(it); await tool(t.detach.action); }, () => questionsOf(it).length === 2);
    assert.deepEqual(it.paper().freeBlocks.map((block) => block.paragraphs ?? block.kind), [['Observe la carte.', 'Avec soin.'], 'image', ['Décris ce que tu vois.', 'Conclus.'], 'lines']);
    for (const paper of steps.slice(0, -1).reverse()) await travel(it, 'Control+z', paper, TYPED);
    for (const paper of steps.slice(1)) await travel(it, 'Control+y', paper, TYPED);
    await it.close();
  }]),
  ['the paragraph after a picture joined to the one over it, or its own taken away, never loses the picture', async (app) => {
    const it = await start(app, 'between', NATIVE);
    const own = () => questionsOf(it)[0];
    await put(it, 'a', `${long}\nPuis explique.`.replace('\n', ''));
    await it.page.keyboard.press('Home');
    await it.page.keyboard.press('Backspace');
    await it.saved(() => own().prompt === `${long}Puis explique.\nEnfin conclus.`);
    assert.deepEqual([own().image.width, own().pictureLine], [45, 0]);
    await it.page.keyboard.press('Control+z');
    await it.saved(() => own().prompt === `${long}\nPuis explique.\nEnfin conclus.` && own().pictureLine === 0);
    await it.close();
  }],
  ['the words of School’s fields are typed on both sides of their picture', async (app) => {
    const it = await start(app, 'fields', NATIVE);
    const { page } = it;
    const own = (id) => questionsOf(it).find((item) => item.id === id);
    const field = (id) => page.locator(`.ne-sheet [data-question=${id}] [data-find=prompt]`);
    const height = async (id) => (await page.locator(`.ne-sheet [data-question=${id}] .q-head`).boundingBox()).height;
    /** The words and the pictures of a field, down the page. */
    const order = (id) => field(id).evaluate((element) => {
      const picture = element.querySelector('img').getBoundingClientRect();
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const [over, under] = ['', ''].map(() => []);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (const word of node.data.matchAll(/[\p{L}]+/gu)) {
          const range = document.createRange();
          range.setStart(node, word.index); range.setEnd(node, word.index + word[0].length);
          (range.getBoundingClientRect().top < picture.top ? over : under).push(word[0]);
        }
      }
      return [over.join(' '), under.join(' ')];
    });
    for (const [id, first, second, typed] of [['g', 'Observe puis complète', 'Le chat sur le mur Il dort', 'Observe puis complète bien\nLe chat ____ sur le mur\nIl dort'], ['m', 'Souligne le verbe', 'Il mange une pomme', 'Souligne le verbe bien\nIl {mange} une pomme']]) {
      await field(id).scrollIntoViewIfNeeded();
      const said = async () => (await order(id)).map((words) => words.replace(/ ?p$/u, ''));
      assert.deepEqual(await said(), [first, second]);
      const closed = await height(id);
      await field(id).locator('.pl').first().click();
      await page.waitForFunction((id) => document.activeElement.dataset.field === `q:${id}:prompt`, id);
      assert.deepEqual(await said(), [first, second], 'typed in, the picture is where it was');
      assert.ok(Math.abs(await height(id) - closed) < 2, `${id}: nothing moves: ${closed} ${await height(id)}`);
      await it.shot(`field-${id}`);
      await page.keyboard.press('Home');
      await page.keyboard.press('End');
      await page.keyboard.type(' bien');
      await it.saved(() => own(id).prompt === typed);
      assert.equal(own(id).pictureLine, 0);
      await page.keyboard.press('Enter');
      await page.keyboard.type('Encore');
      await page.keyboard.press('Escape');
      await it.saved(() => own(id).prompt === typed.replace(' bien', '') && own(id).pictureLine === 0);
    }
    await it.close();
  }],
  // F4b: the writing linked to a question, changed, moved, copied and detached, each step taken back; for a short answer and a multiple choice.
  ...['', '&assessment'].flatMap((owner) => ['short_answer', 'mcq'].map((type) => [`${type}${owner && ', in an assessment'}: writing made a question, an explanation and a picture put in it, moved, copied, detached, and all taken back`, async (app) => {
    const it = await start(app, 'written', NATIVE + owner);
    const { page, t } = it;
    const steps = [JSON.stringify(it.paper())];
    const tool = (name) => page.locator('.ne-ribbon .ne-panel').getByRole('button', { name, exact: true }).click();
    /** One change, saved; the paper it leaves is kept. */
    const step = async (what, act, check) => {
      await act();
      await it.saved(check).catch((error) => { throw new Error(`${what}: ${error.message}\n${JSON.stringify(it.paper()).slice(0, 900)}`); });
      steps.push(JSON.stringify(it.paper()));
    };
    const made = () => questionsOf(it).filter(({ id }) => id !== 'n');
    const [from, to, words] = type === 'mcq' ? ['Quelle', '☐ Rabat *', 'Quelle est la capitale ?'] : ['Observe', 'Que vois-tu ?', 'Observe le volcan.\nQue vois-tu ?'];
    await step('linked', async () => {
      await selectWriting(it, from, to);
      await page.locator('.ne-ribbon').getByRole('tab', { name: t.ribbon.home, exact: true }).click();
      await tool(t.ribbon.convert);
      if (type === 'mcq') {
        await it.dialog.getByRole('radio', { name: t.types.mcq, exact: true }).click();
        await it.dialog.getByRole('checkbox').click();
      }
      await it.dialog.getByRole('button', { name: t.convert.confirm, exact: true }).click();
    }, () => made()[0]?.prompt === words && made()[0].type === type && made()[0].points === (type === 'mcq' ? 1 : 2));
    const { id } = made()[0];
    const key = made()[0].correctChoiceId;
    if (type === 'mcq') assert.equal(made()[0].choices.find((choice) => choice.id === key).text, 'Rabat');
    const first = words.split('\n')[0];
    const own = () => questionsOf(it).find((item) => item.id === id);
    await step('an explanation', async () => { await put(it, id, first); await page.keyboard.press('Enter'); await page.keyboard.type('Une explication.'); },
      () => own().prompt === [first, 'Une explication.', ...words.split('\n').slice(1)].join('\n'));
    await step('a picture', async () => {
      await page.waitForTimeout(1100);
      await pastePicture(it);
    }, () => Boolean(own().image) && it.paper().freeBlocks.filter(({ kind }) => kind === 'image').length === 1);
    assert.equal(own().prompt.split('\n')[1], 'Une explication.');
    // Under the explanation it was put after, where other words follow it.
    assert.equal(own().pictureLine, type === 'mcq' ? undefined : 1);
    if (type === 'mcq') {
      await step('its answer moved', async () => {
        await page.locator(`[data-field="q:${id}:choice:${key}"]`).click();
        await page.keyboard.press('Alt+ArrowUp');
      }, () => own().choices[0].id === key);
      assert.equal(own().correctChoiceId, key);
      assert.equal(await page.evaluate(() => document.activeElement.dataset.field), `q:${id}:choice:${key}`, 'the caret goes with it');
      await step('and back, from the ribbon', async () => { await questionTab(it); await it.shot('choice-tools'); await tool(capital(t.question.choiceDown)); }, () => own().choices[1].id === key);
    }
    await step('moved', async () => { await put(it, id, first); await page.keyboard.press('Alt+ArrowDown'); }, () => questionsOf(it).at(-1).id === id);
    await step('copied', async () => { await questionTab(it); await tool(t.actions.duplicate); }, () => questionsOf(it).length === 3);
    const copy = questionsOf(it).at(-1);
    assert.deepEqual([copy.prompt, copy.image, copy.pictureLine, copy.points], [own().prompt, own().image, own().pictureLine, own().points]);
    assert.ok(copy.id !== id && copy.choices.every((choice) => own().choices.every((other) => other.id !== choice.id)), 'the copy has IDs of its own');
    const total = scored(it.paper());
    await step('detached', async () => { await put(it, copy.id, first); await questionTab(it); await tool(t.detach.action); }, () => questionsOf(it).length === 2);
    assert.equal(scored(it.paper()), total, 'the total is the same');
    assert.deepEqual(await page.evaluate(() => { const at = getSelection(); const { top } = at.getRangeAt(0).getBoundingClientRect(); return [at.focusNode.textContent, at.focusOffset, top > 120 && top < innerHeight]; }), [first, 0, true], 'the caret is in its words, in sight');
    assert.equal(questionsOf(it).at(-1).id, id, 'the other copy stays a question');
    const left = it.paper().freeBlocks.filter(({ beforeQuestionId }) => beforeQuestionId === null);
    assert.deepEqual(left.map(({ kind }) => kind), type === 'mcq' ? ['text', 'image', 'text'] : ['text', 'image', 'text', 'lines']);
    assert.equal([left[0], ...(type === 'mcq' ? [] : [left[2]])].flatMap(({ paragraphs }) => paragraphs).join('\n'), copy.prompt);
    await it.shot(`linked-${type}`);
    // Reopened: the same paper, for the pupils and with its key.
    const paper = structuredClone(it.paper());
    const sheet = await layout(it);
    const again = await start(app, 'written', NATIVE + owner, { paper });
    assert.deepEqual(await layout(again), sheet);
    assert.deepEqual(again.paper(), paper);
    await again.close();
    // Each step taken back, then done again.
    // Enter and what was typed after it are two steps; anything else is one.
    // One at a time: the next change is of the paper as it is then.
    for (let at = steps.length - 2; at >= 0; at--) await travel(it, 'Control+z', steps[at], at === 1 ? TYPED : 1);
    for (let at = 1; at < steps.length; at++) await travel(it, 'Control+y', steps[at], at === 2 ? TYPED : 1);
    await it.close();
  }])),
  ['on a phone, in Arabic, an answer is moved and a question made ordinary text with a finger', async (app) => {
    const it = await start(app, 'answers', NATIVE + '&lang=ar', { width: 390, height: 780, touch: true });
    const { page, t } = it;
    /** One of the chosen question's tools, at the foot or in what it folds. */
    const tool = async (name) => {
      const tab = page.locator('.ne-dock select').first();
      // The chosen question's own tab, the last one.
      await tab.selectOption({ index: await tab.locator('option').count() - 1 });
      const at = page.locator('.ne-dock').getByRole('button', { name, exact: true }).first();
      if (!await at.isVisible().catch(() => false)) await page.locator('.ne-dock .ne-more').first().tap();
      const shown = page.getByRole('button', { name, exact: true }).first();
      await shown.waitFor();
      await it.shot(`phone-${name.replace(/\s/gu, '-')}`);
      await shown.tap();
    };
    await page.locator('[data-field="q:a:choice:a0"]').tap();
    await page.waitForFunction(() => document.activeElement.dataset.field === 'q:a:choice:a0');
    await tool(capital(t.question.choiceDown));
    await it.saved(() => questionsOf(it)[0].choices.map(({ id }) => id).join() === 'a1,a0,a2' && questionsOf(it)[0].correctChoiceId === 'a0');
    await it.words('a').first().tap();
    await tool(t.detach.action);
    await it.saved(() => questionsOf(it).length === 1);
    assert.equal(it.paper().freeBlocks[0].paragraphs[0], 'ما هي العاصمة؟');
    assert.equal(it.paper().freeBlocks[0].paragraphs.length, 4, 'Latin answers under Arabic words take a line each, or the page reverses them');
    await it.shot('phone-detached');
    await it.close();
  }],
  // F4c: the sequence above for a question of every other kind, one of each family in an assessment too.
  ...[...Object.keys(kinds).map((type) => [type, '']), ...['writing', 'true_false', 'transform', 'operations'].map((type) => [type, '&assessment'])].map(([type, owner]) => [`${type}${owner && ', in an assessment'}: an explanation and a picture put in it, copied, moved, detached, and all taken back`, async (app) => {
    const it = await start(app, 'kind', NATIVE + owner, { paper: paperOf({ parts: part('Partie', kind(type, 'Fais ce qui suit'), q('n', 'La suite.')) }) });
    const { page, t } = it;
    const steps = [JSON.stringify(it.paper())];
    const tool = async (name) => { await questionTab(it); await (await ribbonTool(it, name)).click(); };
    const step = async (what, act, check) => {
      await act();
      await it.saved(check).catch((error) => { throw new Error(`${what}: ${error.message}\n${JSON.stringify(it.paper()).slice(0, 900)}`); });
      steps.push(JSON.stringify(it.paper()));
    };
    const own = () => questionsOf(it).find(({ id }) => id === type);
    const answers = ({ pairs, table, sentences, order, labels }) => JSON.stringify([pairs, table, sentences, order, labels]);
    const before = answers(own());
    await step('an explanation', async () => { await put(it, type, 'Fais'); await page.keyboard.press('Enter'); await page.keyboard.type('Une explication.'); }, () => own().prompt === 'Fais\nUne explication. ce qui suit');
    const pictured = type !== 'label';
    if (['table', 'classify', 'figure'].includes(type)) {
      await page.waitForFunction(() => document.querySelector('[data-floating-bar]')?.getBoundingClientRect().height);
      const [bar, words] = await page.evaluate((id) => ['[data-floating-bar]', `.ne-sheet [data-block="ask:${id}"]`].map((at) => { const { top, bottom } = document.querySelector(at).getBoundingClientRect(); return { top, bottom }; }), type);
      assert.ok(bar.bottom <= words.top + 1, `its tools stand over its words, not on them: ${bar.bottom} ${words.top}`);
    }
    if (pictured) await step('a picture', async () => { await page.waitForTimeout(1100); await pastePicture(it); }, () => Boolean(own().image));
    assert.equal(answers(own()), before, 'its rows and their answers are as they were');
    await step('copied', () => tool(t.actions.duplicate), () => questionsOf(it).length === 3);
    const copy = questionsOf(it)[1];
    assert.deepEqual([copy.prompt, copy.image, copy.points, copy.pairs.map(({ left, right }) => [left, right])], [own().prompt, own().image, own().points, own().pairs.map(({ left, right }) => [left, right])]);
    await step('moved', async () => { await put(it, copy.id, 'Fais'); await page.keyboard.press('Alt+ArrowDown'); }, () => questionsOf(it).at(-1).id === copy.id);
    const drawn = ['figure', 'chart', 'label'].includes(type);
    await put(it, copy.id, 'Fais');
    await questionTab(it);
    assert.equal(await (await ribbonTool(it, t.detach.action)).count(), drawn ? 0 : 1, 'a drawing stays a question');
    if (!drawn) {
      const total = scored(it.paper());
      await step('detached', () => tool(t.detach.action), () => questionsOf(it).length === 2);
      assert.equal(scored(it.paper()), total, 'the total is the same');
      assert.deepEqual(questionsOf(it).map(({ id }) => id), [type, 'n']);
      assert.equal(answers(own()), before, 'the other copy keeps its answers');
      await it.shot(`detached-${type}`);
    }
    for (let at = steps.length - 2; at >= 0; at--) await travel(it, 'Control+z', steps[at], at === 0 ? TYPED : 1);
    for (let at = 1; at < steps.length; at++) await travel(it, 'Control+y', steps[at], at === 1 ? TYPED : 1);
    await it.close();
  }]),
  ...['', '&assessment'].map((owner) => [`rows and sentences are moved where they stand, their answers with them${owner && ', in an assessment'}`, async (app) => {
    const of = (it, id) => it.paper().parts.flatMap(({ questions }) => questions).find((question) => question.id === id);
    const left = (question) => question.pairs.map((pair) => pair.left).join();
    const enter = async (it, field) => {
      const at = it.page.locator(`.ne-sheet [data-field="${field}"]`).first();
      await at.scrollIntoViewIfNeeded();
      await at.click();
      await it.page.waitForFunction((name) => document.activeElement.dataset.field === name, field);
    };
    const it = await start(app, 'lines', NATIVE + owner);
    const { page, t } = it;
    // A statement, what was typed in it kept, one step to undo.
    await enter(it, 'q:true_false:pair:r1:left');
    await page.keyboard.press('End');
    await page.keyboard.type(' peu');
    await page.keyboard.press('Alt+ArrowUp');
    await it.saved(() => left(of(it, 'true_false')) === 'La lune chauffe peu,Le soleil brille');
    assert.deepEqual(of(it, 'true_false').pairs.map(({ right }) => right), ['false', 'true']);
    assert.equal(await page.evaluate(() => document.activeElement.dataset.field), 'q:true_false:pair:r1:left', 'the caret stays in it');
    await page.keyboard.type('!');
    await it.saved(() => left(of(it, 'true_false')).startsWith('La lune chauffe peu!,'));
    // The ribbon does it too, and stops at the end of the list.
    await questionTab(it);
    for (let press = 0; press < 2; press++) { await page.locator('.ne-ribbon').getByRole('button', { name: t.question.rowDown, exact: true }).click(); await page.waitForTimeout(150); }
    await it.saved(() => left(of(it, 'true_false')) === 'Le soleil brille,La lune chauffe peu!');
    // On the copy, a sentence changes place, not its number in the right order; on the key, its number.
    const { sentences } = of(it, 'reorder');
    await enter(it, 'q:reorder:sentence:0');
    await page.keyboard.press('Alt+ArrowDown');
    await it.saved(() => of(it, 'reorder').order.join() === '2,1,0');
    assert.deepEqual(of(it, 'reorder').sentences, sentences);
    await page.locator('.ne-ribbon').getByRole('tab').first().click();
    await page.locator('.ne-ribbon .ne-panel').getByRole('button', { name: t.preview.answerKey, exact: true }).click();
    await enter(it, 'q:reorder:sentence:0');
    await page.keyboard.press('Alt+ArrowDown');
    await it.saved(() => of(it, 'reorder').sentences.join('|') === 'Il mange.|Il se lève.|Il part.');
    assert.equal(of(it, 'reorder').order.join(), '2,0,1', 'the copy prints the same sentences in the same places');
    await page.waitForFunction(() => document.activeElement.dataset.field === 'q:reorder:sentence:1');
    await it.shot('moved-key');
    await it.close();

    const rows = await start(app, 'rows', NATIVE + owner);
    // A table's row with its answer, the caret still in its cell.
    await enter(rows, 'q:table:cell:0:0');
    await rows.page.keyboard.press('Alt+ArrowDown');
    await rows.saved(() => JSON.stringify(of(rows, 'table').table.rows) === JSON.stringify([['nez', 'nez'], ['cheval', '{chevaux}']]));
    await rows.page.waitForFunction(() => document.activeElement.dataset.field === 'q:table:cell:1:0');
    // The worked example, its answer printed, is no place for another row.
    const example = JSON.stringify(of(rows, 'transform').pairs);
    await enter(rows, 'q:transform:pair:r1:left');
    await rows.page.keyboard.press('Alt+ArrowUp');
    await rows.page.waitForTimeout(400);
    assert.equal(JSON.stringify(of(rows, 'transform').pairs), example);
    // A word of the second column on the copy: its place there alone.
    await enter(rows, 'q:matching:pair:r1:right');
    await rows.page.keyboard.press('Alt+ArrowDown');
    await rows.saved(() => of(rows, 'matching').order.join() === '2,1,0');
    await rows.close();
  }]),
  ['a selection over a picture is one question with it, and one over a question is refused', async (app) => {
    const it = await start(app, 'written', NATIVE);
    const { page, t } = it;
    const convert = async () => { await page.locator('.ne-ribbon').getByRole('tab', { name: t.ribbon.home, exact: true }).click(); await page.locator('.ne-ribbon .ne-panel').getByRole('button', { name: t.ribbon.convert, exact: true }).click(); };
    await selectWriting(it, 'Une photo', 'Que montre-t-elle ?');
    await convert();
    // Between the same words as before: there is nothing to say of it.
    const confirm = it.dialog.getByRole('button', { name: t.convert.confirm, exact: true });
    await confirm.waitFor();
    assert.equal(await it.dialog.getByText(t.convert.note.pictureMoved).count(), 0);
    await it.shot('linked-picture');
    await confirm.click();
    await it.saved(() => questionsOf(it)[0].prompt === 'Une photo :\nQue montre-t-elle ?' && Boolean(questionsOf(it)[0].image) && questionsOf(it)[0].pictureLine === 0);
    assert.deepEqual(it.paper().freeBlocks.map(({ kind, beforeQuestionId }) => [kind, beforeQuestionId === 'n']), [['text', false], ['text', true]]);
    const kept = JSON.stringify(it.paper());
    await selectWriting(it, 'Lis bien', 'Fin.');
    await convert();
    await page.getByText(t.convert.mixed).waitFor();
    assert.equal(JSON.stringify(it.paper()), kept);
    await it.close();
  }],
  ...['fr', 'en', 'es', 'ar'].flatMap((lang) => [1366, 1120].map((width) => [`F5 the Évaluation tab in its groups, each command once, with a question chosen and with none (${lang}, ${width} px)`, async (app) => {
    const it = await start(app, 'written', `${NATIVE}&lang=${lang}`, { width });
    const { page, t } = it;
    const panel = page.locator('.ne-ribbon .ne-panel');
    // A folded group has its tools in its menu: opened in turn.
    const shown = async () => {
      const [names, tools] = [[], []];
      for (const group of await panel.locator('.ne-group').all()) {
        const folded = await group.getAttribute('data-folded') !== null;
        if (folded) await group.locator('> button').click();
        const all = await group.getByRole('button').evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label') ?? button.textContent));
        names.push(folded ? all.shift() : (await group.locator('.ne-group-name').innerText()));
        tools.push(...all);
        if (folded) {
          const cut = await group.locator('.ne-popup').evaluate((popup) => { const { left, right } = popup.getBoundingClientRect(); return [left < 0 || right > innerWidth, ...[...popup.querySelectorAll('button')].filter((button) => button.scrollWidth > button.clientWidth + 1).map((button) => button.textContent)]; });
          assert.deepEqual(cut, [false], `${names.at(-1)} is whole in the window`);
          await it.shot(`f5-${lang}-${width}-folded`);
          await group.locator('> button').click();
        }
      }
      return { names, tools };
    };
    const whole = async (name) => {
      await it.shot(`f5-${lang}-${width}-${name}`);
      assert.deepEqual(await panel.evaluate((element) => [element.scrollWidth > element.clientWidth + 1, [...element.querySelectorAll('button')].filter((button) => button.offsetParent && button.scrollWidth > button.clientWidth + 1).map((button) => button.textContent)]), [false, []], 'all of it is seen');
    };
    await it.sheet.getByText('Lis bien').click();
    // Accueil stays while the teacher writes; the tab is there all the same, chosen or not.
    assert.equal(await page.locator('.ne-ribbon [role=tab][aria-selected=true]').getAttribute('data-tab'), 'home');
    assert.equal(await page.locator('.ne-ribbon [role=tab]').filter({ hasText: t.ribbon.assessment }).count(), 1);
    await questionTab(it);
    assert.equal(await panel.getAttribute('aria-labelledby'), await page.locator('.ne-ribbon [role=tab][aria-selected=true]').getAttribute('id'));
    await whole('writing');
    const a = t.assessmentTab;
    const none = await shown();
    assert.deepEqual(none.names.slice(1), [a.structure, t.questionTab.answers, a.marks, a.correction, a.reuse]);
    assert.equal(new Set(none.tools).size, none.tools.length, none.tools.join());
    for (const name of [a.exercise, t.toolbar.question, t.ribbon.addSub, t.exercises.action, a.include, t.answer.label, a.boxes, a.table, a.diagramHint, t.marks.add, a.showPoints, t.preview.answerKey, a.expected, a.next, a.convert, t.templates.open, a.bank, a.keep]) assert.ok(none.tools.includes(name), name);
    // The question's own first, then the paper's in one group; no second tab for it.
    await it.words('n').first().click();
    await it.sheet.locator('[data-question=n].is-active').waitFor();
    await panel.getByRole('spinbutton', { name: t.question.points, exact: true }).waitFor();
    assert.equal((await caret(it)).ribbon, t.ribbon.assessment);
    assert.equal(await page.locator('.ne-ribbon [role=tab]').filter({ hasText: new RegExp(`^${t.ribbon.question}$`, 'u') }).count(), 0);
    await whole('question');
    const one = await shown();
    const q = t.questionTab;
    assert.deepEqual(one.names.slice(1).filter((name) => name !== q.content), [q.settings, q.answers, q.illustration, q.arrange, q.question, a.paper]);
    assert.equal(new Set(one.tools).size, one.tools.length, one.tools.join());
    for (const name of [q.look, t.detach.action, t.review.badge, a.exercise, t.toolbar.question, t.ribbon.addSub, t.exercises.action, a.next, a.showPoints, t.templates.open, a.bank]) assert.ok(one.tools.includes(name), name);
    // Across a question's edge the tab a teacher chose stays.
    await it.sheet.getByText('Fin.').click();
    await panel.getByText(a.structure, { exact: true }).first().waitFor();
    assert.equal((await caret(it)).ribbon, t.ribbon.assessment);
    await it.close();
  }])),
  ['F5 a tab opened by choosing a question gives the last one back', async (app) => {
    const it = await start(app, 'around', FIELDS);
    const { page, t } = it;
    const now = (name) => page.waitForFunction((label) => document.querySelector('.ne-ribbon [role=tab][aria-selected=true]')?.textContent.trim() === label, name);
    await it.sheet.getByText('Lis bien').click();
    await now(t.ribbon.home);
    await it.sheet.locator('[data-question=a] .num').first().click();
    await now(t.ribbon.assessment);
    await it.sheet.getByText('Lis bien').click();
    await now(t.ribbon.home);
    await it.close();
  }],
  ['F5 with the keyboard alone: words made a question, looked at, made words again; Escape gives the caret back', async (app) => {
    const it = await start(app, 'written', NATIVE);
    const { page, t } = it;
    const press = (keys) => page.keyboard.press(keys);
    const focused = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '');
    /** To a tool of the Évaluation tab, by the arrows. */
    const reach = async (name) => {
      await press('Alt+F10');
      await page.locator('.ne-ribbon [role=tab]:focus').waitFor();
      for (let step = 0; step < 12 && await focused() !== t.ribbon.assessment; step++) await press('ArrowRight');
      assert.equal(await focused(), t.ribbon.assessment);
      await press('ArrowDown');
      for (let step = 0; step < 40 && await focused() !== name; step++) await press('ArrowRight');
      assert.equal(await focused(), name);
    };
    // Into the writing without the mouse, then down to « Que vois-tu ? », its words selected.
    await page.evaluate(() => document.activeElement?.blur());
    // Tab goes from the ruler and the tools to the page.
    for (let step = 0; step < 60 && !await page.evaluate(() => document.activeElement?.closest('.ne-sheet')); step++) await press('Tab');
    for (let step = 0; step < 12 && !(await page.evaluate(() => { const at = document.getSelection().focusNode; return (at?.nodeType === 1 ? at : at?.parentElement)?.closest('[data-paragraph]')?.textContent; }))?.startsWith('Que vois-tu'); step++) { await press('ArrowDown'); await page.waitForTimeout(60); }
    await press('Home');
    await press('Shift+End');
    await page.waitForTimeout(100);
    const taken = () => page.evaluate(() => document.getSelection().toString());
    assert.equal(await taken(), 'Que vois-tu ?');
    // Escape from the tools: the words are still selected.
    await reach(t.toolbar.question);
    await it.shot('f5-keyboard');
    await press('Escape');
    await page.waitForFunction(() => document.activeElement?.closest('.ne-sheet'));
    assert.equal(await taken(), 'Que vois-tu ?');
    await reach(t.toolbar.question);
    await press('Enter');
    const confirm = it.dialog.getByRole('button', { name: t.convert.confirm, exact: true });
    await confirm.waitFor();
    await confirm.focus();
    await press('Enter');
    await it.saved(() => questionsOf(it).length === 2 && questionsOf(it)[0].prompt === 'Que vois-tu ?');
    await it.sheet.locator('.q.is-active').waitFor();
    // Looked at: its settings, closed again by Escape.
    await reach(t.questionTab.look);
    await press('Enter');
    const all = page.getByRole('button', { name: t.questionTab.all, exact: true });
    await all.waitFor();
    await press('Escape');
    await all.waitFor({ state: 'detached' });
    await reach(t.detach.action);
    await press('Enter');
    await it.saved(() => questionsOf(it).length === 1 && JSON.stringify(it.paper().freeBlocks).includes('Que vois-tu ?'));
    await it.close();
  }],
  ...['fr', 'ar'].map((lang) => [`F5 with a finger alone: the same on a phone, from the list of tabs and its sheet (${lang})`, async (app) => {
    const it = await start(app, 'written', `${NATIVE}&lang=${lang}`, { width: 390, height: 780, touch: true });
    const { page, t } = it;
    const dock = page.locator('.ne-dock');
    const tool = async (name) => {
      await dock.locator('.ne-tab-list').selectOption({ label: t.ribbon.assessment });
      const more = dock.locator('.ne-more');
      if (!await dock.locator('.ne-drawer').count()) await more.tap();
      const at = dock.locator('.ne-drawer').getByRole('button', { name, exact: true });
      await at.waitFor();
      await it.shot(`f5-phone-${lang}-${name.replace(/\W+/gu, '-').slice(0, 20)}`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await at.tap();
    };
    await it.sheet.getByText('Que vois-tu').tap();
    await page.waitForTimeout(200);
    await tool(t.assessmentTab.boxes);
    await it.saved(() => it.paper().freeBlocks[0].paragraphs[2] === '☐ Que vois-tu ?');
    await tool(t.assessmentTab.boxes);
    await it.saved(() => it.paper().freeBlocks[0].paragraphs[2] === 'Que vois-tu ?');
    // The sheet closed, the caret is where it was.
    if (await dock.locator('.ne-drawer .ne-close').count()) await dock.locator('.ne-drawer .ne-close').tap();
    assert.equal(await page.evaluate(() => { const at = document.getSelection().focusNode; return (at?.nodeType === 1 ? at : at?.parentElement)?.closest('[data-paragraph]')?.textContent; }), 'Que vois-tu ?');
    // Its words selected as a phone does it: the word pressed for long, then all of them.
    await page.evaluate(() => { const block = document.getSelection().focusNode; const line = (block.nodeType === 1 ? block : block.parentElement).closest('[data-paragraph]'); const range = document.createRange(); range.selectNodeContents(line); getSelection().removeAllRanges(); getSelection().addRange(range); });
    await page.waitForTimeout(200);
    await tool(t.toolbar.question);
    await it.dialog.getByRole('button', { name: t.convert.confirm, exact: true }).tap();
    await it.saved(() => questionsOf(it).length === 2 && questionsOf(it)[0].prompt === 'Que vois-tu ?');
    await it.words(questionsOf(it)[0].id).first().tap();
    await tool(t.questionTab.look);
    const all = page.getByRole('button', { name: t.questionTab.all, exact: true });
    await all.waitFor();
    await it.shot(`f5-phone-${lang}-look`);
    // Away from it, as a finger closes it.
    await page.touchscreen.tap(12, 300);
    await all.waitFor({ state: 'detached' });
    await it.words(questionsOf(it)[0].id).first().tap();
    await tool(t.detach.action);
    await it.saved(() => questionsOf(it).length === 1);
    await it.close();
  }]),
  ['F5 the paper’s own commands: boxes, writing put in a question, a question to look at again, its answer', async (app) => {
    const paper = structuredClone(papers().written);
    paper.parts[0].questions[0].expected = '';
    const it = await start(app, 'written', NATIVE, { paper });
    const { page, t } = it;
    const a = t.assessmentTab;
    const before = JSON.stringify(it.paper());
    const tool = async (name) => { await questionTab(it); await (await ribbonTool(it, name)).click(); };
    const undo = async () => { await page.keyboard.press('Control+z'); await it.saved(() => JSON.stringify(it.paper()) === before); };
    // Boxes for the two paragraphs, one step.
    await selectWriting(it, 'Lis bien', 'volcan');
    await tool(a.boxes);
    await it.saved(() => it.paper().freeBlocks[0].paragraphs.slice(0, 3).join('|') === '☐ Lis bien.|☐ Observe le volcan.|Que vois-tu ?');
    await undo();
    // The words before the question, in it: refused for those not beside it.
    await it.sheet.getByText('Lis bien').click();
    await tool(a.include);
    await page.getByText(a.refused.beside).waitFor();
    assert.equal(JSON.stringify(it.paper()), before);
    await it.sheet.getByText('Fin.').click();
    await tool(a.include);
    await it.saved(() => questionsOf(it)[0].prompt === 'Fin.\nLa suite.' && it.paper().freeBlocks[2].paragraphs.join() === 'Que montre-t-elle ?');
    await page.getByText(a.included).waitFor();
    await it.sheet.locator('[data-question=n].is-active').waitFor();
    await undo();
    // Marked to look at again, then not.
    await put(it, 'n', 'La suite');
    await tool(t.review.badge);
    await it.saved(() => questionsOf(it)[0].review === 'marked');
    await it.shot('f5-marked');
    await it.sheet.getByText('Lis bien').click();
    // The paper's total is wrong too: one thing after the other.
    await it.sheet.locator('[data-question=n].is-active').waitFor({ state: 'detached' });
    const isChosen = () => it.sheet.locator('[data-question=n].is-active').count();
    for (let step = 0; step < 3 && !await isChosen(); step++) { await tool(a.next); await page.waitForTimeout(300); }
    assert.equal(await isChosen(), 1);
    await tool(t.review.badge);
    await it.saved(() => questionsOf(it)[0].review === undefined);
    // The next question without an answer, its answer open with the key shown.
    await it.sheet.getByText('Lis bien').click();
    await it.sheet.locator('[data-question=n].is-active').waitFor({ state: 'detached' });
    await tool(a.expected);
    await it.shot('f5-expected-open');
    await it.sheet.locator('[data-question=n].is-active').waitFor();
    await page.waitForFunction(() => document.activeElement?.matches('[data-field*=":expected"], textarea, input'));
    await page.keyboard.type('Une réponse');
    await it.saved(() => questionsOf(it)[0].expected === 'Une réponse');
    await it.shot('f5-expected');
    // A question put after it, a diagram, and what is reused.
    await it.sheet.getByText('Lis bien').click();
    await tool(t.templates.open);
    await it.dialog.waitFor();
    await page.keyboard.press('Escape');
    await it.dialog.waitFor({ state: 'detached' });
    await it.sheet.getByText('Lis bien').click();
    await tool(a.diagramHint);
    await it.saved(() => questionsOf(it).length === 2 && questionsOf(it).some(({ type }) => type === 'label'));
    await it.close();
  }],
  ['F5 in Focus mode the tab is reached from Outils, and by Alt+F10', async (app) => {
    const it = await start(app, 'written', NATIVE);
    const { page, t } = it;
    const strip = page.locator('.ne-strip');
    const tools = page.getByRole('button', { name: t.ribbon.focusTools, exact: true });
    await it.sheet.getByText('Que vois-tu').click();
    await page.locator('.ne-ribbon').getByRole('tab', { name: 'Affichage', exact: true }).click();
    await page.locator('.ne-ribbon .ne-panel').getByRole('button', { name: 'Mode Focus', exact: true }).click();
    await tools.waitFor();
    await tools.click();
    await strip.waitFor();
    await questionTab(it);
    await (await ribbonTool(it, t.assessmentTab.boxes)).click();
    await it.saved(() => it.paper().freeBlocks[0].paragraphs[2] === '☐ Que vois-tu ?');
    await tools.click();
    await strip.waitFor({ state: 'hidden' });
    await page.keyboard.press('Alt+F10');
    await strip.locator('[role=tab]:focus').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.textContent), t.ribbon.assessment);
    await it.close();
  }],
  ['what teachers are given in production, and School’s own fields asked for by the address', async (_app, production) => {
    for (const [words, texts] of [[NATIVE, 3], [FIELDS, 0]]) {
      const it = await start(production, 'two', words);
      assert.equal(await it.page.locator('.ne-sheet [data-block^="ask:"]').count(), texts);
      await it.close();
    }
  }],
];

const asked = process.argv.slice(2).join(' ');
// PART=1/2 and PART=2/2: half of the checks each, to run side by side.
const [share, shares] = (process.env.PART ?? '1/1').split('/').map(Number);
const chosen = CHECKS.filter(([name], index) => index % shares === share - 1 && asked.split('|').some((words) => name.includes(words)));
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
