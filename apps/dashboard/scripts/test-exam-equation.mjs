// Run with bun apps/dashboard/scripts/test-exam-equation.mjs
// The equation editor on the whole builder: a denominator and an exponent changed inside an Arabic instruction, undone,
// exported to Word and read back; new equations from the keyboard, the ribbon and a phone.
// SHOTS=<folder> also writes what the screens look like.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fits, gap, open, paperOf, run, server } from './exam-builder-page.mjs';

const LINE = 'احسب (x+1)/2 + x^2 ثم علّل.';
const CHANGED = 'احسب (x+1)/5 + x^(n+3) ثم علّل.';
const written = (paragraphs, rest = {}) => ({ id: 'w', kind: 'text', ...gap, paragraphs, ...rest });
const arabic = () => ({ ar: paperOf({ freeBlocks: [written(['التمرين الأول', LINE, 'جملة أخيرة.'], { runs: [{ start: 14, end: 18, bold: true }], layout: [{ index: 1, points: 2 }] })] }, 20, 'ar') });
const lines = (paper) => paper.freeBlocks.flatMap((block) => block.paragraphs ?? []);

const board = (it) => it.dialog.locator('[data-equation]');
const box = (it, name) => board(it).getByRole('textbox', { name: it.t.math.slots[name] ?? it.t.math.equation, exact: true });
const apply = async (it, name = it.t.math.put) => {
  await it.dialog.getByRole('button', { name, exact: true }).click();
  await it.dialog.waitFor({ state: 'detached' });
};
/** Waits for the paper to say it: what it says instead is in the failure. */
const says = (it, paper, expected) => it.saved(() => lines(paper()).includes(expected)).catch(() => assert.deepEqual(lines(paper()), [expected]));
/** The caret put after `words` of a line, by the selection a click would make. */
const caretAfter = async (it, words) => {
  await it.field(words).click();
  await it.page.evaluate((words) => {
    const field = [...document.querySelectorAll('.exam-pages [data-writing]')].find((item) => item.textContent.includes(words));
    const place = field.textContent.indexOf(words) + words.length;
    const walker = document.createTreeWalker(field, NodeFilter.SHOW_TEXT);
    let left = place;
    for (let node = walker.nextNode(); node; left -= node.length, node = walker.nextNode()) {
      if (left > node.length) continue;
      getSelection().collapse(node, left);
      return;
    }
  }, words);
};
/** From left to right on the screen: the x of each of these words in a line. */
const places = (it, scope, words) => it.page.evaluate(({ scope, words }) => {
  const field = [...document.querySelectorAll(scope)].find((item) => item.textContent.includes('علّل'));
  return words.map((word) => {
    const walker = document.createTreeWalker(field, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = node.data.indexOf(word);
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(node, at); range.setEnd(node, at + word.length);
      return range.getBoundingClientRect().x;
    }
    return null;
  });
}, { scope, words });

async function testArabicOperators(app) {
  const school = server({ papers: { ar: paperOf({ freeBlocks: [written(['أوجد 12 - 5 ثم س^3 + 7 وعلّل.'])] }, 20, 'ar') } });
  const it = await open(app, school, 'id=ar&lang=ar');
  const scope = '.exam-pages [data-writing]';
  await it.field('علّل').waitFor();
  const [first, second, variable, exponent, last] = await places(it, scope, ['12', '5', 'س', '3', '7']);
  assert.ok([first, second, variable, exponent, last].every(Number.isFinite));
  assert.ok(first < second, 'keyboard subtraction reads 12 - 5');
  assert.ok(variable < exponent && exponent < last, 'the raised digit follows the Arabic variable');
  assert.equal(await it.page.locator(`${scope} sup`).first().textContent(), '3');
  await it.close();
}

