// Run with bun apps/dashboard/scripts/test-exam-exercises.mjs
// The exercises written on a paper, found without AI, on the whole builder (Step 18): what is proposed, changed, left out,
// confirmed and undone, in French and Arabic, on a computer and a phone; exercises in a frame; and after a Word import.
// SHOTS=<folder> also writes what the screens look like.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { fits, gap, header, open, paperOf, question, run, server } from './exam-builder-page.mjs';

const text = (id, paragraphs, more = {}) => ({ id, kind: 'text', ...gap, paragraphs, ...more });
const grid = { id: 'grid', kind: 'table', ...gap, rows: [['Mot', 'Sens'], ['', '']], align: ['left', 'left'], header: true };

const SAY = {
  fr: {
    first: ['Lis bien les consignes.', 'Exercice 1 : Nombres (6 pts)', '1) Calcule : (2 pts)', '245 + 378 = ……', '12 × 4 = ……', '2) Quelle est la capitale ?', 'a) Rabat', 'b) Paris', '3) Complète le tableau :'],
    last: ['Exercice 2 (4 pts)', '1) Observe la carte.', 'a) Cite deux villes.', 'b) Explique leur place.', 'Bon courage !'],
    titles: ['Exercice 1 : Nombres', 'Exercice 2'],
  },
  ar: {
    first: ['أقرأ التعليمات جيدا.', 'التمرين الأول : الأعداد (6 نقط)', '1- أحسب : (2 ن)', '245 + 378 = ……', '12 × 4 = ……', '2- ما عاصمة المغرب ؟', 'أ) الرباط', 'ب) باريس', '3- أتمم الجدول :'],
    last: ['التمرين الثاني (4 نقط)', '1- ألاحظ الخريطة.', 'أ) أذكر مدينتين.', 'ب) أفسر موقعهما.', 'بالتوفيق'],
    titles: ['التمرين الأول : الأعداد', 'التمرين الثاني'],
  },
};
const written = (language) => paperOf({ freeBlocks: [text('one', SAY[language].first), grid, text('two', SAY[language].last)] }, 10, language);
const row = (it, words) => it.dialog.locator('li[data-written]').filter({ hasText: words }).first();
const confirm = (it) => it.dialog.getByRole('button', { name: it.t.exercises.confirm, exact: true });
/** What leaves the page: the paper's own saves, and nothing while the exercises are only proposed. */
const sent = (it) => {
  const calls = [];
  it.page.on('request', (request) => { if (request.method() !== 'GET') calls.push(`${request.method()} ${new URL(request.url()).pathname}`); });
  return calls;
};

async function start(it, touch) {
  if (touch) {
    await it.page.getByRole('button', { name: it.t.menu.settings, exact: true }).tap();
    await it.page.getByRole('menuitem', { name: new RegExp(`^${it.t.exercises.action}`) }).tap();
    // Gone once it has faded out: the dialog closed sooner gives the focus back to it, and the next one opened closes with it.
    await it.page.locator('[role=menu]').waitFor({ state: 'detached' });
  } else {
    await it.page.getByRole('tab', { name: it.t.ribbon.insert, exact: true }).click();
    await it.page.locator('#ribbon-tools').getByRole('button', { name: new RegExp(`^${it.t.exercises.action}`) }).click();
  }
  await it.dialog.locator('li[data-written]').first().waitFor();
}

