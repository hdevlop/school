// Run alone, nothing else working on the computer: bun apps/dashboard/scripts/measure-exam-editor.mjs
// How heavy and how quick the exam editor is, on its production build (REUSABLE-DOCUMENT-EDITOR-PLAN, E0): its size, the time
// to open a paper, a letter in a table of a hundred rows, a step of a selection over 120 blocks, and a Word file read.
// Beside what was recorded, when it was on this kind of computer. --record keeps these numbers instead.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { arch, cpus, platform, release, totalmem } from 'node:os';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { BASELINE } from '../tests/features/Exams/baseline/papers.ts';
import { browser, build, gap, open, paperOf, server, styles } from './exam-builder-page.mjs';

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const FILE = path('../tests/features/Exams/baseline/expected/measured.json');
const DOCX = path('../tests/features/Exams/word/fr-word.docx');
const VIEW = { width: 1366, height: 820 };
const round = (value) => Math.round(value * 10) / 10;
const summary = (times) => { const sorted = times.toSorted((a, b) => a - b); return { median: round(sorted[sorted.length >> 1]), slowest: round(sorted.at(-1)), of: sorted.length }; };

async function openings(app, name) {
  const times = [];
  for (let turn = 0; turn < 8; turn++) {
    const school = server({ papers: { it: structuredClone(BASELINE[name].paper) } });
    const started = performance.now();
    const it = await open(app, school, 'id=it', VIEW);
    if (turn) times.push(performance.now() - started); // The first warms the browser up.
    await it.close();
  }
  return summary(times);
}

async function typing(app) {
  const rows = [['Mot', 'Sens', 'Note'], ...Array.from({ length: 99 }, (_, i) => [`mot ${i + 1}`, `sens ${i + 1}`, ''])];
  const formats = rows.flatMap((_, row) => (row ? [{ row, column: 0, runs: [{ start: 0, end: 3, bold: true }] }] : []));
  const grid = { id: 'grid', kind: 'table', ...gap, rows, align: ['left', 'left', 'left'], header: true, formats };
  const it = await open(app, server({ papers: { it: paperOf({ freeBlocks: [grid] }) } }), 'id=it', VIEW);
  await it.field('sens 40').click();
  await it.page.keyboard.press('End');
  const times = [];
  for (const letter of ' une phrase de trente lettres, puis une autre phrase encore') {
    const started = performance.now();
    await it.page.keyboard.type(letter);
    await it.page.evaluate(() => new Promise((done) => { requestAnimationFrame(() => setTimeout(done)); }));
    times.push(performance.now() - started);
  }
  await it.close();
  return summary(times);
}

async function selecting(app) {
  const freeBlocks = Array.from({ length: 60 }, (_, index) => [
    { id: `t${index}`, kind: 'text', ...gap, paragraphs: [`Consigne ${index}`, 'Une phrase assez longue pour remplir la ligne entière de la copie, et un peu plus encore.'] },
    { id: `g${index}`, kind: 'table', ...gap, rows: [['a', 'b'], ['c', 'd']], align: ['left', 'left'], header: false },
  ]).flat();
  const it = await open(app, server({ papers: { it: paperOf({ freeBlocks }) } }), 'id=it', VIEW);
  await it.field('Consigne 0').click();
  // The text, then the whole paper.
  await it.page.keyboard.press('Control+a');
  await it.page.keyboard.press('Control+a');
  await it.page.waitForFunction(() => document.querySelectorAll('.exam-pages [data-spanned]').length >= 60);
  const times = await it.page.evaluate(async () => {
    const times = [];
    for (let i = 0; i < 30; i++) {
      const started = performance.now();
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: i % 2 ? 'ArrowDown' : 'ArrowUp', shiftKey: true, bubbles: true, cancelable: true }));
      await new Promise((done) => { requestAnimationFrame(() => setTimeout(done)); });
      times.push(performance.now() - started);
    }
    return times;
  });
  await it.close();
  return summary(times);
}

/** From the file chosen to its preview on the screen. */
async function importing(app) {
  const times = [];
  for (let turn = 0; turn < 8; turn++) {
    const it = await open(app, server(), 'id=c', VIEW);
    await it.page.getByRole('button', { name: it.t.ribbon.file, exact: true }).click();
    const [chooser] = await Promise.all([it.page.waitForEvent('filechooser'), it.page.getByRole('menuitem').first().click()]);
    const started = performance.now();
    await chooser.setFiles(DOCX);
    await it.dialog.getByRole('button', { name: new RegExp(`^(${it.t.word.submit}|${it.t.word.submitSimplified})`) }).waitFor();
    if (turn) times.push(performance.now() - started);
    await it.close();
  }
  return summary(times);
}

try {
  const [css, source] = [await styles(), await build('production', { minify: true })];
  const app = { css, source };
  const now = {
    size: { minified: Buffer.byteLength(source), gzip: gzipSync(source).length },
    milliseconds: {
      'open the mixed paper': await openings(app, 'mixed'),
      'open the long table': await openings(app, 'table'),
      'a letter in a table of 100 rows': await typing(app),
      'a selection step over 120 blocks': await selecting(app),
      'a Word file to its preview': await importing(app),
    },
    environment: { browser: `Chrome ${browser.version()}, headless`, viewport: `${VIEW.width} × ${VIEW.height}`, fonts: 'the app’s own are not served: the system’s stand in', system: `${platform()} ${release()} ${arch()}`, processor: `${cpus()[0].model.trim()} × ${cpus().length}`, memoryGB: Math.round(totalmem() / 2 ** 30), bun: Bun.version },
  };
  const before = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : null;
  const line = (name, value, was, unit) => console.log(`${name.padEnd(36)} ${String(value).padStart(9)} ${unit}${was ? `   was ${was} ${unit} (${value >= was ? '+' : ''}${Math.round((value / was - 1) * 100)} %)` : ''}`);
  line('size, minified', Math.round(now.size.minified / 1024), before && Math.round(before.size.minified / 1024), 'kB');
  line('size, gzip', Math.round(now.size.gzip / 1024), before && Math.round(before.size.gzip / 1024), 'kB');
  for (const [name, { median }] of Object.entries(now.milliseconds)) line(name, median, before?.milliseconds[name]?.median, 'ms');
  if (before && before.environment.processor !== now.environment.processor) console.log(`The times recorded are another computer's (${before.environment.processor}): compare sizes only.`);
  if (process.argv.includes('--record')) { writeFileSync(FILE, `${JSON.stringify(now, null, 1)}\n`); console.log('recorded'); }
} finally {
  await browser.close();
}
