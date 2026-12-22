// Run with bun apps/dashboard/scripts/test-exam-baseline.mjs [a paper's name, to run it alone]
// The editor against what it showed and printed before its code moves to najm-editor (REUSABLE-DOCUMENT-EDITOR-PLAN, E0):
// each paper of tests/features/Exams/baseline, for an exam and for an assessment, on both builds. What stands on each sheet,
// where and how it is written, its points, the pupils' print and the key's, nothing saved by opening and printing, and one edit undone.
// UPDATE_BASELINE=1 records again, with the sheets' pictures. SHOTS=<folder> writes today's PDFs and sheets beside, to compare.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { BASELINE } from '../tests/features/Exams/baseline/papers.ts';
import { open, run, server } from './exam-builder-page.mjs';

const folder = fileURLToPath(new URL('../tests/features/Exams/baseline/expected/', import.meta.url));
const recording = process.env.UPDATE_BASELINE === '1';
/** Where a block may move before it counts, in millimetres: less than a line, more than a rounding. */
const ROOM = 0.6;
/** Recorded by the first build that comes to it; the second is compared with it. */
const recorded = new Set();

function same(name, value) {
  const file = `${folder}pages/${name}.json`;
  if (recording && !recorded.has(name)) { mkdirSync(`${folder}pages`, { recursive: true }); writeFileSync(file, `${JSON.stringify(value, null, 1)}\n`); recorded.add(name); }
  assert.ok(existsSync(file), `nothing recorded for ${name}: run with UPDATE_BASELINE=1`);
  const before = JSON.parse(readFileSync(file, 'utf8'));
  const words = ({ sheets, ...rest }) => ({ ...rest, sheets: sheets.map((sheet) => ({ ...sheet, blocks: sheet.blocks.map(({ top, height, ...block }) => block) })) });
  for (const copy of ['pupil', 'key']) {
    assert.deepEqual(words(value[copy]), words(before[copy]), `${name}, ${copy}`);
    value[copy].sheets.forEach((sheet, index) => sheet.blocks.forEach((block, at) => {
      const was = before[copy].sheets[index].blocks[at];
      for (const side of ['top', 'height']) assert.ok(Math.abs(block[side] - was[side]) <= ROOM, `${name}, ${copy}, sheet ${index + 1}: ${block.key} has ${side} ${block[side]} mm, it had ${was[side]} mm`);
    }));
  }
}

/** What each sheet of a document holds: its blocks in order, their words and where they stand. */
const sheetsOf = (page) => page.evaluate(() => [...document.querySelectorAll('.exam-paper')].filter((sheet) => !sheet.closest('.exam-measure')).map((sheet) => {
  const mm = (px) => Math.round((px * 254) / 96) / 10;
  const top = sheet.getBoundingClientRect().top;
  const width = sheet.getBoundingClientRect().width;
  const zoom = width / sheet.offsetWidth;
  const words = (node) => (node?.textContent ?? '').replace(/\s+/gu, ' ').trim();
  /** How many characters a block has of each look: what is bold, coloured or larger, however its markup says it. */
  const looks = (block) => {
    const found = {};
    const walk = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const { length } = walk.currentNode.data.replace(/\s+/gu, '');
      if (!length) continue;
      const own = getComputedStyle(walk.currentNode.parentElement);
      let [underlined, behind] = [false, ''];
      for (let node = walk.currentNode.parentElement; node && node !== block.parentElement; node = node.parentElement) {
        const { textDecorationLine, backgroundColor } = getComputedStyle(node);
        underlined ||= textDecorationLine.includes('underline');
        if (!behind && backgroundColor !== 'rgba(0, 0, 0, 0)') behind = backgroundColor;
      }
      const look = [`${Math.round(parseFloat(own.fontSize) * 7.5) / 10}pt`, own.fontFamily.split(',')[0], own.direction, own.color,
        Number(own.fontWeight) >= 600 && 'bold', own.fontStyle === 'italic' && 'italic', underlined && 'underlined', behind && `on ${behind}`].filter(Boolean).join(' ');
      found[look] = (found[look] ?? 0) + length;
    }
    return found;
  };
  return {
    blocks: [...sheet.querySelectorAll('[data-block]')].filter((block) => block.dataset.screenOnly === undefined).map((block) => {
      const box = block.getBoundingClientRect();
      return { key: block.dataset.block, words: words(block), points: [...block.querySelectorAll('[data-points]')].map((node) => node.dataset.points), looks: looks(block), top: mm((box.top - top) / zoom), height: mm(box.height / zoom) };
    }),
    running: [...sheet.querySelectorAll('.run-head, .run-foot, .page-no')].map(words),
  };
}));

