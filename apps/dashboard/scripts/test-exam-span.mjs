// Run with bun apps/dashboard/scripts/test-exam-span.mjs
// One selection over the paper's texts, tables, pictures, answer areas and questions: dragged, taken with the keyboard,
// touched on a phone; copied, cut, pasted here and in another tab, deleted, replaced, formatted and kept in the bank.
// The clipboard is a page's own object: the computer's is neither read nor written.
// SHOTS=<folder> also writes what the screens look like.
import assert from 'node:assert/strict';
import { fits, gap, open, paperOf, PIXEL, question, run, server } from './exam-builder-page.mjs';

const text = (id, paragraphs, place = gap, rest = {}) => ({ id, kind: 'text', ...place, paragraphs, ...rest });
const table = (id, rows, place = gap) => ({ id, kind: 'table', ...place, rows, align: rows[0].map(() => 'center'), header: true });
const image = (id, place = gap) => ({ id, kind: 'image', ...place, src: PIXEL, width: 20, ratio: 1, align: 'center' });
const lines = (id, place = gap) => ({ id, kind: 'lines', ...place, count: 2, ruling: 'seyes' });
const part = (id, title, questions) => ({ id, title, planned: 0, questions });
const choice = { ...question, id: 'q2', type: 'mcq', prompt: 'Quelle est la capitale ?', choices: [{ id: 'x', text: 'Rabat' }, { id: 'y', text: 'Fès' }], correctChoiceId: 'x', expected: 'secret', answer: null };
const papers = () => ({
  c: paperOf({
    freeBlocks: [
      text('a', ['Exercice un', 'Complète le tableau vert.']), table('grid', [['Mot', 'Sens'], ['chat', 'animal']]), image('pic'), text('b', ['Exercice deux', 'Écris une phrase.']), lines('area'),
      text('k', ['Entre les deux'], { partId: 'part', beforeQuestionId: 'q2' }),
    ],
    parts: [part('part', 'Partie', [question, choice])],
  }),
  other: paperOf({ freeBlocks: [text('o', ['Autre examen.'])] }),
  ar: paperOf({ freeBlocks: [text('a', ['التمرين الأول', 'أكمل الجدول.']), table('grid', [['الفعل', 'الماضي'], ['كتب', 'قرأ']]), text('b', ['التمرين الثاني', 'اكتب جملة.'])] }, 20, 'ar'),
});
const deepened = (value) => JSON.parse(JSON.stringify(value));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** The paper in a line: what it holds, in order. */
const read = (paper) => {
  const at = (partId, beforeQuestionId) => paper.freeBlocks.filter((block) => block.partId === partId && block.beforeQuestionId === beforeQuestionId)
    .map((block) => (block.kind === 'text' ? block.paragraphs.join('|') : `[${block.kind}]`));
  return [...at(null, null), ...paper.parts.flatMap((item) => [`#${item.title}`, ...item.questions.flatMap((each) => [...at(item.id, each.id), `?${each.prompt}`]), ...at(item.id, null)])];
};
const becomes = (it, paper, expected) => it.saved(() => JSON.stringify(read(paper())) === JSON.stringify(expected)).catch(() => assert.deepEqual(read(paper()), expected));
const START = ['Exercice un|Complète le tableau vert.', '[table]', '[image]', 'Exercice deux|Écris une phrase.', '[lines]', '#Partie', '?Écris la date.', 'Entre les deux', '?Quelle est la capitale ?'];

