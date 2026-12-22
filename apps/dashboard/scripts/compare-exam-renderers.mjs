// Run with bun apps/dashboard/scripts/compare-exam-renderers.mjs [a paper's name, to run it alone]
// E11 of the reusable editor plan, preview first: each baseline paper on najm-editor's pages, for its pupils and its key,
// against what the paper's own renderer drew and recorded in E0 (tests/features/Exams/baseline/expected/pages, the same for an
// exam and an assessment). What stands on each sheet, in which order, with which words and points, and where: a report, and the
// exit code says whether anything of the content differs. Where blocks stand is reported, never failed on. SHOTS=<folder>: the pages.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { BASELINE } from '../tests/features/Exams/baseline/papers.ts';
import { browser, build, styles } from './exam-builder-page.mjs';

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const recorded = (name) => JSON.parse(readFileSync(path(`../tests/features/Exams/baseline/expected/pages/${name}-exams.json`), 'utf8'));
const editorCss = readFileSync(createRequire(import.meta.url).resolve('najm-editor/styles.css'), 'utf8');
/** Where a block may stand from where it stood before it counts as moved, in millimetres, as E0 allows. */
const ROOM = 0.6;

/** Each page of najm-editor's: its blocks named as the paper's renderer names them, their words, points, look and place. */
const pagesOf = (page) => page.evaluate(() => [...document.querySelectorAll('.ne-pages > .ne-page')].map((sheet) => {
  const mm = (px) => Math.round((px * 254) / 96) / 10;
  const top = sheet.getBoundingClientRect().top;
  const words = (node) => (node?.textContent ?? '').replace(/\s+/gu, ' ').trim();
  const name = (block) => {
    const id = block.dataset.block;
    // A block of the editor's: its writing, named as the paper names it; a School block is named by the paper's own inside it.
    if (block.parentElement?.classList.contains('ne-flow')) {
      const kind = window.kinds?.[id];
      if (kind === 'extension') return null;
      const own = id.replace(/^free:/u, '');
      return kind === 'table' ? `grid:${own}` : kind === 'image' ? `pic:${own}` : `free:${own}`;
    }
    return id;
  };
  return {
    blocks: [...sheet.querySelectorAll('[data-block]')].filter((block) => block.dataset.screenOnly === undefined).flatMap((block) => {
      const key = name(block);
      if (!key) return [];
      const box = block.getBoundingClientRect();
      return [{ key, words: words(block), points: [...block.querySelectorAll('[data-points], [data-note]')].map((node) => node.dataset.points ?? node.dataset.note), top: mm(box.top - top), height: mm(box.height) }];
    }),
    running: [...sheet.querySelectorAll('.ne-head, .ne-foot')].map(words),
    // The border around the page, as far from its edges as on the paper's own sheets.
    framed: (() => { const [own, frame] = [sheet, sheet.querySelector('.exam-page-frame')].map((item) => item?.getBoundingClientRect()); return Boolean(frame) && [frame.left - own.left, own.right - frame.right, frame.top - own.top, own.bottom - frame.bottom].every((px) => Math.abs(mm(px) - 5) < 0.2); })(),
  };
}));

const app = { css: `${await styles()}\n${editorCss}`, source: await build('production', { entrypoints: [path('../tests/features/Exams/adapter/pages.fixture.tsx')] }) };

async function drawn(name, copy) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/app.js') return route.fulfill({ contentType: 'text/javascript', body: app.source });
    if (pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: app.css });
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><link rel="stylesheet" href="/app.css"><div id="app"></div><script type="module" src="/app.js"></script>' });
    return route.abort();
  });
  await page.goto(`http://paper.test/?paper=${name}&copy=${copy}`);
  await page.waitForFunction(() => window.laid && document.querySelector('.ne-pages > .ne-page'), null, { timeout: 15000 }).catch((error) => { throw errors.length ? new Error(errors.join('\n')) : error; });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const pages = await pagesOf(page);
  if (process.env.SHOTS) {
    mkdirSync(process.env.SHOTS, { recursive: true });
    const sheets = page.locator('.ne-pages > .ne-page');
    for (let index = 0; index < pages.length; index++) await sheets.nth(index).screenshot({ path: `${process.env.SHOTS}/${name}-${copy}-new-${index + 1}.jpg`, type: 'jpeg', quality: 60 });
  }
  const problems = (await page.evaluate(() => window.laid.problems)) ?? [];
  await context.close();
  if (errors.length) throw new Error(`${name}, ${copy}: ${errors.join('\n')}`);
  return { pages, problems };
}

