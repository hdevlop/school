import { describe, expect, test } from 'bun:test';
import { EXAM_PAPER_LIMITS, paperRequestFits } from '@sms/contracts';
import {
  clearedPaper, createPart, createQuestion, duplicatePart, emptyPaper, insertPaperQuestion, isPaperBlank, moveQuestion,
  normalizePaper, openedPaper, paperIssues, paperKeyIssues, questionCount, removePart, removeQuestion,
} from '@/features/Exams/paper/config/examPaperModel';
import { displayWriting, freeValue, reconcileWriting, writeFreeText, writingAt, writingRequestFits } from '@/features/Exams/paper/config/paperFreeText';
import { BLOCK, paginate } from '@/features/Exams/paper/config/paperPages';
import { readUndoSteps, writeUndoSteps } from '@/features/Exams/paper/config/paperUndoStore';

const gap = { partId: null, beforeQuestionId: null };
const blank = clearedPaper(emptyPaper());
const sample = 'Justifie tes réponses.\n\n2 766,16 ÷ 56,8 =\u2028أرتّب الأعداد\nBon courage !';
const paper = writeFreeText(blank, gap, 'intro', sample)!;

describe('free writing on the paper', () => {
  test('text alone survives opening and serialization without guided questions or warnings', () => {
    expect(isPaperBlank(blank)).toBe(true);
    expect(isPaperBlank(paper)).toBe(false);
    expect(questionCount(paper)).toBe(0);
    expect(paperIssues(paper)).toEqual([]);
    expect(paperKeyIssues(paper)).toEqual([]);
    expect(paper.parts).toEqual([]);
    const reopened = openedPaper(normalizePaper(JSON.parse(JSON.stringify(paper))));
    expect(freeValue(writingAt(reopened, null)[0])).toBe(sample);
    expect(clearedPaper(paper).freeBlocks).toEqual([]);
    expect(writeFreeText(paper, gap, 'intro', 'a'.repeat(EXAM_PAPER_LIMITS.freeCharacters + 1))).toBeNull();
    expect(writeFreeText(paper, gap, 'intro', '\n'.repeat(EXAM_PAPER_LIMITS.freeLines))).toBeNull();
  });

  test('includes the structured parts in the UTF-8 request limit, even when only the text changes', () => {
    const samplePaper = { ...paper, parts: [createPart('الرياضيات')] };
    expect(writingRequestFits(samplePaper)).toBe(true);
    const tooLarge = { ...samplePaper, title: 'é'.repeat(EXAM_PAPER_LIMITS.requestBytes / 2) };
    expect(writingRequestFits(tooLarge)).toBe(false);
    expect(writingRequestFits(tooLarge)).toBe(paperRequestFits(tooLarge));
    expect(writingRequestFits(samplePaper)).toBe(true);
  });

  test('editing beside a soft break preserves both kinds of line breaks', () => {
    const input = displayWriting(sample);
    expect(reconcileWriting(sample, 'A' + input, 1)).toBe('A' + sample);
    expect(reconcileWriting(sample, input + 'B', input.length + 1)).toBe(sample + 'B');
    const soft = sample.indexOf('\u2028');
    expect(reconcileWriting(sample, input.slice(0, soft) + input.slice(soft + 1), soft)).toBe(sample.replace('\u2028', ''));
  });

  test('inserting a first question splits exactly at the caret and records a reversible paper', () => {
    const q = createQuestion('short_answer');
    const start = sample.indexOf('Bon');
    const next = insertPaperQuestion(paper, null, q, undefined, { ...gap, id: 'intro', start, end: start });
    expect(next.parts[0].questions).toEqual([q]);
    // The question takes the place of the break at the paragraph's start: no blank line before it.
    expect(writingAt(next, null).map(freeValue)).toEqual([sample.slice(0, start - 1)]);
    expect(writingAt(next, next.parts[0].id).map(freeValue)).toEqual([sample.slice(start)]);
    const entries = new Map<string, string>();
    const storage = {
      get length() { return entries.size; }, key: (n: number) => [...entries.keys()][n] ?? null,
      getItem: (key: string) => entries.get(key) ?? null, setItem: (key: string, value: string) => { entries.set(key, value); },
      removeItem: (key: string) => { entries.delete(key); },
    };
    writeUndoSteps(storage, 'exam', 'v1', [blank, paper]);
    expect(readUndoSteps(storage, 'exam', 'v1').at(-1)?.freeBlocks).toEqual(paper.freeBlocks);
    expect(readUndoSteps(storage, 'exam', 'v2')).toEqual([]);
  });

  test('moving or removing questions keeps writing in order and copying a part remaps its references', () => {
    const one = createQuestion('short_answer');
    const two = createQuestion('short_answer');
    const part = createPart('Calcul', 0, [one, two]);
    const a = { partId: part.id, beforeQuestionId: one.id };
    const b = { partId: part.id, beforeQuestionId: two.id };
    const first = writeFreeText({ ...blank, parts: [part] }, b, 'b', 'C')!;
    const mixed = writeFreeText(first, a, 'a', 'AB')!;
    const split = insertPaperQuestion(mixed, part.id, createQuestion('writing'), undefined, { ...a, id: 'a', start: 1, end: 1 });
    expect(writingAt(split, part.id, split.parts[0].questions[0].id).map(freeValue)).toEqual(['A']);
    expect(writingAt(split, part.id, one.id).map(freeValue)).toEqual(['B']);
    for (const result of [removeQuestion(mixed, one.id), moveQuestion(mixed, one.id, part.id, 1)]) {
      expect(writingAt(result, part.id, two.id).map(freeValue)).toEqual(['AB', 'C']);
    }
    const copy = duplicatePart(mixed, part.id);
    const copied = writingAt(copy.paper, copy.id, copy.paper.parts[1].questions[0].id);
    expect(copied.map(freeValue)).toEqual(['AB']);
    expect(copied[0].id).not.toBe('a');
    expect(removePart(copy.paper, part.id).freeBlocks?.map((item) => item.partId)).toEqual([copy.id, copy.id]);
  });

  test('uses the space under the header, then continues a paragraph on the next sheet', () => {
    const rows = Array.from({ length: 8 }, (_, i) => ({ top: 55 + i * 10, bottom: 65 + i * 10 }));
    expect(paginate([{ key: BLOCK.header, top: 0, bottom: 54 }, { key: BLOCK.free('a'), top: 55, bottom: 135, rows }], 100))
      .toEqual([['header', 'free:a@0-4'], ['free:a@4-']]);
  });
});
