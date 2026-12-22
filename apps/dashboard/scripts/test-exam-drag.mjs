// Run with bun apps/dashboard/scripts/test-exam-drag.mjs
// Tables, pictures and answer areas moved and made larger on the sheets (Step 19), on the whole builder: with the mouse, with
// the keyboard and with a finger, in French and Arabic, each drag one undo step, Escape giving it up.
// SHOTS=<folder> also writes what the screens look like.
import assert from 'node:assert/strict';
import { fits, gap, open, paperOf, question, run, server } from './exam-builder-page.mjs';

/** A picture with something to see in it. */
const PICTURE = `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="#dbeafe"/><circle cx="100" cy="50" r="35" fill="#4675a9"/></svg>')}`;
const text = (id, paragraphs, place = gap) => ({ id, kind: 'text', ...place, paragraphs });
const table = (id, rows) => ({ id, kind: 'table', ...gap, rows, align: rows[0].map(() => 'left'), header: true });
const image = (id, more = {}) => ({ id, kind: 'image', ...gap, src: PICTURE, width: 30, ratio: 2, align: 'center', ...more });
const lines = (id, more = {}) => ({ id, kind: 'lines', ...gap, count: 3, ruling: 'dotted', ...more });

const SAY = {
  fr: { words: ['Exercice un', 'Complète le tableau.', 'Observe la photo.', 'Écris une phrase.', 'Bon travail'], rows: [['Mot', 'Sens'], ['chat', 'animal']] },
  ar: { words: ['التمرين الأول', 'أكمل الجدول.', 'ألاحظ الصورة.', 'أكتب جملة.', 'بالتوفيق'], rows: [['الكلمة', 'المعنى'], ['قط', 'حيوان']] },
};
const written = (language) => {
  const { words: [one, two, three, four, five], rows } = SAY[language];
  return paperOf({
    freeBlocks: [text('a', [one, two]), table('grid', rows), text('b', [three]), image('pic'), text('c', [four]), lines('area'), text('d', [five])],
    parts: [{ id: 'part', title: 'Partie', planned: 0, questions: [question] }],
  }, 20, language);
};
/** The paper in a line: its paragraphs, and the other things by their id. */
const read = (paper) => {
  const at = (partId, before) => paper.freeBlocks.filter((block) => block.partId === partId && block.beforeQuestionId === before)
    .flatMap((block) => (block.kind === 'text' ? block.paragraphs : [`[${block.id}]`]));
  return [...at(null, null), ...paper.parts.flatMap((part) => [...part.questions.flatMap((each) => [...at(part.id, each.id), `?${each.id}`]), ...at(part.id, null)])];
};
const becomes = (it, school, expected) => it.saved(() => JSON.stringify(read(school.papers.c)) === JSON.stringify(expected)).catch(() => assert.deepEqual(read(school.papers.c), expected));
const block = (school, id) => school.papers.c.freeBlocks.find((item) => item.id === id);

const frame = (it) => it.page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
const boxOf = async (it, selector) => {
  await frame(it);
  const box = await it.page.locator(`.exam-pages ${selector}`).first().boundingBox();
  assert.ok(box, `not on the paper: ${selector}`);
  return { ...box, x2: box.x + box.width, y2: box.y + box.height, cx: box.x + box.width / 2, cy: box.y + box.height / 2 };
};
const pieceOf = (id) => `[data-block$=":${id}"]`;
const line = (it, words) => it.page.locator('.exam-pages .free-copy [data-paragraph]').filter({ hasText: words }).first().boundingBox();
const drag = async (it, from, to, { drop = true } = {}) => {
  await it.page.mouse.move(from.x, from.y);
  await it.page.mouse.down();
  await it.page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await it.page.mouse.move(to.x, to.y, { steps: 4 });
  await frame(it);
  if (drop) { await it.page.mouse.up(); await frame(it); }
};
const moveLine = (it) => it.page.locator('[data-move-line]');
const undo = async (it) => { await it.page.evaluate(() => document.activeElement?.blur()); await it.page.keyboard.press('Control+z'); };