/** Prints as the builder does, its print window's document kept instead of sent to a printer. */
async function print(it, kind) {
  const before = await it.page.evaluate(() => window.printed.length);
  await it.page.getByRole('button', { name: it.t.preview.print, exact: true }).first().click();
  await it.page.getByRole('menuitem', { name: it.t.menu[kind === 'key' ? 'printKey' : 'print'], exact: true }).click();
  // A paper with something left to check says so first.
  const anyway = it.dialog.getByRole('button', { name: it.t.printCheck[kind === 'key' ? 'anywayKey' : 'anyway'], exact: true });
  const asked = await Promise.race([
    anyway.waitFor().then(() => true, () => false),
    it.page.waitForFunction((count) => window.printed.length > count, before).then(() => false),
  ]);
  if (asked) await anyway.click();
  await it.page.waitForFunction((count) => window.printed.length > count, before);
  return it.page.evaluate(() => window.printed.at(-1));
}

async function pdfOf(it, html, name, pictures) {
  const sheet = await it.context.newPage();
  await sheet.route('**/*', (route) => route.abort());
  await sheet.setContent(html);
  await sheet.emulateMedia({ media: 'print' });
  const sheets = await sheetsOf(sheet);
  const bytes = await sheet.pdf({ preferCSSPageSize: true, printBackground: true });
  if (process.env.SHOTS) { mkdirSync(process.env.SHOTS, { recursive: true }); writeFileSync(`${process.env.SHOTS}/${name}.pdf`, bytes); }
  for (const [to, wanted] of [[process.env.SHOTS, Infinity], [recording && pictures ? `${folder}pages` : null, pictures]]) {
    if (!to) continue;
    const drawn = sheet.locator('.exam-paper');
    for (let index = 0; index < Math.min(wanted, sheets.length); index++) await drawn.nth(index).screenshot({ path: `${to}/${name}-${index + 1}.jpg`, type: 'jpeg', quality: 60 });
  }
  await sheet.close();
  const pdf = await getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  const pages = [];
  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number);
    const { width, height } = page.getViewport({ scale: 1 });
    pages.push({ width: Math.round((width * 25.4) / 72), height: Math.round((height * 25.4) / 72), text: (await page.getTextContent()).items.map((item) => item.str).join('') });
  }
  return { sheets, pages };
}

/** Every request of the page, what it writes apart. */
function watched(school) {
  const [saves, reads] = [[], []];
  const { handle } = school;
  school.handle = (route) => { (route.request().method() === 'GET' ? reads : saves).push(new URL(route.request().url()).pathname); return handle(route); };
  return { saves, reads };
}

