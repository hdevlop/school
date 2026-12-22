import { describe, expect, it } from 'bun:test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { ExamPaper } from '@sms/contracts';
import { paperUnits } from '@/features/Exams/paper/config/paperSpan';
import { documentOf, everythingIn, mathsOf } from './capture';
import { CHANGES, expectedAfter, expectedDocument, expectedGaps, expectedScores } from './mapping';
import { BASELINE } from './papers';

/**
 * The editor against what it gave before its code moves to `najm-editor`.
 * UPDATE_BASELINE=1 records again: only for a change meant to change it, its
 * diff read line by line.
 */
const folder = join(import.meta.dir, 'expected');
const recording = process.env.UPDATE_BASELINE === '1';
function same(name: string, value: unknown) {
  const file = join(folder, `${name}.json`);
  if (recording) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, `${JSON.stringify(value, null, 1)}\n`); }
  if (!existsSync(file)) throw new Error(`Nothing recorded for ${name}: run with UPDATE_BASELINE=1`);
  // Through JSON, as what was recorded: an absent field and an undefined one are the same.
  expect(JSON.parse(JSON.stringify(value))).toEqual(JSON.parse(readFileSync(file, 'utf8')));
}

/** Every writing stands at a place its paper has, as the server asks. */
const freeBlocksPlaced = (paper: ExamPaper) => expectedGaps(paper).flatMap((gap) => gap.blocks).length === (paper.freeBlocks?.length ?? 0);

describe('the editor as it was before its extraction', () => {
  it('reads mathematics with the same tokens and offsets', () => { same('maths', mathsOf()); });

  for (const [name, item] of Object.entries(BASELINE)) {
    it(`gives the same order, gaps, points, Word copies and notices: ${name}`, () => { same(name, documentOf(item)); });

    it(`keeps every id of it once: ${name}`, () => {
      const keys = paperUnits(item.paper).map((unit) => unit.key);
      const held = (item.paper.freeBlocks?.length ?? 0) + item.paper.parts.reduce((sum, part) => sum + 1 + part.questions.length, 0);
      expect(new Set(keys).size).toBe(keys.length);
      expect(keys.length).toBe(held);
    });

    it(`says the key's answers in the key's file alone: ${name}`, () => {
      const [pupil, key] = [everythingIn(item, false), everythingIn(item, true)];
      for (const secret of item.secrets) {
        expect(key).toContain(secret);
        expect(pupil).not.toContain(secret);
      }
    });
  }
});

describe('what School’s adapter to najm-editor must give', () => {
  for (const [name, { paper, secrets }] of Object.entries(BASELINE)) {
    const document = expectedDocument(paper);

    it(`the paper as a document, its gaps and its marks: ${name}`, () => {
      same(`mapping/${name}`, { document, gaps: expectedGaps(paper), scores: expectedScores(paper) });
    });

    it(`nothing lost, doubled or out of order: ${name}`, () => {
      const ids = document.blocks.map((block) => block.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toEqual(['header', ...(paper.text.none ? [] : ['text']),
        ...paperUnits(paper).map((unit) => ('block' in unit ? `free:${unit.block.id}` : unit.kind === 'title' ? `part:${unit.part.id}` : `q:${unit.question.id}`))]);
      const marks = document.blocks.flatMap((block) => ((block.layout ?? []) as { annotations?: { 'school.points'?: number } }[]).map((item) => item.annotations?.['school.points'] ?? 0));
      const scores = expectedScores(paper);
      expect(marks.reduce((sum, mark) => sum + mark, 0)).toBe(scores.paragraphs.reduce((sum, item) => sum + item.points, 0));
      expect(scores.questions.reduce((sum, item) => sum + item.points, 0) + scores.paragraphs.reduce((sum, item) => sum + item.points, 0)).toBe(scores.total);
    });

    it(`nothing of the key, nor of a question, in the document: ${name}`, () => {
      const written = JSON.stringify(document);
      for (const secret of secrets) expect(written).not.toContain(secret);
      for (const question of paper.parts.flatMap((part) => part.questions)) expect(written).not.toContain(question.prompt);
    });
  }

  for (const [name, change] of Object.entries(CHANGES)) {
    it(name, () => {
      const { before, after } = change();
      const file = `mapping/changes/${Object.keys(CHANGES).indexOf(name) + 1}`;
      same(file, { change: name, ...expectedAfter(after) });
      expect(freeBlocksPlaced(after)).toBe(true);
      expect(expectedAfter(after)).not.toEqual(expectedAfter(before));
    });
  }
});