async function testRecognise(app) {
  for (const [language, width, height, touch] of [['fr', 1366, 820, false], ['ar', 1366, 820, false], ['fr', 360, 640, true], ['ar', 390, 800, true]]) {
    const say = SAY[language];
    const before = written(language);
    const school = server({ papers: { c: before }, marks: 10 });
    const it = await open(app, school, `id=c&lang=${language}`, { width, height, touch });
    const calls = sent(it);
    await start(it, touch);
    assert.equal(await it.dialog.locator('li[data-written]').count(), 8);
    assert.ok(await it.dialog.locator('li[data-written] input[type=checkbox]:not(label[title] *)').evaluateAll((all) => all.every((box) => box.checked)));
    await fits(it, `exercises ${language} ${width}`);
    await it.shot(`exercises-${language}-${width}`);

    // Left without confirming: the paper is as written, and nothing was sent.
    await it.page.keyboard.press('Escape');
    await it.dialog.filter({ has: it.page.locator('li[data-written]') }).waitFor({ state: 'detached' });
    assert.deepEqual(calls, []);
    assert.equal(school.papers.c, before);

    await start(it, touch);
    // Shown in the preview when it is chosen in the list.
    await row(it, say.last[1].slice(3)).getByRole('button', { name: new RegExp(say.last[1].slice(3).replace('.', '\\.')) }).click();
    await it.page.waitForFunction((words) => [...document.querySelectorAll('[data-written-preview] .ne-page [data-block]')].some((block) => getComputedStyle(block).outlineStyle === 'solid' && block.textContent.includes(words)), say.last[1].slice(3));
    // One left as written: the exercise's points go to those kept. One worth other points.
    await row(it, say.first[5].slice(3)).locator('input[type=checkbox]').first().uncheck();
    const points = row(it, say.last[2].slice(3)).locator('input[inputmode=decimal]');
    await points.fill('3');
    await confirm(it).click();
    await it.dialog.filter({ has: it.page.locator('li[data-written]') }).waitFor({ state: 'detached' });
    await it.saved(() => school.papers.c.parts.length === 2);
    const { parts, freeBlocks, header: saved } = school.papers.c;
    assert.deepEqual(parts.map((part) => [part.title, part.planned]), [[say.titles[0], 6], [say.titles[1], 4]]);
    assert.deepEqual(parts[0].questions.map((q) => [q.type, q.points, q.pairs.map((pair) => pair.left)]), [['operations', 2, ['245 + 378', '12 × 4']], ['short_answer', 4, []]]);
    assert.deepEqual(parts[1].questions.map((q) => [q.points, Boolean(q.sub)]), [[0, false], [3, true], [2, true]]);
    assert.equal(saved.numbering, 'part');
    const words = freeBlocks.flatMap((block) => block.paragraphs ?? [block.kind]);
    assert.deepEqual(words, [say.first[0], ...say.first.slice(5, 8), 'table', say.last[4]]);
    await fits(it, `paper ${language} ${width}`);
    await it.shot(`exercises-done-${language}-${width}`);
    assert.ok(calls.every((call) => call === 'PUT /api/exams/c/paper'), calls.join());

    // One change: undone once, the writing is back as it was; redone, the exercises.
    if (touch) await it.page.getByRole('button', { name: it.t.undo, exact: true }).first().tap();
    else await it.page.keyboard.press('Control+z');
    await it.saved(() => !school.papers.c.parts.length);
    assert.deepEqual(school.papers.c.freeBlocks, before.freeBlocks);
    if (!touch) { await it.page.keyboard.press('Control+y'); await it.saved(() => school.papers.c.parts.length === 2); }
    await it.close();
  }
}

/** Type and words of a question changed by the teacher; all unticked, there is nothing to create. */
async function testChoices(app) {
  const school = server({ papers: { c: paperOf({ header: { ...header(20), kind: 'continuous', showPoints: false }, freeBlocks: [text('one', ['1) Raconte (2 pts)', 'ta journée.', '2) Écris.'])] }) } });
  const it = await open(app, school, 'id=c');
  await start(it, false);
  await it.dialog.getByRole('button', { name: it.t.exercises.nothing, exact: true }).click();
  assert.ok(await confirm(it).isDisabled());
  await it.dialog.getByRole('button', { name: it.t.exercises.all, exact: true }).click();
  const first = row(it, 'Raconte');
  await first.getByText(it.t.exercises.instruction, { exact: true }).click();
  await first.getByRole('combobox').click();
  await it.page.getByRole('option', { name: it.t.types.fill_blank, exact: true }).click();
  assert.ok(await it.dialog.getByText(it.t.exercises.showPoints, { exact: true }).isVisible());
  await confirm(it).click();
  await it.saved(() => school.papers.c.parts.length === 1);
  const { parts, freeBlocks, header: saved } = school.papers.c;
  assert.deepEqual([parts[0].questions[0].type, parts[0].questions[0].prompt, parts[0].questions[0].points], ['fill_blank', 'Raconte', 2]);
  assert.deepEqual(freeBlocks.map((block) => [block.paragraphs, block.beforeQuestionId]), [[['ta journée.'], parts[0].questions[1].id]]);
  assert.equal(saved.showPoints, true);
  await it.close();
}

/** Exercises that are only in frames come out of them; a paper without any says so, and a reader is never asked. */
async function testFrames(app) {
  const box = { id: 'box', kind: 'table', ...gap, rows: [['Exercice 1 (4 pts)'], ['1. Nomme la plante.\n2. Dessine la feuille.']], align: ['left'], header: false };
  const school = server({ papers: { c: paperOf({ freeBlocks: [box] }), d: paperOf({ freeBlocks: [text('own', ['Un texte libre.'])], parts: [{ id: 'part', title: 'Partie', planned: 0, questions: [question] }] }) } });
  const it = await open(app, school, 'id=c');
  await start(it, false);
  assert.ok(await it.dialog.getByRole('checkbox', { name: new RegExp(it.t.exercises.framed.split(' ({{')[0]) }).isChecked());
  await confirm(it).click();
  await it.saved(() => school.papers.c.parts.length === 1);
  assert.deepEqual([school.papers.c.parts[0].questions.map((q) => [q.prompt, q.points]), school.papers.c.freeBlocks], [[['Nomme la plante.', 2], ['Dessine la feuille.', 2]], []]);
  await it.close();

  const plain = await open(app, school, 'id=d');
  await plain.page.getByRole('tab', { name: plain.t.ribbon.insert, exact: true }).click();
  await plain.page.locator('#ribbon-tools').getByRole('button', { name: new RegExp(`^${plain.t.exercises.action}`) }).click();
  await plain.page.getByText(plain.t.exercises.none).waitFor();
  assert.equal(await plain.dialog.count(), 0);
  await plain.close();
  const reader = await open(app, school, 'id=c&read');
  assert.equal(await reader.page.getByRole('button', { name: new RegExp(`^${reader.t.exercises.action}`) }).count(), 0);
  await reader.close();
}