/** Where a character of a text stands on the screen. */
const spot = (it, words, offset = 0) => it.page.evaluate(([said, at]) => {
  const walker = document.createTreeWalker(document.querySelector('.exam-pages'), NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const start = node.data.indexOf(said);
    if (start < 0 || !node.parentElement.closest('.free-copy, .cell-copy, [data-question]')) continue;
    const range = document.createRange();
    range.setStart(node, start + at);
    range.setEnd(node, Math.min(node.length, start + at + 1));
    const box = range.getBoundingClientRect();
    const rtl = getComputedStyle(node.parentElement).direction === 'rtl';
    return { x: rtl ? box.right - 1 : box.left + 1, y: (box.top + box.bottom) / 2 };
  }
  throw new Error(`not on the paper: ${said}`);
}, [words, offset]);
const drag = async (it, from, to, { drop = true } = {}) => {
  await it.page.mouse.move(from.x, from.y);
  await it.page.mouse.down();
  await it.page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 5 });
  await it.page.mouse.move(to.x, to.y, { steps: 5 });
  await frame(it);
  if (drop) await it.page.mouse.up();
};
/** A part of the paper in the middle of the window, for what is dragged there. */
const bring = (it, words) => it.page.evaluate((said) => [...document.querySelectorAll('.exam-pages [data-block]')].find((node) => node.textContent.includes(said)).scrollIntoView({ block: 'center' }), words);
const frame = (it) => it.page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
/** What is shown selected: the words coloured, and what is chosen whole. */
const shown = async (it) => {
  await frame(it);
  return it.page.evaluate(() => ({
    words: [...(CSS.highlights.get('paper-span') ?? [])].map((range) => range.toString()),
    whole: [...document.querySelectorAll('.exam-pages [data-spanned]')].map((node) => node.dataset.block),
    held: document.activeElement?.dataset.span !== undefined,
  }));
};
/** The browser's own copy, cut or paste on what has the focus, with a clipboard of the page's. */
const clip = (it, type, given) => it.page.evaluate(([name, data]) => {
  const clipboardData = new DataTransfer();
  for (const [kind, value] of Object.entries(data ?? {})) clipboardData.setData(kind, value);
  document.activeElement.dispatchEvent(new ClipboardEvent(name, { clipboardData, bubbles: true, cancelable: true }));
  return Object.fromEntries(['text/plain', 'text/html'].map((kind) => [kind, clipboardData.getData(kind)]));
}, [type, given]);
const tool = (it, name) => it.page.locator('#ribbon-tools').getByRole('button', { name, exact: true });

