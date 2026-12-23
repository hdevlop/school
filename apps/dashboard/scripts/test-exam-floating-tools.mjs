// Run with bun apps/dashboard/scripts/test-exam-floating-tools.mjs
// The tools floating over a figure or a table stand outside the sheet, in the page's body: a press on them does what
// it says, and never writes on the paper behind them.
import assert from 'node:assert/strict';
import { open, paperOf, question, run, server } from './exam-builder-page.mjs';

const papers = () => ({
  kinds: paperOf({
    freeBlocks: [{ id: 'before', kind: 'text', partId: 'p', beforeQuestionId: 'draw', paragraphs: ['Avant la figure'] }],
    parts: [{
      id: 'p', title: 'Partie', planned: 0, questions: [
        { ...question, id: 'draw', type: 'figure', prompt: 'Trace un carré' },
        { ...question, id: 'grid', type: 'table', prompt: 'Complète', table: { columns: ['A', 'B'], rows: [['1', '2'], ['3', '4']] } },
      ],
    }],
  }),
});

async function start(app) {
  const it = await open(app, server({ papers: papers() }), 'id=kinds');
  const bar = it.page.locator('body > [role=toolbar][data-keep-panel]');
  return {
    ...it, bar,
    choose: async (id) => { await it.page.locator(`.exam-pages [data-question="${id}"] .num`).first().click(); await bar.waitFor(); },
    /** Pressed as a hand does, then: the tools still there, and no caret on the paper. */
    press: async (tool, what) => {
      await tool.click();
      await it.page.waitForTimeout(200);
      assert.equal(await bar.count(), 1, `${what}: the tools stay`);
      assert.equal(await it.page.evaluate(() => Boolean(document.activeElement?.closest('.exam-pages'))), false, `${what}: nothing is written behind`);
    },
    letGo: async () => { await bar.getByRole('button', { name: it.t.onPaper.close, exact: true }).click(); await bar.waitFor({ state: 'detached' }); },
  };
}

/** The whole question deleted from its own tools, and one undo to have it back. */
async function removed(it, id) {
  await it.choose(id);
  await it.bar.getByRole('button', { name: it.t.actions.deleteQuestion, exact: true }).click();
  await it.bar.waitFor({ state: 'detached' });
  const block = it.page.locator(`.exam-pages [data-question="${id}"]`);
  assert.equal(await block.count(), 0);
  assert.equal(await it.page.locator('.exam-pages [data-question]').count(), 1, 'the other question stays');
  await it.page.keyboard.press('Control+z');
  await block.waitFor();
}

async function testFigure(app) {
  const it = await start(app);
  await it.choose('draw');
  const tools = it.bar.getByRole('radio');
  for (let index = 0; index < await tools.count(); index += 1) {
    await it.press(tools.nth(index), `tool ${index}`);
    assert.equal(await tools.nth(index).getAttribute('aria-checked'), 'true');
  }
  await it.press(it.bar.getByRole('button', { name: it.t.question.figureSettings, exact: true }), 'settings');
  await it.page.locator('[data-radix-popper-content-wrapper] [role=dialog]').waitFor();
  await it.page.keyboard.press('Escape');
  await it.shot('figure-tools');
  await it.letGo();
  await removed(it, 'draw');
  await it.close();
}

async function testTable(app) {
  const it = await start(app);
  await it.choose('grid');
  const rows = it.page.locator('.exam-pages [data-question="grid"] tbody tr');
  const before = await rows.count();
  await it.press(it.bar.getByRole('button', { name: it.t.question.addRow, exact: true }), 'add a row');
  assert.equal(await rows.count(), before + 1);
  await it.shot('table-tools');
  await it.letGo();
  await removed(it, 'grid');
  await it.close();
}

await run([[testFigure, testTable]]);