async function testMove(app) {
  for (const language of ['fr', 'ar']) {
    const { words: [one, two, three, four, five] } = SAY[language];
    const school = server({ papers: { c: written(language) } });
    const it = await open(app, school, `id=c&lang=${language}`, { height: 1000 });
    const START = [one, two, '[grid]', three, '[pic]', four, '[area]', five, '?q1'];
    assert.deepEqual(read(school.papers.c), START);

    // The picture pressed and dragged up, without choosing it first: a line shows where it would go, the paper is not touched yet.
    let pic = await boxOf(it, '.free-pic');
    const above = await line(it, two);
    await drag(it, { x: pic.cx, y: pic.cy }, { x: pic.cx, y: above.y + 2 }, { drop: false });
    assert.equal(await moveLine(it).isVisible(), true);
    const shown = await moveLine(it).boundingBox();
    assert.ok(Math.abs(shown.y - above.y) < 8, `the line at ${shown.y}, the paragraph at ${above.y}`);
    assert.deepEqual(read(school.papers.c), START);
    await it.shot(`drag-picture-${language}`);
    await it.page.mouse.up();
    await becomes(it, school, [one, '[pic]', two, '[grid]', three, four, '[area]', five, '?q1']);
    assert.equal(await moveLine(it).count(), 0);
    assert.equal(block(school, 'pic').align, 'center');
    // Chosen where it landed, and the drag's click chose nothing else.
    assert.equal(await it.page.locator('.free-pic[data-selected]').count(), 1);
    await undo(it);
    await becomes(it, school, START);

    // Given up with Escape: nothing changes.
    pic = await boxOf(it, '.free-pic');
    await drag(it, { x: pic.cx, y: pic.cy }, { x: pic.cx, y: above.y + 2 }, { drop: false });
    await it.page.keyboard.press('Escape');
    assert.equal(await moveLine(it).count(), 0);
    await it.page.mouse.up();
    await it.page.waitForTimeout(300);
    assert.deepEqual(read(school.papers.c), START);

    // Along its line, to a side of the page.
    const sheet = await boxOf(it, pieceOf('pic'));
    pic = await boxOf(it, '.free-pic');
    await drag(it, { x: pic.cx, y: pic.cy }, { x: sheet.x2 - 20, y: pic.cy });
    await it.saved(() => block(school, 'pic').align === 'right');
    assert.deepEqual(read(school.papers.c), START);
    await undo(it);
    await it.saved(() => block(school, 'pic').align === 'center');

    // The table, by the handle at its corner, under the picture.
    await it.page.locator('.exam-pages .free-table').hover();
    const grip = await boxOf(it, '.free-table > .move-grip');
    const photo = await boxOf(it, '.free-pic');
    await it.shot(`grip-table-${language}`);
    await drag(it, { x: grip.cx, y: grip.cy }, { x: grip.cx + 60, y: photo.y2 + 2 });
    await becomes(it, school, [one, two, three, '[pic]', '[grid]', four, '[area]', five, '?q1']);
    assert.deepEqual(block(school, 'grid').rows, SAY[language].rows);
    // From a cell, Alt with the arrows: a paragraph at a time, the caret staying in it.
    await it.page.keyboard.press('Alt+ArrowUp');
    await becomes(it, school, [one, two, three, '[grid]', '[pic]', four, '[area]', five, '?q1']);
    await it.page.keyboard.press('Alt+ArrowUp');
    await becomes(it, school, START);
    assert.equal(await it.page.evaluate(() => document.activeElement?.dataset.cell), '0:0');

    // An answer area over a question, to the end of the part.
    const area = await boxOf(it, pieceOf('area'));
    const asked = await boxOf(it, '[data-question=q1]');
    await drag(it, { x: area.cx, y: area.cy }, { x: area.cx, y: asked.y2 + 4 });
    await becomes(it, school, [one, two, '[grid]', three, '[pic]', four, five, '?q1', '[area]']);
    await undo(it);
    await becomes(it, school, START);
    await fits(it, `drag ${language}`);
    await it.close();
  }
}