async function testDrag(app) {
  const school = server({ papers: papers() });
  const it = await open(app, school, 'id=c');
  const paper = () => school.papers.c;
  const start = deepened(paper());
  await drag(it, await spot(it, 'Complète', 12), await spot(it, 'Exercice deux', 9), { drop: false });
  const during = await shown(it);
  assert.deepEqual(during.words, ['tableau vert.', 'Exercice ']);
  assert.deepEqual(during.whole, ['grid:grid', 'pic:pic']);
  await it.page.mouse.up();
  assert.deepEqual(await shown(it), { ...during, held: true });
  await it.shot('span-fr');

  // For another program, its words, its table and its picture; nothing typed changes by copying.
  const copied = await clip(it, 'copy');
  assert.equal(copied['text/plain'].replaceAll('\r', ''), 'tableau vert.\nMot\tSens\nchat\tanimal\nExercice ');
  assert.match(copied['text/html'], /<table[\s\S]*chat[\s\S]*<img src="data:image\/png/u);
  assert.ok(!copied['text/html'].includes('data-exam-writing'));

  // Deleted: the two ends make one paragraph, the caret between them; one Ctrl+Z gives all of it back.
  await it.page.keyboard.press('Delete');
  await becomes(it, paper, ['Exercice un|Complète le deux|Écris une phrase.', ...START.slice(4)]);
  await it.page.keyboard.type('mot ');
  await becomes(it, paper, ['Exercice un|Complète le mot deux|Écris une phrase.', ...START.slice(4)]);
  await it.page.keyboard.press('Control+z');
  await it.page.keyboard.press('Control+z');
  await it.saved(() => JSON.stringify(paper()) === JSON.stringify(start));

  // Let go inside the text it began in: the browser's own selection, the text typed in.
  const here = await spot(it, 'Complète', 0);
  await it.page.mouse.move(here.x, here.y);
  await it.page.mouse.down();
  const there = await spot(it, 'chat', 1);
  await it.page.mouse.move(there.x, there.y, { steps: 4 });
  const back = await spot(it, 'Complète', 8);
  await it.page.mouse.move(back.x, back.y, { steps: 6 });
  await frame(it);
  await it.page.mouse.up();
  assert.deepEqual(await shown(it), { words: [], whole: [], held: false });
  assert.equal(await it.page.evaluate(() => getSelection().toString()), 'Complète');

  // Upwards, from a question to the words before its part: its title stays, as the part does.
  await drag(it, await spot(it, 'Écris la date', 3), await spot(it, 'Écris une phrase', 6));
  assert.deepEqual(await shown(it), { words: ['une phrase.'], whole: ['ans:area', 'q:q1'], held: true });
  assert.equal(await it.page.locator('[role=dialog], [data-builder-panel]').count(), 0, 'the question is not opened');
  await it.page.keyboard.press('Backspace');
  await becomes(it, paper, ['Exercice un|Complète le tableau vert.', '[table]', '[image]', 'Exercice deux|Écris ', '#Partie', 'Entre les deux', '?Quelle est la capitale ?']);
  await it.page.getByText(it.t.span.removed.replace('{{count}}', '1')).first().waitFor();
  await it.page.keyboard.press('Control+z');
  await becomes(it, paper, START);

  // A click ends the selection and writes there.
  await drag(it, await spot(it, 'Exercice un', 0), await spot(it, 'chat', 2));
  assert.equal((await shown(it)).held, true);
  const end = await spot(it, 'Exercice deux', 3);
  await it.page.mouse.click(end.x, end.y);
  assert.deepEqual(await shown(it), { words: [], whole: [], held: false });
  await it.page.keyboard.type('!');
  await it.saved(() => read(paper()).includes('Exe!rcice deux|Écris une phrase.'));
  // Shift+click takes it from the caret to there.
  await it.page.keyboard.press('Control+z');
  await becomes(it, paper, START);
  const far = await spot(it, 'Complète', 8);
  await it.page.keyboard.down('Shift');
  await it.page.mouse.click(far.x, far.y);
  await it.page.keyboard.up('Shift');
  const reached = await shown(it);
  assert.deepEqual(reached.whole, ['grid:grid', 'pic:pic']);
  assert.equal(reached.words[0], ' le tableau vert.');
  await it.page.keyboard.press('Escape');
  assert.equal((await shown(it)).held, false);
  await it.close();
}

async function testKeyboard(app) {
  const school = server({ papers: papers() });
  const it = await open(app, school, 'id=c');
  const paper = () => school.papers.c;
  await it.field('Complète').click();
  await it.page.keyboard.press('Control+End');
  for (let i = 0; i < 5; i++) await it.page.keyboard.press('Shift+ArrowLeft');
  await it.page.keyboard.press('End');
  // Its own words first, then the table, the picture, and the next text's paragraphs.
  await it.page.keyboard.press('Shift+ArrowDown');
  assert.deepEqual(await shown(it), { words: [], whole: ['grid:grid'], held: true });
  await it.page.keyboard.press('Shift+ArrowRight');
  await it.page.keyboard.press('Shift+ArrowDown');
  assert.deepEqual(await shown(it), { words: ['Exercice deux'], whole: ['grid:grid', 'pic:pic'], held: true });
  await it.page.keyboard.press('Shift+ArrowUp');
  await it.page.keyboard.press('Shift+ArrowUp');
  assert.deepEqual((await shown(it)).whole, ['grid:grid']);
  // Back where it began: the caret, at the end of its text.
  await it.page.keyboard.press('Shift+ArrowUp');
  await it.page.keyboard.type(' Bien.');
  await it.saved(() => paper().freeBlocks[0].paragraphs[1] === 'Complète le tableau vert. Bien.');
  await it.page.keyboard.press('Control+z');

  // The words, then the whole paper; typed over, then back.
  await it.page.keyboard.press('Control+a');
  assert.equal(await it.page.evaluate(() => getSelection().toString().replace(/\s+/gu, ' ')), 'Exercice un Complète le tableau vert.');
  await it.page.keyboard.press('Control+a');
  const all = await shown(it);
  assert.deepEqual(all.whole, ['grid:grid', 'pic:pic', 'ans:area', 'part:part', 'q:q1', 'q:q2']);
  assert.equal(all.words.length, 3);
  await it.shot('span-all');
  await it.page.keyboard.type('N');
  await becomes(it, paper, ['N']);
  await it.page.keyboard.type('ouveau');
  await becomes(it, paper, ['Nouveau']);
  await it.page.keyboard.press('Control+z');
  await it.page.keyboard.press('Control+z');
  await becomes(it, paper, START);

  // From the last sheet's end to its top, then the arrows leave it at its start.
  await it.field('Écris une').click();
  await it.page.keyboard.press('Control+End');
  await it.page.keyboard.press('Shift+ArrowDown');
  await it.page.keyboard.press('Control+Shift+Home');
  const up = await shown(it);
  assert.deepEqual(up.whole, ['grid:grid', 'pic:pic']);
  await it.page.keyboard.press('ArrowLeft');
  await it.page.keyboard.type('>');
  await it.saved(() => paper().freeBlocks[0].paragraphs[0] === '>Exercice un');

  // Enter in its place: the words on its two sides are two paragraphs.
  await it.page.keyboard.press('Control+z');
  await drag(it, await spot(it, 'Complète', 9), await spot(it, 'Exercice deux', 9));
  await it.page.keyboard.press('Enter');
  await becomes(it, paper, ['Exercice un|Complète |deux|Écris une phrase.', ...START.slice(4)]);
  await it.close();
}

async function testClipboard(app) {
  const school = server({ papers: papers() });
  const it = await open(app, school, 'id=c');
  const paper = () => school.papers.c;
  // Cut, then put back further down: the table is the same one, in another place.
  await drag(it, await spot(it, 'Complète', 0), await spot(it, 'Exercice deux', 0));
  const cut = await clip(it, 'cut');
  await becomes(it, paper, ['Exercice un|Exercice deux|Écris une phrase.', ...START.slice(4)]);
  await it.field('Entre les deux').click();
  await it.page.keyboard.press('Control+End');
  await clip(it, 'paste', cut);
  await becomes(it, paper, ['Exercice un|Exercice deux|Écris une phrase.', '[lines]', '#Partie', '?Écris la date.', 'Entre les deux|Complète le tableau vert.', '[table]', '[image]', '?Quelle est la capitale ?']);
  // Put again, over a selection: one change, one Ctrl+Z.
  await drag(it, await spot(it, 'Exercice un', 0), await spot(it, 'Écris la date', 4));
  await clip(it, 'paste', cut);
  await becomes(it, paper, ['Complète le tableau vert.', '[table]', '[image]', '#Partie', 'Entre les deux|Complète le tableau vert.', '[table]', '[image]', '?Quelle est la capitale ?']);
  assert.equal(new Set(paper().freeBlocks.map((block) => block.id)).size, paper().freeBlocks.length, 'a copy has ids of its own');
  await it.page.keyboard.press('Control+z');
  await it.saved(() => paper().parts[0].questions.length === 2);
  // Another program's words over a selection: one step too.
  await drag(it, await spot(it, 'Exercice un', 9), await spot(it, 'Écris la date', 4));
  await clip(it, 'paste', { 'text/plain': 'DIRECT', 'text/html': '<p><b>DIRECT</b></p>' });
  await becomes(it, paper, ['Exercice DIRECT', '#Partie', 'Entre les deux|Complète le tableau vert.', '[table]', '[image]', '?Quelle est la capitale ?']);
  assert.ok(paper().freeBlocks[0].runs?.some((run) => run.bold), 'its formatting too');
  await it.page.keyboard.press('Control+z');
  await it.saved(() => read(paper())[0] === 'Exercice un|Exercice deux|Écris une phrase.');
  // An empty clipboard changes nothing.
  await drag(it, await spot(it, 'Exercice un', 9), await spot(it, 'Écris la date', 4));
  await clip(it, 'paste', {});
  await it.page.getByText(it.t.writing.pasteEmpty).first().waitFor();
  assert.equal((await shown(it)).held, true);

  // With the answer key shown, no answer is copied.
  await it.page.keyboard.press('Escape');
  await it.page.getByRole('tab', { name: it.t.ribbon.review, exact: true }).click();
  await it.page.locator('#ribbon-tools').getByRole('button', { name: it.t.preview.answerKey }).first().click();
  await bring(it, 'Entre les');
  await drag(it, await spot(it, 'Quelle est', 3), await spot(it, 'Entre les', 0));
  const keyed = await clip(it, 'copy');
  assert.match(keyed['text/plain'], /Quelle est la capitale/u);
  assert.ok(!/Rabat|secret/u.test(keyed['text/plain'] + keyed['text/html']), 'nothing of the key');

  // Pasted in another tab of the app, whole: the question as it is, with its answer, for the same teacher.
  const tab = await open(app, school, 'id=other', { device: it.context });
  await tab.field('Autre examen').click();
  await tab.page.keyboard.press('Control+End');
  await clip(tab, 'paste', keyed);
  await tab.saved(() => school.papers.other.parts[0]?.questions[0]?.prompt === choice.prompt);
  assert.ok(school.papers.other.parts[0].questions[0].correctChoiceId);
  assert.deepEqual(read(school.papers.other), ['Autre examen.|Entre les deux|Complète le tableau vert.', '[table]', '[image]', '#', `?${choice.prompt}`]);
  // The tab it was copied in closed: its words, as any other program's.
  assert.deepEqual(it.errors, []);
  await it.page.close();
  await tab.page.keyboard.press('Control+z');
  await tab.saved(() => school.papers.other.parts.length === 0);
  await tab.field('Autre examen').click();
  await clip(tab, 'paste', { 'text/plain': 'mots seuls', 'text/html': keyed['text/html'].replace(/(<div data-exam-span="[^"]+">)[\s\S]*/u, '$1<p>mots seuls</p></div>') });
  await tab.saved(() => JSON.stringify(school.papers.other.freeBlocks).includes('mots seuls'));
  await tab.close();
}

/** A clipboard put in the place of a selection: the paper changes once all of it is agreed to and read, or not at all. */
async function testPasteOver(app) {
  const school = server({ papers: papers() });
  const it = await open(app, school, 'id=c');
  const paper = () => school.papers.c;
  const start = deepened(paper());
  const over = async () => { await drag(it, await spot(it, 'Complète', 9), await spot(it, 'Exercice deux', 9)); assert.equal((await shown(it)).held, true); };
  /** Still on the sheet, and still selected: what goes is gone from there at once. */
  const untouched = async (what) => {
    assert.deepEqual(await shown(it), { words: ['le tableau vert.', 'Exercice '], whole: ['grid:grid', 'pic:pic'], held: true }, what);
    assert.deepEqual(paper(), start, what);
  };
  const answer = (yes) => it.page.evaluate((said) => { window.asked = 0; window.confirm = () => { window.asked += 1; return said; }; }, yes);
  const word = (body) => `<html xmlns:o="urn:schemas-microsoft-com:office:office"><body>${body}</body></html>`;
  const lost = { 'text/plain': 'Texte de Word', 'text/html': word('<p class="MsoNormal">Texte de Word <img src="file:///C:/Temp/clip_image001.emf" width="90" height="60"></p>') };

  // Word’s picture cannot be read, and the teacher says no: nothing went, nothing was saved.
  await answer(false);
  await over();
  await clip(it, 'paste', lost);
  assert.equal(await it.page.evaluate(() => window.asked), 1);
  await untouched('a paste said no to');
  // A picture only its decoding finds broken: told, nothing went either.
  await clip(it, 'paste', { 'text/html': '<img src="data:image/png;base64,AAAAAAAAAAAAAAAA" width="90" height="60">' });
  await it.page.getByText(it.t.writing.pastePicture).first().waitFor();
  await untouched('a broken picture');
  // Nor for one that is only named.
  await clip(it, 'paste', { 'text/html': word('<p class="MsoNormal"><img src="file:///C:/Temp/clip_image001.emf"></p>') });
  await untouched('a picture alone that cannot be read');

  // Agreed to: one change, one Ctrl+Z.
  await answer(true);
  await clip(it, 'paste', lost);
  await becomes(it, paper, ['Exercice un|Complète Texte de Worddeux|Écris une phrase.', ...START.slice(4)]);
  await it.page.keyboard.type('!');
  await it.saved(() => read(paper())[0] === 'Exercice un|Complète Texte de Word!deux|Écris une phrase.');
  await it.page.keyboard.press('Control+z');
  await it.page.keyboard.press('Control+z');
  await it.saved(() => same(paper(), start));
  // A table, then words with a picture, then a picture alone: each in its place, as one change.
  await over();
  await clip(it, 'paste', { 'text/plain': 'a\tb\nc\td', 'text/html': '<table><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>' });
  await becomes(it, paper, ['Exercice un|Complète ', '[table]', 'deux|Écris une phrase.', ...START.slice(4)]);
  assert.deepEqual(paper().freeBlocks[1].rows, [['a', 'b'], ['c', 'd']]);
  await it.page.keyboard.press('Control+z');
  await it.saved(() => same(paper(), start));
  await over();
  await clip(it, 'paste', { 'text/plain': 'Avant\nAprès', 'text/html': word(`<p class="MsoNormal">Avant</p><p><img src="${PIXEL}" width="90" height="90"></p><p class="MsoNormal">Après</p>`) });
  await becomes(it, paper, ['Exercice un|Complète |Avant', '[image]', 'Après|deux|Écris une phrase.', ...START.slice(4)]);
  await it.page.keyboard.press('Control+z');
  await it.saved(() => same(paper(), start));
  await over();
  await clip(it, 'paste', { 'text/html': `<img src="${PIXEL}">` });
  await becomes(it, paper, ['Exercice un|Complète ', '[image]', 'deux|Écris une phrase.', ...START.slice(4)]);
  await it.page.keyboard.press('Control+z');
  await it.saved(() => same(paper(), start));
  await it.close();
}

/** What other programs are given, and what is taken back from them. */
async function testOutside(app) {
  const marked = { ...question, type: 'mark', mark: 'underline', prompt: 'Souligne le nom.\nLe {chat} mange.' };
  const pictured = { ...table('grid', [['Mot', 'Sens'], ['chat', '']]), pictures: [{ row: 1, column: 0, src: PIXEL, width: 12, ratio: 1 }, { row: 1, column: 1, src: PIXEL, width: 20, ratio: 1, align: 'right' }] };
  const school = server({ papers: { c: paperOf({ freeBlocks: [text('a', ['Lis le tableau.']), pictured, text('b', ['Fin du texte.'])], parts: [part('part', 'Partie', [marked])] }) } });
  const it = await open(app, school, 'id=c');
  const paper = () => school.papers.c;
  const start = read(paper());
  // The pictures of a table’s cells go with it.
  await drag(it, await spot(it, 'Lis le', 0), await spot(it, 'Fin du', 3));
  const copied = await clip(it, 'copy');
  const cells = [...copied['text/html'].matchAll(/<t[dh][ >].*?<\/t[dh]>/gu)].map(([cell]) => (cell.match(/<img /gu) ?? []).length);
  assert.deepEqual(cells, [0, 0, 1, 1]);
  assert.match(copied['text/html'], /text-align:right"><img [^>]*style="width:20mm;height:20mm"/u);

  // The same words copied elsewhere since are words, nothing of what was copied here.
  await it.page.keyboard.press('Escape');
  await it.field('Fin du').click();
  await it.page.keyboard.press('Control+End');
  await clip(it, 'paste', { 'text/plain': copied['text/plain'] });
  await it.saved(() => JSON.stringify(read(paper())) !== JSON.stringify(start));
  assert.equal(paper().freeBlocks.filter((block) => block.kind === 'table').length, 1, 'no table comes back');
  await it.page.keyboard.press('Control+z');
  await becomes(it, paper, start);
  // Nor with a name another program kept around other words.
  await clip(it, 'paste', { 'text/plain': 'autres mots', 'text/html': copied['text/html'].replace(/(<div data-exam-span="[^"]+">)[\s\S]*/u, '$1<p>autres mots</p></div>') });
  await it.saved(() => read(paper()).some((words) => words.includes('autres mots')));
  assert.equal(paper().freeBlocks.filter((block) => block.kind === 'table').length, 1);
  await it.page.keyboard.press('Control+z');
  await becomes(it, paper, start);
  // The copy itself, from the menu as from the keyboard: whole.
  await it.page.evaluate((data) => {
    // The test's page is not a secure one: it has no clipboard of its own.
    const read = async () => [{ types: Object.keys(data), getType: async (type) => new Blob([data[type]], { type }) }];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { read } });
  }, copied);
  await it.field('Fin du').click({ button: 'right' });
  await it.page.getByRole('menuitem', { name: new RegExp(`^${it.t.writing.paste}\\s*Ctrl V$`) }).click();
  await it.saved(() => paper().freeBlocks.filter((block) => block.kind === 'table').length === 2);
  await it.page.keyboard.press('Control+z');
  await becomes(it, paper, start);

  // The words to mark are the answer: no brace says them, with the key or without it.
  for (const key of [false, true]) {
    if (key) {
      await it.page.keyboard.press('Escape');
      await it.page.getByRole('tab', { name: it.t.ribbon.review, exact: true }).click();
      await it.page.locator('#ribbon-tools').getByRole('button', { name: it.t.preview.answerKey }).first().click();
    }
    await drag(it, await spot(it, 'Fin du', 0), await spot(it, 'Souligne', 3));
    const out = await clip(it, 'copy');
    assert.match(out['text/plain'], /Le chat mange\./u);
    assert.ok(!/[{}]/u.test(out['text/plain'] + out['text/html']), `no braces, key ${key}`);
    assert.ok(!/key/u.test(out['text/html'].replace(/data:[^"]*/gu, '')), 'nothing of the key');
  }
  await it.close();
}

async function testFormat(app) {
  const school = server({ papers: papers() });
  const it = await open(app, school, 'id=c');
  const paper = () => school.papers.c;
  const block = (id) => paper().freeBlocks.find((item) => item.id === id);
  await drag(it, await spot(it, 'Complète', 0), await spot(it, 'Exercice deux', 8));
  await it.page.getByRole('tab', { name: it.t.ribbon.home, exact: true }).click();
  await tool(it, it.t.toolbar.bold).click();
  await it.saved(() => block('b').runs?.[0]?.bold);
  assert.deepEqual(block('a').runs, [{ start: 12, end: 37, bold: true }]);
  assert.deepEqual(block('b').runs, [{ start: 0, end: 8, bold: true }]);
  assert.equal(block('grid').formats.length, 4, 'every cell');
  assert.equal(await tool(it, it.t.toolbar.bold).getAttribute('aria-pressed'), 'true');
  assert.deepEqual((await shown(it)).whole, ['grid:grid', 'pic:pic'], 'the selection stays');
  // Again from the keyboard: off for all.
  await it.page.keyboard.press('Control+b');
  await it.saved(() => !block('a').runs?.length && !block('b').runs?.length && !block('grid').formats?.length);
  await tool(it, it.t.writing.center).click();
  await it.saved(() => block('b').layout?.[0]?.align === 'center');
  assert.deepEqual(block('a').layout, [{ index: 1, align: 'center' }]);
  // A size typed in its field, which takes the focus: the selection waits for it.
  const size = it.page.getByLabel(it.t.writing.size, { exact: true }).first();
  await size.fill('18');
  await size.press('Enter');
  await it.saved(() => block('a').runs?.[0]?.pt === 18 && block('b').runs?.[0]?.pt === 18);
  assert.equal((await shown(it)).held, true);
  // What belongs to one paragraph is not offered.
  assert.ok(await tool(it, it.t.marks.addHint).isDisabled());
  assert.ok(await tool(it, it.t.convert.action).isDisabled());

  // The paper's menu, on the selection.
  const on = await spot(it, 'chat', 1);
  await it.page.mouse.click(on.x, on.y, { button: 'right' });
  const entries = await it.page.getByRole('menuitem').allTextContents();
  assert.ok(entries.some((entry) => entry.includes(it.t.span.delete)));
  assert.ok(!entries.some((entry) => entry.includes(it.t.convert.action) || entry.includes(it.t.math.open)));
  await it.shot('span-menu');
  // Kept in the bank: what is selected is ticked.
  await it.page.getByRole('menuitem', { name: it.t.reuse.action, exact: true }).click();
  await it.dialog.waitFor();
  assert.deepEqual(await it.dialog.getByRole('checkbox').evaluateAll((boxes) => boxes.map((box) => box.getAttribute('aria-checked'))), ['false', 'true', 'true', 'true', 'true', 'false', 'false']);
  await fits(it, 'the bank from a selection');
  await it.page.keyboard.press('Escape');
  await it.dialog.waitFor({ state: 'detached' });
  await drag(it, await spot(it, 'Complète', 0), await spot(it, ' deux', 0));
  assert.equal((await shown(it)).held, true);
  // A question opened by its own click ends it.
  await bring(it, 'Entre les');
  const q = await spot(it, 'Écris la date', 2);
  await it.page.mouse.click(q.x, q.y);
  assert.deepEqual(await shown(it), { words: [], whole: [], held: false });
  // From the open question, Shift+click; then all of it goes.
  const k = await spot(it, 'Entre les', 5);
  await it.page.keyboard.down('Shift');
  await it.page.mouse.click(k.x, k.y);
  await it.page.keyboard.up('Shift');
  assert.deepEqual(await shown(it), { words: ['Entre'], whole: ['q:q1'], held: true });
  await it.close();
}

async function testArabic(app) {
  const school = server({ papers: papers() });
  const it = await open(app, school, 'id=ar&lang=ar');
  const paper = () => school.papers.ar;
  await it.field('أكمل').click();
  await it.page.keyboard.press('Control+End');
  // Onward is to the left.
  await it.page.keyboard.press('Shift+ArrowLeft');
  assert.deepEqual(await shown(it), { words: [], whole: ['grid:grid'], held: true });
  await it.page.keyboard.press('Shift+ArrowLeft');
  assert.deepEqual((await shown(it)).words, ['ا']);
  await it.page.keyboard.press('Shift+ArrowRight');
  await it.page.keyboard.press('ArrowRight');
  await drag(it, await spot(it, 'أكمل الجدول', 5), await spot(it, 'التمرين الثاني', 8));
  assert.deepEqual(await shown(it), { words: ['الجدول.', 'التمرين '], whole: ['grid:grid'], held: true });
  await it.shot('span-ar');
  await it.page.keyboard.press('Delete');
  await becomes(it, paper, ['التمرين الأول|أكمل الثاني|اكتب جملة.']);
  await it.page.keyboard.press('Control+z');
  await becomes(it, paper, ['التمرين الأول|أكمل الجدول.', '[table]', 'التمرين الثاني|اكتب جملة.']);
  await it.close();
}

async function testPhone(app) {
  for (const [id, query, first, last] of [['c', 'id=c', 'Complète', 'Exercice deux'], ['ar', 'id=ar&lang=ar', 'أكمل', 'التمرين الثاني']]) {
    const school = server({ papers: papers() });
    const it = await open(app, school, query, { width: 390, height: 780, touch: true });
    const paper = () => school.papers[id];
    const start = read(paper());
    const button = (name) => it.page.getByRole('button', { name, exact: true });
    await it.field(first).tap();
    await button(it.t.span.more).tap();
    assert.equal((await shown(it)).words.length, 1, 'the caret’s paragraph');
    assert.equal(await it.page.evaluate(() => document.activeElement.inputMode), 'none', 'no keyboard over the paper');
    const there = await spot(it, last, 2);
    await it.page.touchscreen.tap(there.x, there.y);
    const taken = await shown(it);
    assert.equal(taken.words.at(-1), last);
    assert.equal(taken.whole[0], 'grid:grid');
    await it.shot(`span-phone-${id}`);
    await fits(it, 'the phone row');
    // Less, by its button, then again.
    await button(it.t.span.up).tap();
    assert.ok((await shown(it)).words.every((words) => words !== last));
    await button(it.t.span.down).tap();
    assert.equal((await shown(it)).words.at(-1), last);
    await button(it.t.span.delete).tap();
    await it.saved(() => !paper().freeBlocks.some((block) => block.kind === 'table'));
    assert.ok(!read(paper())[0].includes(first));
    await button(it.t.undo).tap();
    await becomes(it, paper, start);
    // Closed, a touch writes again.
    await it.field(first).tap();
    await button(it.t.span.more).tap();
    await button(it.t.span.close).tap();
    assert.equal((await shown(it)).held, false);
    await it.close();
  }
}

async function testLong(app) {
  const blocks = Array.from({ length: 60 }, (_, index) => [text(`t${index}`, [`Consigne ${index}`, 'Une phrase assez longue pour remplir la ligne entière de la copie, et un peu plus encore.']), table(`g${index}`, [['a', 'b'], ['c', 'd']])]).flat();
  const school = server({ papers: { c: paperOf({ freeBlocks: blocks }) } });
  const it = await open(app, school, 'id=c');
  await it.page.waitForFunction(() => document.querySelectorAll('.exam-pages > .exam-paper').length > 3);
  // Held at the bottom edge, the paper goes on under the pointer.
  const from = await spot(it, 'Consigne 0', 0);
  const view = await it.page.evaluate(() => { for (let node = document.querySelector('.exam-pages'); node; node = node.parentElement) if (/auto|scroll/u.test(getComputedStyle(node).overflowY)) return node.getBoundingClientRect().bottom; return 0; });
  await drag(it, from, { x: from.x + 40, y: view - 6 }, { drop: false });
  await it.page.waitForFunction(() => document.querySelectorAll('.exam-pages [data-spanned]').length > 12);
  await it.page.mouse.up();
  const taken = await shown(it);
  assert.ok(taken.held && taken.words.length > 12, `${taken.words.length} texts`);
  // Everything, over every sheet: each step stays quick.
  await it.page.keyboard.press('Control+a');
  assert.equal((await shown(it)).whole.length, 60);
  const ms = await it.page.evaluate(async () => {
    const started = performance.now();
    for (let i = 0; i < 10; i++) {
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: i % 2 ? 'ArrowDown' : 'ArrowUp', shiftKey: true, bubbles: true, cancelable: true }));
      await new Promise((done) => requestAnimationFrame(done));
    }
    return (performance.now() - started) / 10;
  });
  console.log(`  a step over 120 blocks: ${ms.toFixed(0)} ms`);
  assert.ok(ms < 250, `${ms} ms`);
  await it.page.keyboard.press('Delete');
  await it.saved(() => school.papers.c.freeBlocks.length <= 2);
  await it.page.keyboard.press('Control+z');
  await it.saved(() => school.papers.c.freeBlocks.length === 120);
  await it.close();
}

await run([[testDrag, testKeyboard], [testClipboard, testFormat], [testPasteOver, testOutside], [testArabic, testPhone], [testLong]]);