/** A Word file: written on the blank paper at once, then its exercises proposed from the ribbon. */
async function testWord(app) {
  const body = ['1) Cite deux fruits. (2 pts)', '2) Écris ton nom.'].map((words) => `<w:p><w:r><w:t>${words}</w:t></w:r></w:p>`).join('');
  const buffer = Buffer.from(zipSync({ '[Content_Types].xml': strToU8('<Types/>'), 'word/document.xml': strToU8(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`) }));
  const school = server();
  const it = await open(app, school, 'id=c');
  await it.page.getByRole('button', { name: it.t.ribbon.file, exact: true }).click();
  const [chooser] = await Promise.all([it.page.waitForEvent('filechooser'), it.page.getByRole('menuitem').first().click()]);
  await chooser.setFiles({ name: 'essai.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer });
  await it.saved(() => school.papers.c.freeBlocks.length === 1);
  await it.page.getByRole('tab', { name: it.t.ribbon.insert, exact: true }).click();
  await it.page.getByRole('button', { name: new RegExp(`^${it.t.exercises.action}`) }).first().click();
  await it.dialog.locator('li[data-written]').first().waitFor();
  await confirm(it).click();
  await it.saved(() => school.papers.c.parts.length === 1);
  assert.deepEqual(school.papers.c.parts[0].questions.map((q) => [q.prompt, q.points]), [['Cite deux fruits.', 2], ['Écris ton nom.', 1]]);
  // Undone once, the imported writing; twice, the paper before it.
  await it.page.keyboard.press('Control+z');
  await it.saved(() => !school.papers.c.parts.length && school.papers.c.freeBlocks.length === 1);
  await it.page.keyboard.press('Control+z');
  await it.saved(() => !school.papers.c.freeBlocks.length);
  await it.close();
}

/** Sub-questions in capitals, a quotient, and an answer whose type is changed: nothing of the answers is printed, on screen or in Word. */
async function testAnswers(app) {
  const school = server({ papers: { c: paperOf({ freeBlocks: [text('one', [
    'Exercice 1', '1) Réponds aux questions. (4 pts)', 'A) Explique pourquoi.', 'B) Calcule le total.', '2) Simplifie x/2', '3) Quelle est la capitale ?', 'a) Rabat *', 'b) Paris'])] }) } });
  const it = await open(app, school, 'id=c');
  await start(it, false);
  const given = (words) => row(it, words).locator('input[inputmode=decimal]').inputValue();
  assert.deepEqual([await given('Réponds'), await given('Explique'), await given('Calcule'), await given('Simplifie')], ['0', '2', '2', '1']);
  // Its sub-questions left as written, the question has its points; kept again, they share them.
  await row(it, 'Explique').locator('input[type=checkbox]').first().uncheck();
  assert.equal(await given('Calcule'), '4');
  await row(it, 'Calcule').locator('input[type=checkbox]').first().uncheck();
  assert.equal(await given('Réponds'), '4');
  await row(it, 'Calcule').locator('input[type=checkbox]').first().check();
  assert.deepEqual([await given('Réponds'), await given('Calcule')], ['0', '4']);
  await row(it, 'Calcule').locator('input[type=checkbox]').first().uncheck();
  const capital = row(it, 'capitale');
  await capital.getByRole('combobox').click();
  await it.page.getByRole('option', { name: it.t.types.short_answer, exact: true }).click();
  await it.dialog.locator('[data-written-preview] .ne-page', { hasText: 'b) Paris' }).first().waitFor();
  assert.ok(!(await it.dialog.locator('[data-written-preview] .ne-page').allInnerTexts()).join().includes('*'));
  await confirm(it).click();
  await it.saved(() => school.papers.c.parts.length === 1);
  assert.deepEqual(school.papers.c.parts[0].questions.map((q) => [q.type, q.prompt, q.points]),
    [['short_answer', 'Réponds aux questions.', 4], ['short_answer', 'Simplifie x/2', 1], ['short_answer', 'Quelle est la capitale ?\na) Rabat\nb) Paris', 1]]);
  await it.page.getByRole('button', { name: it.t.preview.print, exact: true }).first().click();
  const [download] = await Promise.all([it.page.waitForEvent('download'), it.page.getByRole('menuitem', { name: it.t.export.word }).click()]);
  const printed = strFromU8(unzipSync(readFileSync(await download.path()))['word/document.xml']).replace(/<[^>]+>/g, '');
  assert.ok(printed.includes('Rabat') && printed.includes('Paris') && !printed.includes('*'), printed);
  await it.close();
}

await run([[testRecognise], [testChoices, testFrames, testWord, testAnswers]]);