/** Sizes: the area's lower edge, a row's and a column's, a question's lines; each drag one step, however long it rests. */
async function testSizes(app) {
  for (const language of ['fr', 'ar']) {
    const school = server({ papers: { c: written(language) } });
    const it = await open(app, school, `id=c&lang=${language}`, { height: 1000 });
    const pull = async (selector, dx, dy, rest = 0) => {
      const at = await boxOf(it, selector);
      await drag(it, { x: at.cx, y: at.cy }, { x: at.cx + dx, y: at.cy + dy }, { drop: false });
      if (rest) { await it.page.waitForTimeout(rest); await it.page.mouse.move(at.cx + dx, at.cy + dy + 1); await frame(it); }
      await it.page.mouse.up();
    };
    const area = await boxOf(it, pieceOf('area'));
    await it.page.mouse.click(area.cx, area.cy);
    await it.page.locator('.free-lines .lines-grip').waitFor();
    await it.shot(`grip-lines-${language}`);
    const step = area.height / 3;
    await pull('.free-lines .lines-grip', 0, step, 1200);
    await it.saved(() => block(school, 'area').count === 4);
    await pull('.free-lines .lines-grip', 0, step * 2);
    await it.saved(() => block(school, 'area').count === 6);
    await undo(it);
    await it.saved(() => block(school, 'area').count === 4);
    await undo(it);
    await it.saved(() => block(school, 'area').count === 3);
    // Never none.
    await it.page.mouse.click(area.cx, area.cy);
    await pull('.free-lines .lines-grip', 0, -300);
    await it.saved(() => block(school, 'area').count === 1);
    await undo(it);

    // A row taller, then a column wider: the table keeps its words.
    const row = await boxOf(it, '.free-table tr[data-index="1"]');
    await pull('.free-table tr[data-index="1"] .row-grip', 0, row.height);
    await it.saved(() => block(school, 'grid').heights?.[1] > 15);
    assert.equal(block(school, 'grid').heights[0], null);
    const grown = await boxOf(it, '.free-table tr[data-index="1"]');
    assert.ok(Math.abs(grown.height - row.height * 2) < 4, `${row.height} then ${grown.height}`);
    await pull('.free-table tr[data-index="1"] .col-grip', language === 'ar' ? -60 : 60, 0);
    await it.saved(() => block(school, 'grid').widths?.[0] > 55);
    assert.deepEqual(block(school, 'grid').rows, SAY[language].rows);
    await undo(it);
    await it.saved(() => !block(school, 'grid').widths);
    await undo(it);
    await it.saved(() => !block(school, 'grid').heights);

    // The open question's lines.
    await it.page.locator('.exam-pages [data-question=q1] .num').click();
    const own = '[data-question=q1] .lines-grip';
    await it.page.locator(`.exam-pages ${own}`).waitFor();
    const one = await boxOf(it, '[data-question=q1] [data-row]');
    await pull(own, 0, one.height * 2);
    await it.saved(() => school.papers.c.parts[0].questions[0].lines === 4);
    await undo(it);
    await it.saved(() => school.papers.c.parts[0].questions[0].lines === 2);
    await it.close();
  }
}

