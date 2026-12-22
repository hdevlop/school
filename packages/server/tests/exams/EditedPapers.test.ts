import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { saveExamPaperDto } from '../../src/modules/exams/ExamPaperDto';
import { saveBankQuestionDto } from '../../src/modules/questionBank/QuestionBankDto';

/**
 * Every paper the dashboard's najm-editor adapter gives, recorded by its own
 * tests (`apps/dashboard/tests/features/Exams/adapter/applyDocumentChange.test.ts`),
 * is one the server saves. Read as data: the server never imports the app.
 */
const file = join(import.meta.dir, '../../../../apps/dashboard/tests/features/Exams/adapter/expected/edited.json');
const { papers: edited, bank } = JSON.parse(readFileSync(file, 'utf8')) as { papers: Record<string, unknown>; bank: Record<string, Record<string, unknown>[]> };
const problems = (result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  (result.success ? [] : result.error!.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`));

describe('a paper changed in najm-editor is one the server saves', () => {
  it('there are papers to check: the eleven recorded changes and the editor’s formatting', () => {
    expect(Object.keys(edited).length).toBe(12);
    expect(Object.keys(edited)).toContain('formatting');
  });

  for (const [name, paper] of Object.entries(edited)) {
    it(name, () => {
      expect(problems(saveExamPaperDto.safeParse({ paper }))).toEqual([]);
    });
  }

  for (const [name, bodies] of Object.entries(bank)) {
    it(`the question bank keeps what it gives, each part whole and reused, its writing and the paper as a template: ${name}`, () => {
      expect(bodies.length).toBeGreaterThan(1);
      const details = { title: 'Gardé', subjectId: null, level: 'CE1', language: 'fr', shared: false };
      for (const body of bodies) expect([Object.keys(body)[0], problems(saveBankQuestionDto.safeParse({ ...body, ...details }))]).toEqual([Object.keys(body)[0], []]);
    });
  }

  it('and refuses one past what a paper keeps, so the check is real', () => {
    const paper = structuredClone(edited.formatting) as { freeBlocks: { id: string; layout?: { lineSpacing?: unknown }[] }[] };
    const text = paper.freeBlocks.find((block) => block.id === 'm-top')!;
    text.layout![0].lineSpacing = { pt: 500 };
    expect(saveExamPaperDto.safeParse({ paper }).success).toBe(false);
  });
});