/** The owner's check: an imported equation changed inside an Arabic instruction, undone, exported and read back. */
async function testArabic(app) {
  const school = server({ papers: arabic() });
  const it = await open(app, school, 'id=ar&lang=ar');
  // Twice on the fraction opens the whole expression, each piece in its box.
  await it.page.locator('.exam-pages [data-writing] .frac').first().dblclick();
  await board(it).waitFor();
  assert.equal(await box(it, 'num').inputValue(), 'x+1');
  assert.equal(await box(it, 'den').inputValue(), '2');
  assert.equal(await box(it, 'power').inputValue(), '2');
  await fits(it, 'equation');
  await it.shot('equation-ar');
  await box(it, 'den').fill('5');
  await box(it, 'power').fill('n+3');
  await apply(it, it.t.math.change);
  await says(it, () => school.papers.ar, CHANGED);
  const block = school.papers.ar.freeBlocks.find((item) => item.id === 'w');
  assert.deepEqual(block.runs, [{ start: 14, end: 18, bold: true }]);
  assert.deepEqual(block.layout, [{ index: 1, points: 2 }]);
  // The operands stand as written, from left to right, inside a line that reads from the right.
  const [before, fraction, plus, , after] = await places(it, '.exam-pages [data-writing]', ['احسب', 'x+1', ' + ', 'n+3', 'علّل']);
  assert.ok(after < fraction && fraction < plus && plus < before, `${after} ${fraction} ${plus} ${before}`);
  await it.shot('paper-ar');

  // The caret stands after the equation; one Ctrl+Z gives it back whole, Ctrl+Y changes it again.
  await it.page.waitForFunction(() => document.activeElement?.matches('[data-writing]'));
  await it.page.keyboard.press('Control+z');
  await says(it, () => school.papers.ar, LINE);
  await it.page.keyboard.press('Control+y');
  await says(it, () => school.papers.ar, CHANGED);
  await it.page.keyboard.type(' ×');
  await says(it, () => school.papers.ar, CHANGED.replace(' ثم', ' × ثم'));
  await it.page.keyboard.press('Control+z');
  await says(it, () => school.papers.ar, CHANGED);

  // To Word and back, on another paper: the same mathematics, to change again.
  await it.page.getByRole('button', { name: it.t.preview.print, exact: true }).first().click();
  const [download] = await Promise.all([it.page.waitForEvent('download'), it.page.getByRole('menuitem', { name: it.t.export.word }).click()]);
  const file = { name: 'copie.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: readFileSync(await download.path()) };
  await it.close();

  const back = await open(app, school, 'id=c&lang=ar');
  await back.page.getByRole('button', { name: back.t.ribbon.file, exact: true }).click();
  const [chooser] = await Promise.all([back.page.waitForEvent('filechooser'), back.page.getByRole('menuitem').first().click()]);
  await chooser.setFiles(file);
  await back.dialog.getByRole('button', { name: new RegExp(`^(${back.t.word.submit}|${back.t.word.submitSimplified})`) }).click();
  // The file marks a paragraph's points, so they come back as points and not as words at its end.
  await says(back, () => school.papers.c, CHANGED);
  assert.equal(school.papers.c.freeBlocks.find((item) => item.paragraphs?.includes(CHANGED)).layout.find((item) => item.points)?.points, 2);
  const printed = await places(back, '.exam-pages [data-writing]', ['احسب', 'x+1', ' + ', 'علّل']);
  assert.ok(printed[3] < printed[1] && printed[1] < printed[2] && printed[2] < printed[0], printed.join(' '));
  await back.page.locator('.exam-pages [data-writing] sup').first().dblclick();
  assert.equal(await box(back, 'den').inputValue(), '5');
  assert.equal(await box(back, 'power').inputValue(), 'n+3');
  await back.close();
}

/** A new equation from the keyboard alone, its own undo, then given up. */
async function testKeyboard(app) {
  const school = server({ papers: { c: paperOf({ freeBlocks: [written(['Calcule puis simplifie.'])] }) } });
  const it = await open(app, school, 'id=c');
  await caretAfter(it, 'Calcule');
  await it.page.keyboard.press('Alt+=');
  await board(it).waitFor();
  const put = it.dialog.getByRole('button', { name: it.t.math.put, exact: true });
  assert.ok(await put.isDisabled(), 'nothing to put yet');
  await it.page.keyboard.type('A = 3/4');
  await it.page.keyboard.press('ArrowRight');
  await it.page.keyboard.type(' + x^2');
  await it.page.keyboard.press('ArrowRight');
  await it.page.keyboard.type(' + ');
  await it.dialog.getByRole('button', { name: it.t.math.root, exact: true }).click();
  assert.ok(await put.isDisabled(), 'the root is empty');
  await it.dialog.getByText(it.t.math.emptyBoxes).waitFor();
  await it.page.keyboard.type('(x+1)/2');
  await it.shot('equation-fr');
  // From one term to the other, and a step back in the editor alone.
  await it.page.keyboard.press('ArrowUp');
  await it.page.keyboard.type('0');
  assert.deepEqual(await box(it, 'num').evaluateAll((fields) => fields.map((field) => field.value)), ['3', 'x+10']);
  await it.page.keyboard.press('Control+z');
  assert.deepEqual(await box(it, 'num').evaluateAll((fields) => fields.map((field) => field.value)), ['3', 'x+1']);
  // A bracket left open in its box cannot be written: it is said, nothing is lost.
  await it.page.keyboard.type('(');
  await it.dialog.getByText(it.t.math.unclear).waitFor();
  assert.ok(await put.isDisabled());
  await it.page.keyboard.press('Backspace');
  await it.page.keyboard.press('Enter');
  await it.dialog.waitFor({ state: 'detached' });
  await says(it, () => school.papers.c, 'Calcule A = 3/4 + x^2 + √((x+1)/2) puis simplifie.');
  await it.shot('paper-fr');

  // Given up: the paper is as it was, the caret where it was.
  await it.page.keyboard.press('Alt+=');
  assert.equal(await box(it, 'den').first().inputValue(), '4');
  await box(it, 'den').first().fill('9');
  await it.page.keyboard.press('Escape');
  await it.dialog.waitFor({ state: 'detached' });
  await it.page.keyboard.type(' ;');
  await says(it, () => school.papers.c, 'Calcule A = 3/4 + x^2 + √((x+1)/2) ; puis simplifie.');
  await it.close();
}

/** From the ribbon, a structure to start with, and the signs; on a paper with nothing on it yet. */
async function testRibbon(app) {
  const school = server();
  const it = await open(app, school, 'id=c');
  await it.page.locator('.exam-pages [data-writing]').first().click();
  await it.page.getByRole('tab', { name: it.t.ribbon.tabs?.insert ?? 'Insertion' }).click();
  const tool = it.page.getByRole('button', { name: it.t.math.writing, exact: true }).first();
  await tool.click();
  await it.shot('maths-menu');
  await it.page.getByRole('button', { name: it.t.math.fraction, exact: true }).click();
  await board(it).waitFor();
  await it.page.keyboard.type('1');
  await it.page.keyboard.press('ArrowDown');
  await it.page.keyboard.type('u_n');
  await apply(it);
  await says(it, () => school.papers.c, '1/(u_n)');
  await it.page.keyboard.type(' = 5');
  await says(it, () => school.papers.c, '1/(u_n) = 5');
  // The paper's own menu changes the one the caret is in.
  await it.page.locator('.exam-pages [data-writing] sub').first().click({ button: 'right' });
  await it.page.getByRole('menuitem', { name: new RegExp(it.t.math.open) }).click();
  await box(it, 'index').fill('n+1');
  await apply(it, it.t.math.change);
  await says(it, () => school.papers.c, '1/(u_(n+1)) = 5');
  await it.close();
}

/** On a phone, in both languages: the editor fits, long equations scroll in it. */
async function testPhone(app) {
  for (const language of ['fr', 'ar']) {
    const school = server({ papers: arabic() });
    const it = await open(app, school, `id=ar&lang=${language}`, { width: 360, height: 640, touch: true });
    await it.field('علّل').tap();
    await caretAfter(it, 'x^2');
    await it.page.getByRole('button', { name: it.t.math.writing, exact: true }).first().tap();
    await it.page.getByRole('button', { name: new RegExp(it.t.math.open) }).tap();
    await box(it, 'den').waitFor();
    await fits(it, `phone ${language}`);
    await it.shot(`equation-phone-${language}`);
    await box(it, 'den').tap();
    await box(it, 'den').fill('a+b+c+d+e+f+g+h+i+j+k+l+m+n+o');
    await fits(it, `long, phone ${language}`);
    assert.ok(await board(it).evaluate((item) => item.scrollWidth > item.clientWidth), 'it scrolls');
    await box(it, 'den').fill('7');
    await apply(it, it.t.math.change);
    await says(it, () => school.papers.ar, LINE.replace('/2', '/7'));
    await it.close();
  }
}

await run([[testArabic, testArabicOperators, testKeyboard], [testRibbon, testPhone]]);