/** With a finger: the paper scrolls under it, and the handles of what is chosen move and size it. */
async function testTouch(app) {
  for (const [language, width, height] of [['fr', 360, 740], ['ar', 390, 800]]) {
    const { words: [one, two, three, four, five] } = SAY[language];
    const school = server({ papers: { c: written(language) } });
    const it = await open(app, school, `id=c&lang=${language}`, { width, height, touch: true });
    const tap = (selector) => it.page.locator(`.exam-pages ${selector}`).first().tap();
    const START = read(school.papers.c);
    // Just after writing, a touch opens what it touches: the writing's tools close once it is done, not under the finger.
    await it.field(one).tap();
    await tap('[data-question=q1]');
    await it.page.locator('.exam-pages [data-question=q1].is-active').waitFor();
    const client = await it.context.newCDPSession(it.page);
    const finger = async (from, to, during) => {
      const send = (type, at) => client.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] });
      await send('touchStart', { x: from.x, y: from.y });
      for (let step = 1; step <= 6; step++) await send('touchMove', { x: from.x + ((to.x - from.x) * step) / 6, y: from.y + ((to.y - from.y) * step) / 6 });
      await frame(it);
      await it.shot(`touch-${language}-${Math.round(from.y)}`);
      await during?.();
      await send('touchEnd');
      await frame(it);
    };
    /** Big enough for a finger, whatever the paper's zoom. */
    const handle = async (selector) => {
      await it.page.locator(`.exam-pages ${selector}`).first().waitFor();
      const box = await boxOf(it, selector);
      assert.ok(box.height >= 23 && box.width >= 23, `${selector}: ${box.width} × ${box.height}`);
      assert.ok(box.x >= 0 && box.x2 <= width, `${selector} off the screen: ${box.x} to ${box.x2}`);
      return box;
    };
    await tap('.free-pic');
    let grip = await handle('.free-pic > .move-grip');
    await handle('.free-pic > .free-pic-handle');
    const above = await line(it, two);
    // The place is a little above the finger, which hides what is under it.
    await finger({ x: grip.cx, y: grip.cy }, { x: grip.cx, y: above.y + 25 }, async () => {
      assert.equal(await moveLine(it).isVisible(), true);
      assert.equal(await it.page.locator('[data-floating-tools]').first().isVisible(), false, 'its tools are out of the way');
    });
    await becomes(it, school, [one, '[pic]', two, '[grid]', three, four, '[area]', five, '?q1']);
    await it.page.getByRole('button', { name: it.t.undo, exact: true }).first().tap();
    await becomes(it, school, START);

    // The picture let go: its tools, under it, cover the area.
    await it.field(one).tap();
    await it.page.locator('.free-pic[data-selected]').waitFor({ state: 'detached' });
    await tap('.free-lines');
    const edge = await handle('.free-lines > .lines-grip');
    const row = await boxOf(it, '.free-lines [data-row]');
    await finger({ x: edge.cx, y: edge.cy }, { x: edge.cx, y: edge.cy + row.height * 2 });
    await it.saved(() => block(school, 'area').count === 5);

    await tap('.free-table tbody td');
    grip = await handle('.free-table > .move-grip');
    await handle('.free-table [data-active] > .row-grip');
    const side = await handle('.free-table [data-active] > .col-grip');
    await it.shot(`touch-table-${language}`);
    await finger({ x: side.cx, y: side.cy }, { x: side.cx + (language === 'ar' ? -40 : 40), y: side.cy });
    await it.saved(() => block(school, 'grid').widths?.[0] > 55);
    const first = await line(it, one);
    grip = await handle('.free-table > .move-grip');
    await finger({ x: grip.cx, y: grip.cy }, { x: grip.cx, y: first.y + 20 });
    await becomes(it, school, ['[grid]', one, two, three, '[pic]', four, '[area]', five, '?q1']);
    await fits(it, `touch ${language}`);
    await it.close();
  }
}

/** To another sheet, the paper scrolling under the pointer at its edge; and a reader is offered nothing. */
async function testLong(app) {
  const blocks = [image('pic'), text('long', Array.from({ length: 90 }, (_, index) => `Ligne ${index}`))];
  const school = server({ papers: { c: paperOf({ freeBlocks: blocks }) } });
  const it = await open(app, school, 'id=c');
  await it.page.waitForFunction(() => document.querySelectorAll('.exam-pages > .exam-paper').length > 2);
  const pic = await boxOf(it, '.free-pic');
  const view = await it.page.evaluate(() => { for (let node = document.querySelector('.exam-pages'); node; node = node.parentElement) if (/auto|scroll/u.test(getComputedStyle(node).overflowY)) return node.getBoundingClientRect().bottom; return 0; });
  await drag(it, { x: pic.cx, y: pic.cy }, { x: pic.cx, y: view - 6 }, { drop: false });
  await it.page.waitForFunction(() => document.querySelectorAll('.exam-pages > .exam-paper')[1].getBoundingClientRect().top < 200);
  await it.page.mouse.up();
  await it.saved(() => school.papers.c.freeBlocks[0].id !== 'pic');
  const place = read(school.papers.c).indexOf('[pic]');
  assert.ok(place > 30 && place < 91, `after line ${place}`);
  assert.equal(read(school.papers.c).length, 91);
  await it.page.waitForFunction(() => document.querySelectorAll('.exam-pages > .exam-paper')[0].querySelector('.free-pic') === null);
  await it.close();
}

await run([[testMove, testSizes], [testTouch, testLong]]);