/** Opened, printed twice and left: what it gives, and that nothing was saved. */
async function opened(app, name, owner) {
  const { paper, readOnly, secrets } = BASELINE[name];
  const school = server({ papers: { it: structuredClone(paper) }, published: readOnly ? { it: structuredClone(paper) } : {} });
  const { saves, reads } = watched(school);
  const query = `id=it&lang=${paper.language}${owner === 'assessments' ? '&assessment' : ''}${readOnly ? '&read' : ''}`;
  const it = await open(app, school, query, {
    init: () => {
      if (window === top) window.printed = [];
      else window.print = () => { top.printed.push(`<!doctype html>${document.documentElement.outerHTML}`); window.dispatchEvent(new Event('afterprint')); };
    },
  });
  if (readOnly) assert.equal(await it.page.locator('.exam-pages [contenteditable=true], .exam-pages [data-write]').count(), 0, `${name}: nothing to type in`);
  const result = {};
  for (const kind of ['pupil', 'key']) {
    const label = `${name}-${owner}-${kind}`;
    const { sheets, pages } = await pdfOf(it, await print(it, kind), label, owner === 'exams' ? (kind === 'pupil' ? 2 : 1) : 0);
    // The preview, the print window and the PDF have the same sheets, with the same blocks on each.
    const shown = await sheetsOf(it.page);
    assert.deepEqual(shown.map((sheet) => sheet.blocks.map((block) => block.key)), sheets.map((sheet) => sheet.blocks.map((block) => block.key)), `${label}: the screen and the print`);
    assert.equal(pages.length, sheets.length, `${label}: pages printed`);
    assert.ok(pages.every((page) => page.width === 210 && page.height === 297), `${label}: A4`);
    const said = [...sheets.flatMap((sheet) => [...sheet.blocks.map((block) => block.words), ...sheet.running]), ...pages.map((page) => page.text)].join('\n');
    for (const secret of secrets) assert.equal(said.includes(secret), kind === 'key', `${label}: ${secret}`);
    result[kind] = { pages: pages.length, sheets };
  }
  assert.ok(reads.length && reads.every((path) => path === `/api/${owner}/it/paper`), `${name}, ${owner}: ${reads}`);
  // Printing sends first what is not saved yet: there was nothing.
  assert.deepEqual(saves, [], `${name}, ${owner}: saved without a change`);
  assert.deepEqual(school.papers.it, paper);
  await it.close();
  assert.deepEqual(saves, [], `${name}, ${owner}: saved on leaving`);
  same(`${name}-${owner}`, result);
}

/** One letter in a text, saved alone, and the paper as it was once undone. */
async function edited(app, name, owner) {
  const { paper } = BASELINE[name];
  const school = server({ papers: { it: structuredClone(paper) } });
  const { saves } = watched(school);
  const it = await open(app, school, `id=it&lang=${paper.language}${owner === 'assessments' ? '&assessment' : ''}`);
  const index = paper.freeBlocks.findIndex((block) => block.kind === 'text');
  const block = paper.freeBlocks[index];
  await it.page.locator(`.exam-pages [data-block="free:${block.id}"] [data-writing]`).first().click({ position: { x: 20, y: 8 } });
  await it.page.keyboard.press('Control+Home');
  await it.page.keyboard.type('Z');
  const changed = structuredClone(paper);
  const next = changed.freeBlocks[index];
  next.paragraphs[0] = `Z${next.paragraphs[0]}`;
  await it.saved(() => school.papers.it.freeBlocks[index].paragraphs[0] === next.paragraphs[0]);
  const without = (value) => ({ ...value, freeBlocks: value.freeBlocks.map((item, at) => (at === index ? { ...item, runs: null } : item)) });
  assert.deepEqual(without(school.papers.it), without(changed), `${name}, ${owner}: only the letter`);
  await it.page.keyboard.press('Control+z');
  await it.saved(() => school.papers.it.freeBlocks[index].paragraphs[0] === block.paragraphs[0]);
  assert.deepEqual(school.papers.it, paper, `${name}, ${owner}: undone`);
  assert.ok(saves.every((path) => path === `/api/${owner}/it/paper`), `${name}, ${owner}: ${saves}`);
  await it.close();
}

const OWNERS = ['exams', 'assessments'];
const only = process.argv[2];
if (only && !BASELINE[only]) throw new Error(`no paper named ${only}: ${Object.keys(BASELINE).join(', ')}`);
const asked = (name) => !only || name === only;
await run([
  ...Object.keys(BASELINE).filter(asked).map((name) => OWNERS.map((owner) => (app) => opened(app, name, owner))),
  ...['mixed', 'bilingual', 'table'].filter(asked).map((name) => OWNERS.map((owner) => (app) => edited(app, name, owner))),
]);