/** What differs between the two renderers, for one paper and one copy. */
function compare(before, now) {
  const content = [];
  const place = [];
  if (before.sheets.length !== now.pages.length) content.push(`${before.sheets.length} sheets before, ${now.pages.length} now`);
  const flat = (sheets) => sheets.flatMap((sheet, index) => sheet.blocks.map((block) => ({ ...block, sheet: index + 1 })));
  const was = flat(before.sheets);
  const is = flat(now.pages);
  const keys = (list) => [...new Set(list.map((block) => block.key))];
  const [wasKeys, isKeys] = [keys(was), keys(is)];
  for (const key of wasKeys) if (!isKeys.includes(key)) content.push(`${key} is missing`);
  for (const key of isKeys) if (!wasKeys.includes(key)) content.push(`${key} is new`);
  const common = wasKeys.filter((key) => isKeys.includes(key));
  if (common.join() !== isKeys.filter((key) => wasKeys.includes(key)).join()) content.push(`order: ${common.join(' ')} before, ${isKeys.filter((key) => wasKeys.includes(key)).join(' ')} now`);
  for (const key of common) {
    const [one, other] = [was.filter((block) => block.key === key), is.filter((block) => block.key === key)];
    const [wordsWas, wordsIs] = [one.map((block) => block.words).join(' '), other.map((block) => block.words).join(' ')];
    if (wordsWas !== wordsIs) content.push(`${key} words: «${wordsWas.slice(0, 120)}» before, «${wordsIs.slice(0, 120)}» now`);
    const [pointsWas, pointsIs] = [one.flatMap((block) => block.points).join(), other.flatMap((block) => block.points).join()];
    if (pointsWas !== pointsIs) content.push(`${key} points: ${pointsWas || 'none'} before, ${pointsIs || 'none'} now`);
    if (one[0].sheet !== other[0].sheet) place.push(`${key} starts on sheet ${other[0].sheet}, was ${one[0].sheet}`);
    else for (const side of ['top', 'height']) {
      const delta = Math.round((other[0][side] - one[0][side]) * 10) / 10;
      if (Math.abs(delta) > ROOM) place.push(`${key} ${side} ${other[0][side]} mm, was ${one[0][side]} mm (${delta > 0 ? '+' : ''}${delta})`);
    }
  }
  const running = (sheets, field) => sheets.map((sheet) => sheet[field].filter(Boolean).join(' | '));
  if (running(before.sheets, 'running').join('\n') !== running(now.pages, 'running').join('\n')) place.push(`running lines: ${JSON.stringify(running(before.sheets, 'running'))} before, ${JSON.stringify(running(now.pages, 'running'))} now`);
  now.pages.forEach((sheet, index) => { if (!sheet.framed) content.push(`sheet ${index + 1} has no border`); });
  if (now.problems.length) content.push(`najm-editor says: ${JSON.stringify(now.problems)}`);
  return { content, place };
}

const only = process.argv[2];
const lines = ['# Exam papers: najm-editor against the paper’s renderer', '', `Baseline papers, ${new Date().toISOString().slice(0, 10)}. Content: blocks, order, words, points. Place: more than ${ROOM} mm off, or on another sheet.`, ''];
let differs = 0;
try {
  for (const name of Object.keys(BASELINE).filter((item) => !only || item === only)) {
    const before = recorded(name);
    for (const copy of ['pupil', 'key']) {
      const now = await drawn(name, copy);
      const { content, place } = compare(before[copy], now);
      differs += content.length;
      lines.push(`## ${name}, ${copy}: ${before[copy].sheets.length} → ${now.pages.length} sheets, ${content.length ? `${content.length} content differences` : 'same content'}, ${place.length} placed otherwise`, '');
      for (const item of content) lines.push(`- **content** ${item}`);
      for (const item of place) lines.push(`- place: ${item}`);
      lines.push('');
      console.log(`${name}, ${copy}: ${content.length} content, ${place.length} place`);
    }
  }
} finally {
  await browser.close();
}
const report = lines.join('\n');
if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/report.md`, report);
console.log(report);
process.exit(differs ? 1 : 0);
